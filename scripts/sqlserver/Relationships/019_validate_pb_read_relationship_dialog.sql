-- Validate the deployed dbo.pb_read_relationship_dialog contract.
-- This script has not been executed.
-- Run it in SSMS after 019_pb_read_relationship_dialog.sql.
-- It reads catalog metadata only. It does not EXEC the procedure and does not change data.
-- Each check prints PASS or FAIL. Any FAIL raises an error at the end.

IF DB_NAME() <> N'PluralBridgeChap2SafeSpine'
BEGIN
    RAISERROR('Stop: set the query window database dropdown to PluralBridgeChap2SafeSpine.', 16, 1);
    RETURN;
END

DECLARE @Failed int = 0;
DECLARE @Definition nvarchar(max) = OBJECT_DEFINITION(OBJECT_ID(N'dbo.pb_read_relationship_dialog', N'P'));

IF OBJECT_ID(N'dbo.pb_read_relationship_dialog', N'P') IS NULL
BEGIN
    PRINT 'FAIL procedure dbo.pb_read_relationship_dialog is missing.';
    SET @Failed += 1;
END
ELSE
    PRINT 'PASS procedure dbo.pb_read_relationship_dialog exists.';

IF NOT EXISTS
(
    SELECT 1
    FROM sys.parameters
    WHERE object_id = OBJECT_ID(N'dbo.pb_read_relationship_dialog', N'P')
      AND name = N'@AccountId'
      AND TYPE_NAME(user_type_id) = N'uniqueidentifier'
)
BEGIN
    PRINT 'FAIL parameter @AccountId uniqueidentifier is missing.';
    SET @Failed += 1;
END
ELSE
    PRINT 'PASS parameter @AccountId uniqueidentifier.';

IF NOT EXISTS
(
    SELECT 1
    FROM sys.parameters
    WHERE object_id = OBJECT_ID(N'dbo.pb_read_relationship_dialog', N'P')
      AND name = N'@Occurrences'
      AND TYPE_NAME(user_type_id) = N'nvarchar'
      AND max_length = -1
)
BEGIN
    PRINT 'FAIL parameter @Occurrences nvarchar(max) is missing.';
    SET @Failed += 1;
END
ELSE
    PRINT 'PASS parameter @Occurrences nvarchar(max).';

IF (SELECT COUNT(*) FROM sys.parameters WHERE object_id = OBJECT_ID(N'dbo.pb_read_relationship_dialog', N'P')) <> 2
BEGIN
    PRINT 'FAIL procedure parameter count is not 2.';
    SET @Failed += 1;
END
ELSE
    PRINT 'PASS procedure parameter count is 2.';

IF @Definition IS NULL
   OR @Definition NOT LIKE N'%dbo.pb_show_tree_step5_topology_seed_builder%'
   OR @Definition NOT LIKE N'%dbo.pb_show_tree_step5_topology_walker%'
   OR @Definition NOT LIKE N'%dbo.pb_show_tree_step5_graph_expansion%'
BEGIN
    PRINT 'FAIL procedure does not call the three existing tree stored procedures.';
    SET @Failed += 1;
END
ELSE
    PRINT 'PASS procedure calls the three existing tree stored procedures.';

IF @Definition IS NULL
   OR @Definition NOT LIKE N'%UPDLOCK%'
   OR @Definition NOT LIKE N'%HOLDLOCK%'
BEGIN
    PRINT 'FAIL procedure does not keep UPDLOCK, HOLDLOCK authorization reads.';
    SET @Failed += 1;
END
ELSE
    PRINT 'PASS procedure keeps UPDLOCK, HOLDLOCK authorization reads.';

IF @Definition IS NULL
   OR @Definition LIKE N'%COMMIT%'
   OR @Definition LIKE N'%ROLLBACK%'
BEGIN
    PRINT 'FAIL procedure definition contains COMMIT or ROLLBACK.';
    SET @Failed += 1;
END
ELSE
    PRINT 'PASS procedure does not commit or roll back.';

IF @Definition IS NULL
   OR @Definition NOT LIKE N'%sys.default_constraints%'
   OR @Definition NOT LIKE N'%@DefaultVisibilityMode%'
   OR @Definition LIKE N'%COALESCE(policy.VisibilityMode, N''inherit'')%'
   OR @Definition LIKE N'%COALESCE(policy.PermissionMode, N''inherit'')%'
BEGIN
    PRINT 'FAIL procedure does not take missing Myself policy values from database defaults.';
    SET @Failed += 1;
END
ELSE
    PRINT 'PASS procedure takes policy defaults from the database.';

IF @Definition IS NULL
   OR @Definition NOT LIKE N'%OccurrenceIndex%'
   OR @Definition NOT LIKE N'%SourceOccurrenceIndex%'
   OR @Definition NOT LIKE N'%TargetOccurrenceIndex%'
BEGIN
    PRINT 'FAIL procedure does not return occurrence indexes.';
    SET @Failed += 1;
END
ELSE
    PRINT 'PASS procedure returns occurrence indexes.';

IF OBJECT_ID(N'dbo.pb_show_tree_step5_topology_seed_builder', N'P') IS NULL
   OR OBJECT_ID(N'dbo.pb_show_tree_step5_topology_walker', N'P') IS NULL
   OR OBJECT_ID(N'dbo.pb_show_tree_step5_graph_expansion', N'P') IS NULL
BEGIN
    PRINT 'FAIL a required tree stored procedure is missing.';
    SET @Failed += 1;
END
ELSE
    PRINT 'PASS required tree stored procedures exist.';

IF @Failed > 0
    THROW 51410, 'Dialog read procedure validation failed.', 1;

PRINT 'PASS dialog read procedure contract.';
