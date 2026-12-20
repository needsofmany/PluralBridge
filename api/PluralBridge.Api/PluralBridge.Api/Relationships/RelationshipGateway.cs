// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Diagnostics;
using System.Security.Claims;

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
    Task<RelationshipOtherSelection> SaveOtherAsync(RelationshipOtherSaveRequest request, CancellationToken token);
    Task CommitAsync(CancellationToken token);
    Task RollbackAsync(CancellationToken token);
}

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
    public Task<RelationshipOtherSelection> SaveOtherAsync(ClaimsPrincipal user, RelationshipOtherSaveRequest request, CancellationToken token)
        => ExecuteAsync(user, async session =>
        {
            await session.RequireAsync(request.Source!, true, token);
            await session.RequireAsync(request.Target!, false, token);
            return await session.SaveOtherAsync(request, token);
        }, token);
}
