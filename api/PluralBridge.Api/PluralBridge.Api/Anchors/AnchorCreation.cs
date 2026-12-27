// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Anchors;

public sealed record AnchorCreationRequest(
    string? AnchorType, string? DestinationType, Guid DestinationId, string? Branch,
    string? DisplayName, string? Description, string? VisibilityMode, int? VisibilityTypeId,
    string? PermissionMode, string? PermissionCode, string? Color = null);

public sealed record AnchorCreationReceipt(Guid AnchorId, string AnchorType, string DestinationType, Guid DestinationId);

public interface IAnchorCreationGateway
{
    Task<AnchorCreationReceipt> CreateAsync(ClaimsPrincipal user, AnchorCreationRequest request, CancellationToken token);
}

internal sealed class AnchorCreationException(int status, string message) : Exception(message)
{
    internal int Status { get; } = status;
}

internal static class AnchorCreationValidation
{
    internal static string? Validate(AnchorCreationRequest? request)
    {
        if (request is null) return "An anchor creation request is required.";
        if (request.AnchorType is not ("system" or "group" or "place")) return "Invalid anchor type.";
        if (request.DestinationType is not ("account" or "system" or "group" or "place") || request.DestinationId == Guid.Empty)
            return "Invalid destination.";
        var name = request.DisplayName?.Trim();
        if (string.IsNullOrEmpty(name)) return "Name is required.";
        if (name.Length > (request.AnchorType == "group" ? 200 : 510)) return "Name exceeds the selected anchor type limit.";
        if (request.Color is { } color &&
            !System.Text.RegularExpressions.Regex.IsMatch(color, @"\A#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\z"))
            return "Color must be a hexadecimal RGB or RGBA value.";
        if (request.DestinationType == "account")
        {
            if (!string.IsNullOrWhiteSpace(request.Branch)) return "An account destination does not have an anchor branch.";
        }
        else if (!AnchorWriteAuthorization.TryReadBranch(request.Branch, request.DestinationType!, request.DestinationId, out _))
            return "The selected branch is not valid.";
        if (request.VisibilityMode is not ("inherit" or "unset" or "explicit")
            || (request.VisibilityMode == "explicit" ? request.VisibilityTypeId is not (1 or 2 or 3) : request.VisibilityTypeId is not null))
            return "Invalid visibility policy.";
        if (request.PermissionMode is not ("inherit" or "unset" or "explicit")
            || (request.PermissionMode == "explicit" ? request.PermissionCode is not ("viewer" or "editor" or "manager" or "owner") : request.PermissionCode is not null))
            return "Invalid permission policy.";
        return null;
    }

    internal static bool MatchesAccount(AnchorCreationRequest request, Guid accountId) =>
        request.DestinationType != "account" || request.DestinationId == accountId;
}

