// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Controllers;

internal static partial class AnchorMemberProfileSave
{
    /// <summary>Read-only Member occurrence check. Caller supplies empty graph temp tables and the transaction.</summary>
    internal static async Task RequireMemberReadAsync(SqlConnection connection, SqlTransaction transaction, Guid accountId,
        Guid memberId, string anchorType, Guid anchorId, string? branch, CancellationToken token)
    {
        await AnchorWriteAuthorization.RequireReadAsync(connection, transaction, accountId, anchorType, anchorId, branch, token);
        const string sql = """
            SET NOCOUNT ON;
            SET XACT_ABORT ON;
            DECLARE @Exists int, @LockedGroupRows int, @LockedPlaceRows int;
            SELECT @Exists=COUNT(*) FROM dbo.pb_members WITH (UPDLOCK,HOLDLOCK) WHERE MemberId=@MemberId;
            IF @Exists<>1 THROW 51015,'The member was not found.',1;
            SELECT @LockedGroupRows=COUNT(*) FROM dbo.pb_account_object_placements WITH (UPDLOCK,HOLDLOCK)
            WHERE AccountId=@AccountId AND ParentObjectType=N'group' AND ChildObjectType=N'member'
              AND TRY_CONVERT(uniqueidentifier,ChildObjectId)=@MemberId;
            SELECT @LockedPlaceRows=COUNT(*) FROM dbo.pb_account_object_placements WITH (UPDLOCK,HOLDLOCK)
            WHERE AccountId=@AccountId AND ParentObjectType=N'place' AND ChildObjectType=N'member'
              AND TRY_CONVERT(uniqueidentifier,ChildObjectId)=@MemberId;
            """ + SeedRowsDeclarationSql + SeedResultCaptureSql + """
            EXEC dbo.pb_show_tree_step5_topology_walker @AccountId=@AccountId;
            """ + ExpansionRowsDeclarationSql + ExpansionResultCaptureSql + """
            IF NOT EXISTS
            (
                SELECT 1 FROM #GraphEdges
                WHERE ParentObjectType COLLATE Latin1_General_100_BIN2=@AnchorObjectType COLLATE Latin1_General_100_BIN2
                  AND ParentObjectId=@AnchorObjectId AND ChildObjectType=N'member' AND ChildObjectId=@MemberId
            ) THROW 51016,'The member is not a structural child of the selected anchor.',1;
            """;
        await using var command = new SqlCommand(sql,connection,transaction);
        command.Parameters.Add("@AccountId",SqlDbType.UniqueIdentifier).Value=accountId;
        command.Parameters.Add("@MemberId",SqlDbType.UniqueIdentifier).Value=memberId;
        command.Parameters.Add("@AnchorObjectType",SqlDbType.NVarChar,64).Value=anchorType;
        command.Parameters.Add("@AnchorObjectId",SqlDbType.UniqueIdentifier).Value=anchorId;
            await command.ExecuteNonQueryAsync(token);
    }
}
