-- Deploy dbo.pb_read_relationship_dialog.
-- Run it in SSMS with the query window database set to PluralBridgeChap2SafeSpine.
-- The procedure reads relationship dialog data. It does not write persisted rows.
-- The caller must open a transaction before EXEC and must commit or roll back.
-- This procedure never commits or rolls back.
-- Temporary-table string columns use COLLATE DATABASE_DEFAULT. At joins
-- with explicitly binary-collated columns, compare using Latin1_General_100_BIN2.
-- Preserve the binary collation used by authorization and policy comparisons.
--
-- Parameters:
--   @AccountId uniqueidentifier
--     Authenticated account. The procedure rejects a missing or inactive account.
--   @Occurrences nvarchar(max)
--     JSON array of submitted dialog occurrences, in request order:
--     [
--       {
--         "occurrenceIndex": 0,
--         "objectType": "member",
--         "objectId": "00000000-0000-0000-0000-000000000000",
--         "anchorObjectType": "group",
--         "anchorObjectId": "00000000-0000-0000-0000-000000000000",
--         "branch": "group:00000000-0000-0000-0000-000000000000"
--       }
--     ]
--     occurrenceIndex must match the array order used by the caller.
--
-- Result sets, in this order:
--   1. Defaults: VisibilityMode, VisibilityTypeId, PermissionMode, PermissionCode
--   2. Sources: OccurrenceIndex, ObjectType, ObjectId, ObjectName,
--      IsEvolving, IsUnknown, IsArchived, VisibilityMode, VisibilityTypeId,
--      PermissionMode, PermissionCode
--   3. Outgoing: SourceOccurrenceIndex, TargetOccurrenceIndex,
--      RelationshipTypeCode, AnchorRelationshipId, VisibilityMode,
--      VisibilityTypeId, PermissionMode, PermissionCode
--
-- GO starts a new batch, so a THROW before GO does not stop CREATE OR ALTER
-- PROCEDURE. A failed guard turns NOEXEC on. Later batches are compiled and
-- not executed. SET NOEXEC OFF still runs and restores the session.

IF DB_NAME() <> N'PluralBridgeChap2SafeSpine'
BEGIN
    RAISERROR('Stop: set the query window database dropdown to PluralBridgeChap2SafeSpine.', 16, 1);
    SET NOEXEC ON;
END
GO

IF OBJECT_ID(N'dbo.pb_show_tree_step5_topology_seed_builder', N'P') IS NULL
   OR OBJECT_ID(N'dbo.pb_show_tree_step5_topology_walker', N'P') IS NULL
   OR OBJECT_ID(N'dbo.pb_show_tree_step5_graph_expansion', N'P') IS NULL
BEGIN
    RAISERROR('Stop: a required tree stored procedure is missing.', 16, 1);
    SET NOEXEC ON;
END
GO

IF TYPE_ID(N'dbo.pb_WalkTopologyRows') IS NULL
   OR TYPE_ID(N'dbo.pb_GraphEdgeRows') IS NULL
BEGIN
    RAISERROR('Stop: a required graph table type is missing.', 16, 1);
    SET NOEXEC ON;
