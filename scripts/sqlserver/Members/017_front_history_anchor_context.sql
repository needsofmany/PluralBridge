-- Add anchor context to dbo.pb_front_history.
-- The first execution failed at compile time with Msg 207 before any
-- change was made. This corrected script has not been executed.
-- Database: PluralBridgeChap2SafeSpine.
--
-- Representation follows 003_pb_member_write_audit_anchor_context.sql:
-- AnchorObjectType nvarchar(64) NULL and AnchorObjectId nvarchar(128) NULL.
-- A single AnchorId cannot reference pb_systems, pb_groups, and pb_places.
-- SystemId stays nullable, with FK_pb_front_history_pb_systems, as the
-- deprecated compatibility column. This script does not drop it.
--
-- SQL Server binds column names for the whole batch before it runs.
-- Statements that read or write the new columns are nvarchar batches
-- passed to sys.sp_executesql after the columns exist, inside this
-- transaction. Values cross that boundary as parameters.
--
-- Neither column, or both columns with the expected definition, can be
-- rerun. One column without the other, or a column whose type, length,
-- or nullability differs, is reported and left unchanged.
--
-- Both anchor columns null, with SystemId null, is a preserved unresolved
-- row. A system anchor requires SystemId equal to that anchor. A group or
-- place anchor may keep the member's SystemId, including null. No anchor
-- is taken from placement.
--
-- Backfill sets AnchorObjectType to system and AnchorObjectId to the
-- existing SystemId wherever SystemId is present and both anchor columns
-- are null. History ids, members, timestamps, flags, import metadata,
-- SystemId, and pb_front_history_members rows are not modified.
--
-- Deployment order:
-- 1. Run this script.
-- 2. Run scripts/sqlserver/Diagnostics/Fronting/02_verify_front_history_anchor.sql.
-- 3. Re-apply 012_profile_seed_result_capture.sql, or 015 when that
--    expansion deployment is the one being installed. Both procedure
--    sources now match an open interval by member only.
-- 4. Start the application build that writes the anchor columns.
--    That build's front-history read also selects the new columns.
--
-- Recovery is 017_front_history_anchor_context_recovery.sql. Return to the
-- previous application build before running it.

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;

DECLARE @ScriptTransaction bit = 0;
DECLARE @Committed bit = 0;

