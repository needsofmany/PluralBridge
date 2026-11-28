-- Remove the fronting anchor columns added by 017_front_history_anchor_context.sql.
-- This script has not been executed.
-- Database: PluralBridgeChap2SafeSpine.
--
-- Column reads are sys.sp_executesql batches. The outer batch can compile
-- when the columns are absent and report that recovery is already done.
-- One column without the other, or a column whose type, length, or
-- nullability differs, is reported and left in place.
--
-- SystemId, history ids, members, timestamps, flags, import metadata, and
-- association rows stay in place. Nothing is deleted from pb_front_history.
--
-- Recovery stops when a row stores a group or place anchor, or a system
-- anchor that does not match SystemId. Dropping the columns would discard
-- that context. Leave those rows and keep the application build that
-- writes them.
--
-- Recovery order:
-- 1. Return to the application build from before the anchor-column writer.
--    That build does not select AnchorObjectType or AnchorObjectId.
-- 2. Run this script.
-- 3. Do not start the anchor-column application against this database.
-- Re-applying 008 or 010 restores the older profile-column comparison
-- with the member's current SystemId. The member-level fronting result
-- set in those scripts already ignores that comparison.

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

BEGIN TRY
    IF @@TRANCOUNT <> 0
        THROW 50000, 'Stop: this script must not run inside an existing transaction.', 1;

    IF DB_NAME() <> N'PluralBridgeChap2SafeSpine'
        THROW 50000, 'Stop: set the query window database dropdown to PluralBridgeChap2SafeSpine.', 1;

    IF OBJECT_ID(N'dbo.pb_front_history', N'U') IS NULL
        THROW 50000, 'Stop: dbo.pb_front_history was not found.', 1;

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

    IF @TypeExists = 0 AND @IdExists = 0
    BEGIN
        SELECT N'Anchor columns are already absent.' AS Recovery;
        RETURN;
    END;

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

        THROW 50000, 'Stop: only one anchor column is present. Neither column was dropped.', 1;
    END;

    IF @TypeName <> N'nvarchar'
       OR @TypeLength <> 128
       OR @TypeNullable <> 1
       OR @IdName <> N'nvarchar'
       OR @IdLength <> 256
       OR @IdNullable <> 1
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

        THROW 50000, 'Stop: an anchor column is not the expected nvarchar definition. Neither column was dropped.', 1;
    END;

    BEGIN TRANSACTION;
    SET @ScriptTransaction = 1;

    DECLARE @OtherAnchors int;
    EXEC sys.sp_executesql
        N'SELECT @OtherAnchors = COUNT(*)
          FROM dbo.pb_front_history WITH (UPDLOCK, HOLDLOCK, TABLOCKX)
          WHERE AnchorObjectType IS NOT NULL
            AND AnchorObjectType COLLATE Latin1_General_100_BIN2 <> N''system'';',
        N'@OtherAnchors int OUTPUT',
        @OtherAnchors = @OtherAnchors OUTPUT;

    IF @OtherAnchors > 0
    BEGIN
        EXEC sys.sp_executesql
            N'SELECT
                  FrontHistoryId,
                  MemberId,
                  SystemId,
                  AnchorObjectType,
                  AnchorObjectId
              FROM dbo.pb_front_history
              WHERE AnchorObjectType IS NOT NULL
                AND AnchorObjectType COLLATE Latin1_General_100_BIN2 <> N''system''
              ORDER BY StartTimeMs, FrontHistoryId;';

        THROW 50000, 'Stop: a group or place anchor is stored. The columns were not dropped.', 1;
    END;

    DECLARE @Mismatched int;
    EXEC sys.sp_executesql
        N'SELECT @Mismatched = COUNT(*)
          FROM dbo.pb_front_history
          WHERE AnchorObjectType COLLATE Latin1_General_100_BIN2 = N''system''
            AND (
                SystemId IS NULL
                OR TRY_CONVERT(uniqueidentifier, AnchorObjectId) <> SystemId
            );',
        N'@Mismatched int OUTPUT',
        @Mismatched = @Mismatched OUTPUT;

    IF @Mismatched > 0
        THROW 50000, 'Stop: a system anchor does not match SystemId. The columns were not dropped.', 1;

    DECLARE @RowsBefore bigint =
    (
        SELECT COUNT_BIG(*)
        FROM dbo.pb_front_history
    );

    IF EXISTS
    (
        SELECT 1
        FROM sys.check_constraints
        WHERE name = N'CK_pb_front_history_AnchorContext'
          AND parent_object_id = OBJECT_ID(N'dbo.pb_front_history')
    )
    BEGIN
        ALTER TABLE dbo.pb_front_history
            DROP CONSTRAINT CK_pb_front_history_AnchorContext;
    END;

    EXEC sys.sp_executesql
        N'ALTER TABLE dbo.pb_front_history DROP COLUMN AnchorObjectType, AnchorObjectId;';

    IF (SELECT COUNT_BIG(*) FROM dbo.pb_front_history) <> @RowsBefore
        THROW 50000, 'Stop: history row count changed. The transaction will roll back.', 1;

    IF COL_LENGTH(N'dbo.pb_front_history', N'SystemId') IS NULL
        THROW 50000, 'Stop: SystemId is missing. The transaction will roll back.', 1;

    COMMIT TRANSACTION;
    SET @ScriptTransaction = 0;
END TRY
BEGIN CATCH
    IF @ScriptTransaction = 1 AND @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;

    THROW;
END CATCH;

SELECT
    c.name AS ColumnName,
    c.is_nullable
FROM sys.columns AS c
WHERE c.object_id = OBJECT_ID(N'dbo.pb_front_history')
  AND c.name IN (N'SystemId', N'AnchorObjectType', N'AnchorObjectId')
ORDER BY c.column_id;