END
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.pb_read_relationship_dialog
    @AccountId uniqueidentifier,
    @Occurrences nvarchar(max)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @@TRANCOUNT = 0
        THROW 51402, 'The dialog read requires an open transaction.', 1;

    IF @AccountId IS NULL
        THROW 51401, 'The signed-in account could not be resolved.', 1;

    IF NOT EXISTS
    (
        SELECT 1
        FROM dbo.pb_accounts AS a
        INNER JOIN dbo.pb_account_statuses AS s
            ON s.AccountStatusId = a.AccountStatusId
        WHERE a.AccountId = @AccountId
          AND s.IsActive = 1
    )
        THROW 51401, 'The signed-in account could not be resolved.', 1;

    IF @Occurrences IS NULL OR ISJSON(@Occurrences) <> 1
        THROW 51400, 'Supply the occurrences from the current map.', 1;

    DECLARE @Definitions TABLE
    (
        ColumnName sysname NOT NULL PRIMARY KEY,
        Definition nvarchar(max) NULL,
        Literal nvarchar(max) NULL
    );

    INSERT INTO @Definitions (ColumnName, Definition)
    SELECT c.name, d.definition
    FROM sys.columns AS c
    LEFT JOIN sys.default_constraints AS d
        ON d.parent_object_id = c.object_id
       AND d.parent_column_id = c.column_id
    WHERE c.object_id = OBJECT_ID(N'dbo.pb_anchor_relationships')
      AND c.name IN (N'VisibilityMode', N'VisibilityTypeId', N'PermissionMode', N'PermissionCode');

    IF (SELECT COUNT(*) FROM @Definitions) <> 4
        THROW 51403, 'Relationship policy column is missing.', 1;

    -- Normalize all four default definitions together. Only nested
    -- parentheses require iteration; each pass shortens the literal.
    UPDATE @Definitions
    SET Literal = LTRIM(RTRIM(Definition));

    WHILE EXISTS
    (
        SELECT 1 FROM @Definitions
        WHERE LEFT(Literal, 1) = N'('
          AND RIGHT(Literal, 1) = N')'
          AND LEN(Literal) >= 2
    )
    BEGIN
        UPDATE @Definitions
        SET Literal = LTRIM(RTRIM(SUBSTRING(Literal, 2, LEN(Literal) - 2)))
        WHERE LEFT(Literal, 1) = N'('
          AND RIGHT(Literal, 1) = N')'
          AND LEN(Literal) >= 2;
    END;

    UPDATE @Definitions
    SET Literal = CASE
        WHEN UPPER(Literal) = N'NULL' THEN NULL
        WHEN LEFT(Literal, 2) = N'N''' AND RIGHT(Literal, 1) = N'''' AND LEN(Literal) >= 3
            THEN REPLACE(SUBSTRING(Literal, 3, LEN(Literal) - 3), N'''''', N'''')
        WHEN LEFT(Literal, 1) = N'''' AND RIGHT(Literal, 1) = N'''' AND LEN(Literal) >= 2
            THEN REPLACE(SUBSTRING(Literal, 2, LEN(Literal) - 2), N'''''', N'''')
        ELSE Literal
    END;

    DECLARE @DefaultVisibilityMode nvarchar(max) = (SELECT Literal FROM @Definitions WHERE ColumnName = N'VisibilityMode');
    DECLARE @DefaultVisibilityTypeText nvarchar(max) = (SELECT Literal FROM @Definitions WHERE ColumnName = N'VisibilityTypeId');
    DECLARE @DefaultPermissionMode nvarchar(max) = (SELECT Literal FROM @Definitions WHERE ColumnName = N'PermissionMode');
    DECLARE @DefaultPermissionCode nvarchar(max) = (SELECT Literal FROM @Definitions WHERE ColumnName = N'PermissionCode');
    DECLARE @DefaultVisibilityTypeId int = NULL;

    IF @DefaultVisibilityTypeText IS NOT NULL
    BEGIN
        IF TRY_CONVERT(int, @DefaultVisibilityTypeText) IS NULL
            THROW 51403, 'Unsupported database visibility default.', 1;
        SET @DefaultVisibilityTypeId = CONVERT(int, @DefaultVisibilityTypeText);
    END

    IF @DefaultVisibilityMode IS NULL
       OR @DefaultVisibilityMode NOT IN (N'unset', N'inherit', N'explicit')
       OR (@DefaultVisibilityMode = N'explicit' AND (@DefaultVisibilityTypeId IS NULL OR @DefaultVisibilityTypeId NOT IN (1, 2, 3)))
       OR (@DefaultVisibilityMode <> N'explicit' AND @DefaultVisibilityTypeId IS NOT NULL)
       OR @DefaultPermissionMode IS NULL
       OR @DefaultPermissionMode NOT IN (N'unset', N'inherit', N'explicit')
       OR (@DefaultPermissionMode = N'explicit' AND (@DefaultPermissionCode IS NULL OR @DefaultPermissionCode NOT IN (N'viewer', N'editor', N'manager', N'owner')))
       OR (@DefaultPermissionMode <> N'explicit' AND @DefaultPermissionCode IS NOT NULL)
        THROW 51403, 'Invalid database relationship defaults.', 1;

    CREATE TABLE #Occurrences
    (
        OccurrenceIndex int NOT NULL PRIMARY KEY,
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        ObjectId uniqueidentifier NULL,
        AnchorObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        AnchorObjectId uniqueidentifier NULL,
        Branch nvarchar(2048) COLLATE DATABASE_DEFAULT NULL,
        BranchParsed bit NOT NULL,
        BranchReadable bit NOT NULL,
        ObjectExists bit NOT NULL,
        Readable bit NOT NULL
    );

    CREATE TABLE #BranchNodes
    (
        BranchIndex int NOT NULL,
        Ordinal int NOT NULL,
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        ObjectId uniqueidentifier NOT NULL,
        ParentObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        ParentObjectId uniqueidentifier NULL,
        PRIMARY KEY (BranchIndex, Ordinal)
    );

    CREATE TABLE #BranchFacts
    (
        BranchIndex int NOT NULL,
        Ordinal int NOT NULL,
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        ObjectId uniqueidentifier NOT NULL,
        PermissionMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        HasActiveOwner bit NOT NULL,
        LinkedToNext bit NOT NULL,
        AccountChild bit NOT NULL,
        PRIMARY KEY (BranchIndex, Ordinal)
    );

    CREATE TABLE #ExistingObjects
    (
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        ObjectId uniqueidentifier NOT NULL,
        PRIMARY KEY (ObjectType, ObjectId)
    );

    CREATE TABLE #LockedMembers
    (
        MemberId uniqueidentifier NOT NULL PRIMARY KEY
    );

    CREATE TABLE #MemberChildren
    (
        AnchorObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        AnchorObjectId uniqueidentifier NOT NULL,
        MemberId uniqueidentifier NOT NULL,
        PRIMARY KEY (AnchorObjectType, AnchorObjectId, MemberId)
    );

    CREATE TABLE #Myself
    (
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        ObjectId uniqueidentifier NOT NULL,
        ObjectName nvarchar(max) COLLATE DATABASE_DEFAULT NULL,
        IsEvolving bit NOT NULL,
        IsUnknown bit NOT NULL,
        IsArchived bit NOT NULL,
        VisibilityMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        VisibilityTypeId int NULL,
        PermissionMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PermissionCode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PRIMARY KEY (ObjectType, ObjectId)
    );

    CREATE TABLE #Outgoing
    (
        SourceObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        SourceObjectId uniqueidentifier NOT NULL,
        TargetObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        TargetObjectId uniqueidentifier NOT NULL,
        RelationshipTypeCode nvarchar(64) COLLATE DATABASE_DEFAULT NOT NULL
    );

    CREATE TABLE #Pairs
    (
        SourceObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        SourceObjectId uniqueidentifier NOT NULL,
        TargetObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        TargetObjectId uniqueidentifier NOT NULL,
        AnchorRelationshipId uniqueidentifier NOT NULL,
        RelationshipTypeCode nvarchar(64) COLLATE DATABASE_DEFAULT NOT NULL,
        VisibilityMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        VisibilityTypeId int NULL,
        PermissionMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PermissionCode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PRIMARY KEY (SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId)
    );

    CREATE TABLE #SourceRows
    (
        OccurrenceIndex int NOT NULL PRIMARY KEY,
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        ObjectId uniqueidentifier NOT NULL,
        ObjectName nvarchar(max) COLLATE DATABASE_DEFAULT NULL,
        IsEvolving bit NOT NULL,
        IsUnknown bit NOT NULL,
        IsArchived bit NOT NULL,
        VisibilityMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        VisibilityTypeId int NULL,
        PermissionMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PermissionCode nvarchar(32) COLLATE DATABASE_DEFAULT NULL
    );

    CREATE TABLE #OutgoingRows
    (
        SourceOccurrenceIndex int NOT NULL,
        TargetOccurrenceIndex int NOT NULL,
        RelationshipTypeCode nvarchar(64) COLLATE DATABASE_DEFAULT NOT NULL,
        AnchorRelationshipId uniqueidentifier NOT NULL,
        VisibilityMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        VisibilityTypeId int NULL,
        PermissionMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PermissionCode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PRIMARY KEY (SourceOccurrenceIndex, TargetOccurrenceIndex)
    );

    INSERT INTO #Occurrences
    (
        OccurrenceIndex, ObjectType, ObjectId, AnchorObjectType, AnchorObjectId, Branch,
        BranchParsed, BranchReadable, ObjectExists, Readable
    )
    SELECT
        occurrence.OccurrenceIndex,
        occurrence.ObjectType,
        occurrence.ObjectId,
        occurrence.AnchorObjectType,
        occurrence.AnchorObjectId,
        occurrence.Branch,
        0, 0, 0, 0
    FROM OPENJSON(@Occurrences)
    WITH
    (
        OccurrenceIndex int '$.occurrenceIndex',
        ObjectType nvarchar(32) '$.objectType',
        ObjectId uniqueidentifier '$.objectId',
        AnchorObjectType nvarchar(32) '$.anchorObjectType',
        AnchorObjectId uniqueidentifier '$.anchorObjectId',
        Branch nvarchar(2048) '$.branch'
    ) AS occurrence;

    IF EXISTS
    (
        SELECT 1
        FROM #Occurrences
        WHERE OccurrenceIndex IS NULL
           OR OccurrenceIndex < 0
    )
        THROW 51400, 'Supply the occurrences from the current map.', 1;

    -- Split and validate every submitted branch as a set. Invalid branches
    -- contribute no nodes to the subsequent authorization checks.
    CREATE TABLE #BranchSegments
    (
        BranchIndex int NOT NULL,
        Ordinal int NOT NULL,
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        ObjectId uniqueidentifier NULL,
        PRIMARY KEY (BranchIndex, Ordinal)
    );

    INSERT INTO #BranchSegments (BranchIndex, Ordinal, ObjectType, ObjectId)
    SELECT
        occurrence.OccurrenceIndex,
        CONVERT(int, segment.ordinal - 1),
        CASE WHEN separator.Colon > 1 THEN
            CONVERT(nvarchar(32), LTRIM(RTRIM(LEFT(trimmed.SegmentText,
                CASE WHEN separator.Colon > 1 THEN separator.Colon - 1 ELSE 0 END))))
        END,
        CASE WHEN separator.Colon > 1 THEN
            TRY_CONVERT(uniqueidentifier,
                LTRIM(RTRIM(SUBSTRING(trimmed.SegmentText, separator.Colon + 1, 256))))
        END
    FROM #Occurrences AS occurrence
    CROSS APPLY STRING_SPLIT(occurrence.Branch, N',', 1) AS segment
    CROSS APPLY (VALUES (CONVERT(nvarchar(256), LTRIM(RTRIM(segment.value))))) AS trimmed(SegmentText)
    CROSS APPLY (VALUES (CHARINDEX(N':', trimmed.SegmentText))) AS separator(Colon)
    WHERE occurrence.Branch IS NOT NULL
      AND LTRIM(RTRIM(occurrence.Branch)) <> N'';

    UPDATE occurrence
    SET BranchParsed = 1
    FROM #Occurrences AS occurrence
    WHERE (SELECT COUNT(*) FROM #BranchSegments AS segment
           WHERE segment.BranchIndex = occurrence.OccurrenceIndex) BETWEEN 1 AND 32
      AND EXISTS
      (
          SELECT 1
          FROM #BranchSegments AS firstSegment
          WHERE firstSegment.BranchIndex = occurrence.OccurrenceIndex
            AND firstSegment.Ordinal = 0
            AND firstSegment.ObjectType = occurrence.AnchorObjectType
            AND firstSegment.ObjectId = occurrence.AnchorObjectId
      )
      AND NOT EXISTS
      (
          SELECT 1
          FROM #BranchSegments AS segment
          WHERE segment.BranchIndex = occurrence.OccurrenceIndex
            AND (
                segment.ObjectType IS NULL
                OR segment.ObjectType NOT IN (N'system', N'group', N'place')
                OR segment.ObjectId IS NULL
                OR segment.ObjectId = '00000000-0000-0000-0000-000000000000'
            )
      )
      AND NOT EXISTS
      (
          SELECT segment.ObjectType, segment.ObjectId
          FROM #BranchSegments AS segment
          WHERE segment.BranchIndex = occurrence.OccurrenceIndex
          GROUP BY segment.ObjectType, segment.ObjectId
          HAVING COUNT(*) > 1
      );

    INSERT INTO #BranchNodes
    (
        BranchIndex, Ordinal, ObjectType, ObjectId,
        ParentObjectType, ParentObjectId
    )
    SELECT
        node.BranchIndex, node.Ordinal, node.ObjectType, node.ObjectId,
        parent.ObjectType, parent.ObjectId
    FROM #BranchSegments AS node
    INNER JOIN #Occurrences AS occurrence
        ON occurrence.OccurrenceIndex = node.BranchIndex
       AND occurrence.BranchParsed = 1
    LEFT JOIN #BranchSegments AS parent
        ON parent.BranchIndex = node.BranchIndex
       AND parent.Ordinal = node.Ordinal + 1;

    IF EXISTS (SELECT 1 FROM #BranchNodes)
    BEGIN
        INSERT INTO #BranchFacts
        (
            BranchIndex, Ordinal, ObjectType, ObjectId, PermissionMode,
            HasActiveOwner, LinkedToNext, AccountChild
        )
        SELECT
            node.BranchIndex,
            node.Ordinal,
            node.ObjectType,
            node.ObjectId,
            setting.PermissionMode,
            CASE WHEN EXISTS
            (
                SELECT 1
                FROM dbo.pb_object_memberships AS om WITH (UPDLOCK, HOLDLOCK)
                INNER JOIN dbo.pb_system_membership_statuses AS status
                    ON status.MembershipStatusId = om.MembershipStatusId
                INNER JOIN dbo.pb_object_membership_roles AS mr WITH (UPDLOCK, HOLDLOCK)
                    ON mr.ObjectMembershipId = om.ObjectMembershipId
                INNER JOIN dbo.pb_roles AS role
                    ON role.RoleId = mr.RoleId
                WHERE om.AccountId = @AccountId
                  AND om.ObjectType COLLATE Latin1_General_100_BIN2
                      = node.ObjectType COLLATE Latin1_General_100_BIN2
                  AND TRY_CONVERT(uniqueidentifier, om.ObjectId) = node.ObjectId
                  AND status.StatusName = N'Active'
                  AND status.IsActive = 1
                  AND role.RoleName = N'Owner'
                  AND role.IsActive = 1
            ) THEN CAST(1 AS bit) ELSE CAST(0 AS bit) END,
            CASE
                WHEN node.ParentObjectId IS NULL THEN CAST(1 AS bit)
                WHEN EXISTS
                (
                    SELECT 1
                    FROM dbo.pb_account_object_placements AS placement WITH (UPDLOCK, HOLDLOCK)
                    WHERE placement.AccountId = @AccountId
                      AND placement.ParentObjectType COLLATE Latin1_General_100_BIN2
                          = node.ParentObjectType COLLATE Latin1_General_100_BIN2
                      AND TRY_CONVERT(uniqueidentifier, placement.ParentObjectId) = node.ParentObjectId
                      AND placement.ChildObjectType COLLATE Latin1_General_100_BIN2
                          = node.ObjectType COLLATE Latin1_General_100_BIN2
                      AND TRY_CONVERT(uniqueidentifier, placement.ChildObjectId) = node.ObjectId
                )
                OR EXISTS
                (
                    SELECT 1
                    FROM dbo.pb_system_relationships AS relationship WITH (UPDLOCK, HOLDLOCK)
                    INNER JOIN dbo.pb_system_memberships AS childMembership WITH (UPDLOCK, HOLDLOCK)
                        ON childMembership.AccountId = @AccountId
                       AND childMembership.SystemId = relationship.SystemId
                    INNER JOIN dbo.pb_system_membership_statuses AS childStatus
                        ON childStatus.MembershipStatusId = childMembership.MembershipStatusId
                       AND childStatus.StatusName = N'Active'
                       AND childStatus.IsActive = 1
                    INNER JOIN dbo.pb_system_memberships AS parentMembership WITH (UPDLOCK, HOLDLOCK)
                        ON parentMembership.AccountId = @AccountId
                       AND parentMembership.SystemId = relationship.ParentSystemId
                    INNER JOIN dbo.pb_system_membership_statuses AS parentStatus
                        ON parentStatus.MembershipStatusId = parentMembership.MembershipStatusId
                       AND parentStatus.StatusName = N'Active'
                       AND parentStatus.IsActive = 1
                    WHERE node.ObjectType = N'system'
                      AND node.ParentObjectType = N'system'
                      AND relationship.SystemId = node.ObjectId
                      AND relationship.ParentSystemId = node.ParentObjectId
                      AND relationship.TargetSystemId IS NULL
                )
                OR EXISTS
                (
                    SELECT 1
                    FROM dbo.pb_groups AS childGroup WITH (UPDLOCK, HOLDLOCK)
                    LEFT JOIN dbo.pb_groups AS sourceParent WITH (UPDLOCK, HOLDLOCK)
                        ON sourceParent.SystemId = childGroup.SystemId
                       AND sourceParent.SourceGroupId = childGroup.ParentSourceGroupId
                    WHERE node.ObjectType = N'group'
                      AND childGroup.GroupId = node.ObjectId
                      AND (
                            (node.ParentObjectType = N'group'
                             AND COALESCE(childGroup.ParentGroupId, sourceParent.GroupId) = node.ParentObjectId)
                            OR (node.ParentObjectType = N'system'
                                AND childGroup.SystemId = node.ParentObjectId
                                AND COALESCE(childGroup.ParentGroupId, sourceParent.GroupId) IS NULL)
                          )
                ) THEN CAST(1 AS bit)
                ELSE CAST(0 AS bit)
            END,
            CASE
                WHEN EXISTS
                (
                    SELECT 1
                    FROM dbo.pb_account_object_placements AS placement WITH (UPDLOCK, HOLDLOCK)
                    WHERE placement.AccountId = @AccountId
                      AND placement.ParentObjectType = N'account'
                      AND TRY_CONVERT(uniqueidentifier, placement.ParentObjectId) = @AccountId
                      AND placement.ChildObjectType COLLATE Latin1_General_100_BIN2
                          = node.ObjectType COLLATE Latin1_General_100_BIN2
                      AND TRY_CONVERT(uniqueidentifier, placement.ChildObjectId) = node.ObjectId
                ) THEN CAST(1 AS bit)
                WHEN node.ObjectType = N'system'
                 AND NOT EXISTS
                 (
                     SELECT 1
                     FROM dbo.pb_account_object_placements AS placementRoot WITH (UPDLOCK, HOLDLOCK)
                     WHERE placementRoot.AccountId = @AccountId
                       AND placementRoot.ParentObjectType = N'account'
                       AND placementRoot.ChildObjectType IN (N'group', N'system', N'place')
                 )
                 AND EXISTS
                 (
                     SELECT 1
                     FROM dbo.pb_system_memberships AS membership WITH (UPDLOCK, HOLDLOCK)
                     INNER JOIN dbo.pb_system_membership_statuses AS status
                         ON status.MembershipStatusId = membership.MembershipStatusId
                     WHERE membership.AccountId = @AccountId
                       AND membership.SystemId = node.ObjectId
                       AND status.StatusName = N'Active'
                       AND status.IsActive = 1
                 )
                 AND NOT EXISTS
                 (
                     SELECT 1
                     FROM dbo.pb_system_relationships AS relationship WITH (UPDLOCK, HOLDLOCK)
                     WHERE relationship.SystemId = node.ObjectId
                       AND relationship.ParentSystemId IS NOT NULL
                       AND relationship.TargetSystemId IS NULL
                 ) THEN CAST(1 AS bit)
                ELSE CAST(0 AS bit)
            END
        FROM #BranchNodes AS node
        LEFT JOIN dbo.pb_anchor_visibility_permissions AS setting WITH (UPDLOCK, HOLDLOCK)
            ON setting.AccountId = @AccountId
           AND (
                (node.ObjectType = N'system' AND setting.SystemId = node.ObjectId)
                OR (node.ObjectType = N'group' AND setting.GroupId = node.ObjectId)
                OR (node.ObjectType = N'place' AND setting.PlaceId = node.ObjectId)
           );
    END

    UPDATE occurrence
    SET BranchReadable = 1
    FROM #Occurrences AS occurrence
    WHERE occurrence.BranchParsed = 1
      AND occurrence.AnchorObjectId IS NOT NULL
      AND occurrence.AnchorObjectId <> '00000000-0000-0000-0000-000000000000'
      AND (SELECT COUNT(*) FROM #BranchFacts WHERE BranchIndex = occurrence.OccurrenceIndex)
          = (SELECT COUNT(*) FROM #BranchNodes WHERE BranchIndex = occurrence.OccurrenceIndex)
      AND (SELECT COUNT(*) FROM #BranchFacts WHERE BranchIndex = occurrence.OccurrenceIndex) BETWEEN 1 AND 32
      AND EXISTS
      (
          SELECT 1
          FROM #BranchFacts AS firstFact
          WHERE firstFact.BranchIndex = occurrence.OccurrenceIndex
            AND firstFact.Ordinal = 0
            AND firstFact.ObjectType = occurrence.AnchorObjectType
            AND firstFact.ObjectId = occurrence.AnchorObjectId
      )
      AND NOT EXISTS
      (
          SELECT 1
          FROM #BranchFacts AS fact
          LEFT JOIN #BranchNodes AS node
            ON node.BranchIndex = fact.BranchIndex
           AND node.Ordinal = fact.Ordinal
          WHERE fact.BranchIndex = occurrence.OccurrenceIndex
            AND (
                    node.Ordinal IS NULL
                 OR fact.ObjectType <> node.ObjectType
                 OR fact.ObjectId <> node.ObjectId
                 OR fact.ObjectId = '00000000-0000-0000-0000-000000000000'
                 OR fact.ObjectType NOT IN (N'system', N'group', N'place')
                 OR (
                        fact.Ordinal < (SELECT MAX(lastFact.Ordinal) FROM #BranchFacts AS lastFact WHERE lastFact.BranchIndex = occurrence.OccurrenceIndex)
                    AND fact.LinkedToNext = 0
                    )
                 OR (
                        fact.Ordinal = (SELECT MAX(lastFact.Ordinal) FROM #BranchFacts AS lastFact WHERE lastFact.BranchIndex = occurrence.OccurrenceIndex)
                    AND fact.AccountChild = 0
                    )
                )
      )
      AND NOT EXISTS
      (
          SELECT fact.ObjectType, fact.ObjectId
          FROM #BranchFacts AS fact
          WHERE fact.BranchIndex = occurrence.OccurrenceIndex
          GROUP BY fact.ObjectType, fact.ObjectId
          HAVING COUNT(*) > 1
      );

    IF EXISTS
    (
        SELECT 1
        FROM #Occurrences
        WHERE BranchReadable = 1
          AND ObjectType = N'member'
          AND ObjectId IS NOT NULL
    )
    BEGIN
        INSERT INTO #LockedMembers (MemberId)
        SELECT DISTINCT member.MemberId
        FROM dbo.pb_members AS member WITH (UPDLOCK, HOLDLOCK)
        WHERE member.MemberId IN
        (
            SELECT occurrence.ObjectId
            FROM #Occurrences AS occurrence
            WHERE occurrence.BranchReadable = 1
              AND occurrence.ObjectType = N'member'
              AND occurrence.ObjectId IS NOT NULL
        );

        DECLARE @LockedGroupRows int;
        DECLARE @LockedPlaceRows int;

        SELECT @LockedGroupRows = COUNT(*)
        FROM dbo.pb_group_members WITH (UPDLOCK, HOLDLOCK)
        WHERE MemberId IN
        (
            SELECT occurrence.ObjectId
            FROM #Occurrences AS occurrence
            WHERE occurrence.BranchReadable = 1
              AND occurrence.ObjectType = N'member'
              AND occurrence.ObjectId IS NOT NULL
        );

        SELECT @LockedPlaceRows = COUNT(*)
        FROM dbo.pb_place_members WITH (UPDLOCK, HOLDLOCK)
        WHERE MemberId IN
        (
            SELECT occurrence.ObjectId
            FROM #Occurrences AS occurrence
            WHERE occurrence.BranchReadable = 1
              AND occurrence.ObjectType = N'member'
              AND occurrence.ObjectId IS NOT NULL
        );

        CREATE TABLE #TopologyEdges
        (
            ParentObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ParentObjectId uniqueidentifier NOT NULL,
            ChildObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ChildObjectId uniqueidentifier NOT NULL,
            EdgeRank int NOT NULL,
            EdgeSource nvarchar(64) COLLATE DATABASE_DEFAULT NOT NULL
        );

        CREATE TABLE #SystemEdgeLabels
        (
            SystemId uniqueidentifier NOT NULL PRIMARY KEY,
            EdgeLabel nvarchar(max) COLLATE DATABASE_DEFAULT NULL
        );

        CREATE TABLE #WalkTopology
        (
            ParentObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ParentObjectId uniqueidentifier NOT NULL,
            ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ObjectId uniqueidentifier NOT NULL,
            Depth int NOT NULL,
            PathKey nvarchar(max) COLLATE DATABASE_DEFAULT NOT NULL
        );

        CREATE TABLE #GraphEdges
        (
            ParentObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ParentObjectId uniqueidentifier NOT NULL,
            ChildObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ChildObjectId uniqueidentifier NOT NULL,
            EdgeRank int NOT NULL,
            EdgeSource nvarchar(64) COLLATE DATABASE_DEFAULT NOT NULL
        );

        DECLARE @SeedRows TABLE
        (
            RowKind nvarchar(8) NOT NULL,
            ParentObjectType nvarchar(32) NULL,
            ParentObjectId uniqueidentifier NULL,
            ChildObjectType nvarchar(32) NULL,
            ChildObjectId uniqueidentifier NULL,
            EdgeRank int NULL,
            EdgeSource nvarchar(64) NULL,
            SystemId uniqueidentifier NULL,
            EdgeLabel nvarchar(max) NULL
        );

        INSERT INTO @SeedRows
        (
            RowKind, ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId,
            EdgeRank, EdgeSource, SystemId, EdgeLabel
        )
        EXEC dbo.pb_show_tree_step5_topology_seed_builder @AccountId = @AccountId;

        INSERT INTO #TopologyEdges
        (
            ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        )
        SELECT ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        FROM @SeedRows
        WHERE RowKind = N'edge';

        INSERT INTO #SystemEdgeLabels (SystemId, EdgeLabel)
        SELECT SystemId, EdgeLabel
        FROM @SeedRows
        WHERE RowKind = N'label';

        EXEC dbo.pb_show_tree_step5_topology_walker @AccountId = @AccountId;

        DECLARE @WalkTopology dbo.pb_WalkTopologyRows;
        DECLARE @TopologyEdges dbo.pb_GraphEdgeRows;
        DECLARE @ExistingGraphEdges dbo.pb_GraphEdgeRows;
        DECLARE @ExpansionRows TABLE
        (
            ParentObjectType nvarchar(32) NOT NULL,
            ParentObjectId uniqueidentifier NOT NULL,
            ChildObjectType nvarchar(32) NOT NULL,
            ChildObjectId uniqueidentifier NOT NULL,
            EdgeRank int NOT NULL,
            EdgeSource nvarchar(64) NOT NULL
        );

        INSERT INTO @WalkTopology (ParentObjectType, ParentObjectId, ObjectType, ObjectId, Depth, PathKey)
        SELECT ParentObjectType, ParentObjectId, ObjectType, ObjectId, Depth, PathKey
        FROM #WalkTopology;

        INSERT INTO @TopologyEdges (ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource)
        SELECT ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        FROM #TopologyEdges;

        INSERT INTO @ExistingGraphEdges (ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource)
        SELECT ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        FROM #GraphEdges;

        INSERT INTO @ExpansionRows
        (
            ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        )
        EXEC dbo.pb_show_tree_step5_graph_expansion
            @AccountId = @AccountId,
            @InputContractVersion = 1,
            @WalkTopology = @WalkTopology,
            @TopologyEdges = @TopologyEdges,
            @ExistingGraphEdges = @ExistingGraphEdges;

        INSERT INTO #GraphEdges
        (
            ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        )
        SELECT ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        FROM @ExpansionRows;

        INSERT INTO #MemberChildren (AnchorObjectType, AnchorObjectId, MemberId)
        SELECT DISTINCT ParentObjectType, ParentObjectId, ChildObjectId
        FROM #GraphEdges
        WHERE ChildObjectType = N'member';
    END

    INSERT INTO #ExistingObjects (ObjectType, ObjectId)
    SELECT N'system', SystemId
    FROM dbo.pb_systems
    WHERE SystemId IN (SELECT ObjectId FROM #Occurrences WHERE ObjectType = N'system' AND ObjectId IS NOT NULL)
    UNION
    SELECT N'group', GroupId
    FROM dbo.pb_groups
    WHERE GroupId IN (SELECT ObjectId FROM #Occurrences WHERE ObjectType = N'group' AND ObjectId IS NOT NULL)
    UNION
    SELECT N'place', PlaceId
    FROM dbo.pb_places
    WHERE PlaceId IN (SELECT ObjectId FROM #Occurrences WHERE ObjectType = N'place' AND ObjectId IS NOT NULL)
    UNION
    SELECT N'member', MemberId
    FROM dbo.pb_members
    WHERE MemberId IN (SELECT ObjectId FROM #Occurrences WHERE ObjectType = N'member' AND ObjectId IS NOT NULL);

    UPDATE occurrence
    SET ObjectExists = 1
    FROM #Occurrences AS occurrence
    INNER JOIN #ExistingObjects AS existing
        ON existing.ObjectType = occurrence.ObjectType
       AND existing.ObjectId = occurrence.ObjectId;

    UPDATE occurrence
    SET Readable = 1
    FROM #Occurrences AS occurrence
    WHERE occurrence.BranchReadable = 1
      AND (
            occurrence.ObjectType <> N'member'
            OR (
                EXISTS (SELECT 1 FROM #LockedMembers WHERE MemberId = occurrence.ObjectId)
                AND EXISTS
                (
                    SELECT 1
                    FROM #MemberChildren AS child
                    WHERE child.AnchorObjectType = occurrence.AnchorObjectType
                      AND child.AnchorObjectId = occurrence.AnchorObjectId
                      AND child.MemberId = occurrence.ObjectId
                )
            )
          );

    INSERT INTO #Myself
    (
        ObjectType, ObjectId, ObjectName, IsEvolving, IsUnknown, IsArchived,
        VisibilityMode, VisibilityTypeId, PermissionMode, PermissionCode
    )
    SELECT
        source.ObjectType,
        source.ObjectId,
        COALESCE(system.SystemName, grp.GroupName, place.PlaceName, member.DisplayName),
        CONVERT(bit, COALESCE(MAX(CASE WHEN relationship.RelationshipTypeCode = N'evolving' THEN 1 ELSE 0 END), 0)),
        CONVERT(bit, COALESCE(MAX(CASE WHEN relationship.RelationshipTypeCode = N'unknown' THEN 1 ELSE 0 END), 0)),
        CONVERT(bit, CASE WHEN source.ObjectType = N'member' THEN ISNULL(member.IsArchived, 0)
            ELSE COALESCE(MAX(CASE WHEN relationship.RelationshipTypeCode = N'archived' THEN 1 ELSE 0 END), 0) END),
        COALESCE(policy.VisibilityMode, @DefaultVisibilityMode),
        CASE WHEN policy.ObjectId IS NULL THEN @DefaultVisibilityTypeId ELSE policy.VisibilityTypeId END,
        COALESCE(policy.PermissionMode, @DefaultPermissionMode),
        CASE WHEN policy.ObjectId IS NULL THEN @DefaultPermissionCode ELSE policy.PermissionCode END
    FROM
    (
        SELECT DISTINCT ObjectType, ObjectId
        FROM #Occurrences
        WHERE Readable = 1
          AND ObjectExists = 1
    ) AS source
    LEFT JOIN dbo.pb_systems AS system ON source.ObjectType = N'system' AND system.SystemId = source.ObjectId
    LEFT JOIN dbo.pb_groups AS grp ON source.ObjectType = N'group' AND grp.GroupId = source.ObjectId
    LEFT JOIN dbo.pb_places AS place ON source.ObjectType = N'place' AND place.PlaceId = source.ObjectId
    LEFT JOIN dbo.pb_members AS member ON source.ObjectType = N'member' AND member.MemberId = source.ObjectId
    LEFT JOIN dbo.pb_anchor_relationships AS relationship
        ON relationship.AccountId = @AccountId
       AND relationship.SourceObjectType = source.ObjectType
       AND relationship.SourceObjectId = source.ObjectId
       AND relationship.TargetObjectId IS NULL
    LEFT JOIN dbo.pb_myself_relationship_policies AS policy
        ON policy.AccountId = @AccountId
       AND policy.ObjectType = source.ObjectType COLLATE Latin1_General_100_BIN2
       AND policy.ObjectId = source.ObjectId
    WHERE (source.ObjectType = N'system' AND system.SystemId IS NOT NULL)
       OR (source.ObjectType = N'group' AND grp.GroupId IS NOT NULL)
       OR (source.ObjectType = N'place' AND place.PlaceId IS NOT NULL)
       OR (source.ObjectType = N'member' AND member.MemberId IS NOT NULL)
    GROUP BY source.ObjectType, source.ObjectId, system.SystemName, grp.GroupName, place.PlaceName, member.DisplayName,
             member.IsArchived, policy.ObjectId, policy.VisibilityMode, policy.VisibilityTypeId, policy.PermissionMode, policy.PermissionCode;

    INSERT INTO #Outgoing
    (
        SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId, RelationshipTypeCode
    )
    SELECT
        relationship.SourceObjectType,
        relationship.SourceObjectId,
        relationship.TargetObjectType,
        relationship.TargetObjectId,
        relationship.RelationshipTypeCode
    FROM dbo.pb_anchor_relationships AS relationship
    INNER JOIN
    (
        SELECT DISTINCT ObjectType, ObjectId
        FROM #Occurrences
        WHERE Readable = 1
          AND ObjectExists = 1
    ) AS source
        ON relationship.SourceObjectType = source.ObjectType
       AND relationship.SourceObjectId = source.ObjectId
    WHERE relationship.AccountId = @AccountId
      AND relationship.TargetObjectId IS NOT NULL
    ORDER BY relationship.SourceObjectType, relationship.SourceObjectId, relationship.TargetObjectType, relationship.TargetObjectId;

    INSERT INTO #Pairs
    (
        SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId,
        AnchorRelationshipId, RelationshipTypeCode, VisibilityMode, VisibilityTypeId,
        PermissionMode, PermissionCode
    )
    SELECT
        outgoing.SourceObjectType,
        outgoing.SourceObjectId,
        outgoing.TargetObjectType,
        outgoing.TargetObjectId,
        relationship.AnchorRelationshipId,
        relationship.RelationshipTypeCode,
        relationship.VisibilityMode,
        relationship.VisibilityTypeId,
        relationship.PermissionMode,
        relationship.PermissionCode
    FROM
    (
        SELECT DISTINCT SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId
        FROM #Outgoing
    ) AS outgoing
    INNER JOIN dbo.pb_anchor_relationships AS relationship
        ON relationship.AccountId = @AccountId
       AND relationship.SourceObjectType = outgoing.SourceObjectType
       AND relationship.SourceObjectId = outgoing.SourceObjectId
       AND relationship.TargetObjectType = outgoing.TargetObjectType
       AND relationship.TargetObjectId = outgoing.TargetObjectId
       AND relationship.TargetObjectId IS NOT NULL
    INNER JOIN dbo.pb_custom_fields AS field
        ON field.CustomFieldId = relationship.CustomFieldId
       AND field.AccountId = relationship.AccountId
       AND field.RelationshipTypeCode = relationship.RelationshipTypeCode;

    INSERT INTO #SourceRows
    (
        OccurrenceIndex, ObjectType, ObjectId, ObjectName, IsEvolving, IsUnknown, IsArchived,
        VisibilityMode, VisibilityTypeId, PermissionMode, PermissionCode
    )
    SELECT
        occurrence.OccurrenceIndex,
        occurrence.ObjectType,
        occurrence.ObjectId,
        myself.ObjectName,
        myself.IsEvolving,
        myself.IsUnknown,
        myself.IsArchived,
        myself.VisibilityMode,
        myself.VisibilityTypeId,
        myself.PermissionMode,
        myself.PermissionCode
    FROM #Occurrences AS occurrence
    INNER JOIN #Myself AS myself
        ON myself.ObjectType = occurrence.ObjectType
       AND myself.ObjectId = occurrence.ObjectId
    WHERE occurrence.Readable = 1;

    -- Each relationship resolves to the first readable occurrence of its
    -- target, in request order, even when that target appears on many branches.
    -- Preserve the member/anchor boundary and exclude self relationships.
    ;WITH FirstReadableTargets AS
    (
        SELECT ObjectType, ObjectId, MIN(OccurrenceIndex) AS OccurrenceIndex
        FROM #Occurrences
        WHERE Readable = 1
          AND ObjectExists = 1
        GROUP BY ObjectType, ObjectId
    )
    INSERT INTO #OutgoingRows
    (
        SourceOccurrenceIndex, TargetOccurrenceIndex, RelationshipTypeCode,
        AnchorRelationshipId, VisibilityMode, VisibilityTypeId, PermissionMode, PermissionCode
    )
    SELECT
        source.OccurrenceIndex,
        target.OccurrenceIndex,
        pair.RelationshipTypeCode,
        pair.AnchorRelationshipId,
        pair.VisibilityMode,
        pair.VisibilityTypeId,
        pair.PermissionMode,
        pair.PermissionCode
    FROM #SourceRows AS source
    INNER JOIN #Pairs AS pair
        ON pair.SourceObjectType = source.ObjectType
       AND pair.SourceObjectId = source.ObjectId
    INNER JOIN FirstReadableTargets AS target
        ON target.ObjectType = pair.TargetObjectType
       AND target.ObjectId = pair.TargetObjectId
    WHERE NOT
    (
        (source.ObjectType = N'member' AND target.ObjectType <> N'member')
        OR (source.ObjectType <> N'member' AND target.ObjectType = N'member')
        OR (source.ObjectType = target.ObjectType AND source.ObjectId = target.ObjectId)
    );

    SELECT
        @DefaultVisibilityMode AS VisibilityMode,
        @DefaultVisibilityTypeId AS VisibilityTypeId,
        @DefaultPermissionMode AS PermissionMode,
        @DefaultPermissionCode AS PermissionCode;

    SELECT
        OccurrenceIndex,
        ObjectType,
        ObjectId,
        ObjectName,
        IsEvolving,
        IsUnknown,
        IsArchived,
        VisibilityMode,
        VisibilityTypeId,
        PermissionMode,
        PermissionCode
    FROM #SourceRows
    ORDER BY OccurrenceIndex;

    SELECT
        SourceOccurrenceIndex,
        TargetOccurrenceIndex,
        RelationshipTypeCode,
        AnchorRelationshipId,
        VisibilityMode,
        VisibilityTypeId,
        PermissionMode,
        PermissionCode
    FROM #OutgoingRows
    ORDER BY SourceOccurrenceIndex, TargetOccurrenceIndex;
END
GO

SET NOEXEC OFF;
GO
