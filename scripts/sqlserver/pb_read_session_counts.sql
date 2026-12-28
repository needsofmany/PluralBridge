/****** Object:  StoredProcedure [dbo].[pb_read_session_counts]    Script Date: 12/28/2026 2:03:39 AM ******/
SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO

-- PluralBridge: Stage 1, Session count reader, CTE implementation.
-- Execute in the same development database as version 2.
CREATE   PROCEDURE [dbo].[pb_read_session_counts]
    @AccountId uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    IF @AccountId IS NULL OR NOT EXISTS
        (SELECT 1 FROM dbo.pb_accounts WHERE AccountId = @AccountId)
        THROW 50001, 'A valid AccountId is required.', 1;

    -- Type 1 = system, 2 = group, 3 = place. Distinct per type and object ID.
    ;WITH AuthorizedAnchors AS
    (
        SELECT DISTINCT
            AnchorType = CASE om.ObjectType
                WHEN N'system' THEN 1 WHEN N'group' THEN 2 WHEN N'place' THEN 3 END,
            AnchorId = TRY_CONVERT(uniqueidentifier, om.ObjectId)
        FROM dbo.pb_object_memberships AS om
        INNER JOIN dbo.pb_system_membership_statuses AS s
            ON s.MembershipStatusId = om.MembershipStatusId
        WHERE om.AccountId = @AccountId
          AND om.ObjectType IN (N'system', N'group', N'place')
          AND s.StatusName = N'Active'
          AND TRY_CONVERT(uniqueidentifier, om.ObjectId) IS NOT NULL
    ),
    AnchorCounts AS
    (
        SELECT
            [systems] = COALESCE(SUM(CONVERT(bigint, CASE WHEN AnchorType = 1 THEN 1 ELSE 0 END)), 0),
            [groups] = COALESCE(SUM(CONVERT(bigint, CASE WHEN AnchorType = 2 THEN 1 ELSE 0 END)), 0),
            [places] = COALESCE(SUM(CONVERT(bigint, CASE WHEN AnchorType = 3 THEN 1 ELSE 0 END)), 0)
        FROM AuthorizedAnchors
    ),
    AuthorizedMembers AS
    (
        SELECT DISTINCT m.MemberId
        FROM dbo.pb_members AS m
        INNER JOIN dbo.pb_account_object_placements AS p
            ON p.ChildObjectType = N'member'
           AND TRY_CONVERT(uniqueidentifier, p.ChildObjectId) = m.MemberId
        INNER JOIN AuthorizedAnchors AS a
            ON a.AnchorId = TRY_CONVERT(uniqueidentifier, p.ParentObjectId)
           AND a.AnchorType = CASE p.ParentObjectType
               WHEN N'system' THEN 1 WHEN N'group' THEN 2 WHEN N'place' THEN 3 END
        WHERE p.AccountId = @AccountId
    ),
    AuthorizedBatches AS
    (
        SELECT DISTINCT sim.ImportBatchId
        FROM dbo.pb_source_id_map AS sim
        INNER JOIN AuthorizedAnchors AS a
            ON a.AnchorType = 1
           AND a.AnchorId = TRY_CONVERT(uniqueidentifier, sim.PluralBridgeId)
        WHERE sim.ImportBatchId IS NOT NULL
    )
    SELECT
        [systems] = ac.[systems],
        [groups] = ac.[groups],
        [places] = ac.[places],
        [members] = (SELECT COUNT_BIG(*) FROM AuthorizedMembers),
        [privacyBuckets] = (
            SELECT COUNT_BIG(DISTINCT pb.PrivacyBucketId)
            FROM dbo.pb_privacy_buckets AS pb
            WHERE pb.SystemId IN (SELECT AnchorId FROM AuthorizedAnchors WHERE AnchorType = 1)),
        [customFields] = (
            SELECT COUNT_BIG(DISTINCT cf.CustomFieldId)
            FROM dbo.pb_custom_fields AS cf WHERE cf.AccountId = @AccountId),
        [frontHistory] = (
            SELECT COUNT_BIG(DISTINCT fh.FrontHistoryId)
            FROM dbo.pb_front_history AS fh WHERE fh.AccountId = @AccountId),
        [importBatches] = (SELECT COUNT_BIG(*) FROM AuthorizedBatches),
        [sourceRecords] = (
            SELECT COUNT_BIG(DISTINCT sr.SourceRecordId)
            FROM dbo.pb_source_records AS sr
            WHERE sr.ImportBatchId IN (SELECT ImportBatchId FROM AuthorizedBatches)),
        [sourceIdMappings] = (
            SELECT COUNT_BIG(DISTINCT sim.SourceIdMapId)
            FROM dbo.pb_source_id_map AS sim
            WHERE sim.ImportBatchId IN (SELECT ImportBatchId FROM AuthorizedBatches)),
        [sourceSystems] = (
            SELECT COUNT_BIG(DISTINCT ss.SourceSystemCode)
            FROM dbo.pb_source_systems AS ss
            WHERE ss.SourceSystemCode IN (
                SELECT sim.SourceSystemCode
                FROM dbo.pb_source_id_map AS sim
                WHERE sim.SourceSystemCode IS NOT NULL
                  AND sim.ImportBatchId IN (SELECT ImportBatchId FROM AuthorizedBatches)))
    FROM AnchorCounts AS ac;
END;

GO


