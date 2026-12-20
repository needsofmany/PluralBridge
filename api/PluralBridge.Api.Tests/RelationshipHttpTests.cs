// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using PluralBridge.Api.Relationships;

namespace PluralBridge.Api.Tests;

/// <summary>HTTP routing, authentication, JSON, and validation with an injected gateway; no SQL Server connection.</summary>
public sealed class RelationshipHttpTests
{
    private sealed class Gateway : IRelationshipGateway
    {
        internal int Calls; internal int? RejectStatus; internal RelationshipOtherSaveRequest? Seen;
        public Task<RelationshipMyselfSelection> ReadMyselfAsync(ClaimsPrincipal user,RelationshipEndpoint source,CancellationToken token)
        { Calls++; return Task.FromResult(new RelationshipMyselfSelection(source.ObjectType!,source.ObjectId,"Test",false,false,false)); }
        public Task<RelationshipMyselfSelection> SaveMyselfAsync(ClaimsPrincipal user,RelationshipMyselfSaveRequest request,CancellationToken token)
        { Calls++; return Task.FromResult(new RelationshipMyselfSelection(request.Source!.ObjectType!,request.Source.ObjectId,"Test",request.State!.IsEvolving!.Value,request.State.IsUnknown!.Value,request.State.IsArchived!.Value)); }
        public Task<RelationshipOtherSelection> ReadOtherAsync(ClaimsPrincipal user,RelationshipOtherReadRequest request,CancellationToken token)
        { Calls++; return Task.FromResult(Selection(request.Source!,request.Target!,null,"none",null)); }
        public Task<RelationshipOtherSelection> SaveOtherAsync(ClaimsPrincipal user,RelationshipOtherSaveRequest request,CancellationToken token)
        {
            Calls++; Seen=request; if (RejectStatus is { } status) throw new RelationshipException(status,"Rejected");
            return Task.FromResult(Selection(request.Source!,request.Target!,Guid.NewGuid(),request.State!.RelationshipTypeCode!,request.State.Policy));
        }
        private static RelationshipOtherSelection Selection(RelationshipEndpoint source,RelationshipEndpoint target,Guid? id,string type,RelationshipPolicy? policy)
            => new(RelationshipApiTests.Account,source.ObjectType!,source.ObjectId,"Source",target.ObjectType!,target.ObjectId,"Target",id,type,type,policy,null,null);
    }
    public sealed class Authentication(IOptionsMonitor<AuthenticationSchemeOptions> options,ILoggerFactory logger,UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options,logger,encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
            => Task.FromResult(Request.Headers.ContainsKey("X-Relationship-Test")
                ? AuthenticateResult.Success(new AuthenticationTicket(RelationshipApiTests.User,"RelationshipTest"))
                : AuthenticateResult.NoResult());
    }
    private sealed class Factory(Gateway gateway) : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureServices(services=>
            {
                services.RemoveAll<IRelationshipGateway>(); services.AddSingleton<IRelationshipGateway>(gateway);
                services.AddAuthentication(options=>
                { options.DefaultAuthenticateScheme="RelationshipTest"; options.DefaultChallengeScheme="RelationshipTest"; })
                    .AddScheme<AuthenticationSchemeOptions,Authentication>("RelationshipTest",_=>{});
            });
        }
    }
    [Fact] public async Task UnauthenticatedRequestNeverReachesGateway()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost"),AllowAutoRedirect=false});
        var response=await client.PostAsJsonAsync("/api/me/relationships/other/read",new RelationshipOtherReadRequest(RelationshipApiTests.Source,RelationshipApiTests.Target));
        Assert.Equal(HttpStatusCode.Unauthorized,response.StatusCode); Assert.Equal(0,gateway.Calls);
    }
    [Fact] public async Task ReadAndSaveKeepBothOccurrencesAndFullPolicies()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost")}); client.DefaultRequestHeaders.Add("X-Relationship-Test","1");
        var read=await client.PostAsJsonAsync("/api/me/relationships/other/read",new RelationshipOtherReadRequest(RelationshipApiTests.Source,RelationshipApiTests.Target));
        Assert.Equal(HttpStatusCode.OK,read.StatusCode); Assert.True(read.Headers.CacheControl!.NoStore);
        var response=await client.PutAsJsonAsync("/api/me/relationships/other",RelationshipApiTests.Save);
        Assert.Equal(HttpStatusCode.OK,response.StatusCode); Assert.Equal(RelationshipApiTests.Save,gateway.Seen);
        var myself=await client.PutAsJsonAsync("/api/me/relationships/myself",new RelationshipMyselfSaveRequest(RelationshipApiTests.Source,new(true,true,false),new(false,false,false)));
        Assert.Equal(HttpStatusCode.OK,myself.StatusCode);
        var myselfRead=await client.PostAsJsonAsync("/api/me/relationships/myself/read",new RelationshipMyselfReadRequest(RelationshipApiTests.Source));
        Assert.Equal(HttpStatusCode.OK,myselfRead.StatusCode);
    }
    [Fact] public async Task InvalidStateNeverReachesGateway()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost")}); client.DefaultRequestHeaders.Add("X-Relationship-Test","1");
        var response=await client.PutAsJsonAsync("/api/me/relationships/other",RelationshipApiTests.Save with { State=new("none",RelationshipApiTests.Private) });
        Assert.Equal(HttpStatusCode.BadRequest,response.StatusCode); Assert.Equal(0,gateway.Calls);
    }
    [Theory] [InlineData(403)] [InlineData(404)] [InlineData(409)]
    public async Task RejectionIsNotReturnedAsSuccess(int status)
    {
        var gateway=new Gateway { RejectStatus=status }; await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost")}); client.DefaultRequestHeaders.Add("X-Relationship-Test","1");
        var response=await client.PutAsJsonAsync("/api/me/relationships/other",RelationshipApiTests.Save);
        Assert.Equal(status,(int)response.StatusCode);
    }
}