BEGIN TRY
    IF @@TRANCOUNT <> 0
        THROW 50000, 'Stop: this script must not run inside an existing transaction.', 1;

    IF DB_NAME() <> N'PluralBridgeChap2SafeSpine'
        THROW 50000, 'Stop: set the query window database dropdown to PluralBridgeChap2SafeSpine.', 1;

    IF OBJECT_ID(N'dbo.pb_front_history', N'U') IS NULL
        THROW 50000, 'Stop: dbo.pb_front_history was not found.', 1;

    IF COL_LENGTH(N'dbo.pb_front_history', N'SystemId') IS NULL
        THROW 50000, 'Stop: dbo.pb_front_history.SystemId was not found.', 1;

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

    DECLARE @TypeExists bit = CASE WHEN @TypeName IS NULL THEN 0 ELSE 1 END;
    DECLARE @IdExists bit = CASE WHEN @IdName IS NULL THEN 0 ELSE 1 END;

    IF @TypeExists <> @IdExists
    BEGIN
        SELECT
            c.name AS ColumnName,
            TYPE_NAME(c.system_type_id) AS TypeName,
            c.max_length,
            c.is_nullable
        FROM sys.columns AS c
        WHERE c.object_id = OBJECT_ID(N'dbo.pb_front_history')
          AND c.name IN (N'AnchorObjectType', N'AnchorObjectId')
        ORDER BY c.column_id;

        THROW 50000, 'Stop: AnchorObjectType and AnchorObjectId must already exist together or both be absent. The result shows the column that is present. Neither column was changed.', 1;
    END;

    IF @TypeExists = 1
       AND (
           @TypeName <> N'nvarchar'
           OR @TypeLength <> 128
           OR @TypeNullable <> 1
           OR @IdName <> N'nvarchar'
           OR @IdLength <> 256
           OR @IdNullable <> 1
       )
    BEGIN
        SELECT
            c.name AS ColumnName,
            TYPE_NAME(c.system_type_id) AS TypeName,
            c.max_length,
            c.is_nullable
        FROM sys.columns AS c
        WHERE c.object_id = OBJECT_ID(N'dbo.pb_front_history')
          AND c.name IN (N'AnchorObjectType', N'AnchorObjectId')
        ORDER BY c.column_id;

        THROW 50000, 'Stop: an anchor column is not nvarchar(64) NULL or nvarchar(128) NULL. Neither column was changed.', 1;
    END;

    BEGIN TRANSACTION;
    SET @ScriptTransaction = 1;

    DECLARE @RowsBefore bigint;
    DECLARE @PreservedBefore int;
    DECLARE @AssociationsBefore int;

    SELECT
        @RowsBefore = COUNT_BIG(*),
        @PreservedBefore = CHECKSUM_AGG(CHECKSUM(
            FrontHistoryId,
            SystemId,
            MemberId,
            StartTimeMs,
            EndTimeMs,
            IsLive,
            IsCustom,
            CustomStatus,
            LastOperationTimeMs,
            ImportedAtUtc,
            CreatedAtUtc,
            UpdatedAtUtc))
    FROM dbo.pb_front_history WITH (UPDLOCK, HOLDLOCK, TABLOCKX);

    SELECT
        @AssociationsBefore = CHECKSUM_AGG(CHECKSUM(
            FrontHistoryMemberId,
            FrontHistoryId,
            MemberId,
            MemberRank,
            CreatedAtUtc))
    FROM dbo.pb_front_history_members WITH (UPDLOCK, HOLDLOCK);

    IF @TypeExists = 0
    BEGIN
        ALTER TABLE dbo.pb_front_history
            ADD AnchorObjectType nvarchar(64) NULL,
                AnchorObjectId nvarchar(128) NULL;
    END;

    DECLARE @HalfSet int;
    EXEC sys.sp_executesql
        N'SELECT @HalfSet = COUNT(*)
          FROM dbo.pb_front_history WITH (UPDLOCK, HOLDLOCK)
          WHERE (AnchorObjectType IS NULL AND AnchorObjectId IS NOT NULL)
             OR (AnchorObjectType IS NOT NULL AND AnchorObjectId IS NULL);',
        N'@HalfSet int OUTPUT',
        @HalfSet = @HalfSet OUTPUT;

    IF @HalfSet > 0
    BEGIN
        EXEC sys.sp_executesql
            N'SELECT
                  FrontHistoryId,
                  MemberId,
                  SystemId,
                  AnchorObjectType,
                  AnchorObjectId
              FROM dbo.pb_front_history
              WHERE (AnchorObjectType IS NULL AND AnchorObjectId IS NOT NULL)
                 OR (AnchorObjectType IS NOT NULL AND AnchorObjectId IS NULL)
              ORDER BY StartTimeMs, FrontHistoryId;';

        THROW 50000, 'Stop: a row has only one anchor column set. Neither column was changed further. The transaction will roll back.', 1;
    END;

    EXEC sys.sp_executesql
        N'UPDATE dbo.pb_front_history
          SET AnchorObjectType = N''system'',
              AnchorObjectId = CONVERT(nvarchar(36), SystemId)
          WHERE SystemId IS NOT NULL
            AND AnchorObjectType IS NULL
            AND AnchorObjectId IS NULL;';

    DECLARE @Unmatched int;
    EXEC sys.sp_executesql
        N'SELECT @Unmatched = COUNT(*)
          FROM dbo.pb_front_history
          WHERE SystemId IS NOT NULL
            AND (
                AnchorObjectType IS NULL
                OR AnchorObjectId IS NULL
                OR AnchorObjectType COLLATE Latin1_General_100_BIN2 <> N''system''
                OR TRY_CONVERT(uniqueidentifier, AnchorObjectId) <> SystemId
            );',
        N'@Unmatched int OUTPUT',
        @Unmatched = @Unmatched OUTPUT;

    IF @Unmatched > 0
        THROW 50000, 'Stop: a SystemId row did not receive its system anchor. The transaction will roll back.', 1;

    IF NOT EXISTS
    (
        SELECT 1
        FROM sys.check_constraints
        WHERE name = N'CK_pb_front_history_AnchorContext'
          AND parent_object_id = OBJECT_ID(N'dbo.pb_front_history')
    )
    BEGIN
        EXEC sys.sp_executesql
            N'ALTER TABLE dbo.pb_front_history WITH CHECK
              ADD CONSTRAINT CK_pb_front_history_AnchorContext
              CHECK
              (
                  (
                      SystemId IS NULL
                      AND AnchorObjectType IS NULL
                      AND AnchorObjectId IS NULL
                  )
                  OR
                  (
                      AnchorObjectId IS NOT NULL
                      AND LEN(LTRIM(RTRIM(AnchorObjectId))) > 0
                      AND
                      (
                          (
                              AnchorObjectType COLLATE Latin1_General_100_BIN2 = N''system''
                              AND SystemId IS NOT NULL
                              AND TRY_CONVERT(uniqueidentifier, AnchorObjectId) = SystemId
                          )
                          OR
                          (
                              AnchorObjectType COLLATE Latin1_General_100_BIN2 IN (N''group'', N''place'')
                          )
                      )
                  )
              );';
    END;

    DECLARE @RowsAfter bigint;
    DECLARE @PreservedAfter int;
    DECLARE @AssociationsAfter int;

    SELECT
        @RowsAfter = COUNT_BIG(*),
        @PreservedAfter = CHECKSUM_AGG(CHECKSUM(
            FrontHistoryId,
            SystemId,
            MemberId,
            StartTimeMs,
            EndTimeMs,
            IsLive,
            IsCustom,
            CustomStatus,
            LastOperationTimeMs,
            ImportedAtUtc,
            CreatedAtUtc,
            UpdatedAtUtc))
    FROM dbo.pb_front_history;

    SELECT
        @AssociationsAfter = CHECKSUM_AGG(CHECKSUM(
            FrontHistoryMemberId,
            FrontHistoryId,
            MemberId,
            MemberRank,
            CreatedAtUtc))
    FROM dbo.pb_front_history_members;

    IF @RowsAfter <> @RowsBefore
       OR NOT EXISTS (SELECT @PreservedBefore INTERSECT SELECT @PreservedAfter)
       OR NOT EXISTS (SELECT @AssociationsBefore INTERSECT SELECT @AssociationsAfter)
        THROW 50000, 'Stop: history identity or association rows changed. The transaction will roll back.', 1;

    IF EXISTS
    (
        SELECT 1
        FROM sys.foreign_keys
        WHERE name = N'FK_pb_front_history_pb_systems'
          AND parent_object_id = OBJECT_ID(N'dbo.pb_front_history')
          AND is_disabled = 1
    )
        THROW 50000, 'Stop: FK_pb_front_history_pb_systems is disabled. The transaction will roll back.', 1;

    COMMIT TRANSACTION;
    SET @ScriptTransaction = 0;
    SET @Committed = 1;
