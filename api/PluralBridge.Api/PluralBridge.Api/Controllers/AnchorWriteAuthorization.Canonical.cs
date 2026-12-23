// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Controllers;

internal static partial class AnchorWriteAuthorization
{
    // The same branch parser and Owner/inheritance decision as existing writes,
    // using only account-scoped containment for newly introduced write paths.
    internal static async Task RequireCanonicalAsync(SqlConnection connection, SqlTransaction transaction,
        Guid accountId, string selectedType, Guid selectedId, string? branch, CancellationToken token)
    {
        if (!TryReadBranch(branch,selectedType,selectedId,out var nodes))
        {
            await ThrowAsync(connection,transaction,AnchorWriteDecision.InvalidBranch,token);
            return;
        }

        const string sql="""
            SELECT node.ObjectType,node.ObjectId,setting.PermissionMode,
                CONVERT(bit,CASE WHEN EXISTS (
                    SELECT 1 FROM dbo.pb_object_memberships om WITH (UPDLOCK,HOLDLOCK)
                    JOIN dbo.pb_system_membership_statuses ms ON ms.MembershipStatusId=om.MembershipStatusId
                    JOIN dbo.pb_object_membership_roles mr WITH (UPDLOCK,HOLDLOCK) ON mr.ObjectMembershipId=om.ObjectMembershipId
                    JOIN dbo.pb_roles r ON r.RoleId=mr.RoleId
                    WHERE om.AccountId=@AccountId AND om.ObjectType COLLATE Latin1_General_100_BIN2=node.ObjectType COLLATE Latin1_General_100_BIN2
                    AND TRY_CONVERT(uniqueidentifier,om.ObjectId)=node.ObjectId AND ms.StatusName=N'Active' AND ms.IsActive=1 AND r.RoleName=N'Owner' AND r.IsActive=1
                ) THEN 1 ELSE 0 END) HasActiveOwner,
                CONVERT(bit,CASE WHEN node.ParentObjectId IS NULL OR EXISTS (
                    SELECT 1 FROM dbo.pb_account_object_placements p WITH (UPDLOCK,HOLDLOCK)
                    WHERE p.AccountId=@AccountId AND p.ParentObjectType COLLATE Latin1_General_100_BIN2=node.ParentObjectType COLLATE Latin1_General_100_BIN2
                    AND TRY_CONVERT(uniqueidentifier,p.ParentObjectId)=node.ParentObjectId
                    AND p.ChildObjectType COLLATE Latin1_General_100_BIN2=node.ObjectType COLLATE Latin1_General_100_BIN2
                    AND TRY_CONVERT(uniqueidentifier,p.ChildObjectId)=node.ObjectId
                ) THEN 1 ELSE 0 END) LinkedToNext,
                CONVERT(bit,CASE WHEN EXISTS (
                    SELECT 1 FROM dbo.pb_account_object_placements p WITH (UPDLOCK,HOLDLOCK)
                    WHERE p.AccountId=@AccountId AND p.ParentObjectType=N'account' AND TRY_CONVERT(uniqueidentifier,p.ParentObjectId)=@AccountId
                    AND p.ChildObjectType COLLATE Latin1_General_100_BIN2=node.ObjectType COLLATE Latin1_General_100_BIN2
                    AND TRY_CONVERT(uniqueidentifier,p.ChildObjectId)=node.ObjectId
                ) THEN 1 ELSE 0 END) AccountChild
            FROM OPENJSON(@BranchNodes) WITH (Ordinal int '$.ordinal',ObjectType nvarchar(32) '$.objectType',ObjectId uniqueidentifier '$.objectId',ParentObjectType nvarchar(32) '$.parentType',ParentObjectId uniqueidentifier '$.parentId') node
            LEFT JOIN dbo.pb_anchor_visibility_permissions setting WITH (UPDLOCK,HOLDLOCK) ON setting.AccountId=@AccountId AND
                ((node.ObjectType=N'system' AND setting.SystemId=node.ObjectId) OR (node.ObjectType=N'group' AND setting.GroupId=node.ObjectId) OR (node.ObjectType=N'place' AND setting.PlaceId=node.ObjectId))
            WHERE (node.ObjectType=N'system' AND EXISTS (SELECT 1 FROM dbo.pb_systems WITH (HOLDLOCK) WHERE SystemId=node.ObjectId))
                OR (node.ObjectType=N'group' AND EXISTS (SELECT 1 FROM dbo.pb_groups WITH (HOLDLOCK) WHERE GroupId=node.ObjectId))
                OR (node.ObjectType=N'place' AND EXISTS (SELECT 1 FROM dbo.pb_places WITH (HOLDLOCK) WHERE PlaceId=node.ObjectId))
            ORDER BY node.Ordinal;
            """;
        var facts=new List<AnchorWriteFact>(nodes.Count);
        await using (var command=new SqlCommand(sql,connection,transaction))
        {
            command.Parameters.Add("@AccountId",SqlDbType.UniqueIdentifier).Value=accountId;
            command.Parameters.Add("@BranchNodes",SqlDbType.NVarChar,-1).Value=BranchNodesJson(nodes);
            await using var reader=await command.ExecuteReaderAsync(token);
            while (await reader.ReadAsync(token))
                facts.Add(new AnchorWriteFact(reader.GetString(0),reader.GetGuid(1),reader.IsDBNull(2)?null:reader.GetString(2),reader.GetBoolean(3),reader.GetBoolean(4),reader.GetBoolean(5)));
        }
        var decision=facts.Count==nodes.Count ? Decide(selectedType,selectedId,facts) : AnchorWriteDecision.InvalidBranch;
        for (var index=0; decision==AnchorWriteDecision.Allowed && index<nodes.Count; index++)
            if (facts[index].ObjectType!=nodes[index].ObjectType || facts[index].ObjectId!=nodes[index].ObjectId)
                decision=AnchorWriteDecision.InvalidBranch;
        if (decision!=AnchorWriteDecision.Allowed) await ThrowAsync(connection,transaction,decision,token);
    }
}
