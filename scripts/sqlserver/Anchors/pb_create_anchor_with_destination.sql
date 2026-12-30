-- Copyright (c) 2026 Needs of the Many
-- SPDX-License-Identifier: GPL-3.0-or-later
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER PROCEDURE dbo.pb_create_anchor_with_destination
    @AccountId uniqueidentifier,
    @AnchorType nvarchar(max),
    @DestinationType nvarchar(max),
    @DestinationId uniqueidentifier,
    @DisplayName nvarchar(max),
    @Description nvarchar(max) = NULL,
    @VisibilityMode nvarchar(max) = N'inherit',
    @VisibilityTypeId int = NULL,
    @PermissionMode nvarchar(max) = N'inherit',
    @PermissionCode nvarchar(max) = NULL,
    @AnchorId uniqueidentifier = NULL OUTPUT,
    @Color nvarchar(max) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @AnchorId = NULL;

    -- Internal storage operation, matching the member creation contract.
    -- The API resolves AccountId from the authenticated session and authorizes
    -- a nested destination using the existing branch authorization on the same
    -- connection and transaction. The caller owns commit/rollback. Never expose
    -- this procedure directly as an independently authorized user operation.
    IF @@TRANCOUNT = 0 OR XACT_STATE() <> 1
        THROW 51030, 'Anchor creation requires a committable caller-owned transaction.', 1;
    SET XACT_ABORT ON;

    DECLARE @EmptyId uniqueidentifier = '00000000-0000-0000-0000-000000000000';
    DECLARE @NewId uniqueidentifier = NEWID(), @MembershipId uniqueidentifier = NEWID();
    DECLARE @Now datetime2(7) = SYSUTCDATETIME();
    DECLARE @StatusId int, @RoleId int, @DestinationFound bit = 0;
    DECLARE @Whitespace nvarchar(32) = NCHAR(9)+NCHAR(10)+NCHAR(11)+NCHAR(12)+NCHAR(13)
        +NCHAR(32)+NCHAR(133)+NCHAR(160)+NCHAR(5760)+NCHAR(8192)+NCHAR(8193)
        +NCHAR(8194)+NCHAR(8195)+NCHAR(8196)+NCHAR(8197)+NCHAR(8198)+NCHAR(8199)
        +NCHAR(8200)+NCHAR(8201)+NCHAR(8202)+NCHAR(8232)+NCHAR(8233)+NCHAR(8239)
        +NCHAR(8287)+NCHAR(12288);

    IF @AccountId IS NULL OR @AccountId = @EmptyId OR @DestinationId IS NULL OR @DestinationId = @EmptyId
        THROW 50000, 'The account and destination are required.', 1;
    IF @AnchorType IS NULL OR @AnchorType COLLATE Latin1_General_100_BIN2 NOT IN (N'system', N'group', N'place')
        THROW 50000, 'Anchor type must be system, group, or place.', 1;
    IF @DestinationType IS NULL OR @DestinationType COLLATE Latin1_General_100_BIN2 NOT IN (N'account', N'system', N'group', N'place')
        THROW 50000, 'Destination type must be account, system, group, or place.', 1;
    IF @DestinationType = N'account' AND @DestinationId <> @AccountId
        THROW 50000, 'The account destination must be the authenticated account.', 1;

    SET @DisplayName = TRIM(@Whitespace FROM @DisplayName COLLATE Latin1_General_100_BIN2);
    SET @Description = NULLIF(TRIM(@Whitespace FROM @Description COLLATE Latin1_General_100_BIN2), N'');
    IF @DisplayName IS NULL OR DATALENGTH(@DisplayName) = 0
        THROW 50000, 'Name is required.', 1;
    IF (@AnchorType = N'group' AND DATALENGTH(@DisplayName) > 400)
       OR DATALENGTH(@DisplayName) > 1020
        THROW 50000, 'Name exceeds the selected anchor type storage limit.', 1;
    IF @Color IS NOT NULL AND
       NOT ((DATALENGTH(@Color) = 14 AND @Color COLLATE Latin1_General_100_BIN2 LIKE N'#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]')
         OR (DATALENGTH(@Color) = 18 AND @Color COLLATE Latin1_General_100_BIN2 LIKE N'#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'))
        THROW 50000, 'Color must be a hexadecimal RGB or RGBA value.', 1;

    IF @VisibilityMode IS NULL OR @VisibilityMode COLLATE Latin1_General_100_BIN2 NOT IN (N'inherit', N'unset', N'explicit')
        THROW 50000, 'Invalid visibility mode.', 1;
    IF (@VisibilityMode = N'explicit' AND (@VisibilityTypeId IS NULL OR @VisibilityTypeId NOT IN (1,2,3,5,6,7,8,9)))
       OR (@VisibilityMode <> N'explicit' AND @VisibilityTypeId IS NOT NULL)
        THROW 50000, 'Invalid visibility mode and type combination.', 1;
    IF @PermissionMode IS NULL OR @PermissionMode COLLATE Latin1_General_100_BIN2 NOT IN (N'inherit', N'unset', N'explicit')
        THROW 50000, 'Invalid permission mode.', 1;
    IF (@PermissionMode = N'explicit' AND (@PermissionCode IS NULL OR @PermissionCode COLLATE Latin1_General_100_BIN2 NOT IN (N'viewer', N'editor', N'manager', N'owner')))
       OR (@PermissionMode <> N'explicit' AND @PermissionCode IS NOT NULL)
        THROW 50000, 'Invalid permission mode and code combination.', 1;

    -- Serialize creation for this account.
    IF NOT EXISTS (SELECT 1 FROM dbo.pb_accounts a WITH (UPDLOCK,HOLDLOCK)
        JOIN dbo.pb_account_statuses s ON s.AccountStatusId = a.AccountStatusId
        WHERE a.AccountId = @AccountId AND s.IsActive = 1)
        THROW 51401, 'The authenticated account is unavailable.', 1;

    SELECT @StatusId = MembershipStatusId FROM dbo.pb_system_membership_statuses
    WHERE StatusName = N'Active' AND IsActive = 1;
    SELECT @RoleId = RoleId FROM dbo.pb_roles WHERE RoleName = N'Owner' AND IsActive = 1;
    IF @StatusId IS NULL OR @RoleId IS NULL
        THROW 51031, 'The Active membership status or Owner role is unavailable.', 1;

    IF @DestinationType = N'account' SET @DestinationFound = 1;
    ELSE IF @DestinationType = N'system'
        SELECT @DestinationFound = 1 FROM dbo.pb_systems WITH (UPDLOCK,HOLDLOCK) WHERE SystemId = @DestinationId;
    ELSE IF @DestinationType = N'group'
        SELECT @DestinationFound = 1 FROM dbo.pb_groups WITH (UPDLOCK,HOLDLOCK) WHERE GroupId = @DestinationId;
    ELSE IF @DestinationType = N'place'
        SELECT @DestinationFound = 1 FROM dbo.pb_places WITH (UPDLOCK,HOLDLOCK) WHERE PlaceId = @DestinationId;
    IF @DestinationFound = 0 THROW 50000, 'The selected destination was not found.', 1;

    -- Account-scoped placements are the only containment writes.
    IF @AnchorType = N'system'
        INSERT dbo.pb_systems (SystemId,SystemName,Description,Color,IsArchived,ImportedAtUtc,CreatedAtUtc,UpdatedAtUtc)
        VALUES (@NewId,@DisplayName,@Description,@Color,0,@Now,@Now,@Now);
    ELSE IF @AnchorType = N'group'
        INSERT dbo.pb_groups (GroupId,GroupName,GroupDesc,Color,SupportsDescMarkdown,SourceExists,CreatedAtUtc,UpdatedAtUtc)
        VALUES (@NewId,@DisplayName,@Description,@Color,0,1,@Now,@Now);
    ELSE
        INSERT dbo.pb_places (PlaceId,AccountId,PlaceName,Description,Color,CreatedAtUtc,UpdatedAtUtc)
        VALUES (@NewId,@AccountId,@DisplayName,@Description,@Color,@Now,@Now);

    INSERT dbo.pb_account_object_placements
        (AccountId,ParentObjectType,ParentObjectId,ChildObjectType,ChildObjectId,CreatedAtUtc)
    VALUES (@AccountId,@DestinationType,CONVERT(nvarchar(36),@DestinationId),@AnchorType,CONVERT(nvarchar(36),@NewId),@Now);

    -- Access membership is independent of the user-selected permission policy.
    INSERT dbo.pb_object_memberships (ObjectMembershipId,AccountId,ObjectType,ObjectId,MembershipStatusId,CreatedAtUtc)
    VALUES (@MembershipId,@AccountId,@AnchorType,CONVERT(nvarchar(36),@NewId),@StatusId,@Now);
    INSERT dbo.pb_object_membership_roles (ObjectMembershipId,RoleId,CreatedAtUtc)
    VALUES (@MembershipId,@RoleId,@Now);

    INSERT dbo.pb_anchor_visibility_permissions
        (AccountId,SystemId,GroupId,PlaceId,VisibilityMode,VisibilityTypeId,PermissionMode,PermissionCode,UpdatedAtUtc)
    VALUES (@AccountId,CASE WHEN @AnchorType=N'system' THEN @NewId END,
        CASE WHEN @AnchorType=N'group' THEN @NewId END,CASE WHEN @AnchorType=N'place' THEN @NewId END,
        @VisibilityMode,@VisibilityTypeId,@PermissionMode,@PermissionCode,@Now);

    SET @AnchorId = @NewId;
END;
GO
