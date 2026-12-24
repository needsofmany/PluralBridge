/****** Object:  StoredProcedure [dbo].[pb_delete_member]    Script Date: 12/24/2026 11:37:46 AM ******/
SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO

-- Step 8 start
-- Copyright (c) 2026 Needs of the Many
-- SPDX-License-Identifier: GPL-3.0-or-later
CREATE PROCEDURE [dbo].[pb_delete_member]
    @AccountId uniqueidentifier,
    @MemberId uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    -- Internal operation. The API must authorize the member write on the
    -- same connection and transaction before calling this procedure.
    IF @@TRANCOUNT = 0 OR XACT_STATE() <> 1
        THROW 51030, 'Member deletion requires a committable caller-owned transaction.', 1;

    IF @AccountId IS NULL OR @MemberId IS NULL
        THROW 50000, 'Account and member are required.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.pb_accounts WITH (UPDLOCK,HOLDLOCK) WHERE AccountId = @AccountId)
        THROW 51401, 'The authenticated account is unavailable.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.pb_members WITH (UPDLOCK,HOLDLOCK) WHERE MemberId = @MemberId)
        THROW 51404, 'The member was not found.', 1;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.pb_account_object_placements WITH (UPDLOCK,HOLDLOCK)
        WHERE AccountId = @AccountId AND ChildObjectType = N'member'
          AND TRY_CONVERT(uniqueidentifier,ChildObjectId) = @MemberId
    )
        THROW 51403, 'The member is not placed in this account.', 1;

    -- A permanent delete must never remove a member belonging to another account.
    IF EXISTS (
        SELECT 1 FROM dbo.pb_account_object_placements WITH (UPDLOCK,HOLDLOCK)
        WHERE AccountId <> @AccountId AND ChildObjectType = N'member'
          AND TRY_CONVERT(uniqueidentifier,ChildObjectId) = @MemberId
    ) OR EXISTS (
        SELECT 1 FROM dbo.pb_object_memberships WITH (UPDLOCK,HOLDLOCK)
        WHERE AccountId <> @AccountId AND ObjectType = N'member'
          AND TRY_CONVERT(uniqueidentifier,ObjectId) = @MemberId
    ) OR EXISTS (
        SELECT 1 FROM dbo.pb_account_object_links WITH (UPDLOCK,HOLDLOCK)
        WHERE AccountId <> @AccountId AND ObjectType = N'member'
          AND TRY_CONVERT(uniqueidentifier,ObjectId) = @MemberId
    )
        THROW 51403, 'The member is referenced by another account.', 1;

    -- Delete dependent rows before the rows they reference.
    DELETE v FROM dbo.pb_member_visibility_permissions v
    WHERE v.MemberId = @MemberId
       OR EXISTS (SELECT 1 FROM dbo.pb_group_members gm WHERE gm.GroupMemberId = v.GroupMemberId AND gm.MemberId = @MemberId)
       OR EXISTS (SELECT 1 FROM dbo.pb_place_members pm WHERE pm.PlaceMemberId = v.PlaceMemberId AND pm.MemberId = @MemberId)
       OR EXISTS (SELECT 1 FROM dbo.pb_account_object_placements p
                  WHERE p.AccountObjectPlacementId = v.AccountObjectPlacementId
                    AND ((p.ChildObjectType = N'member' AND TRY_CONVERT(uniqueidentifier,p.ChildObjectId) = @MemberId)
                      OR (p.ParentObjectType = N'member' AND TRY_CONVERT(uniqueidentifier,p.ParentObjectId) = @MemberId)));

    DELETE fhm FROM dbo.pb_front_history_members fhm
    WHERE fhm.MemberId = @MemberId
       OR EXISTS (SELECT 1 FROM dbo.pb_front_history fh WHERE fh.FrontHistoryId = fhm.FrontHistoryId AND fh.MemberId = @MemberId);

    DELETE FROM dbo.pb_front_history WHERE MemberId = @MemberId;
    DELETE FROM dbo.pb_member_avatars WHERE MemberId = @MemberId;
    DELETE FROM dbo.pb_member_notes WHERE MemberId = @MemberId;
    DELETE FROM dbo.pb_member_write_audit WHERE MemberId = @MemberId;
    DELETE FROM dbo.pb_group_members WHERE MemberId = @MemberId;
    DELETE FROM dbo.pb_place_members WHERE MemberId = @MemberId;

    DELETE FROM dbo.pb_anchor_relationships
    WHERE (SourceObjectType = N'member' AND TRY_CONVERT(uniqueidentifier,SourceObjectId) = @MemberId)
       OR (TargetObjectType = N'member' AND TRY_CONVERT(uniqueidentifier,TargetObjectId) = @MemberId);

    DELETE FROM dbo.pb_myself_relationship_policies
    WHERE ObjectType = N'member' AND TRY_CONVERT(uniqueidentifier,ObjectId) = @MemberId;

    DELETE r FROM dbo.pb_object_membership_roles r
    INNER JOIN dbo.pb_object_memberships m ON m.ObjectMembershipId = r.ObjectMembershipId
    WHERE m.ObjectType = N'member' AND TRY_CONVERT(uniqueidentifier,m.ObjectId) = @MemberId;

    DELETE FROM dbo.pb_object_memberships
    WHERE ObjectType = N'member' AND TRY_CONVERT(uniqueidentifier,ObjectId) = @MemberId;

    DELETE FROM dbo.pb_account_object_links
    WHERE ObjectType = N'member' AND TRY_CONVERT(uniqueidentifier,ObjectId) = @MemberId;

    DELETE FROM dbo.pb_account_object_placements
    WHERE (ChildObjectType = N'member' AND TRY_CONVERT(uniqueidentifier,ChildObjectId) = @MemberId)
       OR (ParentObjectType = N'member' AND TRY_CONVERT(uniqueidentifier,ParentObjectId) = @MemberId);

    DELETE FROM dbo.pb_members WHERE MemberId = @MemberId;
END;

GO


