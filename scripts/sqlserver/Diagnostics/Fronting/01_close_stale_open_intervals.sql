-- Close stale open fronting intervals from imported Simply Plural history.
-- This script has not been executed.
-- Database: PluralBridgeChap2SafeSpine.
--
-- Cutoff: 2026-05-08 00:00:00 America/Los_Angeles, which is
-- 2026-05-08T07:00:00Z. EndTimeMs is the Unix millisecond 1778223600000.
-- The script checks that integer against that UTC instant before it reads
-- or writes history.
--
-- Selected rows, and only these rows:
--   SystemId = 826D77CF-8B1A-A301-4EFE-1113E5A17E88
--   StartTimeMs < 1778223600000
--   EndTimeMs IS NULL
--   IsLive may be 1, 0, or NULL
-- Already-closed intervals stay unchanged. Intervals whose start is at
-- or after the cutoff stay unchanged. Other systems stay unchanged.
-- History ids, members, start times, import metadata, and
-- pb_front_history_members rows are not modified. Nothing is deleted.
--
-- @Execute is 0. The script previews and returns. Set @Execute to 1 only
-- after the preview is the set that should close. Execution captures the
-- original EndTimeMs, IsLive, and UpdatedAtUtc, updates the selected rows
-- in one transaction, writes one pb_member_write_audit row per closed
-- interval, and commits only after the checks pass.
--
-- Audit constraint CK_pb_member_write_audit_operation allows only
-- member.add and member.edit. This script uses member.edit, the same
-- operation the fronting writer uses. The administrative closure is
-- identified by RequestTraceId admin-close-imported-fronts-20260508,
-- AnchorObjectType system, and this system's AnchorObjectId.
-- AccountId is required and is not stored on pb_systems. Set @AccountId
-- to an account that already has a system membership for this system.
-- The preview lists those accounts. Execution stops when @AccountId is
-- missing or is not one of them.
--
-- After a successful execution, save the ClosureStamp and RecoveryInsert
-- grids. They are the durable recovery input for
-- 01_close_stale_open_intervals_recovery.sql. A second run selects no
-- rows because EndTimeMs is no longer null.

SET NOCOUNT ON;
SET XACT_ABORT ON;

IF @@TRANCOUNT <> 0
    THROW 50000, 'Stop: run this script outside a transaction.', 1;

IF DB_NAME() <> N'PluralBridgeChap2SafeSpine'
    THROW 50000, 'Stop: set the query window database dropdown to PluralBridgeChap2SafeSpine.', 1;

DECLARE @Execute bit = 0;
DECLARE @SystemId uniqueidentifier = '826D77CF-8B1A-A301-4EFE-1113E5A17E88';
DECLARE @AccountId uniqueidentifier = NULL;
DECLARE @CutoffMs bigint = 1778223600000;
DECLARE @RequestTraceId nvarchar(100) = N'admin-close-imported-fronts-20260508';

IF DATEADD(SECOND, 1778223600, CONVERT(datetimeoffset(0), '1970-01-01T00:00:00+00:00'))
    <> CONVERT(datetimeoffset(0), '2026-05-08T07:00:00+00:00')
    OR @CutoffMs <> 1778223600000
    THROW 50000, 'Stop: the cutoff millisecond is not 2026-05-08T07:00:00Z.', 1;

SELECT
    @SystemId AS SystemId,
    @CutoffMs AS CutoffEndTimeMs,
    CONVERT(datetimeoffset(0), '2026-05-08T07:00:00+00:00') AS CutoffUtc,
    @RequestTraceId AS RequestTraceId,
    @Execute AS ExecuteMode;

SELECT
    membership.AccountId,
    membership.ObjectMembershipId,
    membership.MembershipStatusId
FROM dbo.pb_object_memberships AS membership
WHERE membership.ObjectType = N'system'
  AND TRY_CONVERT(uniqueidentifier, membership.ObjectId) = @SystemId
ORDER BY membership.AccountId, membership.ObjectMembershipId;

SELECT
    history.FrontHistoryId,
    history.MemberId,
    member.DisplayName,
    history.SystemId,
    history.IsLive,
    history.IsCustom,
    history.CustomStatus,
    history.StartTimeMs,
    history.EndTimeMs,
    history.LastOperationTimeMs,
    history.ImportedAtUtc,
    history.CreatedAtUtc,
    history.UpdatedAtUtc
FROM dbo.pb_front_history AS history
LEFT JOIN dbo.pb_members AS member
    ON member.MemberId = history.MemberId
