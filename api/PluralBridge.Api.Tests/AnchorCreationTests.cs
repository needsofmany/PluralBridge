// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using PluralBridge.Api.Anchors;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Tests;

public sealed class AnchorCreationTests
{
    private static readonly Guid Account=Guid.NewGuid(), Destination=Guid.NewGuid(), Created=Guid.NewGuid();
    private static AnchorCreationRequest Request(string type="group",string parent="account") =>
        new(type,parent,parent=="account"?Account:Destination,parent=="account"?null:parent+":"+Destination.ToString("D"),
            "Example","Description","inherit",null,"inherit",null);

    private sealed class Gateway : IAnchorCreationGateway
    {
        internal int Calls;
        internal AnchorCreationRequest? Seen;
        internal int? Rejection;
        public Task<AnchorCreationReceipt> CreateAsync(ClaimsPrincipal user,AnchorCreationRequest request,CancellationToken token)
        {
            Calls++;
            Seen=request;
            Assert.True(user.Identity!.IsAuthenticated);
            if (!AnchorCreationValidation.MatchesAccount(request,Account)) throw new AnchorCreationException(403,"Wrong account");
            if (Rejection is { } status) throw new AnchorCreationException(status,"Rejected");
            return Task.FromResult(new AnchorCreationReceipt(Created,request.AnchorType!,request.DestinationType!,request.DestinationId));
        }
    }

