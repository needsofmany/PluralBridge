-- Verify fronting anchor context after 017_front_history_anchor_context.sql.
-- This script has not been executed.
-- Database: PluralBridgeChap2SafeSpine.
--
-- Reads of the anchor columns, and the rolled-back write probe, go through
-- sys.sp_executesql. This batch compiles when the columns are absent and
-- reports that state instead of failing with Msg 207. The probe parameters
-- are the selected member and anchor ids.
--
-- The catalog results are column shape, the anchor check, the system
-- foreign key, and the one-open-interval index. The data results are
-- backfill agreement and unresolved rows whose SystemId and anchor are
-- all null.
-- The write probe inserts and closes intervals for one existing member
-- and always rolls back. It needs one system, one group, and one place.
-- A missing object skips the probe and reports why.
-- Isolated tests do not run this script and do not prove these constraints.

SET NOCOUNT ON;
SET XACT_ABORT ON;

IF @@TRANCOUNT <> 0
    THROW 50000, 'Stop: run this script outside a transaction.', 1;

IF DB_NAME() <> N'PluralBridgeChap2SafeSpine'
    THROW 50000, 'Stop: set the query window database dropdown to PluralBridgeChap2SafeSpine.', 1;

SELECT
    c.name AS ColumnName,
    TYPE_NAME(c.system_type_id) AS TypeName,
    c.max_length,
    c.is_nullable
FROM sys.columns AS c
WHERE c.object_id = OBJECT_ID(N'dbo.pb_front_history')
  AND c.name IN (N'SystemId', N'AnchorObjectType', N'AnchorObjectId')
ORDER BY c.column_id;

SELECT
    cc.name AS ConstraintName,
    cc.definition,
    cc.is_disabled,
    cc.is_not_trusted
FROM sys.check_constraints AS cc
WHERE cc.parent_object_id = OBJECT_ID(N'dbo.pb_front_history')
  AND cc.name = N'CK_pb_front_history_AnchorContext';

SELECT
    fk.name AS ForeignKeyName,
    fk.is_disabled,
    fk.is_not_trusted
FROM sys.foreign_keys AS fk
WHERE fk.parent_object_id = OBJECT_ID(N'dbo.pb_front_history')
  AND fk.name = N'FK_pb_front_history_pb_systems';

SELECT
    i.name AS IndexName,
    i.is_unique,
    i.has_filter,
    i.filter_definition
FROM sys.indexes AS i
WHERE i.object_id = OBJECT_ID(N'dbo.pb_front_history')
  AND i.name = N'UQ_pb_front_history_OneOpenInterval';

DECLARE @TypeName sysname;
DECLARE @TypeLength smallint;
DECLARE @TypeNullable bit;
DECLARE @IdName sysname;
DECLARE @IdLength smallint;
DECLARE @IdNullable bit;

SELECT
    @TypeName = TYPE_NAME(c.system_type_id),
    @TypeLength = c.max_length,
    @TypeNullable = c.is_nullable
FROM sys.columns AS c
WHERE c.object_id = OBJECT_ID(N'dbo.pb_front_history')
  AND c.name = N'AnchorObjectType';

SELECT
    @IdName = TYPE_NAME(c.system_type_id),
    @IdLength = c.max_length,
    @IdNullable = c.is_nullable
FROM sys.columns AS c
WHERE c.object_id = OBJECT_ID(N'dbo.pb_front_history')
  AND c.name = N'AnchorObjectId';

IF @TypeName IS NULL OR @IdName IS NULL
BEGIN
    SELECT N'Anchor columns are not both present. Run 017_front_history_anchor_context.sql before this verification.' AS Verification;
    RETURN;
END;

IF @TypeName <> N'nvarchar'
   OR @TypeLength <> 128
   OR @TypeNullable <> 1
   OR @IdName <> N'nvarchar'
   OR @IdLength <> 256
   OR @IdNullable <> 1
BEGIN
    SELECT N'An anchor column is not nvarchar(64) NULL or nvarchar(128) NULL. The write probe was not run.' AS Verification;
    RETURN;
