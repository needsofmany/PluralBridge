-- Execute dbo.pb_read_relationship_dialog and check its three result sets.
-- This script has not been executed.
-- Run it in SSMS after 019_pb_read_relationship_dialog.sql.
-- Replace the two parameter values below before running.
-- The script opens a transaction, executes the procedure, and always rolls back.
-- It does not commit and does not change persisted data.
--
-- Expected result sets:
--   1. One defaults row
--   2. Zero or more source rows ordered by OccurrenceIndex
--   3. Zero or more outgoing rows ordered by SourceOccurrenceIndex, TargetOccurrenceIndex

IF DB_NAME() <> N'PluralBridgeChap2SafeSpine'
BEGIN
    RAISERROR('Stop: set the query window database dropdown to PluralBridgeChap2SafeSpine.', 16, 1);
    RETURN;
END

DECLARE @AccountId uniqueidentifier = NULL; -- set the authenticated account id
DECLARE @Occurrences nvarchar(max) = NULL; -- set the occurrence JSON array

IF @AccountId IS NULL OR @Occurrences IS NULL
BEGIN
    RAISERROR('Stop: set @AccountId and @Occurrences before running this validation.', 16, 1);
    RETURN;
END

IF OBJECT_ID(N'dbo.pb_read_relationship_dialog', N'P') IS NULL
BEGIN
    RAISERROR('Stop: dbo.pb_read_relationship_dialog is missing.', 16, 1);
    RETURN;
END

BEGIN TRANSACTION;

BEGIN TRY
    EXEC dbo.pb_read_relationship_dialog
        @AccountId = @AccountId,
        @Occurrences = @Occurrences;

    PRINT 'PASS procedure executed and returned its result sets to this window.';
    PRINT 'Confirm result set 1 has one defaults row.';
    PRINT 'Confirm result set 2 source rows keep OccurrenceIndex order.';
    PRINT 'Confirm result set 3 outgoing rows keep SourceOccurrenceIndex and TargetOccurrenceIndex.';
END TRY
BEGIN CATCH
    PRINT 'FAIL procedure execution: ' + ERROR_MESSAGE();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH

IF @@TRANCOUNT > 0
    ROLLBACK TRANSACTION;

PRINT 'PASS validation transaction rolled back.';
