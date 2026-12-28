-- Current canonical SQL module: dbo.pb_show_tree_step5_topology_seed_builder.
-- Source: verified Step 37i SSMS export.
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.pb_show_tree_step5_topology_seed_builder
                @AccountId uniqueidentifier
            AS
            BEGIN

                SET NOCOUNT ON;
                SET XACT_ABORT ON;

                IF @AccountId IS NULL
                    THROW 51050, 'AccountId is required.', 1;

                SELECT
                    CAST(N'edge' AS nvarchar(8)) AS RowKind,
                    CAST(p.ParentObjectType AS nvarchar(32))
                        AS ParentObjectType,
                    TRY_CONVERT
                    (
                        uniqueidentifier,
                        p.ParentObjectId
                    ) AS ParentObjectId,
                    CAST(p.ChildObjectType AS nvarchar(32))
                        AS ChildObjectType,
                    TRY_CONVERT
                    (
                        uniqueidentifier,
                        p.ChildObjectId
                    ) AS ChildObjectId,
                    ISNULL(p.PlacementRank, 999999) AS EdgeRank,
                    CAST(N'placement' AS nvarchar(64)) AS EdgeSource,
                    CAST(NULL AS uniqueidentifier) AS SystemId,
                    CAST(NULL AS nvarchar(max)) AS EdgeLabel

                FROM dbo.pb_account_object_placements p

                WHERE p.AccountId = @AccountId
                  AND p.ParentObjectType IN
                      (N'account', N'system', N'group', N'place')
                  AND p.ChildObjectType IN
                      (N'system', N'group', N'place')
                  AND TRY_CONVERT
                      (uniqueidentifier, p.ParentObjectId) IS NOT NULL
                  AND TRY_CONVERT
                      (uniqueidentifier, p.ChildObjectId) IS NOT NULL

                UNION ALL

                SELECT
                    CAST(N'label' AS nvarchar(8)),
                    CAST(NULL AS nvarchar(32)),
                    CAST(NULL AS uniqueidentifier),
                    CAST(NULL AS nvarchar(32)),
                    CAST(NULL AS uniqueidentifier),
                    CAST(NULL AS int),
                    CAST(NULL AS nvarchar(64)),
                    ObjectId,
                    EdgeLabel

                FROM dbo.pb_relationship_labels_for_account(@AccountId)

                WHERE ObjectType = N'system';

            END;
GO
