// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Controllers;

/// <summary>Validates the existing storage contract against the new global catalog.
/// This catalog does not grant access, change roles, or resolve inherited policies.</summary>
internal sealed class PolicyDefinitionCatalog(
    Func<byte, CancellationToken, Task<IReadOnlyList<ScopedCustomField>>> read)
{
    private readonly Dictionary<byte, IReadOnlyList<ScopedCustomField>> loaded = new();

    internal static PolicyDefinitionCatalog ForTransaction(
        SqlConnection connection, SqlTransaction transaction, Guid accountId) =>
        new(async (type, token) =>
        {
            await using var command = ScopedCustomFieldReader.CreateCommand(
                connection, accountId, type, null, null);
            command.Transaction = transaction;
            await using var reader = await command.ExecuteReaderAsync(token);
            return await ScopedCustomFieldReader.ReadRowsAsync(reader, token);
        });

    // These are the only policy semantics currently supported by the storage and authorization layers.
    // Null is an omitted update, not an unset value. The explicit marker is a mode, not a selectable role.
    internal static string? VisibilityName(string? mode, int? id) => (mode, id) switch
    {
        ("unset", null) => "Not set",
        ("inherit", null) => "Inherit",
        ("explicit", 1) => "Only you",
        ("explicit", 2) => "Trusted friends",
        ("explicit", 3) => "All friends",
        _ => null
    };

    internal static string? PermissionName(string? mode, string? code) => (mode, code) switch
    {
        ("unset", null) => "Not set",
        ("inherit", null) => "Inherit",
        ("explicit", "viewer") => "Viewer",
        ("explicit", "editor") => "Editor",
        ("explicit", "manager") => "Manager",
        ("explicit", "owner") => "Owner",
        _ => null
    };

    private async Task<bool> ContainsAsync(byte type, string name, bool explicitMode, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        if (!loaded.TryGetValue(type, out var rows))
        {
            rows = await read(type, token);
            loaded.Add(type, rows);
        }

        bool ExactlyOne(string wanted) => rows.Count(row =>
            row.CustomFieldTypeCode == type &&
            row.AccountId is null && row.ObjectId is null && row.ObjectType is null &&
            string.Equals(row.FieldName.Trim(), wanted, StringComparison.OrdinalIgnoreCase)) == 1;

        return ExactlyOne(name) && (!explicitMode || ExactlyOne("Explicit"));
    }

    internal async Task<string?> ValidateAsync(string? visibilityMode, int? visibilityTypeId,
        string? permissionMode, string? permissionCode, CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        var visibility = VisibilityName(visibilityMode, visibilityTypeId);
        var permission = PermissionName(permissionMode, permissionCode);
        if (visibility is null && (visibilityMode is not null || visibilityTypeId is not null))
            return "Invalid visibility policy.";
        if (permission is null && (permissionMode is not null || permissionCode is not null))
            return "Invalid permission policy.";
        if (visibility is not null && !await ContainsAsync(3, visibility, visibilityMode == "explicit", token))
            return "The selected visibility definition is unavailable.";
        if (permission is not null && !await ContainsAsync(4, permission, permissionMode == "explicit", token))
            return "The selected permission definition is unavailable.";
        return null;
    }
}

internal sealed class PolicyDefinitionException(string message) : Exception(message) { }
