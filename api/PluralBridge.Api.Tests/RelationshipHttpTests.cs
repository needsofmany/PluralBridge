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
        internal RelationshipMyselfSaveRequest? SeenMyself;
        internal RelationshipOutgoingReadRequest? SeenOutgoing;
        internal RelationshipDialogReadRequest? SeenDialog;
        internal RelationshipDialogSaveRequest? SeenBatch;
        internal IReadOnlyList<RelationshipOutgoingSelection> OutgoingResult=[];
        internal RelationshipDialogSelection DialogResult=new([],RelationshipApiTests.Inherited);
        public Task<RelationshipMyselfSelection> ReadMyselfAsync(ClaimsPrincipal user,RelationshipEndpoint source,CancellationToken token)
        { Calls++; return Task.FromResult(new RelationshipMyselfSelection(source.ObjectType!,source.ObjectId,"Test",false,false,false,RelationshipApiTests.Private)); }
        public Task<RelationshipMyselfSelection> SaveMyselfAsync(ClaimsPrincipal user,RelationshipMyselfSaveRequest request,CancellationToken token)
        { Calls++; SeenMyself=request; return Task.FromResult(new RelationshipMyselfSelection(request.Source!.ObjectType!,request.Source.ObjectId,"Test",request.State!.IsEvolving!.Value,request.State.IsUnknown!.Value,request.State.IsArchived!.Value,request.Policy ?? RelationshipApiTests.Private)); }
        public Task<RelationshipOtherSelection> ReadOtherAsync(ClaimsPrincipal user,RelationshipOtherReadRequest request,CancellationToken token)
        { Calls++; return Task.FromResult(Selection(request.Source!,request.Target!,null,"none",null) with { NewRelationshipPolicy=RelationshipApiTests.Inherited }); }
        public Task<IReadOnlyList<RelationshipOutgoingSelection>> ReadOutgoingAsync(ClaimsPrincipal user,RelationshipOutgoingReadRequest request,CancellationToken token)
        { Calls++; SeenOutgoing=request; return Task.FromResult(OutgoingResult); }
        public Task<RelationshipDialogSelection> ReadDialogAsync(ClaimsPrincipal user,RelationshipDialogReadRequest request,CancellationToken token)
        { Calls++; SeenDialog=request; return Task.FromResult(DialogResult); }
        public Task<RelationshipDialogSaveResult> SaveDialogAsync(ClaimsPrincipal user,RelationshipDialogSaveRequest request,CancellationToken token)
        {
            Calls++; SeenBatch=request;
            if (RejectStatus is { } status) throw new RelationshipException(status,"Rejected");
            return Task.FromResult(new RelationshipDialogSaveResult(request.Myself!.Count,request.Other!.Count));
        }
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
    [Fact] public async Task DialogSaveRouteValidatesAndReturnsCommittedCounts()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost"),AllowAutoRedirect=false});
        var batch=RelationshipApiTests.Batch;
        var anonymous=await client.PutAsJsonAsync("/api/me/relationships/dialog",batch);
        Assert.Equal(HttpStatusCode.Unauthorized,anonymous.StatusCode); Assert.Equal(0,gateway.Calls);
        client.DefaultRequestHeaders.Add("X-Relationship-Test","1");
        var invalid=await client.PutAsJsonAsync("/api/me/relationships/dialog",new RelationshipDialogSaveRequest([],[]));
        Assert.Equal(HttpStatusCode.BadRequest,invalid.StatusCode); Assert.Equal(0,gateway.Calls);
        var response=await client.PutAsJsonAsync("/api/me/relationships/dialog",batch);
        Assert.Equal(HttpStatusCode.OK,response.StatusCode); Assert.True(response.Headers.CacheControl!.NoStore);
        Assert.Equal(batch.Myself![0],gateway.SeenBatch!.Myself![0]);
        Assert.Equal(batch.Other![0],gateway.SeenBatch!.Other![0]);
        using var json=System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(1,json.RootElement.GetProperty("selection").GetProperty("myselfCount").GetInt32());
        Assert.Equal(1,json.RootElement.GetProperty("selection").GetProperty("otherCount").GetInt32());
        gateway.RejectStatus=409;
        var conflict=await client.PutAsJsonAsync("/api/me/relationships/dialog",batch);
        Assert.Equal(HttpStatusCode.Conflict,conflict.StatusCode);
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
    [Fact] public async Task MyselfPolicyReadAndSaveRoundTripThroughJson()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost")});
        client.DefaultRequestHeaders.Add("X-Relationship-Test","1");
        var read=await client.PostAsJsonAsync("/api/me/relationships/myself/read",new RelationshipMyselfReadRequest(RelationshipApiTests.Source));
        Assert.Equal(HttpStatusCode.OK,read.StatusCode); Assert.True(read.Headers.CacheControl!.NoStore);
        using var readJson=System.Text.Json.JsonDocument.Parse(await read.Content.ReadAsStringAsync());
        Assert.Equal("explicit",readJson.RootElement.GetProperty("selection").GetProperty("policy").GetProperty("visibilityMode").GetString());
        Assert.Equal(1,readJson.RootElement.GetProperty("selection").GetProperty("policy").GetProperty("visibilityTypeId").GetInt32());
        var policy=new RelationshipPolicy("explicit",2,"explicit","manager");
        var request=new RelationshipMyselfSaveRequest(RelationshipApiTests.Source,new(true,true,false),new(false,false,false),policy,RelationshipApiTests.Private);
        var save=await client.PutAsJsonAsync("/api/me/relationships/myself",request);
        Assert.Equal(HttpStatusCode.OK,save.StatusCode); Assert.Equal(request,gateway.SeenMyself);
        using var savedJson=System.Text.Json.JsonDocument.Parse(await save.Content.ReadAsStringAsync());
        var savedPolicy=savedJson.RootElement.GetProperty("selection").GetProperty("policy");
        Assert.Equal(2,savedPolicy.GetProperty("visibilityTypeId").GetInt32());
        Assert.Equal("manager",savedPolicy.GetProperty("permissionCode").GetString());
    }
    [Fact] public async Task IncompleteMyselfPolicyNeverReachesGateway()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost")});
        client.DefaultRequestHeaders.Add("X-Relationship-Test","1");
        var request=new RelationshipMyselfSaveRequest(RelationshipApiTests.Source,new(true,false,false),new(false,false,false),RelationshipApiTests.Private);
        var response=await client.PutAsJsonAsync("/api/me/relationships/myself",request);
        Assert.Equal(HttpStatusCode.BadRequest,response.StatusCode); Assert.Equal(0,gateway.Calls);
    }
    [Fact] public async Task AbsentOtherRelationshipReturnsDraftPolicySeparatelyFromStoredPolicy()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost")});
        client.DefaultRequestHeaders.Add("X-Relationship-Test","1");
        var response=await client.PostAsJsonAsync("/api/me/relationships/other/read",
            new RelationshipOtherReadRequest(RelationshipApiTests.Source,RelationshipApiTests.Target));
        Assert.Equal(HttpStatusCode.OK,response.StatusCode);
        using var json=System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var selection=json.RootElement.GetProperty("selection");
        Assert.Equal("none",selection.GetProperty("relationshipTypeCode").GetString());
        Assert.Equal(System.Text.Json.JsonValueKind.Null,selection.GetProperty("policy").ValueKind);
        Assert.Equal("inherit",selection.GetProperty("newRelationshipPolicy").GetProperty("visibilityMode").GetString());
        Assert.Equal("inherit",selection.GetProperty("newRelationshipPolicy").GetProperty("permissionMode").GetString());
    }
    [Fact] public async Task OutgoingReadReturnsTheTargetAndItsType()
    {
        var gateway=new Gateway { OutgoingResult=[new(RelationshipApiTests.Target,"friend")] };
        await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost")});
        client.DefaultRequestHeaders.Add("X-Relationship-Test","1");
        var response=await client.PostAsJsonAsync("/api/me/relationships/other/outgoing/read",
            new RelationshipOutgoingReadRequest(RelationshipApiTests.Source,[RelationshipApiTests.Target]));
        Assert.Equal(HttpStatusCode.OK,response.StatusCode); Assert.True(response.Headers.CacheControl!.NoStore);
        Assert.Equal(RelationshipApiTests.Source,gateway.SeenOutgoing!.Source);
        using var json=System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var item=json.RootElement.GetProperty("selection")[0];
        Assert.Equal("friend",item.GetProperty("relationshipTypeCode").GetString());
        Assert.Equal(RelationshipApiTests.Zoe,item.GetProperty("target").GetProperty("objectId").GetGuid());
    }
    [Fact] public async Task DialogReadReturnsTheCombinedPayload()
    {
        var relationshipId=Guid.NewGuid();
        var gateway=new Gateway { DialogResult=new([new(RelationshipApiTests.Source,new("member",RelationshipApiTests.Annie,"Annie",false,false,false,RelationshipApiTests.Private),[new(RelationshipApiTests.Target,"friend",relationshipId,RelationshipApiTests.Private)])],RelationshipApiTests.Inherited)
        {
            RelationshipRows=[new() { ObjectType="member", ObjectId=RelationshipApiTests.Annie,
                OtherObjectType="member", OtherObjectId=RelationshipApiTests.Zoe, IsIncoming=false,
                AnchorRelationshipId=relationshipId, RelationshipTypeCode="friend", FieldName="friend",
                OtherObjectName="Zoe", LabelText="friend->Zoe", RelationshipRowRank=1 }]
        } };
        await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost")});
        client.DefaultRequestHeaders.Add("X-Relationship-Test","1");
        var response=await client.PostAsJsonAsync("/api/me/relationships/dialog/read",
            new RelationshipDialogReadRequest([RelationshipApiTests.Source,RelationshipApiTests.Target]));
        Assert.Equal(HttpStatusCode.OK,response.StatusCode); Assert.True(response.Headers.CacheControl!.NoStore);
        Assert.Equal(2,gateway.SeenDialog!.Occurrences!.Count);
        using var json=System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var selection=json.RootElement.GetProperty("selection");
        Assert.Equal("friend",selection.GetProperty("sources")[0].GetProperty("outgoing")[0].GetProperty("relationshipTypeCode").GetString());
        Assert.Equal("inherit",selection.GetProperty("newRelationshipPolicy").GetProperty("visibilityMode").GetString());
        var relationship=selection.GetProperty("relationshipRows")[0];
        Assert.Equal(RelationshipApiTests.Annie,relationship.GetProperty("objectId").GetGuid());
        Assert.Equal(RelationshipApiTests.Zoe,relationship.GetProperty("otherObjectId").GetGuid());
        Assert.Equal(relationshipId,relationship.GetProperty("anchorRelationshipId").GetGuid());
        Assert.Equal("friend->Zoe",relationship.GetProperty("labelText").GetString());
        Assert.False(relationship.GetProperty("isIncoming").GetBoolean());
        Assert.Equal(1L,relationship.GetProperty("relationshipRowRank").GetInt64());
    }
    [Fact] public async Task UnauthenticatedDialogReadNeverReachesGateway()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost"),AllowAutoRedirect=false});
        var response=await client.PostAsJsonAsync("/api/me/relationships/dialog/read",
            new RelationshipDialogReadRequest([RelationshipApiTests.Source]));
        Assert.Equal(HttpStatusCode.Unauthorized,response.StatusCode); Assert.Equal(0,gateway.Calls);
    }
    [Fact] public async Task InvalidDialogRequestNeverReachesGateway()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost")});
        client.DefaultRequestHeaders.Add("X-Relationship-Test","1");
        var response=await client.PostAsJsonAsync("/api/me/relationships/dialog/read",
            new RelationshipDialogReadRequest(null));
        Assert.Equal(HttpStatusCode.BadRequest,response.StatusCode); Assert.Equal(0,gateway.Calls);
    }
    [Fact] public async Task InvalidOutgoingRequestNeverReachesGateway()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost")});
        client.DefaultRequestHeaders.Add("X-Relationship-Test","1");
        var response=await client.PostAsJsonAsync("/api/me/relationships/other/outgoing/read",
            new RelationshipOutgoingReadRequest(RelationshipApiTests.Source,[RelationshipApiTests.Source]));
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
