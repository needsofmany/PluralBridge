// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using PluralBridge.Api.Anchors;

namespace PluralBridge.Api.Tests;

public sealed class AnchorEditReadTests
{
    private static readonly Guid Account=Guid.NewGuid(),Anchor=Guid.NewGuid(),Parent=Guid.NewGuid();
    private static AnchorEditReadRequest Request(string type="group",string parent="account")
        => new(Account,type,Anchor,type+":"+Anchor.ToString("D")+
            (parent=="account"?"":","+parent+":"+Parent.ToString("D")));

    private sealed class Gateway : IAnchorEditReadGateway
    {
        internal int Calls;
        internal int? Rejection;
        internal AnchorEditReadRequest? Seen;
        public Task<AnchorEditProfile> ReadAsync(ClaimsPrincipal user,AnchorEditReadRequest request,CancellationToken token)
        {
            Calls++;
            Seen=request;
            Assert.True(user.Identity!.IsAuthenticated);
            if (request.AccountId!=Account) throw new AnchorEditReadException(403,"Wrong account");
            if (Rejection is int status) throw new AnchorEditReadException(status,"Rejected");
            Assert.True(AnchorEditReadValidation.TryGetParent(request,out var parent));
            return Task.FromResult(new AnchorEditProfile(request.AnchorType!,request.AnchorId,"Saved name",
                "Saved description",parent.ObjectType,parent.ObjectId,true,"explicit",2,"inherit",null,"#12345678"));
        }
    }

    private sealed class Factory(Gateway gateway):WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureServices(services=>
            {
                services.RemoveAll<IAnchorEditReadGateway>();
                services.AddSingleton<IAnchorEditReadGateway>(gateway);
                services.AddAuthentication(options=>{options.DefaultAuthenticateScheme="AnchorTest";options.DefaultChallengeScheme="AnchorTest";})
                    .AddScheme<AuthenticationSchemeOptions,AnchorCreationTests.Authentication>("AnchorTest",_=>{});
            });
        }
    }

    [Theory]
    [InlineData("system","account")][InlineData("group","account")][InlineData("place","account")]
    [InlineData("system","system")][InlineData("group","system")][InlineData("place","system")]
    [InlineData("system","group")][InlineData("group","group")][InlineData("place","group")]
    [InlineData("system","place")][InlineData("group","place")][InlineData("place","place")]
    public async Task ReadReturnsStoredProfileAndExactParent(string type,string parent)
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost"),AllowAutoRedirect=false});
        client.DefaultRequestHeaders.Add("X-Anchor-Test","1");
        var request=Request(type,parent);
        var response=await client.PostAsJsonAsync("/api/me/anchors/edit/read",request);
        Assert.Equal(HttpStatusCode.OK,response.StatusCode);
        Assert.True(response.Headers.CacheControl!.NoStore);
        Assert.Equal(request,gateway.Seen);
        var profile=await response.Content.ReadFromJsonAsync<AnchorEditProfile>();
        Assert.Equal(new AnchorEditProfile(type,Anchor,"Saved name","Saved description",parent,parent=="account"?Account:Parent,
            true,"explicit",2,"inherit",null,"#12345678"),profile);
    }

    [Fact]
    public async Task InvalidAndUnauthorizedRequestsNeverReturnProfile()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost"),AllowAutoRedirect=false});
        var route="/api/me/anchors/edit/read";
        Assert.Equal(HttpStatusCode.Unauthorized,(await client.PostAsJsonAsync(route,Request())).StatusCode);
        client.DefaultRequestHeaders.Add("X-Anchor-Test","1");
        Assert.Equal(HttpStatusCode.BadRequest,(await client.PostAsJsonAsync(route,Request() with {Branch=null})).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,(await client.PostAsJsonAsync(route,Request() with {AnchorType="member"})).StatusCode);
        Assert.Equal(0,gateway.Calls);
        Assert.Equal(HttpStatusCode.Forbidden,(await client.PostAsJsonAsync(route,Request() with {AccountId=Guid.NewGuid()})).StatusCode);
        gateway.Rejection=403;
        Assert.Equal(HttpStatusCode.Forbidden,(await client.PostAsJsonAsync(route,Request())).StatusCode);
        gateway.Rejection=404;
        Assert.Equal(HttpStatusCode.NotFound,(await client.PostAsJsonAsync(route,Request())).StatusCode);
    }
}
