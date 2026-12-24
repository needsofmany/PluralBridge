-- Step 2 start
CREATE OR ALTER PROCEDURE dbo.pb_set_member_archive
    @AccountId uniqueidentifier,
    @MemberId uniqueidentifier,
    @IsArchived bit
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @@TRANCOUNT = 0 OR XACT_STATE() <> 1
        THROW 51030, 'A caller-owned transaction is required.', 1;

    IF @IsArchived IS NULL
        THROW 50000, 'Archive state is required.', 1;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.pb_account_object_placements WITH (UPDLOCK, HOLDLOCK)
        WHERE AccountId = @AccountId
          AND ChildObjectType = N'member'
          AND TRY_CONVERT(uniqueidentifier, ChildObjectId) = @MemberId
    )
        THROW 51403, 'Member is not placed in this account.', 1;

    UPDATE dbo.pb_members
    SET IsArchived = @IsArchived,
        UpdatedAtUtc = SYSUTCDATETIME()
    WHERE MemberId = @MemberId
      AND ISNULL(IsArchived, 0) <> @IsArchived;

    SELECT CAST(ISNULL(IsArchived, 0) AS bit) AS IsArchived
    FROM dbo.pb_members
    WHERE MemberId = @MemberId;
END;
GO
-- Step 2 end
