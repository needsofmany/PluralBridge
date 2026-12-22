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
    internal static readonly RelationshipPolicy Inherited=new("inherit",null,"inherit",null);
    internal static RelationshipOtherSaveRequest Save => new(Source,Target,new("friend",Private),new(null,"none",null));
    internal static ClaimsPrincipal User => new(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier,Account.ToString())],"test"));

    internal sealed class Session : IRelationshipSession
    {
        internal readonly List<string> Events=[];
        internal Guid? DenyWrite, DenyRead;
        internal Exception? SaveFailure, CommitFailure, RollbackFailure, DisposeFailure;
        internal CancellationToken RollbackToken;
        internal RelationshipOtherSaveRequest? SavedRequest;
        internal RelationshipMyselfSaveRequest? SavedMyselfRequest;
        internal IReadOnlyList<StoredOutgoingRelationship> Outgoing=[];
        internal RelationshipPolicy DefaultPolicy=Inherited;
        internal readonly Dictionary<string,RelationshipOtherSelection> Pairs=[];
        public Task RequireAsync(RelationshipEndpoint endpoint,bool write,CancellationToken token)
        {
            Events.Add((write?"write:":"read:")+endpoint.ObjectId);
            if ((write && endpoint.ObjectId==DenyWrite) || (!write && endpoint.ObjectId==DenyRead))
                throw new RelationshipException(403,"Denied");
            return Task.CompletedTask;
        }
        public Task<RelationshipMyselfSelection> ReadMyselfAsync(RelationshipEndpoint source,CancellationToken token)
        { Events.Add("read-myself"); return Task.FromResult(new RelationshipMyselfSelection(source.ObjectType!,source.ObjectId,"Test",false,false,false,Private)); }
        public Task<RelationshipMyselfSelection> SaveMyselfAsync(RelationshipMyselfSaveRequest request,CancellationToken token)
        { Events.Add("save-myself"); SavedMyselfRequest=request; return Task.FromResult(new RelationshipMyselfSelection(request.Source!.ObjectType!,request.Source.ObjectId,"Test",request.State!.IsEvolving!.Value,request.State.IsUnknown!.Value,request.State.IsArchived!.Value,request.Policy ?? Private)); }
        public Task<RelationshipOtherSelection> ReadOtherAsync(RelationshipOtherReadRequest request,CancellationToken token)
        {
            Events.Add("read-other");
            return Task.FromResult(Pairs.TryGetValue(request.Source!.ObjectId+"|"+request.Target!.ObjectId,out var pair)
                ? pair : Other(request.Source!,request.Target!,null,"none",null) with { NewRelationshipPolicy=DefaultPolicy });
        }
        public Task<RelationshipPolicy> ReadDefaultPolicyAsync(CancellationToken token)
        { Events.Add("read-defaults"); return Task.FromResult(DefaultPolicy); }
        public async Task<RelationshipDialogSelection> ReadDialogSelectionAsync(IReadOnlyList<RelationshipEndpoint> occurrences,CancellationToken token)
        {
            Events.Add("authorize-dialog");
            var readable=new bool[occurrences.Count];
            for (var index=0; index<occurrences.Count; index++)
            {
                try { await RequireAsync(occurrences[index],false,token); readable[index]=true; }
                catch (RelationshipException error) when (error.Status is 403 or 404) { readable[index]=false; }
            }
            var sources=new List<RelationshipDialogSource>();
            for (var index=0; index<occurrences.Count; index++)
            {
                if (!readable[index]) continue;
                var source=occurrences[index];
                var myself=await ReadMyselfAsync(source,token);
                var outgoing=new List<RelationshipDialogOutgoing>();
                foreach (var relationship in await ReadOutgoingAsync(source,token))
                {
                    for (var candidateIndex=0; candidateIndex<occurrences.Count; candidateIndex++)
                    {
                        var candidate=occurrences[candidateIndex];
                        if (candidate.ObjectType!=relationship.TargetObjectType || candidate.ObjectId!=relationship.TargetObjectId) continue;
                        if (RelationshipValidation.PairError(source,candidate) is not null) continue;
                        if (!readable[candidateIndex]) continue;
                        if (!Pairs.TryGetValue(source.ObjectId+"|"+candidate.ObjectId,out var pair) || pair.AnchorRelationshipId is not { } id || pair.Policy is not { } policy)
                            break;
                        outgoing.Add(new(candidate,pair.RelationshipTypeCode,id,policy));
                        break;
                    }
                }
                sources.Add(new(source,myself,outgoing));
            }
            return new(sources,DefaultPolicy);
        }
        public Task<IReadOnlyList<StoredOutgoingRelationship>> ReadOutgoingAsync(RelationshipEndpoint source,CancellationToken token)
        { Events.Add("read-outgoing"); return Task.FromResult(Outgoing); }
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
        public Task<IRelationshipSession> OpenDialogAsync(ClaimsPrincipal user,CancellationToken token)
            => OpenAsync(user,token);
    }
    private static RelationshipGateway Gateway(Session session)=>new(new Factory(session),NullLogger<RelationshipGateway>.Instance);

    internal static RelationshipDialogSaveRequest Batch => new(
        [new RelationshipMyselfSaveRequest(Source,new(true,false,false),new(false,false,false),Private,Inherited)],
        [Save]);
    [Fact] public async Task DialogSaveAuthorizesEverythingAndCommitsOnce()
    {
        var session=new Session();
        var result=await Gateway(session).SaveDialogAsync(User,Batch,default);
        Assert.Equal(new RelationshipDialogSaveResult(1,1),result);
        Assert.Equal(new[]{"write:"+Annie,"write:"+Annie,"read:"+Zoe,"save-myself","save-other","commit","dispose"},session.Events);
        Assert.Equal(Batch.Myself![0],session.SavedMyselfRequest);
        Assert.Equal(Batch.Other![0],session.SavedRequest);
    }
    [Fact] public async Task DialogSaveRollsBackEarlierWriteOnLaterConflict()
    {
        var session=new Session { SaveFailure=new RelationshipException(409,"Conflict") };
        await Assert.ThrowsAsync<RelationshipException>(()=>Gateway(session).SaveDialogAsync(User,Batch,default));
        Assert.Equal(new[]{"write:"+Annie,"write:"+Annie,"read:"+Zoe,"save-myself","save-other","rollback","dispose"},session.Events);
    }
    [Fact] public async Task DialogSaveDenialPreventsAllWrites()
    {
        var session=new Session { DenyRead=Zoe };
        await Assert.ThrowsAsync<RelationshipException>(()=>Gateway(session).SaveDialogAsync(User,Batch,default));
        Assert.Equal(new[]{"write:"+Annie,"write:"+Annie,"read:"+Zoe,"rollback","dispose"},session.Events);
    }
    [Fact] public void DialogSaveRejectsDuplicateObjectsAndPairsButAllowsReverse()
    {
        var myself=Batch.Myself![0]!;
        var other=Batch.Other![0]!;
        Assert.Null(RelationshipValidation.DialogSaveError(Batch));
        Assert.NotNull(RelationshipValidation.DialogSaveError(new([],[])));
        Assert.NotNull(RelationshipValidation.DialogSaveError(new([myself,myself],[])));
        Assert.NotNull(RelationshipValidation.DialogSaveError(new([],[other,other])));
        Assert.NotNull(RelationshipValidation.DialogSaveError(new([myself with { Policy=null,ExpectedPolicy=null }],[])));
        Assert.Null(RelationshipValidation.DialogSaveError(new([],[other,other with { Source=Target,Target=Source }])));
    }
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
    [Fact] public async Task MyselfReadReturnsTheCollectionPolicy()
    {
        var session=new Session();
        var result=await Gateway(session).ReadMyselfAsync(User,Source,default);
        Assert.Equal(Private,result.Policy);
        Assert.Equal(new[]{"read:"+Annie,"read-myself","commit","dispose"},session.Events);
    }
    [Fact] public async Task MyselfSavePreservesNewAndExpectedSharedPolicies()
    {
        var policy=new RelationshipPolicy("explicit",3,"explicit","editor");
        var request=new RelationshipMyselfSaveRequest(Source,new(true,true,true),new(false,false,false),policy,Private);
        var session=new Session();
        var result=await Gateway(session).SaveMyselfAsync(User,request,default);
        Assert.Same(request,session.SavedMyselfRequest);
        Assert.Equal(policy,result.Policy);
        Assert.Equal(Private,session.SavedMyselfRequest!.ExpectedPolicy);
    }
    [Fact] public void MyselfPolicyChangesRequireBothCompletePolicies()
    {
        var request=new RelationshipMyselfSaveRequest(Source,new(true,false,false),new(false,false,false),Private,Private);
        Assert.Null(RelationshipValidation.MyselfSaveError(request));
        Assert.NotNull(RelationshipValidation.MyselfSaveError(request with { ExpectedPolicy=null }));
        Assert.NotNull(RelationshipValidation.MyselfSaveError(request with { Policy=null }));
        Assert.NotNull(RelationshipValidation.MyselfSaveError(request with { Policy=Private with { VisibilityTypeId=4 } }));
        Assert.NotNull(RelationshipValidation.MyselfSaveError(request with { ExpectedPolicy=Private with { PermissionMode="explicit",PermissionCode=null } }));
        Assert.Null(RelationshipValidation.MyselfSaveError(request with { Policy=null,ExpectedPolicy=null }));
    }
    [Fact] public void NewOtherPolicyComesFromDatabaseDefinitions()
    {
        var definitions=new Dictionary<string,string?>
        {
            ["VisibilityMode"]="(N'inherit')",["VisibilityTypeId"]="(NULL)",
            ["PermissionMode"]="(N'inherit')",["PermissionCode"]=null
        };
        Assert.Equal(Inherited,SqlRelationshipSession.PolicyFromDatabaseDefaults(definitions));
        definitions["VisibilityMode"]="(N'explicit')";
        definitions["VisibilityTypeId"]="((2))";
        definitions["PermissionMode"]="('explicit')";
        definitions["PermissionCode"]="(N'editor')";
        Assert.Equal(new RelationshipPolicy("explicit",2,"explicit","editor"),
            SqlRelationshipSession.PolicyFromDatabaseDefaults(definitions));
    }
    [Fact] public void MissingOrInvalidDatabaseDefaultsAreNotReplacedWithInventedValues()
    {
        Assert.Throws<InvalidOperationException>(()=>SqlRelationshipSession.PolicyFromDatabaseDefaults(new Dictionary<string,string?>()));
        var definitions=new Dictionary<string,string?>
        {
            ["VisibilityMode"]=null,["VisibilityTypeId"]="(NULL)",
            ["PermissionMode"]="(N'inherit')",["PermissionCode"]=null
        };
        Assert.Throws<InvalidOperationException>(()=>SqlRelationshipSession.PolicyFromDatabaseDefaults(definitions));
        definitions["VisibilityMode"]="(N'explicit')"; definitions["VisibilityTypeId"]="(4)";
        Assert.Throws<InvalidOperationException>(()=>SqlRelationshipSession.PolicyFromDatabaseDefaults(definitions));
    }
    [Fact] public async Task SourceOutgoingReadReturnsItsReadableTargetOccurrence()
    {
        var session=new Session { Outgoing=[new("member",Zoe,"friend")] };
        var request=new RelationshipOutgoingReadRequest(Source,[Target]);
        var result=await Gateway(session).ReadOutgoingAsync(User,request,default);
        var item=Assert.Single(result);
        Assert.Equal(Target,item.Target); Assert.Equal("friend",item.RelationshipTypeCode);
        Assert.Contains("read:"+Annie,session.Events); Assert.Contains("read:"+Zoe,session.Events);
        Assert.DoesNotContain(session.Events,entry=>entry.StartsWith("write:"));
    }
    [Fact] public async Task SourceOutgoingReadDoesNotExposeUnreadableOrUnlistedTargets()
    {
        var session=new Session { Outgoing=[new("member",Zoe,"friend")],DenyRead=Zoe };
        Assert.Empty(await Gateway(session).ReadOutgoingAsync(User,new(Source,[Target]),default));
        Assert.Contains("rollback",session.Events);
        var unlisted=new Session { Outgoing=[new("member",Zoe,"friend")] };
        Assert.Empty(await Gateway(unlisted).ReadOutgoingAsync(User,new(Source,[]),default));
        Assert.DoesNotContain("read:"+Zoe,unlisted.Events);
    }
    [Fact] public async Task DialogReadReturnsMyselfOutgoingPoliciesAndDatabaseDefaults()
    {
        var session=new Session { Outgoing=[new("member",Zoe,"friend")] };
        session.Pairs[Annie+"|"+Zoe]=new(Account,"member",Annie,"Annie","member",Zoe,"Zoe",Guid.Parse("55555555-5555-4555-8555-555555555555"),"friend","Friend",Private,null,null);
        var result=await Gateway(session).ReadDialogAsync(User,new([Source,Target]),default);
        var source=Assert.Single(result.Sources, item=>item.Source.ObjectId==Annie);
        Assert.Equal(Private,source.Myself.Policy);
        var outgoing=Assert.Single(source.Outgoing);
        Assert.Equal(Target,outgoing.Target); Assert.Equal("friend",outgoing.RelationshipTypeCode); Assert.Equal(Private,outgoing.Policy);
        Assert.Equal(Inherited,result.NewRelationshipPolicy);
        Assert.DoesNotContain(session.Events,entry=>entry.StartsWith("write:"));
        Assert.Equal(1,session.Events.Count(entry=>entry=="commit"));
        Assert.Equal(1,session.Events.Count(entry=>entry=="authorize-dialog"));
    }
    [Fact] public async Task DialogReadOmitsUnreadableSourcesAndTargets()
    {
        var deniedSource=new Session { DenyRead=Annie, Outgoing=[new("member",Zoe,"friend")] };
        Assert.DoesNotContain((await Gateway(deniedSource).ReadDialogAsync(User,new([Source,Target]),default)).Sources, item=>item.Source.ObjectId==Annie);
        var deniedTarget=new Session { DenyRead=Zoe, Outgoing=[new("member",Zoe,"friend")] };
        var readable=Assert.Single((await Gateway(deniedTarget).ReadDialogAsync(User,new([Source,Target]),default)).Sources, item=>item.Source.ObjectId==Annie);
        Assert.Empty(readable.Outgoing);
    }
    [Fact] public void DialogTreeRowsRequireReadableEndpointAndOtherObject()
    {
        var source=new RelationshipDialogSource(Source,new("member",Annie,"Annie",false,false,false,Private),[]);
        var target=new RelationshipDialogSource(Target,new("member",Zoe,"Zoe",false,false,false,Private),[]);
        var outgoing=new RelationshipDialogTreeRow { ObjectType="member",ObjectId=Annie,OtherObjectType="member",OtherObjectId=Zoe,LabelText="friend->Zoe" };
        var incoming=new RelationshipDialogTreeRow { ObjectType="member",ObjectId=Zoe,OtherObjectType="member",OtherObjectId=Annie,IsIncoming=true,LabelText="friend<-Annie" };
        var myself=new RelationshipDialogTreeRow { ObjectType="member",ObjectId=Annie,LabelText="evolving" };
        var unlisted=new RelationshipDialogTreeRow { ObjectType="member",ObjectId=Annie,OtherObjectType="member",OtherObjectId=Guid.NewGuid(),LabelText="unlisted" };
        Assert.Equal(new[] { outgoing,incoming,myself },SqlRelationshipSession.FilterDialogTreeRows([source,target],[outgoing,incoming,myself,unlisted]));
        Assert.Same(myself,Assert.Single(SqlRelationshipSession.FilterDialogTreeRows([source],[outgoing,incoming,myself,unlisted])));
        Assert.Empty(SqlRelationshipSession.FilterDialogTreeRows([],[outgoing,incoming,myself,unlisted]));
    }
    [Fact] public void DialogOccurrencesMustBeValid()
    {
        Assert.Null(RelationshipValidation.DialogError(new([Source,Target])));
        Assert.NotNull(RelationshipValidation.DialogError(new(null)));
        Assert.NotNull(RelationshipValidation.DialogError(new([Source with { ObjectId=Guid.Empty }])));
    }
    [Fact] public async Task SourceOutgoingReadRejectsSourceDenialBeforeQueryingStatements()
    {
        var session=new Session { DenyRead=Annie,Outgoing=[new("member",Zoe,"friend")] };
        await Assert.ThrowsAsync<RelationshipException>(()=>Gateway(session).ReadOutgoingAsync(User,new(Source,[Target]),default));
        Assert.DoesNotContain("read-outgoing",session.Events);
    }
    [Fact] public void OutgoingCandidatesMustBeValidOccurrencesOfTheSameCategory()
    {
        Assert.Null(RelationshipValidation.OutgoingError(new(Source,[Target])));
        Assert.NotNull(RelationshipValidation.OutgoingError(new(Source,[Source])));
        Assert.NotNull(RelationshipValidation.OutgoingError(new(Source,[new("system",Anchor,"system",Anchor,"system:"+Anchor)])));
        Assert.NotNull(RelationshipValidation.OutgoingError(new(Source,null)));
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