END TRY
BEGIN CATCH
    IF @ScriptTransaction = 1 AND @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;

    THROW;
END CATCH;

IF @Committed = 1
BEGIN
    SELECT
        c.name AS ColumnName,
        TYPE_NAME(c.system_type_id) AS TypeName,
        c.max_length,
        c.is_nullable
    FROM sys.columns AS c
    WHERE c.object_id = OBJECT_ID(N'dbo.pb_front_history')
      AND c.name IN (N'SystemId', N'AnchorObjectType', N'AnchorObjectId')
    ORDER BY c.column_id;

    EXEC sys.sp_executesql
        N'SELECT
              FrontHistoryId,
              MemberId,
              SystemId,
              AnchorObjectType,
              AnchorObjectId,
              StartTimeMs,
              EndTimeMs,
              IsLive,
              ImportedAtUtc
          FROM dbo.pb_front_history
          WHERE SystemId IS NULL
            AND AnchorObjectType IS NULL
            AND AnchorObjectId IS NULL
          ORDER BY StartTimeMs, FrontHistoryId;

          SELECT COUNT_BIG(*) AS UnresolvedRows
          FROM dbo.pb_front_history
          WHERE SystemId IS NULL
            AND AnchorObjectType IS NULL
            AND AnchorObjectId IS NULL;';
END;