END;

EXEC sys.sp_executesql
    N'SELECT
          SUM(CASE
              WHEN SystemId IS NOT NULL
               AND AnchorObjectType COLLATE Latin1_General_100_BIN2 = N''system''
               AND TRY_CONVERT(uniqueidentifier, AnchorObjectId) = SystemId
              THEN 1 ELSE 0 END) AS SystemAnchorsMatchingSystemId,
          SUM(CASE
              WHEN SystemId IS NOT NULL
               AND (
                   AnchorObjectType IS NULL
                   OR AnchorObjectType COLLATE Latin1_General_100_BIN2 <> N''system''
                   OR TRY_CONVERT(uniqueidentifier, AnchorObjectId) <> SystemId
               )
              THEN 1 ELSE 0 END) AS SystemIdRowsWithoutMatchingAnchor,
          SUM(CASE
              WHEN SystemId IS NULL
               AND AnchorObjectType IS NULL
               AND AnchorObjectId IS NULL
              THEN 1 ELSE 0 END) AS UnresolvedRows
      FROM dbo.pb_front_history;

      SELECT
          FrontHistoryId,
          MemberId,
          StartTimeMs,
          EndTimeMs,
          IsLive,
          ImportedAtUtc
      FROM dbo.pb_front_history
      WHERE SystemId IS NULL
        AND AnchorObjectType IS NULL
        AND AnchorObjectId IS NULL
      ORDER BY StartTimeMs, FrontHistoryId;';

DECLARE @MemberId uniqueidentifier;
DECLARE @MemberSystemId uniqueidentifier;
DECLARE @SystemId uniqueidentifier;
DECLARE @GroupId uniqueidentifier;
DECLARE @PlaceId uniqueidentifier;

SELECT TOP (1)
    @MemberId = MemberId,
    @MemberSystemId = SystemId
FROM dbo.pb_members
WHERE NOT EXISTS
(
    SELECT 1
    FROM dbo.pb_front_history AS history
    WHERE history.MemberId = pb_members.MemberId
      AND history.EndTimeMs IS NULL
      AND history.IsLive = 1
)
ORDER BY MemberId;

SELECT TOP (1) @SystemId = SystemId FROM dbo.pb_systems ORDER BY SystemId;
SELECT TOP (1) @GroupId = GroupId FROM dbo.pb_groups ORDER BY GroupId;
SELECT TOP (1) @PlaceId = PlaceId FROM dbo.pb_places ORDER BY PlaceId;

IF @MemberId IS NULL OR @SystemId IS NULL OR @GroupId IS NULL OR @PlaceId IS NULL
BEGIN
    SELECT
        CASE WHEN @MemberId IS NULL THEN N'missing member without an open live interval' ELSE N'member available' END AS MemberProbe,
        CASE WHEN @SystemId IS NULL THEN N'missing system' ELSE N'system available' END AS SystemProbe,
        CASE WHEN @GroupId IS NULL THEN N'missing group' ELSE N'group available' END AS GroupProbe,
        CASE WHEN @PlaceId IS NULL THEN N'missing place' ELSE N'place available' END AS PlaceProbe;
    RETURN;
END;

