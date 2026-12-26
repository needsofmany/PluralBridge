// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Controllers;

public sealed record MemberArchiveRequest(
    Guid AccountId, string? AnchorObjectType, Guid AnchorObjectId, string? Branch, bool? IsArchived);

[ApiController]
[Authorize]
[Route("api/me/anchor-members")]
public sealed class MemberArchiveController(IConfiguration configuration) : ControllerBase
{
    internal static bool IsValid(Guid memberId, MemberArchiveRequest? request) =>
        memberId != Guid.Empty && request is not null && request.AccountId != Guid.Empty
        && request.AnchorObjectId != Guid.Empty && request.IsArchived.HasValue
        && request.AnchorObjectType is ("system" or "group" or "place")
        && AnchorWriteAuthorization.TryReadBranch(request.Branch,
            request.AnchorObjectType, request.AnchorObjectId, out _);

    [HttpPut("{memberId:guid}/archive")]
    public async Task<IActionResult> SetMemberArchive(
        Guid memberId, [FromBody] MemberArchiveRequest? request, CancellationToken token)
    {
        if (!IsValid(memberId, request))
            return BadRequest(new { error = "A valid member, anchor occurrence, and archive state are required." });

        var connectionString = configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString))
            return StatusCode(500, new { error = "Member archive is unavailable." });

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

            await using var command = new SqlCommand("dbo.pb_set_member_archive", connection, transaction)
            {
                CommandType = CommandType.StoredProcedure
            };
            command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = account.AccountId;
            command.Parameters.Add("@MemberId", SqlDbType.UniqueIdentifier).Value = memberId;
            command.Parameters.Add("@IsArchived", SqlDbType.Bit).Value = request.IsArchived!.Value;
            var stored = await command.ExecuteScalarAsync(token);
            if (stored is not bool archived || archived != request.IsArchived.Value)
                return StatusCode(500, new { error = "The archive state could not be verified." });

            try
            {
                await transaction.CommitAsync(token);
            }
            catch (Exception) when (!token.IsCancellationRequested)
            {
                return Conflict(new { error = "The archive outcome could not be confirmed. Reload before retrying." });
            }
            return Ok(new { memberId, isArchived = archived });
        }
        catch (SqlException exception) when (!token.IsCancellationRequested)
        {
            var status = exception.Number switch
            {
                51015 => 404,
                51011 or 51012 or 51013 or 51014 or 51016 or 51021 or 51403 => 403,
                50000 => 400,
                _ => 500
            };
            return StatusCode(status, new { error = status == 403
                ? "Archive or restore requires permission on the selected anchor."
                : "The member archive state could not be changed." });
        }
    }
}