/// <summary>Creates an anchor using the authenticated account and account-scoped topology.</summary>
internal sealed class SqlAnchorCreationGateway(IConfiguration configuration, ILogger<SqlAnchorCreationGateway> logger) : IAnchorCreationGateway
{
    public async Task<AnchorCreationReceipt> CreateAsync(ClaimsPrincipal user, AnchorCreationRequest request, CancellationToken token)
    {
        var error = AnchorCreationValidation.Validate(request);
        if (error is not null) throw new AnchorCreationException(400, error);
        var connectionString = configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString)) throw new AnchorCreationException(500, "Anchor creation is unavailable.");
        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(token);
        var account = await AccessContextHelper.ResolveCurrentAccountAsync(connection, user);
        if (account is null) throw new AnchorCreationException(401, "The signed-in account could not be resolved.");
        if (!AnchorCreationValidation.MatchesAccount(request, account.AccountId))
            throw new AnchorCreationException(403, "The destination is not the signed-in account.");

        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(token);
        var commitStarted = false;
        try
        {
            // Lock the account first; authorization and the storage operation use the same transaction.
            await using (var accountLock = new SqlCommand("""
                SELECT a.AccountId FROM dbo.pb_accounts a WITH (UPDLOCK,HOLDLOCK)
                JOIN dbo.pb_account_statuses s ON s.AccountStatusId=a.AccountStatusId
                WHERE a.AccountId=@AccountId AND s.IsActive=1;
                """, connection, transaction))
            {
                accountLock.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value=account.AccountId;
                if (await accountLock.ExecuteScalarAsync(token) is not Guid)
                    throw new AnchorCreationException(401, "The signed-in account is unavailable.");
            }
            if (request.DestinationType != "account")
                await AnchorWriteAuthorization.RequireCanonicalAsync(connection, transaction, account.AccountId,
                    request.DestinationType!, request.DestinationId, request.Branch, token);

            var policyError = await PolicyDefinitionCatalog.ForTransaction(connection, transaction, account.AccountId)
                .ValidateAsync(request.VisibilityMode, request.VisibilityTypeId, request.PermissionMode, request.PermissionCode, token);
            if (policyError is not null) throw new AnchorCreationException(400, policyError);

            await using var command = new SqlCommand("dbo.pb_create_anchor_with_destination", connection, transaction)
                { CommandType = CommandType.StoredProcedure };
            command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = account.AccountId;
            AddText(command,"@AnchorType",request.AnchorType);
            AddText(command,"@DestinationType",request.DestinationType);
            command.Parameters.Add("@DestinationId",SqlDbType.UniqueIdentifier).Value=request.DestinationId;
            AddText(command,"@DisplayName",request.DisplayName!.Trim());
            AddText(command,"@Description",request.Description?.Trim());
            AddText(command,"@Color",request.Color);
            AddText(command,"@VisibilityMode",request.VisibilityMode);
            command.Parameters.Add("@VisibilityTypeId",SqlDbType.Int).Value=(object?)request.VisibilityTypeId ?? DBNull.Value;
            AddText(command,"@PermissionMode",request.PermissionMode);
            AddText(command,"@PermissionCode",request.PermissionCode);
            var output=command.Parameters.Add("@AnchorId",SqlDbType.UniqueIdentifier);
            output.Direction=ParameterDirection.Output;
            await command.ExecuteNonQueryAsync(token);
            if (output.Value is not Guid id || id==Guid.Empty) throw new InvalidOperationException("Anchor creation returned no identifier.");
            var receipt=new AnchorCreationReceipt(id,request.AnchorType!,request.DestinationType!,request.DestinationId);
            commitStarted=true;
            await transaction.CommitAsync(token);
            logger.LogInformation("Anchor creation committed. AccountId={AccountId} AnchorType={AnchorType} AnchorId={AnchorId} DestinationType={DestinationType} DestinationId={DestinationId}",
                account.AccountId,receipt.AnchorType,receipt.AnchorId,receipt.DestinationType,receipt.DestinationId);
            return receipt;
        }
        catch (Exception failure)
        {
            try { await transaction.RollbackAsync(CancellationToken.None); }
            catch (Exception rollbackError)
            {
                logger.LogWarning("Anchor transaction rollback could not be confirmed ({FailureType}).",rollbackError.GetType().Name);
                // A failed commit acknowledgment leaves the operation's outcome uncertain.
                if (commitStarted && !token.IsCancellationRequested)
                    throw new AnchorCreationException(409,"The save outcome could not be confirmed. Reload the map before retrying.");
            }
            if (commitStarted && !token.IsCancellationRequested)
                throw new AnchorCreationException(409,"The save outcome could not be confirmed. Reload the map before retrying.");
            logger.LogWarning("Anchor creation transaction failed ({FailureType}).",failure.GetType().Name);
            throw;
        }
    }

    private static void AddText(SqlCommand command,string name,string? value) =>
        command.Parameters.Add(name,SqlDbType.NVarChar,-1).Value=(object?)value ?? DBNull.Value;
}
