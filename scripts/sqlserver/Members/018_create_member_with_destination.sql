USE [PluralBridgeChap2SafeSpine];
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

/*
    Internal storage operation for anchor-based Member creation.

    Transaction contract:
      - The caller must open a transaction.
      - This procedure never commits or rolls back.
      - The API must run the existing anchor/branch authorization
        on the same connection and transaction before committing.
      - Any failure must cause the caller to roll back.
      - MemberId remains provisional until the caller commits.

    Authorization:
      - AccountId comes from the authenticated API context.
      - This procedure does not grant memberships or roles.
      - It is not an independently authorized end-user operation.

    Avatar:
      - API calls must supply the output of the existing server-side
        avatar preparation, including dimensions read from the image.
      - SQL enforces storage limits; it does not decode image headers.

    Destination:
      - System: pb_members.SystemId is the selected System.
      - Group: create pb_group_members; copy the Group's nullable SystemId.
      - Place: create pb_place_members; pb_members.SystemId remains NULL.

    No Fronting, Notes, anchor placements, or access roles are written.
*/
CREATE OR ALTER PROCEDURE dbo.pb_create_member_with_destination
    @AccountId uniqueidentifier,
    @DestinationType nvarchar(max),
    @DestinationId uniqueidentifier,
    @DisplayName nvarchar(max),
    @Pronouns nvarchar(max) = NULL,
    @Description nvarchar(max) = NULL,
    @Color nvarchar(max) = NULL,
    @VisibilityMode nvarchar(max) = N'inherit',
    @VisibilityTypeId int = NULL,
    @PermissionMode nvarchar(max) = N'inherit',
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
            'Member creation requires an active, committable caller-owned transaction.',
            1;

    SET XACT_ABORT ON;

    DECLARE @EmptyId uniqueidentifier =
        '00000000-0000-0000-0000-000000000000';

    DECLARE @CreatedMemberId uniqueidentifier = NEWID();
    DECLARE @AssociationId uniqueidentifier = NEWID();
    DECLARE @MemberSystemId uniqueidentifier = NULL;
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
        THROW 50000, 'The authenticated account is required.', 1;

    IF @DestinationId IS NULL OR @DestinationId = @EmptyId
        THROW 50000, 'The selected anchor is required.', 1;

    SET @DestinationType =
        TRIM(@Whitespace FROM
            @DestinationType COLLATE Latin1_General_100_BIN2);

    IF @DestinationType IS NULL
       OR @DestinationType COLLATE Latin1_General_100_BIN2
            NOT IN (N'system', N'group', N'place')
        THROW 50000,
            'Destination type must be system, group, or place.',
            1;

    SET @DisplayName =
        TRIM(@Whitespace FROM
            @DisplayName COLLATE Latin1_General_100_BIN2);

    SET @Pronouns = NULLIF(
        TRIM(@Whitespace FROM
            @Pronouns COLLATE Latin1_General_100_BIN2), N'');

    SET @Description = NULLIF(
        TRIM(@Whitespace FROM
            @Description COLLATE Latin1_General_100_BIN2), N'');

    SET @Color = NULLIF(
        TRIM(@Whitespace FROM
            @Color COLLATE Latin1_General_100_BIN2), N'');

    SET @RequestTraceId = NULLIF(
        TRIM(@Whitespace FROM
            @RequestTraceId COLLATE Latin1_General_100_BIN2), N'');

    IF @DisplayName IS NULL OR DATALENGTH(@DisplayName) = 0
        THROW 50000, 'Name is required.', 1;

    IF DATALENGTH(@DisplayName) > 1020
        THROW 50000, 'Name exceeds the nvarchar(510) limit.', 1;

    IF DATALENGTH(@Pronouns) > 1020
        THROW 50000, 'Pronouns exceed the nvarchar(510) limit.', 1;

    IF DATALENGTH(@Color) > 128
        THROW 50000, 'Color exceeds the nvarchar(64) limit.', 1;

    IF DATALENGTH(@RequestTraceId) > 200
        THROW 50000, 'RequestTraceId exceeds the nvarchar(100) limit.', 1;

    IF @VisibilityMode IS NULL
       OR @VisibilityMode COLLATE Latin1_General_100_BIN2
            NOT IN (N'unset', N'inherit', N'explicit')
        THROW 50000, 'Invalid visibility mode.', 1;

    IF @PermissionMode IS NULL
       OR @PermissionMode COLLATE Latin1_General_100_BIN2
            NOT IN (N'unset', N'inherit', N'explicit')
        THROW 50000, 'Invalid permission mode.', 1;

    IF @VisibilityMode COLLATE Latin1_General_100_BIN2 = N'explicit'
    BEGIN
        IF @VisibilityTypeId IS NULL OR @VisibilityTypeId NOT IN (1, 2, 3)
            THROW 50000, 'Explicit visibility requires type 1, 2, or 3.', 1;
    END
    ELSE IF @VisibilityTypeId IS NOT NULL
        THROW 50000, 'Inherited or unset visibility cannot have a type.', 1;

    IF @PermissionMode COLLATE Latin1_General_100_BIN2 = N'explicit'
    BEGIN
        IF @PermissionCode IS NULL
           OR @PermissionCode COLLATE Latin1_General_100_BIN2
                NOT IN (N'viewer', N'editor', N'manager', N'owner')
            THROW 50000, 'Explicit permission requires a valid code.', 1;
    END
    ELSE IF @PermissionCode IS NOT NULL
        THROW 50000, 'Inherited or unset permission cannot have a code.', 1;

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
                'An avatar requires content type, width, height, and bytes.',
                1;

        IF @AvatarContentType COLLATE Latin1_General_100_BIN2
                NOT IN (N'image/png', N'image/jpeg', N'image/webp')
            THROW 50000, 'Avatar type must be PNG, JPEG, or WebP.', 1;

        IF @AvatarWidth NOT BETWEEN 1 AND 2048
           OR @AvatarHeight NOT BETWEEN 1 AND 2048
            THROW 50000, 'Avatar dimensions must be between 1 and 2048.', 1;

        SET @AvatarByteSize = DATALENGTH(@AvatarBytes);

        IF @AvatarByteSize NOT BETWEEN 1 AND 2097152
            THROW 50000, 'Avatar size must be between 1 byte and 2 MiB.', 1;
    END;

    IF @DestinationType = N'system'
    BEGIN
        SELECT
            @DestinationFound = 1,
            @MemberSystemId = s.SystemId
        FROM dbo.pb_systems AS s WITH (UPDLOCK, HOLDLOCK)
        WHERE s.SystemId = @DestinationId;
    END
    ELSE IF @DestinationType = N'group'
    BEGIN
        SELECT
            @DestinationFound = 1,
            @MemberSystemId = g.SystemId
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
        THROW 50000, 'The selected anchor was not found.', 1;

    INSERT INTO dbo.pb_members
    (
        MemberId, SystemId, DisplayName, Pronouns, Description, Color,
        IsArchived, ArchivedReason, IsPrivate, PreventTrusted,
        PreventsFrontNotifications, ReceiveMessageBoardNotifications,
        SupportsDescriptionMarkdown, LastOperationTimeMs,
        ImportedAtUtc, CreatedAtUtc, UpdatedAtUtc, VisibilityTypeId
    )
    VALUES
    (
        @CreatedMemberId, @MemberSystemId,
        @DisplayName, @Pronouns, @Description, @Color,
        0, NULL, 0, 0, 0, 0, 0, NULL,
        @Now, @Now, @Now, NULL
    );

    IF @DestinationType = N'group'
    BEGIN
        INSERT INTO dbo.pb_group_members
        (
            GroupMemberId, SystemId, GroupId, MemberId,
            SourceGroupId, SourceMemberId, CreatedAtUtc
        )
        VALUES
        (
            @AssociationId, @MemberSystemId, @DestinationId,
            @CreatedMemberId, NULL, NULL, @Now
        );
    END
    ELSE IF @DestinationType = N'place'
    BEGIN
        INSERT INTO dbo.pb_place_members
        (
            PlaceMemberId, PlaceId, MemberId,
            MembershipRank, CreatedAtUtc, UpdatedAtUtc
        )
        VALUES
        (
            @AssociationId, @DestinationId, @CreatedMemberId,
            NULL, @Now, NULL
        );
    END;

    INSERT INTO dbo.pb_member_visibility_permissions
    (
        MemberId, GroupMemberId, PlaceMemberId,
        VisibilityMode, VisibilityTypeId,
        PermissionMode, PermissionCode, UpdatedAtUtc
    )
    VALUES
    (
        CASE WHEN @DestinationType = N'system'
            THEN @CreatedMemberId END,
        CASE WHEN @DestinationType = N'group'
            THEN @AssociationId END,
        CASE WHEN @DestinationType = N'place'
            THEN @AssociationId END,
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
        SystemId, AccountId, SystemMembershipId, MemberId,
        Operation, RequestTraceId, AnchorObjectType, AnchorObjectId
    )
    VALUES
    (
        @MemberSystemId, @AccountId, NULL, @CreatedMemberId,
        N'member.add', @RequestTraceId, @DestinationType,
        CONVERT(nvarchar(36), @DestinationId)
    );

    SET @MemberId = @CreatedMemberId;
END;
GO
