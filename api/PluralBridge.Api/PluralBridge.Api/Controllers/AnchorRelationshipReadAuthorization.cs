// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Controllers;

internal static partial class AnchorWriteAuthorization
{
    /// <summary>Read access follows the existing account map's structural branch; it does not require an Owner role.</summary>
    internal static bool IsReadableBranch(string type, Guid id, IReadOnlyList<AnchorWriteFact> facts)
    {
        if (id == Guid.Empty || facts.Count is < 1 or > 32 || facts[0].ObjectType != type || facts[0].ObjectId != id) return false;
        var seen = new HashSet<(string,Guid)>();
        for (var i = 0; i < facts.Count; i++)
        {
            var fact = facts[i];
            if (fact.ObjectId == Guid.Empty || fact.ObjectType is not ("system" or "group" or "place") || !seen.Add((fact.ObjectType,fact.ObjectId))
                || (i < facts.Count-1 && !fact.LinkedToNext) || (i == facts.Count-1 && !fact.AccountChild)) return false;
        }
        return true;
    }
    internal static async Task RequireReadAsync(SqlConnection connection, SqlTransaction transaction, Guid accountId,
        string type, Guid id, string? branch, CancellationToken token)
    {
        if (!TryReadBranch(branch, type, id, out var nodes))
        {
            await ThrowAsync(connection, transaction, AnchorWriteDecision.InvalidBranch, token);
            return;
        }
        var facts = await ReadFactsAsync(connection, transaction, accountId, nodes, token);
        var valid = facts.Count == nodes.Count && IsReadableBranch(type, id, facts);
        for (var i = 0; valid && i < nodes.Count; i++)
            valid = facts[i].ObjectType == nodes[i].ObjectType && facts[i].ObjectId == nodes[i].ObjectId;
        if (!valid) await ThrowAsync(connection, transaction, AnchorWriteDecision.InvalidBranch, token);
    }
}
