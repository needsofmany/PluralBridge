// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Workspace;

namespace PluralBridge.Api.Controllers;

public sealed record MemberDeletionRequest(
    Guid AccountId, string? AnchorObjectType, Guid AnchorObjectId, string? Branch);

[ApiController]
[Authorize]
[Route("api/me/anchor-members")]
public sealed class MemberDeletionController(
    IConfiguration configuration, WorkspaceContextStore contexts) : ControllerBase
{
    internal static bool IsValid(Guid memberId, MemberDeletionRequest? request) =>
        memberId != Guid.Empty && request is not null && request.AccountId != Guid.Empty
        && request.AnchorObjectId != Guid.Empty
        && request.AnchorObjectType is ("system" or "group" or "place")
        && AnchorWriteAuthorization.TryReadBranch(request.Branch,
            request.AnchorObjectType, request.AnchorObjectId, out _);

    [HttpDelete("{memberId:guid}")]
    public async Task<IActionResult> DeleteMember(
        Guid memberId, [FromBody] MemberDeletionRequest? request, CancellationToken token)
    {
        if (!IsValid(memberId, request))
            return BadRequest(new { error = "A valid member and anchor occurrence are required." });

        var connectionString = configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString))
            return StatusCode(500, new { error = "Member deletion is unavailable." });

        try
        {
            await using var connection = new SqlConnection(connectionString);
            await connection.OpenAsync(token);
            var account = await AccessContextHelper.ResolveCurrentAccountAsync(connection, User);
            if (account is null)
                return Unauthorized(new { error = "The signed-in account is unavailable." });
            if (account.AccountId != request!.AccountId)
                return StatusCode(403, new { error = "The signed-in account changed." });

            await AnchorMemberProfileSave.CreateGraphTablesAsync(connection, token);
            await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(token);

            await using (var accountLock = new SqlCommand("""
                SELECT a.AccountId FROM dbo.pb_accounts a WITH (UPDLOCK,HOLDLOCK)
                JOIN dbo.pb_account_statuses s ON s.AccountStatusId=a.AccountStatusId
                WHERE a.AccountId=@AccountId AND s.IsActive=1;
                """, connection, transaction))
            {
                accountLock.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = account.AccountId;
                if (await accountLock.ExecuteScalarAsync(token) is not Guid)
                    return Unauthorized(new { error = "The signed-in account is unavailable." });
            }

            await AnchorMemberProfileSave.RequireMemberWriteAsync(connection, transaction,
                account.AccountId, memberId, request.AnchorObjectType!, request.AnchorObjectId,
                request.Branch, token);

            await using var command = new SqlCommand("dbo.pb_delete_member", connection, transaction)
            {
                CommandType = CommandType.StoredProcedure
            };
            command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = account.AccountId;
            command.Parameters.Add("@MemberId", SqlDbType.UniqueIdentifier).Value = memberId;
            await command.ExecuteNonQueryAsync(token);

            try
            {
                await transaction.CommitAsync(token);
            }
            catch (Exception) when (!token.IsCancellationRequested)
            {
                return Conflict(new { error = "The deletion outcome could not be confirmed. Reload before retrying." });
            }

            contexts.ReleaseRetainedAvatar(account.AccountId, memberId);
            return NoContent();
        }
        catch (SqlException exception) when (!token.IsCancellationRequested)
        {
            var (status, message) = MapFailure(exception.Number);
            return StatusCode(status, new { error = message });
        }
    }

    internal static (int Status, string Message) MapFailure(int number) => number switch
    {
        51015 or 51404 => (404, "The member was not found."),
        51011 or 51012 or 51013 or 51014 or 51016 or 51021 or 51403 =>
            (403, "The member cannot be deleted from this account and anchor."),
        51401 => (401, "The signed-in account is unavailable."),
        50000 => (400, "Account and member are required."),
        _ => (500, "The member could not be deleted.")
    };
}
