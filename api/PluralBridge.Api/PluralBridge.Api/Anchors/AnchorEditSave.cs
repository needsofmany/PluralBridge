// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Anchors;

public sealed record AnchorEditSaveRequest(
    Guid AccountId, string? AnchorType, Guid AnchorId, string? Branch,
    string? DisplayName, string? Description,
    string? VisibilityMode, int? VisibilityTypeId,
    string? PermissionMode, string? PermissionCode, bool SetColor = false, string? Color = null);

public sealed record AnchorEditSaveReceipt(Guid AnchorId, string AnchorType);

public interface IAnchorEditSaveGateway
{
    Task<AnchorEditSaveReceipt> SaveAsync(
        ClaimsPrincipal user, AnchorEditSaveRequest request, CancellationToken token);
}

internal sealed class AnchorEditSaveException(int status, string message) : Exception(message)
{
    internal int Status { get; } = status;
}

internal static class AnchorEditSaveValidation
{
    internal static string? Validate(AnchorEditSaveRequest? request)
    {
        if (request is null) return "An anchor edit request is required.";

        if (!AnchorEditReadValidation.TryGetParent(
            new AnchorEditReadRequest(request.AccountId, request.AnchorType,
                request.AnchorId, request.Branch), out _))
            return "Invalid anchor occurrence.";

        var name = request.DisplayName?.Trim();
        if (string.IsNullOrEmpty(name)) return "Name is required.";
        if (name.Length > (request.AnchorType == "group" ? 200 : 510))
            return "Name exceeds the selected anchor type limit.";

        if (!request.SetColor && request.Color is not null)
            return "Color requires an explicit color change.";
        if (request.SetColor && request.Color is { } color &&
            !System.Text.RegularExpressions.Regex.IsMatch(color, @"\A#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\z"))
            return "Color must be a hexadecimal RGB or RGBA value.";

        if (request.VisibilityMode is not ("inherit" or "unset" or "explicit")
            || (request.VisibilityMode == "explicit"
                ? request.VisibilityTypeId is not (1 or 2 or 3)
                : request.VisibilityTypeId is not null))
            return "Invalid visibility policy.";

        if (request.PermissionMode is not ("inherit" or "unset" or "explicit")
            || (request.PermissionMode == "explicit"
                ? request.PermissionCode is not ("viewer" or "editor" or "manager" or "owner")
                : request.PermissionCode is not null))
            return "Invalid permission policy.";

        return null;
    }
}

internal sealed class SqlAnchorEditSaveGateway(IConfiguration configuration)
    : IAnchorEditSaveGateway
{
    public async Task<AnchorEditSaveReceipt> SaveAsync(
        ClaimsPrincipal user, AnchorEditSaveRequest request, CancellationToken token)
    {
        var error = AnchorEditSaveValidation.Validate(request);
        if (error is not null)
            throw new AnchorEditSaveException(400, error);

        AnchorEditReadValidation.TryGetParent(
            new AnchorEditReadRequest(request.AccountId, request.AnchorType,
                request.AnchorId, request.Branch), out var parent);

        var connectionString = configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new AnchorEditSaveException(500, "Anchor editing is unavailable.");

        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(token);

        var account = await AccessContextHelper.ResolveCurrentAccountAsync(connection, user);
        if (account is null)
            throw new AnchorEditSaveException(401, "The signed-in account is unavailable.");
        if (account.AccountId != request.AccountId)
            throw new AnchorEditSaveException(403, "The signed-in account changed.");

        await using var transaction =
            (SqlTransaction)await connection.BeginTransactionAsync(token);

        await using (var accountLock = new SqlCommand("""
            SELECT a.AccountId FROM dbo.pb_accounts a WITH (UPDLOCK,HOLDLOCK)
            JOIN dbo.pb_account_statuses s ON s.AccountStatusId=a.AccountStatusId
            WHERE a.AccountId=@AccountId AND s.IsActive=1;
            """, connection, transaction))
        {
            accountLock.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value =
                account.AccountId;
            if (await accountLock.ExecuteScalarAsync(token) is not Guid)
                throw new AnchorEditSaveException(401, "The signed-in account is unavailable.");
        }

        await AnchorWriteAuthorization.RequireCanonicalAsync(
            connection, transaction, account.AccountId,
            request.AnchorType!, request.AnchorId, request.Branch, token);

        var policyError = await PolicyDefinitionCatalog.ForTransaction(connection, transaction, account.AccountId)
            .ValidateAsync(request.VisibilityMode, request.VisibilityTypeId, request.PermissionMode, request.PermissionCode, token);
        if (policyError is not null) throw new AnchorEditSaveException(400, policyError);

        await using var command = new SqlCommand(
            "dbo.pb_save_anchor_edit", connection, transaction)
        {
            CommandType = CommandType.StoredProcedure
        };

        command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = account.AccountId;
        command.Parameters.Add("@AnchorId", SqlDbType.UniqueIdentifier).Value = request.AnchorId;
        command.Parameters.Add("@ParentId", SqlDbType.UniqueIdentifier).Value = parent.ObjectId;
        AddText(command, "@AnchorType", request.AnchorType);
        AddText(command, "@ParentType", parent.ObjectType);
        AddText(command, "@DisplayName", request.DisplayName!.Trim());
        AddText(command, "@Description", request.Description?.Trim());
        command.Parameters.Add("@SetColor", SqlDbType.Bit).Value = request.SetColor;
        AddText(command, "@Color", request.Color);
        AddText(command, "@VisibilityMode", request.VisibilityMode);
        command.Parameters.Add("@VisibilityTypeId", SqlDbType.Int).Value =
            (object?)request.VisibilityTypeId ?? DBNull.Value;
        AddText(command, "@PermissionMode", request.PermissionMode);
        AddText(command, "@PermissionCode", request.PermissionCode);

        await command.ExecuteNonQueryAsync(token);

        try
        {
            await transaction.CommitAsync(token);
        }
        catch (Exception) when (!token.IsCancellationRequested)
        {
            throw new AnchorEditSaveException(
                409, "The save outcome could not be confirmed. Reload before retrying.");
        }

        return new AnchorEditSaveReceipt(request.AnchorId, request.AnchorType!);
    }

    private static void AddText(SqlCommand command, string name, string? value) =>
        command.Parameters.Add(name, SqlDbType.NVarChar, -1).Value =
            (object?)value ?? DBNull.Value;
}