BEGIN TRY
    BEGIN TRANSACTION;

    EXEC sys.sp_executesql
        N'DECLARE @SystemHistoryId uniqueidentifier = NEWID();
          DECLARE @GroupHistoryId uniqueidentifier = NEWID();

          INSERT INTO dbo.pb_front_history
          (
              FrontHistoryId,
              SystemId,
              AnchorObjectType,
              AnchorObjectId,
              MemberId,
              StartTimeMs,
              EndTimeMs,
              IsLive,
              IsCustom,
              ImportedAtUtc,
              CreatedAtUtc
          )
          VALUES
          (
              @SystemHistoryId,
              @SystemId,
              N''system'',
              CONVERT(nvarchar(36), @SystemId),
              @MemberId,
              1,
              NULL,
              1,
              0,
              SYSUTCDATETIME(),
              SYSUTCDATETIME()
          );

          UPDATE dbo.pb_front_history
          SET EndTimeMs = 2,
              IsLive = 0,
              UpdatedAtUtc = SYSUTCDATETIME()
          WHERE MemberId = @MemberId
            AND EndTimeMs IS NULL
            AND IsLive = 1;

          IF NOT EXISTS
          (
              SELECT 1
              FROM dbo.pb_front_history
              WHERE FrontHistoryId = @SystemHistoryId
                AND MemberId = @MemberId
                AND StartTimeMs = 1
                AND EndTimeMs = 2
                AND IsLive = 0
                AND SystemId = @SystemId
                AND AnchorObjectType = N''system''
                AND TRY_CONVERT(uniqueidentifier, AnchorObjectId) = @SystemId
          )
              THROW 50000, ''Stop: closing by member did not keep the system anchor.'', 1;

          INSERT INTO dbo.pb_front_history
          (
              FrontHistoryId,
              SystemId,
              AnchorObjectType,
              AnchorObjectId,
              MemberId,
              StartTimeMs,
              EndTimeMs,
              IsLive,
              IsCustom,
              ImportedAtUtc,
              CreatedAtUtc
          )
          VALUES
          (
              @GroupHistoryId,
              @MemberSystemId,
              N''group'',
              CONVERT(nvarchar(36), @GroupId),
              @MemberId,
              3,
              NULL,
              1,
              0,
              SYSUTCDATETIME(),
              SYSUTCDATETIME()
          );

          UPDATE dbo.pb_front_history
          SET EndTimeMs = 4,
              IsLive = 0,
              UpdatedAtUtc = SYSUTCDATETIME()
          WHERE MemberId = @MemberId
            AND EndTimeMs IS NULL
            AND IsLive = 1;

          IF NOT EXISTS
          (
              SELECT 1
              FROM dbo.pb_front_history
              WHERE FrontHistoryId = @GroupHistoryId
                AND MemberId = @MemberId
                AND (
                    (SystemId IS NULL AND @MemberSystemId IS NULL)
                    OR SystemId = @MemberSystemId
                )
                AND AnchorObjectType = N''group''
                AND TRY_CONVERT(uniqueidentifier, AnchorObjectId) = @GroupId
                AND EndTimeMs = 4
                AND IsLive = 0
          )
              THROW 50000, ''Stop: closing by member did not keep the group anchor.'', 1;

          INSERT INTO dbo.pb_front_history
          (
              SystemId,
              AnchorObjectType,
              AnchorObjectId,
              MemberId,
              StartTimeMs,
              EndTimeMs,
              IsLive,
              IsCustom,
              ImportedAtUtc,
              CreatedAtUtc
          )
          VALUES
          (
              @MemberSystemId,
              N''place'',
              CONVERT(nvarchar(36), @PlaceId),
              @MemberId,
              5,
              NULL,
              1,
              0,
              SYSUTCDATETIME(),
              SYSUTCDATETIME()
          );

          IF NOT EXISTS
          (
              SELECT 1
              FROM dbo.pb_front_history
              WHERE MemberId = @MemberId
                AND EndTimeMs IS NULL
                AND IsLive = 1
                AND AnchorObjectType = N''place''
                AND TRY_CONVERT(uniqueidentifier, AnchorObjectId) = @PlaceId
          )
              THROW 50000, ''Stop: the place anchor was not stored on the open interval.'', 1;',
        N'@MemberId uniqueidentifier, @MemberSystemId uniqueidentifier, @SystemId uniqueidentifier, @GroupId uniqueidentifier, @PlaceId uniqueidentifier',
        @MemberId = @MemberId,
        @MemberSystemId = @MemberSystemId,
        @SystemId = @SystemId,
        @GroupId = @GroupId,
        @PlaceId = @PlaceId;

    SELECT
        N'Write probe matched. This transaction rolls back.' AS Probe,
        @MemberId AS MemberId,
        @MemberSystemId AS MemberSystemId,
        @SystemId AS SystemAnchorId,
        @GroupId AS GroupAnchorId,
        @PlaceId AS PlaceAnchorId;

    ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
