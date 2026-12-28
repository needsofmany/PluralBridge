-- Current canonical SQL module: dbo.pb_show_tree_step5_final_graph_walk_and_node_labeler.
-- Source: verified Step 37i SSMS export.
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[pb_show_tree_step5_final_graph_walk_and_node_labeler]
    @AccountId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @AccountId IS NULL
    BEGIN
        RAISERROR('@AccountId is required.', 16, 1);
        RETURN;
    END;

    IF OBJECT_ID('tempdb..#GraphEdges') IS NULL
    BEGIN
        RAISERROR(
            '#GraphEdges must exist before calling final graph walk + node labeler.',
            16, 1
        );
        RETURN;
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
                RIGHT(
                    '00' + CAST(
                        CASE e.ChildObjectType
                            WHEN N'member' THEN 10
                            WHEN N'group'  THEN 20
                            WHEN N'system' THEN 30
                            WHEN N'place'  THEN 40
                            ELSE 99
                        END
                    AS VARCHAR(2)), 2
                )
                + N'|'
                + RIGHT(
                    '000000'
                    + CAST(ISNULL(e.EdgeRank, 999999) AS VARCHAR(6)),
                    6
                )
                + N'|' + e.ChildObjectType
                + N'|' + CONVERT(NVARCHAR(36), e.ChildObjectId)
                AS NVARCHAR(MAX)
            ) AS PathKey,
            CAST(
                N'|' + e.ChildObjectType + N':'
                + CONVERT(NVARCHAR(36), e.ChildObjectId) + N'|'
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
                + RIGHT(
                    '00' + CAST(
                        CASE e.ChildObjectType
                            WHEN N'member' THEN 10
                            WHEN N'group'  THEN 20
                            WHEN N'system' THEN 30
                            WHEN N'place'  THEN 40
                            ELSE 99
                        END
                    AS VARCHAR(2)), 2
                )
                + N'|'
                + RIGHT(
                    '000000'
                    + CAST(ISNULL(e.EdgeRank, 999999) AS VARCHAR(6)),
                    6
                )
                + N'|' + e.ChildObjectType
                + N'|' + CONVERT(NVARCHAR(36), e.ChildObjectId)
                AS NVARCHAR(MAX)
            ),
            CAST(
                w.Visited + e.ChildObjectType + N':'
                + CONVERT(NVARCHAR(36), e.ChildObjectId) + N'|'
                AS NVARCHAR(MAX)
            )
        FROM #GraphEdges e
        JOIN Walk w
          ON e.ParentObjectType = w.ObjectType
         AND e.ParentObjectId = w.ObjectId
        WHERE w.Visited NOT LIKE
            N'%|' + e.ChildObjectType + N':'
            + CONVERT(NVARCHAR(36), e.ChildObjectId) + N'|%'
    )
    INSERT INTO #WalkGraph
    (
        ParentObjectType,
        ParentObjectId,
        ObjectType,
        ObjectId,
        Depth,
        PathKey
    )
    SELECT
        ParentObjectType,
        ParentObjectId,
        ObjectType,
        ObjectId,
        Depth,
        PathKey
    FROM Walk
    OPTION (MAXRECURSION 200);

    -- All node kinds use the same account-scoped directional labels.
    ;WITH AnchorLabels AS
    (
        SELECT ObjectType, ObjectId, EdgeLabel
        FROM dbo.pb_relationship_labels_for_account(@AccountId)
    ),
    RawNodes AS
    (
        SELECT N'account' AS ObjectType, @AccountId AS ObjectId

        UNION

        SELECT ge.ParentObjectType, ge.ParentObjectId
        FROM #GraphEdges ge

        UNION

        SELECT ge.ChildObjectType, ge.ChildObjectId
        FROM #GraphEdges ge
    )
    INSERT INTO #GraphNodes (ObjectType, ObjectId, NodeLabel)
    SELECT
        rn.ObjectType,
        rn.ObjectId,
        NodeLabel =
            CASE
                WHEN rn.ObjectType = N'account' THEN N'Account'

                WHEN rn.ObjectType = N'system' THEN
                    (
                        CASE
                            WHEN EXISTS
                            (
                                SELECT 1
                                FROM #GraphEdges p
                                WHERE p.ParentObjectType = N'system'
                                  AND p.ChildObjectType = N'system'
                                  AND p.ChildObjectId = rn.ObjectId
                            )
                            THEN N'Child System: '
                            ELSE N'System: '
                        END
                        + ISNULL(s.SystemName, N'(missing system)')
                        + CASE
                            WHEN al.EdgeLabel IS NOT NULL
                             AND LTRIM(RTRIM(al.EdgeLabel)) <> N''
                            THEN N' (' + al.EdgeLabel + N')'
                            ELSE N''
                          END
                    )

                WHEN rn.ObjectType = N'group' THEN
                    N'Group: ' + ISNULL(g.GroupName, N'(missing group)')
                    + CASE
                        WHEN al.EdgeLabel IS NOT NULL
                         AND LTRIM(RTRIM(al.EdgeLabel)) <> N''
                        THEN N' (' + al.EdgeLabel + N')'
                        ELSE N''
                      END

                WHEN rn.ObjectType = N'place' THEN
                    N'Place: ' + ISNULL(pl.PlaceName, N'(missing place)')
                    + CASE
                        WHEN al.EdgeLabel IS NOT NULL
                         AND LTRIM(RTRIM(al.EdgeLabel)) <> N''
                        THEN N' (' + al.EdgeLabel + N')'
                        ELSE N''
                      END

                WHEN rn.ObjectType = N'member' THEN
                    N'Member: ' + ISNULL(m.DisplayName, N'(missing member)')
                    + CASE
                        WHEN al.EdgeLabel IS NOT NULL
                         AND LTRIM(RTRIM(al.EdgeLabel)) <> N''
                        THEN N' (' + al.EdgeLabel + N')'
                        ELSE N''
                      END

                ELSE
                    rn.ObjectType + N':'
                    + CONVERT(NVARCHAR(36), rn.ObjectId)
            END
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
     AND m.MemberId = rn.ObjectId
    LEFT JOIN AnchorLabels al
      ON rn.ObjectType IN (N'system', N'group', N'place', N'member')
     AND al.ObjectType COLLATE Latin1_General_100_BIN2
         = rn.ObjectType COLLATE Latin1_General_100_BIN2
     AND al.ObjectId = rn.ObjectId;
END;
GO
