-- Step 7 start
-- Complete canonical member creation replacement and rollback tests.
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @BeforeMembers bigint;
DECLARE @BeforePlacements bigint;
DECLARE @BeforePolicies bigint;
DECLARE @BeforeAudit bigint;
DECLARE @TestsPassed int = 0;

BEGIN TRY
    BEGIN TRANSACTION;

    -- Permit policies targeting only a canonical placement.
    -- Existing legacy references remain until the remaining readers/writers are converted.
    ALTER TABLE dbo.pb_member_visibility_permissions
        DROP CONSTRAINT CK_pb_member_visibility_permissions_Target;

    ALTER TABLE dbo.pb_member_visibility_permissions WITH CHECK
        ADD CONSTRAINT CK_pb_member_visibility_permissions_Target CHECK
        (
            (MemberId IS NOT NULL AND GroupMemberId IS NULL
                AND PlaceMemberId IS NULL AND AccountObjectPlacementId IS NULL)
            OR
            (MemberId IS NULL AND GroupMemberId IS NOT NULL AND PlaceMemberId IS NULL)
            OR
            (MemberId IS NULL AND GroupMemberId IS NULL AND PlaceMemberId IS NOT NULL)
            OR
            (MemberId IS NULL AND GroupMemberId IS NULL AND PlaceMemberId IS NULL
                AND AccountObjectPlacementId IS NOT NULL)
        );

    EXEC sys.sp_executesql N'
