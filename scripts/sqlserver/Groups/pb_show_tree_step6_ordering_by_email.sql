/****** Object:  StoredProcedure [dbo].[pb_show_tree_step6_ordering_by_email]    Script Date: 12/24/2026 11:53:27 AM ******/
SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO


CREATE PROCEDURE [dbo].[pb_show_tree_step6_ordering_by_email]
    @Email NVARCHAR(320)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @AccountId UNIQUEIDENTIFIER;
    SELECT @AccountId = a.AccountId
    FROM dbo.pb_accounts a
    WHERE a.Email = @Email;

    IF @AccountId IS NULL
    BEGIN
        RAISERROR('Account not found for email.', 16, 1);
        RETURN;
    END;

    SELECT N'Context' AS Section, @Email AS Email, @AccountId AS AccountId;

    IF OBJECT_ID('tempdb..#PlacementRoots') IS NOT NULL DROP TABLE #PlacementRoots;
    IF OBJECT_ID('tempdb..#LegacySystemRoots') IS NOT NULL DROP TABLE #LegacySystemRoots;
    IF OBJECT_ID('tempdb..#TopologyEdges') IS NOT NULL DROP TABLE #TopologyEdges;
    IF OBJECT_ID('tempdb..#WalkTopology') IS NOT NULL DROP TABLE #WalkTopology;
    IF OBJECT_ID('tempdb..#ScopedSystems') IS NOT NULL DROP TABLE #ScopedSystems;
    IF OBJECT_ID('tempdb..#GroupResolved') IS NOT NULL DROP TABLE #GroupResolved;
    IF OBJECT_ID('tempdb..#GraphEdges') IS NOT NULL DROP TABLE #GraphEdges;
    IF OBJECT_ID('tempdb..#WalkGraph') IS NOT NULL DROP TABLE #WalkGraph;
    IF OBJECT_ID('tempdb..#GraphNodes') IS NOT NULL DROP TABLE #GraphNodes;

    --------------------------------------------------------------------------------
    -- Roots
    --------------------------------------------------------------------------------
    SELECT
        p.ChildObjectType AS ObjectType,
        TRY_CONVERT(uniqueidentifier, p.ChildObjectId) AS ObjectId,
        ISNULL(p.PlacementRank, 999999) AS SortRank
    INTO #PlacementRoots
    FROM dbo.pb_account_object_placements p
    WHERE p.AccountId = @AccountId
      AND p.ParentObjectType = N'account'
      AND p.ChildObjectType IN (N'group', N'system', N'place')
      AND TRY_CONVERT(uniqueidentifier, p.ChildObjectId) IS NOT NULL;

    SELECT
        TRY_CONVERT(uniqueidentifier, sm.ObjectId) AS ObjectId,
        100000 + ROW_NUMBER() OVER (ORDER BY s.SystemName, TRY_CONVERT(uniqueidentifier, sm.ObjectId)) AS SortRank
    INTO #LegacySystemRoots
    FROM dbo.pb_object_memberships sm
    JOIN dbo.pb_system_membership_statuses sms
      ON sms.MembershipStatusId = sm.MembershipStatusId
    JOIN dbo.pb_systems s
      ON s.SystemId = TRY_CONVERT(uniqueidentifier, sm.ObjectId)
    WHERE sm.AccountId = @AccountId AND sm.ObjectType = N'system'
      AND sms.StatusName = N'Active';

    --------------------------------------------------------------------------------
    -- Topology edges
    --------------------------------------------------------------------------------
    CREATE TABLE #TopologyEdges
    (
        ParentObjectType NVARCHAR(32) NOT NULL,
        ParentObjectId UNIQUEIDENTIFIER NOT NULL,
        ChildObjectType NVARCHAR(32) NOT NULL,
        ChildObjectId UNIQUEIDENTIFIER NOT NULL,
        EdgeRank INT NOT NULL,
        EdgeSource NVARCHAR(64) NOT NULL
    );

    INSERT INTO #TopologyEdges (ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource)
    SELECT
        p.ParentObjectType,
        TRY_CONVERT(uniqueidentifier, p.ParentObjectId),
        p.ChildObjectType,
        TRY_CONVERT(uniqueidentifier, p.ChildObjectId),
        ISNULL(p.PlacementRank, 999999),
        N'placement'
    FROM dbo.pb_account_object_placements p
    WHERE p.AccountId = @AccountId
      AND p.ParentObjectType IN (N'account', N'group', N'system', N'place')
      AND p.ChildObjectType IN (N'group', N'system', N'place')
      AND TRY_CONVERT(uniqueidentifier, p.ParentObjectId) IS NOT NULL
      AND TRY_CONVERT(uniqueidentifier, p.ChildObjectId) IS NOT NULL;

    IF NOT EXISTS (SELECT 1 FROM #PlacementRoots)
    BEGIN
        INSERT INTO #TopologyEdges (ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource)
        SELECT
            N'account',
            @AccountId,
            N'system',
            l.ObjectId,
            l.SortRank,
            N'legacy-membership'
        FROM #LegacySystemRoots l
        WHERE NOT EXISTS
        (
            SELECT 1
            FROM #TopologyEdges e
            WHERE e.ParentObjectType = N'account'
              AND e.ParentObjectId = @AccountId
              AND e.ChildObjectType = N'system'
              AND e.ChildObjectId = l.ObjectId
        );
    END;

    ;WITH Walk AS
    (
        SELECT
            e.ParentObjectType,
            e.ParentObjectId,
            e.ChildObjectType AS ObjectType,
            e.ChildObjectId AS ObjectId,
            CAST(1 AS INT) AS Depth,
            CAST(
                RIGHT('000000' + CAST(e.EdgeRank AS VARCHAR(6)), 6) + N'|'
                + CASE e.ChildObjectType
                    WHEN N'group' THEN N'10'
                    WHEN N'place' THEN N'20'
                    WHEN N'system' THEN N'30'
                    ELSE N'99'
                  END + N'|'
                + e.ChildObjectType + N'|'
                + CONVERT(NVARCHAR(36), e.ChildObjectId)
                AS NVARCHAR(MAX)
            ) AS PathKey,
            CAST(
                N'|' + e.ChildObjectType + N':' + CONVERT(NVARCHAR(36), e.ChildObjectId) + N'|'
                AS NVARCHAR(MAX)
            ) AS Visited
        FROM #TopologyEdges e
        WHERE e.ParentObjectType = N'account'
          AND e.ParentObjectId = @AccountId

        UNION ALL

        SELECT
            e.ParentObjectType,
            e.ParentObjectId,
            e.ChildObjectType,
            e.ChildObjectId,
            w.Depth + 1,
            CAST(
                w.PathKey + N'.'
                + RIGHT('000000' + CAST(e.EdgeRank AS VARCHAR(6)), 6) + N'|'
                + CASE e.ChildObjectType
                    WHEN N'group' THEN N'10'
                    WHEN N'place' THEN N'20'
                    WHEN N'system' THEN N'30'
                    ELSE N'99'
                  END + N'|'
                + e.ChildObjectType + N'|'
                + CONVERT(NVARCHAR(36), e.ChildObjectId)
                AS NVARCHAR(MAX)
            ),
            CAST(
                w.Visited + e.ChildObjectType + N':' + CONVERT(NVARCHAR(36), e.ChildObjectId) + N'|'
                AS NVARCHAR(MAX)
            )
        FROM #TopologyEdges e
        JOIN Walk w
          ON e.ParentObjectType = w.ObjectType
         AND e.ParentObjectId = w.ObjectId
        WHERE w.Visited NOT LIKE N'%|' + e.ChildObjectType + N':' + CONVERT(NVARCHAR(36), e.ChildObjectId) + N'|%'
    )
    SELECT ParentObjectType, ParentObjectId, ObjectType, ObjectId, Depth, PathKey
    INTO #WalkTopology
    FROM Walk
    OPTION (MAXRECURSION 200);

    --------------------------------------------------------------------------------
    -- Item 1: system-scoped groups
    --------------------------------------------------------------------------------
    CREATE TABLE #GraphEdges
    (
        ParentObjectType NVARCHAR(32) NOT NULL,
        ParentObjectId UNIQUEIDENTIFIER NOT NULL,
        ChildObjectType NVARCHAR(32) NOT NULL,
        ChildObjectId UNIQUEIDENTIFIER NOT NULL,
        EdgeRank INT NOT NULL,
        ChildTypeOrder INT NOT NULL,
        EdgeSource NVARCHAR(64) NOT NULL
    );

    INSERT INTO #GraphEdges (ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, ChildTypeOrder, EdgeSource)
    SELECT DISTINCT
        te.ParentObjectType,
        te.ParentObjectId,
        te.ChildObjectType,
        te.ChildObjectId,
        te.EdgeRank,
        CASE te.ChildObjectType
            WHEN N'group' THEN 10
            WHEN N'place' THEN 20
            WHEN N'system' THEN 30
            ELSE 99
        END,
        te.EdgeSource
    FROM #TopologyEdges te;

    --------------------------------------------------------------------------------
    -- Item 2: system->group and group->group
    --------------------------------------------------------------------------------
    ;WITH GroupNodes AS
    (
        SELECT DISTINCT ge.ChildObjectId AS GroupId
        FROM #GraphEdges ge
        WHERE ge.ChildObjectType = N'group'

        UNION

        SELECT DISTINCT ge.ParentObjectId AS GroupId
        FROM #GraphEdges ge
        WHERE ge.ParentObjectType = N'group'
    )
    INSERT INTO #GraphEdges (ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, ChildTypeOrder, EdgeSource)
    SELECT
        N'group',
        gn.GroupId,
        N'member',
        m.MemberId,
        100000 + ROW_NUMBER() OVER (PARTITION BY gn.GroupId ORDER BY m.DisplayName, m.MemberId),
        40,
        N'group-membership'
    FROM GroupNodes gn
    JOIN dbo.pb_group_members gm
      ON gm.GroupId = gn.GroupId
    JOIN dbo.pb_members m
      ON m.MemberId = gm.MemberId
    WHERE NOT EXISTS
    (
        SELECT 1
        FROM #GraphEdges e
        WHERE e.ParentObjectType = N'group'
          AND e.ParentObjectId = gn.GroupId
          AND e.ChildObjectType = N'member'
          AND e.ChildObjectId = m.MemberId
    );

    -- Existing step-6 system-member expansion
    INSERT INTO #GraphEdges (ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, ChildTypeOrder, EdgeSource)
    SELECT
        N'system',
        s.ObjectId,
        N'member',
        m.MemberId,
        100000 + ROW_NUMBER() OVER (PARTITION BY s.ObjectId ORDER BY m.DisplayName, m.MemberId),
        40,
        N'system-member'
    FROM (SELECT DISTINCT wt.ObjectId FROM #WalkTopology wt WHERE wt.ObjectType = N'system') s
    JOIN dbo.pb_members m
      ON EXISTS (
        SELECT 1
        FROM dbo.pb_account_object_placements p
        WHERE p.AccountId = @AccountId
        AND p.ParentObjectType = 'system'
        AND TRY_CONVERT(uniqueidentifier, p.ParentObjectId) = s.ObjectId
        AND p.ChildObjectType = 'member'
        AND TRY_CONVERT(uniqueidentifier, p.ChildObjectId) = m.MemberId
    )
    WHERE NOT EXISTS
    (
        SELECT 1
        FROM #GraphEdges e
        WHERE e.ParentObjectType = N'system'
          AND e.ParentObjectId = s.ObjectId
          AND e.ChildObjectType = N'member'
          AND e.ChildObjectId = m.MemberId
    );

    --------------------------------------------------------------------------------
    -- Item 4: full walk and render with deterministic ordering
    --------------------------------------------------------------------------------
    ;WITH Walk AS
    (
        SELECT
            e.ParentObjectType,
            e.ParentObjectId,
            e.ChildObjectType AS ObjectType,
            e.ChildObjectId AS ObjectId,
            CAST(1 AS INT) AS Depth,
            CAST(
                RIGHT('000000' + CAST(e.EdgeRank AS VARCHAR(6)), 6) + N'|'
                + RIGHT('00' + CAST(e.ChildTypeOrder AS VARCHAR(2)), 2) + N'|'
                + e.ChildObjectType + N'|'
                + CONVERT(NVARCHAR(36), e.ChildObjectId)
                AS NVARCHAR(MAX)
            ) AS PathKey,
            CAST(
                N'|' + e.ChildObjectType + N':' + CONVERT(NVARCHAR(36), e.ChildObjectId) + N'|'
                AS NVARCHAR(MAX)
            ) AS Visited
        FROM #GraphEdges e
        WHERE e.ParentObjectType = N'account'
          AND e.ParentObjectId = @AccountId

        UNION ALL

        SELECT
            e.ParentObjectType,
            e.ParentObjectId,
            e.ChildObjectType,
            e.ChildObjectId,
            w.Depth + 1,
            CAST(
                w.PathKey + N'.'
                + RIGHT('000000' + CAST(e.EdgeRank AS VARCHAR(6)), 6) + N'|'
                + RIGHT('00' + CAST(e.ChildTypeOrder AS VARCHAR(2)), 2) + N'|'
                + e.ChildObjectType + N'|'
                + CONVERT(NVARCHAR(36), e.ChildObjectId)
                AS NVARCHAR(MAX)
            ),
            CAST(
                w.Visited + e.ChildObjectType + N':' + CONVERT(NVARCHAR(36), e.ChildObjectId) + N'|'
                AS NVARCHAR(MAX)
            )
        FROM #GraphEdges e
        JOIN Walk w
          ON e.ParentObjectType = w.ObjectType
         AND e.ParentObjectId = w.ObjectId
        WHERE w.Visited NOT LIKE N'%|' + e.ChildObjectType + N':' + CONVERT(NVARCHAR(36), e.ChildObjectId) + N'|%'
    )
    SELECT ParentObjectType, ParentObjectId, ObjectType, ObjectId, Depth, PathKey
    INTO #WalkGraph
    FROM Walk
    OPTION (MAXRECURSION 200);

    ;WITH RawNodes AS
    (
        SELECT N'account' AS ObjectType, @AccountId AS ObjectId
        UNION
        SELECT ge.ParentObjectType, ge.ParentObjectId FROM #GraphEdges ge
        UNION
        SELECT ge.ChildObjectType, ge.ChildObjectId FROM #GraphEdges ge
    )
    SELECT
        rn.ObjectType,
        rn.ObjectId,
        DisplayName =
            CASE
                WHEN rn.ObjectType = N'account' THEN @Email
                WHEN rn.ObjectType = N'system'  THEN s.SystemName
                WHEN rn.ObjectType = N'group'   THEN g.GroupName
                WHEN rn.ObjectType = N'place'   THEN pl.PlaceName
                WHEN rn.ObjectType = N'member'  THEN m.DisplayName
                ELSE N'(unsupported type)'
            END,
        NodeLabel =
            CASE
                WHEN rn.ObjectType = N'account' THEN N'Account'
                WHEN rn.ObjectType = N'system'  THEN N'System: ' + ISNULL(s.SystemName, N'(missing system)')
                WHEN rn.ObjectType = N'group'   THEN N'Group: '  + ISNULL(g.GroupName, N'(missing group)')
                WHEN rn.ObjectType = N'place'   THEN N'Place: '  + ISNULL(pl.PlaceName, N'(missing place)')
                WHEN rn.ObjectType = N'member'  THEN N'Member: ' + ISNULL(m.DisplayName, N'(missing member)')
                ELSE rn.ObjectType + N': ' + CONVERT(NVARCHAR(36), rn.ObjectId)
            END
    INTO #GraphNodes
    FROM RawNodes rn
    LEFT JOIN dbo.pb_systems s
      ON rn.ObjectType = N'system'
     AND s.SystemId = rn.ObjectId
    LEFT JOIN dbo.pb_groups g
      ON rn.ObjectType = N'group'
     AND g.GroupId = rn.ObjectId
    LEFT JOIN dbo.pb_places pl
      ON rn.ObjectType = N'place'
     AND pl.PlaceId = rn.ObjectId
    LEFT JOIN dbo.pb_members m
      ON rn.ObjectType = N'member'
     AND m.MemberId = rn.ObjectId;

    --------------------------------------------------------------------------------
    -- Outputs
    --------------------------------------------------------------------------------
    SELECT
        N'RootMode' AS Section,
        CASE WHEN EXISTS (SELECT 1 FROM #PlacementRoots) THEN N'placement' ELSE N'legacy' END AS ModeUsed;

    SELECT
        N'OrderingAudit' AS Section,
        ge.ParentObjectType,
        ge.ParentObjectId,
        ge.ChildObjectType,
        ge.ChildObjectId,
        ge.EdgeRank,
        ge.ChildTypeOrder,
        ge.EdgeSource,
        gn.DisplayName AS ChildDisplayName
    FROM #GraphEdges ge
    LEFT JOIN #GraphNodes gn
      ON gn.ObjectType = ge.ChildObjectType
     AND gn.ObjectId = ge.ChildObjectId
    ORDER BY
        ge.ParentObjectType,
        ge.ParentObjectId,
        ge.EdgeRank,
        ge.ChildTypeOrder,
        gn.DisplayName,
        ge.ChildObjectId;

    SELECT
        N'HierarchyPreview' AS Section,
        CASE WHEN wg.Depth = 1 THEN N'├── ' ELSE REPLICATE(N'    ', wg.Depth - 1) + N'└── ' END
        + gn.NodeLabel AS TreeLine,
        wg.PathKey
    FROM #WalkGraph wg
    JOIN #GraphNodes gn
      ON gn.ObjectType = wg.ObjectType
     AND gn.ObjectId = wg.ObjectId
    ORDER BY wg.PathKey;
END

GO


