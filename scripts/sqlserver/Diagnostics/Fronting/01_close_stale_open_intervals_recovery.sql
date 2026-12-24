-- Restore the fronting intervals closed by 01_close_stale_open_intervals.sql.
-- This script has not been executed.
-- Database: PluralBridgeChap2SafeSpine.
--
-- Durable input is the saved ClosureStamp and RecoveryInsert grids from
-- that execution. Paste the RecoveryInsert statements into the marked
-- section below. Set @ClosedAtUtc to the ClosureStamp value and set
-- @AccountId to the same account used for the closure.
--
-- A row is restored only when it still has this system, the captured
-- member and start, EndTimeMs 1778223600000, IsLive 0, and UpdatedAtUtc
-- equal to @ClosedAtUtc. A later edit fails that match and is left as it
-- is. History ids are not changed. Association rows are not changed.
-- Nothing is deleted.
--
-- @Execute is 0. The script previews restore and skip counts and returns.
-- Set @Execute to 1 to apply the matching restores in one transaction.
-- A second run finds those rows no longer at the closure stamp, so it
-- restores nothing.
--
-- Audit uses member.edit because CK_pb_member_write_audit_operation
-- allows only member.add and member.edit. Restores are identified by
-- RequestTraceId admin-restore-imported-fronts-20260508.

SET NOCOUNT ON;
SET XACT_ABORT ON;

IF @@TRANCOUNT <> 0
    THROW 50000, 'Stop: run this script outside a transaction.', 1;

IF DB_NAME() <> N'PluralBridgeChap2SafeSpine'
    THROW 50000, 'Stop: set the query window database dropdown to PluralBridgeChap2SafeSpine.', 1;

DECLARE @Execute bit = 0;
DECLARE @SystemId uniqueidentifier = '826D77CF-8B1A-A301-4EFE-1113E5A17E88';
DECLARE @AccountId uniqueidentifier = NULL;
DECLARE @ClosedAtUtc datetime2(3) = NULL;
DECLARE @CutoffMs bigint = 1778223600000;
DECLARE @RequestTraceId nvarchar(100) = N'admin-restore-imported-fronts-20260508';

IF DATEADD(SECOND, 1778223600, CONVERT(datetimeoffset(0), '1970-01-01T00:00:00+00:00'))
    <> CONVERT(datetimeoffset(0), '2026-05-08T07:00:00+00:00')
    OR @CutoffMs <> 1778223600000
    THROW 50000, 'Stop: the cutoff millisecond is not 2026-05-08T07:00:00Z.', 1;

DECLARE @Original TABLE
(
    FrontHistoryId uniqueidentifier NOT NULL PRIMARY KEY,
    MemberId uniqueidentifier NOT NULL,
    StartTimeMs bigint NOT NULL,
    EndTimeMs bigint NULL,
    IsLive bit NULL,
    UpdatedAtUtc datetime2(3) NULL
);

-- Paste RecoveryInsert statements from the closure script here.
-- Each statement inserts one captured row into @Original.
-- Example, with the values replaced by a saved RecoveryInsert row:
-- INSERT INTO @Original (FrontHistoryId, MemberId, StartTimeMs, EndTimeMs, IsLive, UpdatedAtUtc)
-- VALUES ('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000', 0, NULL, NULL, NULL);

DECLARE @Captured int = (SELECT COUNT(*) FROM @Original);

IF @Captured = 0
BEGIN
    SELECT N'No captured rows. Paste the saved RecoveryInsert statements, then run this script again.' AS Recovery;
    RETURN;
END;

IF @ClosedAtUtc IS NULL
    THROW 50000, 'Stop: set @ClosedAtUtc to the ClosureStamp value from the closure script.', 1;

SELECT
    original.FrontHistoryId,
    original.MemberId,
    member.DisplayName,
    original.StartTimeMs,
    original.EndTimeMs AS OriginalEndTimeMs,
    original.IsLive AS OriginalIsLive,
    original.UpdatedAtUtc AS OriginalUpdatedAtUtc,
    history.EndTimeMs AS CurrentEndTimeMs,
    history.IsLive AS CurrentIsLive,
    history.UpdatedAtUtc AS CurrentUpdatedAtUtc,
    CASE
        WHEN history.FrontHistoryId IS NULL THEN N'missing'
        WHEN history.SystemId = @SystemId
         AND history.MemberId = original.MemberId
         AND history.StartTimeMs = original.StartTimeMs
         AND history.EndTimeMs = @CutoffMs
         AND history.IsLive = 0
         AND history.UpdatedAtUtc = @ClosedAtUtc
        THEN N'restore'
        ELSE N'skip'
    END AS RecoveryAction
FROM @Original AS original
LEFT JOIN dbo.pb_front_history AS history
    ON history.FrontHistoryId = original.FrontHistoryId
LEFT JOIN dbo.pb_members AS member
    ON member.MemberId = original.MemberId
ORDER BY original.StartTimeMs, original.FrontHistoryId;

SELECT
    SUM(CASE
        WHEN history.SystemId = @SystemId
         AND history.MemberId = original.MemberId
         AND history.StartTimeMs = original.StartTimeMs
         AND history.EndTimeMs = @CutoffMs
         AND history.IsLive = 0
         AND history.UpdatedAtUtc = @ClosedAtUtc
        THEN 1 ELSE 0 END) AS RowsToRestore,
    SUM(CASE
        WHEN history.SystemId = @SystemId
         AND history.MemberId = original.MemberId
         AND history.StartTimeMs = original.StartTimeMs
         AND history.EndTimeMs = @CutoffMs
         AND history.IsLive = 0
         AND history.UpdatedAtUtc = @ClosedAtUtc
        THEN 0 ELSE 1 END) AS RowsToSkip,
    @Captured AS CapturedRows