WHERE history.SystemId = @SystemId
  AND history.StartTimeMs < @CutoffMs
  AND history.EndTimeMs IS NULL
ORDER BY history.StartTimeMs, member.DisplayName, history.FrontHistoryId;

SELECT
    SUM(CASE
        WHEN history.SystemId = @SystemId
         AND history.EndTimeMs IS NULL
         AND history.StartTimeMs < @CutoffMs
        THEN 1 ELSE 0 END) AS SelectedOpenRows,
    SUM(CASE
        WHEN history.SystemId = @SystemId
         AND history.EndTimeMs IS NULL
         AND history.StartTimeMs >= @CutoffMs
        THEN 1 ELSE 0 END) AS PreservedOpenAtOrAfterCutoff,
    SUM(CASE
        WHEN history.SystemId = @SystemId
         AND history.EndTimeMs IS NOT NULL
        THEN 1 ELSE 0 END) AS PreservedAlreadyClosed,
    SUM(CASE
        WHEN (history.SystemId IS NULL OR history.SystemId <> @SystemId)
         AND history.EndTimeMs IS NULL
         AND history.StartTimeMs < @CutoffMs
        THEN 1 ELSE 0 END) AS UntouchedOpenOtherSystems
FROM dbo.pb_front_history AS history;

IF @Execute = 0
BEGIN
    SELECT N'Preview only. Set @Execute = 1 to close the selected rows.' AS Mode;
    RETURN;
END;

