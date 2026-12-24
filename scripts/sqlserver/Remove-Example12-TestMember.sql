USE [PluralBridgeChap2SafeSpine];
GO

SET NOCOUNT ON;

-- EDIT THESE TWO VALUES ONLY.
DECLARE @MemberName nvarchar(max) = N'some name';
DECLARE @AnchorName nvarchar(max) = N'The Harbor';

-- Example 12 only. Deletes the entire test Member, not just its placement.
-- Requires an exact, unambiguous name/anchor match and its creation audit.
-- Refuses imported Members, additional placements, Notes, or front history.
-- This script has been reviewed against the supplied schema, not executed.
DECLARE @AccountId uniqueidentifier =
    'A3F53124-E51E-4655-8ADF-1799F4D69FF6';
DECLARE @AnchorType nvarchar(64);
DECLARE @AnchorId uniqueidentifier;
DECLARE @ExpectedSystemId uniqueidentifier;
DECLARE @MemberId uniqueidentifier;
DECLARE @MatchCount int;

IF @@TRANCOUNT <> 0
    THROW 50000, 'Run this cleanup in a window with no open transaction.', 1;

IF NULLIF(LTRIM(RTRIM(@MemberName)), N'') IS NULL
   OR NULLIF(LTRIM(RTRIM(@AnchorName)), N'') IS NULL
    THROW 50000, 'Supply both the Member name and anchor name.', 1;

SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF NOT EXISTS
    (
        SELECT 1 FROM dbo.pb_accounts WITH (UPDLOCK, HOLDLOCK)
        WHERE AccountId = @AccountId AND Username = N'example-12'
    )
        THROW 50000, 'The expected Example 12 account was not found.', 1;

    DECLARE @Anchors TABLE
    (
        AnchorType nvarchar(64) NOT NULL,
        AnchorId uniqueidentifier NOT NULL,
        ExpectedSystemId uniqueidentifier NULL,
        PRIMARY KEY (AnchorType, AnchorId)
    );

    INSERT INTO @Anchors (AnchorType, AnchorId, ExpectedSystemId)
    SELECT om.ObjectType, a.AnchorId, a.ExpectedSystemId
    FROM dbo.pb_object_memberships AS om WITH (UPDLOCK, HOLDLOCK)
    INNER JOIN
    (
        SELECT N'system' AS AnchorType, SystemId AS AnchorId,
            SystemName AS AnchorName, SystemId AS ExpectedSystemId
        FROM dbo.pb_systems WITH (UPDLOCK, HOLDLOCK)
        UNION ALL
        SELECT N'group', GroupId, GroupName, SystemId
        FROM dbo.pb_groups WITH (UPDLOCK, HOLDLOCK)
        UNION ALL
        SELECT N'place', PlaceId, PlaceName, CAST(NULL AS uniqueidentifier)
        FROM dbo.pb_places WITH (UPDLOCK, HOLDLOCK)
    ) AS a
        ON a.AnchorType = om.ObjectType
       AND a.AnchorId = TRY_CONVERT(uniqueidentifier, om.ObjectId)
    WHERE om.AccountId = @AccountId
      AND a.AnchorName COLLATE Latin1_General_100_BIN2
          = @AnchorName COLLATE Latin1_General_100_BIN2
      AND DATALENGTH(a.AnchorName) = DATALENGTH(@AnchorName)
    UNION
    SELECT N'system', s.SystemId, s.SystemId
    FROM dbo.pb_system_memberships AS sm WITH (UPDLOCK, HOLDLOCK)
    INNER JOIN dbo.pb_systems AS s WITH (UPDLOCK, HOLDLOCK)
        ON s.SystemId = sm.SystemId
    WHERE sm.AccountId = @AccountId
      AND s.SystemName COLLATE Latin1_General_100_BIN2
          = @AnchorName COLLATE Latin1_General_100_BIN2
      AND DATALENGTH(s.SystemName) = DATALENGTH(@AnchorName);

    SELECT @MatchCount = COUNT(*) FROM @Anchors;
    IF @MatchCount = 0
        THROW 50000, 'No matching anchor was found for Example 12.', 1;
    IF @MatchCount <> 1
        THROW 50000, 'More than one anchor has that name. Nothing was deleted.', 1;

    SELECT @AnchorType = AnchorType, @AnchorId = AnchorId,
        @ExpectedSystemId = ExpectedSystemId
    FROM @Anchors;

    DECLARE @Matches TABLE (MemberId uniqueidentifier NOT NULL PRIMARY KEY);
    INSERT INTO @Matches (MemberId)
    SELECT m.MemberId
    FROM dbo.pb_members AS m WITH (UPDLOCK, HOLDLOCK)
    WHERE m.DisplayName COLLATE Latin1_General_100_BIN2
          = @MemberName COLLATE Latin1_General_100_BIN2
      AND DATALENGTH(m.DisplayName) = DATALENGTH(@MemberName)
      AND
      (
          (@AnchorType = N'system' AND m.SystemId = @AnchorId)
          OR (@AnchorType = N'group' AND EXISTS
          (
              SELECT 1 FROM dbo.pb_group_members AS gm WITH (UPDLOCK, HOLDLOCK)
              WHERE gm.MemberId = m.MemberId AND gm.GroupId = @AnchorId
          ))
          OR (@AnchorType = N'place' AND EXISTS
          (
              SELECT 1 FROM dbo.pb_place_members AS pm WITH (UPDLOCK, HOLDLOCK)
              WHERE pm.MemberId = m.MemberId AND pm.PlaceId = @AnchorId
          ))
      );

    SELECT @MatchCount = COUNT(*) FROM @Matches;
    IF @MatchCount = 0
        THROW 50000, 'That Member was not found directly under that anchor.', 1;
    IF @MatchCount <> 1
        THROW 50000, 'Multiple Members match that name and anchor. Nothing was deleted.', 1;

    SELECT @MemberId = MemberId FROM @Matches;

    IF NOT EXISTS
    (
        SELECT 1 FROM dbo.pb_member_write_audit WITH (UPDLOCK, HOLDLOCK)
        WHERE MemberId = @MemberId AND AccountId = @AccountId
          AND Operation = N'member.add'
          AND AnchorObjectType = @AnchorType
          AND TRY_CONVERT(uniqueidentifier, AnchorObjectId) = @AnchorId
    )
        THROW 50000, 'No matching Example 12 creation audit exists. Nothing was deleted.', 1;

    IF EXISTS
    (
        SELECT 1 FROM dbo.pb_members
        WHERE MemberId = @MemberId
          AND (SystemId <> @ExpectedSystemId
            OR (SystemId IS NULL AND @ExpectedSystemId IS NOT NULL)
            OR (SystemId IS NOT NULL AND @ExpectedSystemId IS NULL))
    )
        THROW 50000, 'The Member SystemId differs from its creation destination. Nothing was deleted.', 1;

    IF EXISTS
    (
        SELECT 1 FROM dbo.pb_group_members WITH (UPDLOCK, HOLDLOCK)
        WHERE MemberId = @MemberId
          AND (@AnchorType <> N'group' OR GroupId <> @AnchorId)
    )
    OR EXISTS
    (
        SELECT 1 FROM dbo.pb_place_members WITH (UPDLOCK, HOLDLOCK)
        WHERE MemberId = @MemberId
          AND (@AnchorType <> N'place' OR PlaceId <> @AnchorId)
    )
    OR EXISTS
    (
        SELECT 1 FROM dbo.pb_member_write_audit WITH (UPDLOCK, HOLDLOCK)
        WHERE MemberId = @MemberId AND AccountId <> @AccountId
    )
        THROW 50000, 'The Member has another anchor or account association. Nothing was deleted.', 1;

    IF EXISTS (SELECT 1 FROM dbo.pb_member_notes WITH (UPDLOCK, HOLDLOCK) WHERE MemberId = @MemberId)
    OR EXISTS (SELECT 1 FROM dbo.pb_front_history WITH (UPDLOCK, HOLDLOCK) WHERE MemberId = @MemberId)
    OR EXISTS (SELECT 1 FROM dbo.pb_front_history_members WITH (UPDLOCK, HOLDLOCK) WHERE MemberId = @MemberId)
    OR EXISTS (SELECT 1 FROM dbo.pb_member_system_contexts WITH (UPDLOCK, HOLDLOCK) WHERE MemberId = @MemberId)
    OR EXISTS (SELECT 1 FROM dbo.pb_visibility_scope_members WITH (UPDLOCK, HOLDLOCK) WHERE MemberId = @MemberId)
    OR EXISTS (SELECT 1 FROM dbo.pb_source_id_map WITH (UPDLOCK, HOLDLOCK) WHERE PluralBridgeId = @MemberId)
        THROW 50000, 'The Member has Notes, history, context, visibility-scope, or import data. Nothing was deleted.', 1;

    IF EXISTS
    (
        SELECT 1 FROM
        (
            SELECT ObjectType, ObjectId FROM dbo.pb_account_object_links WITH (UPDLOCK, HOLDLOCK)
            UNION ALL
            SELECT ObjectType, ObjectId FROM dbo.pb_system_object_links WITH (UPDLOCK, HOLDLOCK)
            UNION ALL
            SELECT ObjectType, ObjectId FROM dbo.pb_object_memberships WITH (UPDLOCK, HOLDLOCK)
            UNION ALL
            SELECT ChildObjectType, ChildObjectId FROM dbo.pb_account_object_placements WITH (UPDLOCK, HOLDLOCK)
            UNION ALL
            SELECT ParentObjectType, ParentObjectId FROM dbo.pb_account_object_placements WITH (UPDLOCK, HOLDLOCK)
            UNION ALL
            SELECT ObjectType, ObjectId FROM dbo.pb_system_object_placements WITH (UPDLOCK, HOLDLOCK)
            UNION ALL
            SELECT ParentObjectType, ParentObjectId FROM dbo.pb_system_object_placements WITH (UPDLOCK, HOLDLOCK)
        ) AS refs
        WHERE refs.ObjectType = N'member'
          AND TRY_CONVERT(uniqueidentifier, refs.ObjectId) = @MemberId
    )
    OR EXISTS
    (
        SELECT 1 FROM dbo.pb_anchor_relationships WITH (UPDLOCK, HOLDLOCK)
        WHERE (SourceObjectType = N'member' AND SourceObjectId = @MemberId)
           OR (TargetObjectType = N'member' AND TargetObjectId = @MemberId)
    )
        THROW 50000, 'The Member has additional object links or placements. Nothing was deleted.', 1;

    DELETE FROM dbo.pb_member_visibility_permissions
    WHERE MemberId = @MemberId
       OR GroupMemberId IN
          (SELECT GroupMemberId FROM dbo.pb_group_members WHERE MemberId = @MemberId)
       OR PlaceMemberId IN
          (SELECT PlaceMemberId FROM dbo.pb_place_members WHERE MemberId = @MemberId);

    DELETE FROM dbo.pb_member_avatars WHERE MemberId = @MemberId;
    DELETE FROM dbo.pb_group_members WHERE MemberId = @MemberId;
    DELETE FROM dbo.pb_place_members WHERE MemberId = @MemberId;
    DELETE FROM dbo.pb_member_write_audit WHERE MemberId = @MemberId;
    DELETE FROM dbo.pb_members WHERE MemberId = @MemberId;

    IF @@ROWCOUNT <> 1
        THROW 50000, 'The expected Member was not deleted. Rolling back.', 1;

    COMMIT TRANSACTION;

    SELECT N'Deleted' AS Result, @MemberName AS MemberName,
        @AnchorName AS AnchorName, @AnchorType AS AnchorType,
        @MemberId AS DeletedMemberId, @@TRANCOUNT AS RemainingTransactions;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
