// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Diagnostics;
using System.Security.Claims;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Relationships;

internal interface IRelationshipSessionFactory
{
    Task<IRelationshipSession> OpenAsync(ClaimsPrincipal user, CancellationToken token);
}
internal interface IRelationshipSession : IAsyncDisposable
{
    Task RequireAsync(RelationshipEndpoint endpoint, bool write, CancellationToken token);
    Task<RelationshipMyselfSelection> ReadMyselfAsync(RelationshipEndpoint source, CancellationToken token);
    Task<RelationshipMyselfSelection> SaveMyselfAsync(RelationshipMyselfSaveRequest request, CancellationToken token);
    Task<RelationshipOtherSelection> ReadOtherAsync(RelationshipOtherReadRequest request, CancellationToken token);
    Task<IReadOnlyList<StoredOutgoingRelationship>> ReadOutgoingAsync(RelationshipEndpoint source, CancellationToken token);
    Task<RelationshipPolicy> ReadDefaultPolicyAsync(CancellationToken token);
    Task<RelationshipOtherSelection> SaveOtherAsync(RelationshipOtherSaveRequest request, CancellationToken token);
    Task CommitAsync(CancellationToken token);
    Task RollbackAsync(CancellationToken token);
}
internal sealed record StoredOutgoingRelationship(string TargetObjectType, Guid TargetObjectId, string RelationshipTypeCode);

/// <summary>Owns authorization order and transaction completion for all relationship operations.</summary>
internal sealed class RelationshipGateway(IRelationshipSessionFactory factory, ILogger<RelationshipGateway> logger) : IRelationshipGateway
{
    private async Task<T> ExecuteAsync<T>(ClaimsPrincipal user, Func<IRelationshipSession,Task<T>> operation, CancellationToken token)
    {
        var session = await factory.OpenAsync(user, token);
        try
        {
            var result = await operation(session);
            await session.CommitAsync(token);
            return result;
        }
        catch
        {
            try { await session.RollbackAsync(CancellationToken.None); }
            catch (Exception cleanup) { LogCleanup("rollback", cleanup); }
            throw;
        }
        finally
        {
            try { await session.DisposeAsync(); }
            catch (Exception cleanup) { LogCleanup("dispose", cleanup); }
        }
    }
    private void LogCleanup(string stage, Exception exception)
        => logger.LogError("Relationship {CleanupStage} failed ({FailureType}); TraceId={TraceId}.", stage,
            exception.GetType().Name, Activity.Current?.TraceId.ToString());

    public Task<RelationshipMyselfSelection> ReadMyselfAsync(ClaimsPrincipal user, RelationshipEndpoint source, CancellationToken token)
        => ExecuteAsync(user, async session =>
        {
            await session.RequireAsync(source, false, token);
            return await session.ReadMyselfAsync(source, token);
        }, token);
    public Task<RelationshipMyselfSelection> SaveMyselfAsync(ClaimsPrincipal user, RelationshipMyselfSaveRequest request, CancellationToken token)
        => ExecuteAsync(user, async session =>
        {
            await session.RequireAsync(request.Source!, true, token);
            return await session.SaveMyselfAsync(request, token);
        }, token);
    public Task<RelationshipOtherSelection> ReadOtherAsync(ClaimsPrincipal user, RelationshipOtherReadRequest request, CancellationToken token)
        => ExecuteAsync(user, async session =>
        {
            await session.RequireAsync(request.Source!, false, token);
            await session.RequireAsync(request.Target!, false, token);
            return await session.ReadOtherAsync(request, token);
        }, token);
    public async Task<IReadOnlyList<RelationshipOutgoingSelection>> ReadOutgoingAsync(ClaimsPrincipal user, RelationshipOutgoingReadRequest request, CancellationToken token)
    {
        var stored=await ExecuteAsync(user, async session =>
        {
            await session.RequireAsync(request.Source!, false, token);
            return await session.ReadOutgoingAsync(request.Source!,token);
        },token);
        var result=new List<RelationshipOutgoingSelection>();
        foreach (var relationship in stored)
        {
            foreach (var candidate in request.Candidates!)
            {
                if (candidate.ObjectType!=relationship.TargetObjectType || candidate.ObjectId!=relationship.TargetObjectId) continue;
                try
                {
                    // A denied occurrence gets its own rolled-back read transaction;
                    // another placement can still prove access to the same target.
                    await ExecuteAsync(user,async session=>
                    {
                        await session.RequireAsync(candidate,false,token);
                        return true;
                    },token);
                    result.Add(new(candidate,relationship.RelationshipTypeCode));
                    break;
                }
                catch (RelationshipException error) when (error.Status is 403 or 404) { }
                catch (SqlException error) when (error.Number is >= 51011 and <= 51016 or 51021 or 51101) { }
            }
        }
        return result;
    }
    public async Task<RelationshipDialogSelection> ReadDialogAsync(ClaimsPrincipal user, RelationshipDialogReadRequest request, CancellationToken token)
    {
        var defaults=await ExecuteAsync(user, session=>session.ReadDefaultPolicyAsync(token), token);
        var sources=new List<RelationshipDialogSource>();
        foreach (var source in request.Occurrences!)
        {
            RelationshipMyselfSelection myself;
            IReadOnlyList<StoredOutgoingRelationship> stored;
            try
            {
                (myself, stored)=await ExecuteAsync(user, async session =>
                {
                    await session.RequireAsync(source, false, token);
                    return (await session.ReadMyselfAsync(source, token), await session.ReadOutgoingAsync(source, token));
                }, token);
            }
            catch (RelationshipException error) when (error.Status is 403 or 404) { continue; }
            catch (SqlException error) when (error.Number is >= 51011 and <= 51016 or 51021 or 51101) { continue; }
            var outgoing=new List<RelationshipDialogOutgoing>();
            foreach (var relationship in stored)
            {
                foreach (var candidate in request.Occurrences)
                {
                    if (candidate.ObjectType!=relationship.TargetObjectType || candidate.ObjectId!=relationship.TargetObjectId) continue;
                    if (PairErrorSafe(source, candidate) is not null) continue;
                    try
                    {
                        var pair=await ExecuteAsync(user, async session =>
                        {
                            await session.RequireAsync(candidate, false, token);
                            return await session.ReadOtherAsync(new(source, candidate), token);
                        }, token);
                        if (pair.AnchorRelationshipId is null || pair.Policy is null) break;
                        outgoing.Add(new(candidate, pair.RelationshipTypeCode, pair.AnchorRelationshipId.Value, pair.Policy));
                        break;
                    }
                    catch (RelationshipException error) when (error.Status is 403 or 404) { }
                    catch (SqlException error) when (error.Number is >= 51011 and <= 51016 or 51021 or 51101) { }
                }
            }
            sources.Add(new(source, myself, outgoing));
        }
        return new(sources, defaults);
    }
    private static string? PairErrorSafe(RelationshipEndpoint source, RelationshipEndpoint target)
        => RelationshipValidation.PairError(source, target);
    public Task<RelationshipOtherSelection> SaveOtherAsync(ClaimsPrincipal user, RelationshipOtherSaveRequest request, CancellationToken token)
        => ExecuteAsync(user, async session =>
        {
            await session.RequireAsync(request.Source!, true, token);
            await session.RequireAsync(request.Target!, false, token);
            return await session.SaveOtherAsync(request, token);
        }, token);
}