    public sealed class Authentication(IOptionsMonitor<AuthenticationSchemeOptions> options,ILoggerFactory logger,UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options,logger,encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
            => Task.FromResult(Request.Headers.ContainsKey("X-Anchor-Test")
                ? AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier,Account.ToString()) },"AnchorTest")),"AnchorTest"))
                : AuthenticateResult.NoResult());
    }
    private sealed class Factory(Gateway gateway):WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureServices(services=>
            {
                services.RemoveAll<IAnchorCreationGateway>(); services.AddSingleton<IAnchorCreationGateway>(gateway);
                services.AddAuthentication(options=>{options.DefaultAuthenticateScheme="AnchorTest";options.DefaultChallengeScheme="AnchorTest";})
                    .AddScheme<AuthenticationSchemeOptions,Authentication>("AnchorTest",_=>{});
            });
        }
    }

    [Theory]
    [InlineData("system","account")][InlineData("group","account")][InlineData("place","account")]
    [InlineData("system","system")][InlineData("group","system")][InlineData("place","system")]
    [InlineData("system","group")][InlineData("group","group")][InlineData("place","group")]
    [InlineData("system","place")][InlineData("group","place")][InlineData("place","place")]
    public async Task AllAnchorDestinationCombinationsReturnCommittedReceipt(string type,string parent)
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost"),AllowAutoRedirect=false});
        client.DefaultRequestHeaders.Add("X-Anchor-Test","1");
        var request=Request(type,parent) with { Color = "#397fb0" };
        var response=await client.PostAsJsonAsync("/api/me/anchors",request);
        Assert.Equal(HttpStatusCode.Created,response.StatusCode);
        Assert.True(response.Headers.CacheControl!.NoStore);
        Assert.Equal(request,gateway.Seen);
        var receipt=await response.Content.ReadFromJsonAsync<AnchorCreationReceipt>();
        Assert.Equal(new AnchorCreationReceipt(Created,type,parent,request.DestinationId),receipt);
    }

    [Fact] public async Task AuthenticationValidationAndRejectionsDoNotProduceCreatedReceipt()
    {
        var gateway=new Gateway(); await using var factory=new Factory(gateway);
        using var client=factory.CreateClient(new(){BaseAddress=new Uri("https://localhost"),AllowAutoRedirect=false});
        Assert.Equal(HttpStatusCode.Unauthorized,(await client.PostAsJsonAsync("/api/me/anchors",Request())).StatusCode);
        Assert.Equal(0,gateway.Calls);
        client.DefaultRequestHeaders.Add("X-Anchor-Test","1");
        Assert.Equal(HttpStatusCode.BadRequest,(await client.PostAsJsonAsync("/api/me/anchors",Request() with {DisplayName="  "})).StatusCode);
        Assert.Equal(0,gateway.Calls);
        Assert.Equal(HttpStatusCode.BadRequest,(await client.PostAsJsonAsync("/api/me/anchors",Request() with {Color="#123456789"})).StatusCode);
        Assert.Equal(0,gateway.Calls);
        Assert.Equal(HttpStatusCode.Forbidden,(await client.PostAsJsonAsync("/api/me/anchors",Request() with {DestinationId=Guid.NewGuid()})).StatusCode);
        gateway.Rejection=403;
        Assert.Equal(HttpStatusCode.Forbidden,(await client.PostAsJsonAsync("/api/me/anchors",Request("place","group"))).StatusCode);
        gateway.Rejection=409;
        Assert.Equal(HttpStatusCode.Conflict,(await client.PostAsJsonAsync("/api/me/anchors",Request())).StatusCode);
    }

    [Fact] public void ValidationPreservesTypedDestinationAndPolicyRules()
    {
        Assert.Null(AnchorCreationValidation.Validate(Request()));
        Assert.Null(AnchorCreationValidation.Validate(Request() with { Color = "#123456" }));
        Assert.Null(AnchorCreationValidation.Validate(Request() with { Color = "#12345678" }));
        Assert.NotNull(AnchorCreationValidation.Validate(Request() with { Color = "#123456789" }));
        Assert.NotNull(AnchorCreationValidation.Validate(Request() with { Color = "#12GG56" }));
        Assert.NotNull(AnchorCreationValidation.Validate(Request() with { Color = "" }));
        Assert.NotNull(AnchorCreationValidation.Validate(Request() with {AnchorType="member"}));
        Assert.NotNull(AnchorCreationValidation.Validate(Request() with {DestinationId=Guid.Empty}));
        Assert.NotNull(AnchorCreationValidation.Validate(Request() with {DisplayName=new string('x',201)}));
        Assert.Null(AnchorCreationValidation.Validate(Request("place") with {DisplayName=new string('x',510)}));
        Assert.NotNull(AnchorCreationValidation.Validate(Request("place") with {DisplayName=new string('x',511)}));
        Assert.NotNull(AnchorCreationValidation.Validate(Request("group","place") with {Branch=null}));
        Assert.NotNull(AnchorCreationValidation.Validate(Request("group","place") with {Branch="system:"+Destination}));
        Assert.NotNull(AnchorCreationValidation.Validate(Request() with {Branch="system:"+Destination}));
        Assert.NotNull(AnchorCreationValidation.Validate(Request() with {VisibilityMode="explicit",VisibilityTypeId=4}));
        Assert.NotNull(AnchorCreationValidation.Validate(Request() with {VisibilityTypeId=1}));
        Assert.NotNull(AnchorCreationValidation.Validate(Request() with {PermissionMode="explicit",PermissionCode="invalid"}));
        Assert.NotNull(AnchorCreationValidation.Validate(Request() with {PermissionCode="owner"}));
        Assert.Null(AnchorCreationValidation.Validate(Request() with {VisibilityMode="explicit",VisibilityTypeId=1,PermissionMode="explicit",PermissionCode="viewer"}));
        Assert.True(AnchorCreationValidation.MatchesAccount(Request(),Account));
        Assert.False(AnchorCreationValidation.MatchesAccount(Request(),Guid.NewGuid()));
    }

    [Fact] public void SharedOwnerDecisionRequiresActualBranchAndSupportsInheritedOwner()
    {
        var parent=Guid.NewGuid();
        var facts=new[]{new AnchorWriteFact("place",Destination,"inherit",false,true,false),new AnchorWriteFact("group",parent,"explicit",true,true,true)};
        Assert.Equal(AnchorWriteDecision.Allowed,AnchorWriteAuthorization.Decide("place",Destination,facts));
        Assert.Equal(AnchorWriteDecision.InvalidBranch,AnchorWriteAuthorization.Decide("place",Destination,new[]{facts[0] with {LinkedToNext=false},facts[1]}));
        Assert.Equal(AnchorWriteDecision.OwnerRequired,AnchorWriteAuthorization.Decide("place",Destination,new[]{facts[0] with {PermissionMode="explicit"},facts[1]}));
    }
}