IF @AccountId IS NULL
    THROW 50000, 'Stop: set @AccountId to a membership account for this system before execution.', 1;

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

    DECLARE @Target TABLE
    (
        FrontHistoryId uniqueidentifier NOT NULL PRIMARY KEY,
        MemberId uniqueidentifier NOT NULL,
        StartTimeMs bigint NOT NULL,
        EndTimeMs bigint NULL,
        IsLive bit NULL,
        IsCustom bit NULL,
        CustomStatus nvarchar(510) NULL,
        LastOperationTimeMs bigint NULL,
        ImportedAtUtc datetime2(3) NOT NULL,
        CreatedAtUtc datetime2(3) NOT NULL,
        UpdatedAtUtc datetime2(3) NULL
    );

    INSERT INTO @Target
    (
        FrontHistoryId,
        MemberId,
        StartTimeMs,
        EndTimeMs,
        IsLive,
        IsCustom,
        CustomStatus,
        LastOperationTimeMs,
        ImportedAtUtc,
        CreatedAtUtc,
        UpdatedAtUtc
    )
    SELECT
        history.FrontHistoryId,
        history.MemberId,
        history.StartTimeMs,
        history.EndTimeMs,
        history.IsLive,
        history.IsCustom,
        history.CustomStatus,
        history.LastOperationTimeMs,
        history.ImportedAtUtc,
        history.CreatedAtUtc,
        history.UpdatedAtUtc
    FROM dbo.pb_front_history AS history WITH (UPDLOCK, HOLDLOCK)
    WHERE history.SystemId = @SystemId
      AND history.StartTimeMs < @CutoffMs
      AND history.EndTimeMs IS NULL;

    DECLARE @Selected int = (SELECT COUNT(*) FROM @Target);

    IF EXISTS
    (
        SELECT 1
        FROM @Target AS target
        WHERE NOT EXISTS
        (
            SELECT 1
            FROM dbo.pb_members AS member
            WHERE member.MemberId = target.MemberId
        )
    )
        THROW 50000, 'Stop: a selected history row has no pb_members row. Nothing was committed.', 1;

    DECLARE @AssociationsBefore int =
    (
        SELECT COUNT(*)
        FROM dbo.pb_front_history_members AS association WITH (UPDLOCK, HOLDLOCK)
        WHERE association.FrontHistoryId IN (SELECT FrontHistoryId FROM @Target)
    );

    DECLARE @ClosedAtUtc datetime2(3) = CONVERT(datetime2(3), SYSUTCDATETIME());

    UPDATE history
    SET EndTimeMs = @CutoffMs,
        IsLive = 0,
        UpdatedAtUtc = @ClosedAtUtc
    FROM dbo.pb_front_history AS history
    INNER JOIN @Target AS target
        ON target.FrontHistoryId = history.FrontHistoryId
    WHERE history.SystemId = @SystemId
      AND history.MemberId = target.MemberId
      AND history.StartTimeMs = target.StartTimeMs
      AND history.EndTimeMs IS NULL
      AND EXISTS (SELECT history.IsLive INTERSECT SELECT target.IsLive)
      AND EXISTS (SELECT history.IsCustom INTERSECT SELECT target.IsCustom)
      AND EXISTS (SELECT history.CustomStatus INTERSECT SELECT target.CustomStatus)
      AND EXISTS (SELECT history.LastOperationTimeMs INTERSECT SELECT target.LastOperationTimeMs)
      AND history.ImportedAtUtc = target.ImportedAtUtc
      AND history.CreatedAtUtc = target.CreatedAtUtc
      AND EXISTS (SELECT history.UpdatedAtUtc INTERSECT SELECT target.UpdatedAtUtc);

    IF @@ROWCOUNT <> @Selected
        THROW 50000, 'Stop: the update count did not match the captured rows. The transaction will roll back.', 1;

    IF EXISTS
    (
        SELECT 1
        FROM dbo.pb_front_history AS history
        INNER JOIN @Target AS target
            ON target.FrontHistoryId = history.FrontHistoryId
        WHERE history.EndTimeMs IS NULL
           OR history.EndTimeMs <> @CutoffMs
           OR history.IsLive IS NULL
           OR history.IsLive <> 0
           OR history.UpdatedAtUtc <> @ClosedAtUtc
           OR history.SystemId <> @SystemId
           OR history.MemberId <> target.MemberId
           OR history.StartTimeMs <> target.StartTimeMs
           OR history.ImportedAtUtc <> target.ImportedAtUtc
           OR history.CreatedAtUtc <> target.CreatedAtUtc
           OR NOT EXISTS (SELECT history.IsCustom INTERSECT SELECT target.IsCustom)
           OR NOT EXISTS (SELECT history.CustomStatus INTERSECT SELECT target.CustomStatus)
           OR NOT EXISTS (SELECT history.LastOperationTimeMs INTERSECT SELECT target.LastOperationTimeMs)
    )
        THROW 50000, 'Stop: a closed row does not have the required final values. The transaction will roll back.', 1;

    DECLARE @AssociationsAfter int =
    (
        SELECT COUNT(*)
        FROM dbo.pb_front_history_members AS association
        WHERE association.FrontHistoryId IN (SELECT FrontHistoryId FROM @Target)
    );

    IF @AssociationsAfter <> @AssociationsBefore
        THROW 50000, 'Stop: association rows changed. The transaction will roll back.', 1;

    IF EXISTS
    (
        SELECT 1
        FROM dbo.pb_front_history AS history
        WHERE history.UpdatedAtUtc = @ClosedAtUtc
          AND history.FrontHistoryId NOT IN (SELECT FrontHistoryId FROM @Target)
    )
        THROW 50000, 'Stop: a row outside the capture received this closure timestamp. The transaction will roll back.', 1;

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
        target.MemberId,
        N'member.edit',
        @RequestTraceId,
        N'system',
        CONVERT(nvarchar(36), @SystemId)
    FROM @Target AS target;

    IF @@ROWCOUNT <> @Selected
        THROW 50000, 'Stop: the audit count did not match the captured rows. The transaction will roll back.', 1;

    SELECT
        @Selected AS ClosedRows,
        @AssociationsAfter AS PreservedAssociationRows,
        @ClosedAtUtc AS ClosedAtUtc,
        @CutoffMs AS CutoffEndTimeMs,
        @RequestTraceId AS RequestTraceId,
        @AccountId AS AccountId,
        @SystemId AS SystemId;

    SELECT
        N'INSERT INTO @Original (FrontHistoryId, MemberId, StartTimeMs, EndTimeMs, IsLive, UpdatedAtUtc) VALUES ('
        + N'''' + CONVERT(nvarchar(36), target.FrontHistoryId) + N''', '
        + N'''' + CONVERT(nvarchar(36), target.MemberId) + N''', '
        + CONVERT(nvarchar(30), target.StartTimeMs) + N', '
        + CASE
            WHEN target.EndTimeMs IS NULL THEN N'NULL'
            ELSE CONVERT(nvarchar(30), target.EndTimeMs)
          END
        + N', '
        + CASE
            WHEN target.IsLive IS NULL THEN N'NULL'
            WHEN target.IsLive = 1 THEN N'1'
            ELSE N'0'
          END
        + N', '
        + CASE
            WHEN target.UpdatedAtUtc IS NULL THEN N'NULL'
            ELSE N'CONVERT(datetime2(3), ''' + CONVERT(nvarchar(23), target.UpdatedAtUtc, 121) + N''', 121)'
          END
        + N');' AS RecoveryInsert
    FROM @Target AS target
    ORDER BY target.StartTimeMs, target.FrontHistoryId;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