ALTER PROCEDURE [dbo].[pb_create_member_with_destination]
    @AccountId uniqueidentifier,
    @DestinationType nvarchar(max),
    @DestinationId uniqueidentifier,
    @DisplayName nvarchar(max),
    @Pronouns nvarchar(max) = NULL,
    @Description nvarchar(max) = NULL,
    @Color nvarchar(max) = NULL,
    @VisibilityMode nvarchar(max) = N''inherit'',
    @VisibilityTypeId int = NULL,
    @PermissionMode nvarchar(max) = N''inherit'',
    @PermissionCode nvarchar(max) = NULL,
    @AvatarContentType nvarchar(max) = NULL,
    @AvatarWidth int = NULL,
    @AvatarHeight int = NULL,
    @AvatarBytes varbinary(max) = NULL,
    @RequestTraceId nvarchar(max) = NULL,
    @MemberId uniqueidentifier = NULL OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    SET @MemberId = NULL;

    IF @@TRANCOUNT = 0 OR XACT_STATE() <> 1
        THROW 51030,
            ''Member creation requires an active, committable caller-owned transaction.'',
            1;

    SET XACT_ABORT ON;

    DECLARE @EmptyId uniqueidentifier =
        ''00000000-0000-0000-0000-000000000000'';

    DECLARE @CreatedMemberId uniqueidentifier = NEWID();
    DECLARE @AssociationId uniqueidentifier = NEWID();
    DECLARE @PlacementRank int;
    DECLARE @DestinationFound bit = 0;
    DECLARE @AvatarByteSize bigint = NULL;
    DECLARE @Now datetime2(7) = SYSUTCDATETIME();

    -- .NET Char.IsWhiteSpace characters, matching string.Trim().
    DECLARE @Whitespace nvarchar(32) =
          NCHAR(9)  + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13)
        + NCHAR(32) + NCHAR(133) + NCHAR(160) + NCHAR(5760)
        + NCHAR(8192) + NCHAR(8193) + NCHAR(8194) + NCHAR(8195)
        + NCHAR(8196) + NCHAR(8197) + NCHAR(8198) + NCHAR(8199)
        + NCHAR(8200) + NCHAR(8201) + NCHAR(8202)
        + NCHAR(8232) + NCHAR(8233) + NCHAR(8239)
        + NCHAR(8287) + NCHAR(12288);

    IF @AccountId IS NULL OR @AccountId = @EmptyId
        THROW 50000, ''The authenticated account is required.'', 1;

    IF @DestinationId IS NULL OR @DestinationId = @EmptyId
        THROW 50000, ''The selected anchor is required.'', 1;

    SET @DestinationType =
        TRIM(@Whitespace FROM
            @DestinationType COLLATE Latin1_General_100_BIN2);

    IF @DestinationType IS NULL
       OR @DestinationType COLLATE Latin1_General_100_BIN2
            NOT IN (N''system'', N''group'', N''place'')
        THROW 50000,
            ''Destination type must be system, group, or place.'',
            1;

    SET @DisplayName =
        TRIM(@Whitespace FROM
            @DisplayName COLLATE Latin1_General_100_BIN2);

    SET @Pronouns = NULLIF(
        TRIM(@Whitespace FROM
            @Pronouns COLLATE Latin1_General_100_BIN2), N'''');

    SET @Description = NULLIF(
        TRIM(@Whitespace FROM
            @Description COLLATE Latin1_General_100_BIN2), N'''');

    SET @Color = NULLIF(
        TRIM(@Whitespace FROM
            @Color COLLATE Latin1_General_100_BIN2), N'''');

    SET @RequestTraceId = NULLIF(
        TRIM(@Whitespace FROM
            @RequestTraceId COLLATE Latin1_General_100_BIN2), N'''');

    IF @DisplayName IS NULL OR DATALENGTH(@DisplayName) = 0
        THROW 50000, ''Name is required.'', 1;

    IF DATALENGTH(@DisplayName) > 1020
        THROW 50000, ''Name exceeds the nvarchar(510) limit.'', 1;

    IF DATALENGTH(@Pronouns) > 1020
        THROW 50000, ''Pronouns exceed the nvarchar(510) limit.'', 1;

    IF DATALENGTH(@Color) > 128
        THROW 50000, ''Color exceeds the nvarchar(64) limit.'', 1;

    IF DATALENGTH(@RequestTraceId) > 200
        THROW 50000, ''RequestTraceId exceeds the nvarchar(100) limit.'', 1;

    IF @VisibilityMode IS NULL
       OR @VisibilityMode COLLATE Latin1_General_100_BIN2
            NOT IN (N''unset'', N''inherit'', N''explicit'')
        THROW 50000, ''Invalid visibility mode.'', 1;

    IF @PermissionMode IS NULL
       OR @PermissionMode COLLATE Latin1_General_100_BIN2
            NOT IN (N''unset'', N''inherit'', N''explicit'')
        THROW 50000, ''Invalid permission mode.'', 1;

    IF @VisibilityMode COLLATE Latin1_General_100_BIN2 = N''explicit''
    BEGIN
        IF @VisibilityTypeId IS NULL OR @VisibilityTypeId NOT IN (1, 2, 3)
            THROW 50000, ''Explicit visibility requires type 1, 2, or 3.'', 1;
    END
    ELSE IF @VisibilityTypeId IS NOT NULL
        THROW 50000, ''Inherited or unset visibility cannot have a type.'', 1;

    IF @PermissionMode COLLATE Latin1_General_100_BIN2 = N''explicit''
    BEGIN
        IF @PermissionCode IS NULL
           OR @PermissionCode COLLATE Latin1_General_100_BIN2
                NOT IN (N''viewer'', N''editor'', N''manager'', N''owner'')
            THROW 50000, ''Explicit permission requires a valid code.'', 1;
    END
    ELSE IF @PermissionCode IS NOT NULL
        THROW 50000, ''Inherited or unset permission cannot have a code.'', 1;

    IF @AvatarContentType IS NOT NULL
       OR @AvatarWidth IS NOT NULL
       OR @AvatarHeight IS NOT NULL
       OR @AvatarBytes IS NOT NULL
    BEGIN
        IF @AvatarContentType IS NULL
           OR @AvatarWidth IS NULL
           OR @AvatarHeight IS NULL
           OR @AvatarBytes IS NULL
            THROW 50000,
                ''An avatar requires content type, width, height, and bytes.'',
                1;

        IF @AvatarContentType COLLATE Latin1_General_100_BIN2
                NOT IN (N''image/png'', N''image/jpeg'', N''image/webp'')
            THROW 50000, ''Avatar type must be PNG, JPEG, or WebP.'', 1;

        IF @AvatarWidth NOT BETWEEN 1 AND 2048
           OR @AvatarHeight NOT BETWEEN 1 AND 2048
            THROW 50000, ''Avatar dimensions must be between 1 and 2048.'', 1;

        SET @AvatarByteSize = DATALENGTH(@AvatarBytes);

        IF @AvatarByteSize NOT BETWEEN 1 AND 2097152
            THROW 50000, ''Avatar size must be between 1 byte and 2 MiB.'', 1;
    END;

    IF @DestinationType = N''system''
    BEGIN
        SELECT
            @DestinationFound = 1
        FROM dbo.pb_systems AS s WITH (UPDLOCK, HOLDLOCK)
        WHERE s.SystemId = @DestinationId;
    END
    ELSE IF @DestinationType = N''group''
    BEGIN
        SELECT
            @DestinationFound = 1
        FROM dbo.pb_groups AS g WITH (UPDLOCK, HOLDLOCK)
        WHERE g.GroupId = @DestinationId;
    END
    ELSE
    BEGIN
        SELECT @DestinationFound = 1
        FROM dbo.pb_places AS p WITH (UPDLOCK, HOLDLOCK)
        WHERE p.PlaceId = @DestinationId;
    END;

    IF @DestinationFound = 0
        THROW 50000, ''The selected anchor was not found.'', 1;

    IF NOT EXISTS
    (
        SELECT 1
        FROM dbo.pb_accounts a WITH (HOLDLOCK)
        JOIN dbo.pb_account_statuses ast
          ON ast.AccountStatusId = a.AccountStatusId
        WHERE a.AccountId = @AccountId
          AND ast.StatusName = N''Active''
          AND ast.IsActive = 1
    )
        THROW 50000, ''The authenticated account is not active.'', 1;

    IF NOT EXISTS
    (
        SELECT 1
        FROM dbo.pb_account_object_placements destination WITH (UPDLOCK, HOLDLOCK)
        WHERE destination.AccountId = @AccountId
          AND destination.ChildObjectType = @DestinationType
          AND TRY_CONVERT(uniqueidentifier, destination.ChildObjectId) = @DestinationId
    )
        THROW 50000, ''The selected anchor is outside the account topology.'', 1;

    SELECT @PlacementRank = ISNULL(MAX(p.PlacementRank), 0) + 1
    FROM dbo.pb_account_object_placements p WITH (UPDLOCK, HOLDLOCK)
    WHERE p.AccountId = @AccountId
      AND p.ParentObjectType = @DestinationType
      AND TRY_CONVERT(uniqueidentifier, p.ParentObjectId) = @DestinationId
      AND p.ChildObjectType = N''member'';

    INSERT INTO dbo.pb_members
    (
        MemberId, DisplayName, Pronouns, Description, Color,
        IsArchived, ArchivedReason, IsPrivate, PreventTrusted,
        PreventsFrontNotifications, ReceiveMessageBoardNotifications,
        SupportsDescriptionMarkdown, LastOperationTimeMs,
        ImportedAtUtc, CreatedAtUtc, UpdatedAtUtc, VisibilityTypeId
    )
    VALUES
    (
        @CreatedMemberId,
        @DisplayName, @Pronouns, @Description, @Color,
        0, NULL, 0, 0, 0, 0, 0, NULL,
        @Now, @Now, @Now, NULL
    );

    INSERT INTO dbo.pb_account_object_placements
    (
        AccountObjectPlacementId, AccountId,
        ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId,
        PlacementRank, CreatedAtUtc
    )
    VALUES
    (
        @AssociationId, @AccountId,
        @DestinationType, CONVERT(nvarchar(36), @DestinationId),
        N''member'', CONVERT(nvarchar(36), @CreatedMemberId),
        @PlacementRank, @Now
    );

    INSERT INTO dbo.pb_member_visibility_permissions
    (
        AccountObjectPlacementId,
        VisibilityMode, VisibilityTypeId,
        PermissionMode, PermissionCode, UpdatedAtUtc
    )
    VALUES
    (
        @AssociationId,
        @VisibilityMode, @VisibilityTypeId,
        @PermissionMode, @PermissionCode, @Now
    );

    IF @AvatarByteSize IS NOT NULL
    BEGIN
        INSERT INTO dbo.pb_member_avatars
        (
            MemberId, ContentType, Width, Height,
            ByteSize, ImageBytes, UpdatedAtUtc
        )
        VALUES
        (
            @CreatedMemberId, @AvatarContentType,
            @AvatarWidth, @AvatarHeight,
            CONVERT(int, @AvatarByteSize), @AvatarBytes, @Now
        );
    END;

    INSERT INTO dbo.pb_member_write_audit
    (
        AccountId, MemberId,
        Operation, RequestTraceId, AnchorObjectType, AnchorObjectId
    )
    VALUES
    (
        @AccountId, @CreatedMemberId,
        N''member.add'', @RequestTraceId, @DestinationType,
        CONVERT(nvarchar(36), @DestinationId)
    );

    SET @MemberId = @CreatedMemberId;
END;';

    SELECT @BeforeMembers = COUNT_BIG(*) FROM dbo.pb_members;
    SELECT @BeforePlacements = COUNT_BIG(*) FROM dbo.pb_account_object_placements;
    SELECT @BeforePolicies = COUNT_BIG(*) FROM dbo.pb_member_visibility_permissions;
    SELECT @BeforeAudit = COUNT_BIG(*) FROM dbo.pb_member_write_audit;

    SAVE TRANSACTION MemberCreationTests;

    DECLARE @Cases TABLE (AnchorType nvarchar(32) PRIMARY KEY);
    INSERT INTO @Cases VALUES (N'system'), (N'group'), (N'place');

    DECLARE @Type nvarchar(32), @AccountId uniqueidentifier,
            @AnchorId uniqueidentifier, @MemberId uniqueidentifier,
            @PlacementId uniqueidentifier;

    WHILE EXISTS (SELECT 1 FROM @Cases)
    BEGIN
        SELECT TOP (1) @Type = AnchorType FROM @Cases ORDER BY AnchorType;
        SET @AccountId = NULL;
        SET @AnchorId = NULL;
        SET @MemberId = NULL;
        SET @PlacementId = NULL;

        SELECT TOP (1) @AccountId = p.AccountId,
            @AnchorId = TRY_CONVERT(uniqueidentifier, p.ChildObjectId)
        FROM dbo.pb_account_object_placements p
        JOIN dbo.pb_accounts a ON a.AccountId = p.AccountId
        JOIN dbo.pb_account_statuses ast ON ast.AccountStatusId = a.AccountStatusId
        WHERE p.ChildObjectType = @Type
          AND ast.StatusName = N'Active' AND ast.IsActive = 1
          AND TRY_CONVERT(uniqueidentifier, p.ChildObjectId) IS NOT NULL
        ORDER BY p.AccountId, p.ChildObjectId;

        IF @AnchorId IS NULL THROW 51070, 'Test anchor not found.', 1;

        EXEC dbo.pb_create_member_with_destination
            @AccountId = @AccountId, @DestinationType = @Type,
            @DestinationId = @AnchorId, @DisplayName = N'__CanonicalMemberCreationTest__',
            @VisibilityMode = N'explicit', @VisibilityTypeId = 1,
            @PermissionMode = N'explicit', @PermissionCode = N'editor',
            @MemberId = @MemberId OUTPUT;

        IF NOT EXISTS (SELECT 1 FROM dbo.pb_members WHERE MemberId = @MemberId AND SystemId IS NULL)
            THROW 51071, 'Member creation or legacy ownership check failed.', 1;

        SELECT @PlacementId = AccountObjectPlacementId
        FROM dbo.pb_account_object_placements
        WHERE AccountId = @AccountId AND ParentObjectType = @Type
          AND TRY_CONVERT(uniqueidentifier, ParentObjectId) = @AnchorId
          AND ChildObjectType = N'member'
          AND TRY_CONVERT(uniqueidentifier, ChildObjectId) = @MemberId;

        IF @PlacementId IS NULL THROW 51072, 'Canonical placement missing.', 1;

        IF NOT EXISTS
        (
            SELECT 1 FROM dbo.pb_member_visibility_permissions
            WHERE AccountObjectPlacementId = @PlacementId
              AND MemberId IS NULL AND GroupMemberId IS NULL AND PlaceMemberId IS NULL
              AND VisibilityMode = N'explicit' AND VisibilityTypeId = 1
              AND PermissionMode = N'explicit' AND PermissionCode = N'editor'
        ) THROW 51073, 'Canonical placement policy missing.', 1;

        IF EXISTS (SELECT 1 FROM dbo.pb_group_members WHERE MemberId = @MemberId)
           OR EXISTS (SELECT 1 FROM dbo.pb_place_members WHERE MemberId = @MemberId)
            THROW 51074, 'Legacy membership row created.', 1;

        IF NOT EXISTS
        (
            SELECT 1 FROM dbo.pb_member_write_audit
            WHERE MemberId = @MemberId AND AccountId = @AccountId
              AND SystemId IS NULL AND SystemMembershipId IS NULL
              AND AnchorObjectType = @Type
              AND TRY_CONVERT(uniqueidentifier, AnchorObjectId) = @AnchorId
        ) THROW 51075, 'Canonical audit context missing.', 1;

        SET @TestsPassed += 1;
        SELECT @Type AS [DestinationType], N'PASS' AS [TestResult];
        DELETE FROM @Cases WHERE AnchorType = @Type;
    END;

    ROLLBACK TRANSACTION MemberCreationTests;

    IF @BeforeMembers <> (SELECT COUNT_BIG(*) FROM dbo.pb_members)
       OR @BeforePlacements <> (SELECT COUNT_BIG(*) FROM dbo.pb_account_object_placements)
       OR @BeforePolicies <> (SELECT COUNT_BIG(*) FROM dbo.pb_member_visibility_permissions)
       OR @BeforeAudit <> (SELECT COUNT_BIG(*) FROM dbo.pb_member_write_audit)
        THROW 51076, 'Test data was not completely rolled back.', 1;

    COMMIT TRANSACTION;

    SELECT N'PASS' AS [TestResult], @TestsPassed AS [AnchorTypesTested],
           N'Unchanged' AS [ProductionData], @@TRANCOUNT AS [OpenTransactions];

END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- Step 7 end
