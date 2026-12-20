// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using PluralBridge.Api.Controllers;
using PluralBridge.Api.Relationships;

namespace PluralBridge.Api.Tests;

public sealed class RelationshipApiTests
{
    internal static readonly Guid Account=Guid.Parse("11111111-1111-4111-8111-111111111111");
    internal static readonly Guid Anchor=Guid.Parse("22222222-2222-4222-8222-222222222222");
    internal static readonly Guid Annie=Guid.Parse("33333333-3333-4333-8333-333333333333");
    internal static readonly Guid Zoe=Guid.Parse("44444444-4444-4444-8444-444444444444");
    internal static readonly RelationshipEndpoint Source=new("member",Annie,"group",Anchor,"group:"+Anchor);
    internal static readonly RelationshipEndpoint Target=new("member",Zoe,"group",Anchor,"group:"+Anchor);
    internal static readonly RelationshipPolicy Private=new("explicit",1,"inherit",null);
    internal static RelationshipOtherSaveRequest Save => new(Source,Target,new("friend",Private),new(null,"none",null));
    internal static ClaimsPrincipal User => new(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier,Account.ToString())],"test"));

    internal sealed class Session : IRelationshipSession
    {
        internal readonly List<string> Events=[];
        internal Guid? DenyWrite, DenyRead;
        internal Exception? SaveFailure, CommitFailure, RollbackFailure, DisposeFailure;
        internal CancellationToken RollbackToken;
        internal RelationshipOtherSaveRequest? SavedRequest;
        public Task RequireAsync(RelationshipEndpoint endpoint,bool write,CancellationToken token)
        {
            Events.Add((write?"write:":"read:")+endpoint.ObjectId);
            if ((write && endpoint.ObjectId==DenyWrite) || (!write && endpoint.ObjectId==DenyRead))
                throw new RelationshipException(403,"Denied");
            return Task.CompletedTask;
        }
        public Task<RelationshipMyselfSelection> ReadMyselfAsync(RelationshipEndpoint source,CancellationToken token)
        { Events.Add("read-myself"); return Task.FromResult(new RelationshipMyselfSelection(source.ObjectType!,source.ObjectId,"Test",false,false,false)); }
        public Task<RelationshipMyselfSelection> SaveMyselfAsync(RelationshipMyselfSaveRequest request,CancellationToken token)
        { Events.Add("save-myself"); return Task.FromResult(new RelationshipMyselfSelection(request.Source!.ObjectType!,request.Source.ObjectId,"Test",request.State!.IsEvolving!.Value,request.State.IsUnknown!.Value,request.State.IsArchived!.Value)); }
        public Task<RelationshipOtherSelection> ReadOtherAsync(RelationshipOtherReadRequest request,CancellationToken token)
        { Events.Add("read-other"); return Task.FromResult(Other(request.Source!,request.Target!,null,"none",null)); }
        public Task<RelationshipOtherSelection> SaveOtherAsync(RelationshipOtherSaveRequest request,CancellationToken token)
        {
            Events.Add("save-other"); SavedRequest=request;
            if (SaveFailure is not null) throw SaveFailure;
            return Task.FromResult(Other(request.Source!,request.Target!,request.State!.RelationshipTypeCode=="none"?null:Guid.NewGuid(),request.State.RelationshipTypeCode!,request.State.Policy));
        }
        private static RelationshipOtherSelection Other(RelationshipEndpoint source,RelationshipEndpoint target,Guid? id,string type,RelationshipPolicy? policy)
            => new(Account,source.ObjectType!,source.ObjectId,"Annie",target.ObjectType!,target.ObjectId,"Zoe",id,type,type,policy,null,null);
        public Task CommitAsync(CancellationToken token)
        { Events.Add("commit"); if (CommitFailure is not null) throw CommitFailure; return Task.CompletedTask; }
        public Task RollbackAsync(CancellationToken token)
        { Events.Add("rollback"); RollbackToken=token; if (RollbackFailure is not null) throw RollbackFailure; return Task.CompletedTask; }
        public ValueTask DisposeAsync()
        { Events.Add("dispose"); if (DisposeFailure is not null) throw DisposeFailure; return ValueTask.CompletedTask; }
    }
    private sealed class Factory(Session session) : IRelationshipSessionFactory
    {
        internal ClaimsPrincipal? SeenUser;
        public Task<IRelationshipSession> OpenAsync(ClaimsPrincipal user,CancellationToken token)
        { SeenUser=user; return Task.FromResult<IRelationshipSession>(session); }
    }
    private static RelationshipGateway Gateway(Session session)=>new(new Factory(session),NullLogger<RelationshipGateway>.Instance);

    [Fact] public async Task SaveRequiresSourceOwnerAndTargetReadOnly()
    {
        var session=new Session { DenyWrite=Zoe };
        await Gateway(session).SaveOtherAsync(User,Save,default);
        Assert.Equal(new[]{"write:"+Annie,"read:"+Zoe,"save-other","commit","dispose"},session.Events);
        Assert.Same(Save.State!.Policy,session.SavedRequest!.State!.Policy);
    }
    [Fact] public async Task SourceDenialPreventsTargetAndSave()
    {
        var session=new Session { DenyWrite=Annie };
        await Assert.ThrowsAsync<RelationshipException>(()=>Gateway(session).SaveOtherAsync(User,Save,default));
        Assert.Equal(new[]{"write:"+Annie,"rollback","dispose"},session.Events);
    }
    [Fact] public async Task UnreadableTargetPreventsSave()
    {
        var session=new Session { DenyRead=Zoe };
        await Assert.ThrowsAsync<RelationshipException>(()=>Gateway(session).SaveOtherAsync(User,Save,default));
        Assert.DoesNotContain("save-other",session.Events);
        Assert.Contains("rollback",session.Events);
    }
    [Fact] public async Task ReadsRequireReadAccessOnBothOccurrences()
    {
        var session=new Session { DenyWrite=Annie };
        await Gateway(session).ReadOtherAsync(User,new(Source,Target),default);
        Assert.Equal(new[]{"read:"+Annie,"read:"+Zoe,"read-other","commit","dispose"},session.Events);
    }
    [Fact] public async Task MyselfSaveRequiresOnlySourceWrite()
    {
        var session=new Session();
        await Gateway(session).SaveMyselfAsync(User,new(Source,new(true,true,true),new(false,false,false)),default);
        Assert.Equal(new[]{"write:"+Annie,"save-myself","commit","dispose"},session.Events);
    }
    [Fact] public async Task CancellationCannotCancelRollback()
    {
        using var cancellation=new CancellationTokenSource(); cancellation.Cancel();
        var failure=new OperationCanceledException(cancellation.Token);
        var session=new Session { SaveFailure=failure };
        var caught=await Assert.ThrowsAsync<OperationCanceledException>(()=>Gateway(session).SaveOtherAsync(User,Save,cancellation.Token));
        Assert.Same(failure,caught); Assert.False(session.RollbackToken.CanBeCanceled);
        Assert.DoesNotContain("commit",session.Events); Assert.Equal("dispose",session.Events.Last());
    }
    [Fact] public async Task CleanupFailuresPreserveOriginalFailure()
    {
        var original=new RelationshipException(409,"Stale");
        var session=new Session { SaveFailure=original,RollbackFailure=new InvalidOperationException(),DisposeFailure=new InvalidOperationException() };
        Assert.Same(original,await Assert.ThrowsAsync<RelationshipException>(()=>Gateway(session).SaveOtherAsync(User,Save,default)));
    }
    [Fact] public async Task CommitFailureDoesNotReturnSuccess()
    {
        var failure=new InvalidOperationException("Commit failed"); var session=new Session { CommitFailure=failure };
        Assert.Same(failure,await Assert.ThrowsAsync<InvalidOperationException>(()=>Gateway(session).SaveOtherAsync(User,Save,default)));
        Assert.Equal(new[]{"write:"+Annie,"read:"+Zoe,"save-other","commit","rollback","dispose"},session.Events);
    }
    [Fact] public async Task PrincipalIsPassedToAccountResolutionUnchanged()
    {
        var factory=new Factory(new()); var gateway=new RelationshipGateway(factory,NullLogger<RelationshipGateway>.Instance); var user=User;
        await gateway.ReadMyselfAsync(user,Source,default); Assert.Same(user,factory.SeenUser);
    }
    [Fact] public async Task NoneKeepsSourceOrientationAndDoesNotTouchReverse()
    {
        var session=new Session(); var request=Save with { State=new("none",null),Expected=new(Guid.NewGuid(),"friend",Private) };
        await Gateway(session).SaveOtherAsync(User,request,default);
        Assert.Equal(Annie,session.SavedRequest!.Source!.ObjectId); Assert.Equal(Zoe,session.SavedRequest.Target!.ObjectId);
        Assert.Equal(1,session.Events.Count(e=>e=="save-other"));
    }

    [Theory] [InlineData("system")] [InlineData("group")] [InlineData("place")]
    public void AnchorEndpointMustMatchTheSelectedOccurrence(string type)
    {
        var endpoint=new RelationshipEndpoint(type,Annie,type,Annie,type+":"+Annie);
        Assert.Null(RelationshipValidation.EndpointError(endpoint));
        Assert.NotNull(RelationshipValidation.EndpointError(endpoint with { AnchorObjectId=Zoe }));
    }
    [Fact] public void BranchMustMatchAndCannotIncludeMemberNodes()
    {
        Assert.NotNull(RelationshipValidation.EndpointError(Source with { Branch="group:"+Zoe }));
        Assert.NotNull(RelationshipValidation.EndpointError(Source with { Branch="member:"+Annie+",group:"+Anchor }));
        Assert.Null(RelationshipValidation.EndpointError(Source));
    }
    [Fact] public void MissingCheckboxStateIsRejected()
        => Assert.NotNull(RelationshipValidation.MyselfSaveError(new(Source,new(true,null,false),new(false,false,false))));
    [Fact] public void CrossCategoryAndSelfLinksAreRejected()
    {
        var anchor=new RelationshipEndpoint("group",Anchor,"group",Anchor,"group:"+Anchor);
        Assert.NotNull(RelationshipValidation.PairError(Source,anchor));
        Assert.NotNull(RelationshipValidation.PairError(Source,Source));
    }
    [Fact] public void FriendRemainsMemberOnly()
    {
        var one=new RelationshipEndpoint("group",Annie,"group",Annie,"group:"+Annie);
        var two=new RelationshipEndpoint("place",Zoe,"place",Zoe,"place:"+Zoe);
        Assert.NotNull(RelationshipValidation.OtherSaveError(Save with { Source=one,Target=two }));
        Assert.Null(RelationshipValidation.OtherSaveError(Save with { Source=one,Target=two,State=new("related",Private) }));
    }
    [Theory] [InlineData(1)] [InlineData(2)] [InlineData(3)]
    public void CurrentExplicitVisibilityIdsAreAccepted(int id)
        => Assert.Null(RelationshipValidation.PolicyError(Private with { VisibilityTypeId=id }));
    [Fact] public void InvalidAndMissingPoliciesAreRejected()
    {
        Assert.NotNull(RelationshipValidation.PolicyError(null));
        Assert.NotNull(RelationshipValidation.PolicyError(Private with { VisibilityTypeId=4 }));
        Assert.NotNull(RelationshipValidation.PolicyError(Private with { PermissionMode="explicit",PermissionCode=null }));
        Assert.NotNull(RelationshipValidation.PolicyError(Private with { PermissionCode="owner" }));
    }
    [Fact] public void NoneCannotSilentlyDiscardPolicies()
    {
        Assert.NotNull(RelationshipValidation.OtherSaveError(Save with { State=new("none",Private) }));
        Assert.Null(RelationshipValidation.OtherSaveError(Save with { State=new("none",null) }));
    }
    [Fact] public void ExpectedExistingStateNeedsItsIdAndPolicies()
    {
        Assert.NotNull(RelationshipValidation.OtherSaveError(Save with { Expected=new(null,"friend",Private) }));
        Assert.NotNull(RelationshipValidation.OtherSaveError(Save with { Expected=new(Guid.NewGuid(),"friend",null) }));
        Assert.Null(RelationshipValidation.OtherSaveError(Save with { Expected=new(Guid.NewGuid(),"friend",Private) }));
    }
    [Fact] public void RequestModelsHaveNoAccountAuthorityField()
    {
        foreach (var type in new[]{typeof(RelationshipEndpoint),typeof(RelationshipOtherSaveRequest),typeof(RelationshipMyselfSaveRequest)})
            Assert.DoesNotContain(type.GetProperties(),p=>p.Name is "AccountId" or "CurrentSystemId" or "CanWrite");
    }
    [Fact] public void ReadBranchAcceptsStructuralAccessWithoutOwner()
    {
        AnchorWriteFact[] facts=[new("group",Anchor,"unset",false,true,true)];
        Assert.True(AnchorWriteAuthorization.IsReadableBranch("group",Anchor,facts));
        Assert.Equal(AnchorWriteDecision.OwnerRequired,AnchorWriteAuthorization.Decide("group",Anchor,facts));
        Assert.False(AnchorWriteAuthorization.IsReadableBranch("group",Anchor,[facts[0] with { AccountChild=false }]));
    }
    [Fact] public void ReadBranchRejectsBrokenLinksAndRepeatedNodesEvenWithOwner()
    {
        var child=new AnchorWriteFact("group",Anchor,"inherit",true,true,false);
        var root=new AnchorWriteFact("place",Zoe,"unset",false,true,true);
        Assert.True(AnchorWriteAuthorization.IsReadableBranch("group",Anchor,[child,root]));
        Assert.False(AnchorWriteAuthorization.IsReadableBranch("group",Anchor,[child with { LinkedToNext=false },root]));
        Assert.False(AnchorWriteAuthorization.IsReadableBranch("group",Anchor,[child,root with { AccountChild=false }]));
        Assert.False(AnchorWriteAuthorization.IsReadableBranch("group",Anchor,[child,child with { AccountChild=true }]));
        Assert.False(AnchorWriteAuthorization.IsReadableBranch("place",Zoe,[child,root]));
    }
}