FROM @Original AS original
LEFT JOIN dbo.pb_front_history AS history
    ON history.FrontHistoryId = original.FrontHistoryId;

IF @Execute = 0
BEGIN
    SELECT N'Preview only. Set @Execute = 1 to restore rows whose current values still match the closure.' AS Mode;
    RETURN;
END;

IF @AccountId IS NULL
    THROW 50000, 'Stop: set @AccountId to the account used for the closure.', 1;

IF NOT EXISTS
(
    SELECT 1
    FROM dbo.pb_accounts AS account
    WHERE account.AccountId = @AccountId
)
    THROW 50000, 'Stop: @AccountId is not a row in pb_accounts.', 1;

IF NOT EXISTS
(
    SELECT 1
    FROM dbo.pb_object_memberships AS membership
    WHERE membership.AccountId = @AccountId
      AND membership.ObjectType = N'system'
      AND TRY_CONVERT(uniqueidentifier, membership.ObjectId) = @SystemId
)
    THROW 50000, 'Stop: @AccountId has no system membership for this system.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @Restore TABLE
    (
        FrontHistoryId uniqueidentifier NOT NULL PRIMARY KEY,
        MemberId uniqueidentifier NOT NULL,
        StartTimeMs bigint NOT NULL,
        EndTimeMs bigint NULL,
        IsLive bit NULL,
        UpdatedAtUtc datetime2(3) NULL
    );

    INSERT INTO @Restore
    (
        FrontHistoryId,
        MemberId,
        StartTimeMs,
        EndTimeMs,
        IsLive,
        UpdatedAtUtc
    )
    SELECT
        original.FrontHistoryId,
        original.MemberId,
        original.StartTimeMs,
        original.EndTimeMs,
        original.IsLive,
        original.UpdatedAtUtc
    FROM @Original AS original
    INNER JOIN dbo.pb_front_history AS history WITH (UPDLOCK, HOLDLOCK)
        ON history.FrontHistoryId = original.FrontHistoryId
    WHERE history.SystemId = @SystemId
      AND history.MemberId = original.MemberId
      AND history.StartTimeMs = original.StartTimeMs
      AND history.EndTimeMs = @CutoffMs
      AND history.IsLive = 0
      AND history.UpdatedAtUtc = @ClosedAtUtc;

    DECLARE @Selected int = (SELECT COUNT(*) FROM @Restore);

    DECLARE @AssociationsBefore int =
    (
        SELECT COUNT(*)
        FROM dbo.pb_front_history_members AS association WITH (UPDLOCK, HOLDLOCK)
        WHERE association.FrontHistoryId IN (SELECT FrontHistoryId FROM @Restore)
    );

    UPDATE history
    SET EndTimeMs = restore.EndTimeMs,
        IsLive = restore.IsLive,
        UpdatedAtUtc = restore.UpdatedAtUtc
    FROM dbo.pb_front_history AS history
    INNER JOIN @Restore AS restore
        ON restore.FrontHistoryId = history.FrontHistoryId
    WHERE history.SystemId = @SystemId
      AND history.MemberId = restore.MemberId
      AND history.StartTimeMs = restore.StartTimeMs
      AND history.EndTimeMs = @CutoffMs
      AND history.IsLive = 0
      AND history.UpdatedAtUtc = @ClosedAtUtc;

    IF @@ROWCOUNT <> @Selected
        THROW 50000, 'Stop: the restore count did not match the guarded rows. The transaction will roll back.', 1;

    IF EXISTS
    (
        SELECT 1
        FROM dbo.pb_front_history AS history
        INNER JOIN @Restore AS restore
            ON restore.FrontHistoryId = history.FrontHistoryId
        WHERE history.SystemId <> @SystemId
           OR history.MemberId <> restore.MemberId
           OR history.StartTimeMs <> restore.StartTimeMs
           OR NOT EXISTS (SELECT history.EndTimeMs INTERSECT SELECT restore.EndTimeMs)
           OR NOT EXISTS (SELECT history.IsLive INTERSECT SELECT restore.IsLive)
           OR NOT EXISTS (SELECT history.UpdatedAtUtc INTERSECT SELECT restore.UpdatedAtUtc)
    )
        THROW 50000, 'Stop: a restored row does not match its captured values. The transaction will roll back.', 1;

    DECLARE @AssociationsAfter int =
    (
        SELECT COUNT(*)
        FROM dbo.pb_front_history_members AS association
        WHERE association.FrontHistoryId IN (SELECT FrontHistoryId FROM @Restore)
    );

    IF @AssociationsAfter <> @AssociationsBefore
        THROW 50000, 'Stop: association rows changed. The transaction will roll back.', 1;

    INSERT INTO dbo.pb_member_write_audit
    (
        SystemId,
        AccountId,
        SystemMembershipId,
        MemberId,
        Operation,
        RequestTraceId,
        AnchorObjectType,
        AnchorObjectId
    )
    SELECT
        @SystemId,
        @AccountId,
        NULL,
        restore.MemberId,
        N'member.edit',
        @RequestTraceId,
        N'system',
        CONVERT(nvarchar(36), @SystemId)
    FROM @Restore AS restore;

    IF @@ROWCOUNT <> @Selected
        THROW 50000, 'Stop: the audit count did not match the restored rows. The transaction will roll back.', 1;

    SELECT
        @Selected AS RestoredRows,
        @Captured - @Selected AS SkippedRows,
        @AssociationsAfter AS PreservedAssociationRows,
        @RequestTraceId AS RequestTraceId;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
