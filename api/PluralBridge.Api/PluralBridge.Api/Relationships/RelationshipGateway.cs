// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Diagnostics;
using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Logging;

namespace PluralBridge.Api.Relationships;

internal interface IRelationshipSessionFactory
{
    Task<IRelationshipSession> OpenAsync(ClaimsPrincipal user, CancellationToken token);
    Task<IRelationshipSession> OpenDialogAsync(ClaimsPrincipal user, CancellationToken token);
}
internal interface IRelationshipSession : IAsyncDisposable
{
    Task RequireAsync(RelationshipEndpoint endpoint, bool write, CancellationToken token);
    Task<RelationshipMyselfSelection> ReadMyselfAsync(RelationshipEndpoint source, CancellationToken token);
    Task<RelationshipMyselfSelection> SaveMyselfAsync(RelationshipMyselfSaveRequest request, CancellationToken token);
    Task<RelationshipOtherSelection> ReadOtherAsync(RelationshipOtherReadRequest request, CancellationToken token);
    Task<IReadOnlyList<StoredOutgoingRelationship>> ReadOutgoingAsync(RelationshipEndpoint source, CancellationToken token);
    Task<RelationshipPolicy> ReadDefaultPolicyAsync(CancellationToken token);
    Task<RelationshipDialogSelection> ReadDialogSelectionAsync(IReadOnlyList<RelationshipEndpoint> occurrences, CancellationToken token);
    Task<RelationshipOtherSelection> SaveOtherAsync(RelationshipOtherSaveRequest request, CancellationToken token);
    Task CommitAsync(CancellationToken token);
    Task RollbackAsync(CancellationToken token);
}
internal sealed record StoredOutgoingRelationship(string TargetObjectType, Guid TargetObjectId, string RelationshipTypeCode);

/// <summary>Owns authorization order and transaction completion for all relationship operations.</summary>
internal sealed class RelationshipGateway(IRelationshipSessionFactory factory, ILogger<RelationshipGateway> logger) : IRelationshipGateway
{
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
        using var diagnostics = DialogReadDiagnostics.Begin();
        var total = Stopwatch.StartNew();
        var outcome = "completed";
        try
        {
            return await ExecuteDialogAsync(user, session => session.ReadDialogSelectionAsync(request.Occurrences!, token), token);
        }
        catch
        {
            outcome = "failed";
            throw;
        }
        finally
        {
            total.Stop();
            try { diagnostics.Write(logger, total.Elapsed, outcome); }
            catch (Exception logFailure)
            {
                logger.LogError("Dialog read timing log failed ({FailureType}); TraceId={TraceId}.",
                    logFailure.GetType().Name, Activity.Current?.TraceId.ToString());
            }
        }
    }

    private Task<T> ExecuteDialogAsync<T>(ClaimsPrincipal user, Func<IRelationshipSession, Task<T>> operation, CancellationToken token)
        => ExecuteOpenedAsync(user, factory.OpenDialogAsync, operation, token);
    private Task<T> ExecuteAsync<T>(ClaimsPrincipal user, Func<IRelationshipSession, Task<T>> operation, CancellationToken token)
        => ExecuteOpenedAsync(user, factory.OpenAsync, operation, token);
    private async Task<T> ExecuteOpenedAsync<T>(ClaimsPrincipal user, Func<ClaimsPrincipal, CancellationToken, Task<IRelationshipSession>> open, Func<IRelationshipSession, Task<T>> operation, CancellationToken token)
    {
        var session = await open(user, token);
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
    public Task<RelationshipDialogSaveResult> SaveDialogAsync(ClaimsPrincipal user, RelationshipDialogSaveRequest request, CancellationToken token)
    {
        if (RelationshipValidation.DialogSaveError(request) is { } error)
            throw new RelationshipException(400, error);
        return ExecuteAsync(user, async session =>
        {
            // Validate every selected occurrence before any write. The existing
            // session owns one transaction for authorization and all mutations.
            foreach (var change in request.Myself!)
                await session.RequireAsync(change!.Source!, true, token);
            foreach (var change in request.Other!)
            {
                await session.RequireAsync(change!.Source!, true, token);
                await session.RequireAsync(change.Target!, false, token);
            }
            foreach (var change in request.Myself!)
                await session.SaveMyselfAsync(change!, token);
            foreach (var change in request.Other!)
                await session.SaveOtherAsync(change!, token);
            return new RelationshipDialogSaveResult(request.Myself!.Count, request.Other!.Count);
        }, token);
    }
    public Task<RelationshipOtherSelection> SaveOtherAsync(ClaimsPrincipal user, RelationshipOtherSaveRequest request, CancellationToken token)
        => ExecuteAsync(user, async session =>
        {
            await session.RequireAsync(request.Source!, true, token);
            await session.RequireAsync(request.Target!, false, token);
            return await session.SaveOtherAsync(request, token);
        }, token);
}
