-- Copyright (c) 2026 Needs of the Many
-- SPDX-License-Identifier: GPL-3.0-or-later
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.pb_save_anchor_edit
    @AccountId uniqueidentifier,
    @AnchorType nvarchar(32),
    @AnchorId uniqueidentifier,
    @ParentType nvarchar(32),
    @ParentId uniqueidentifier,
    @DisplayName nvarchar(max),
    @Description nvarchar(max),
    @VisibilityMode nvarchar(16),
    @VisibilityTypeId int,
    @PermissionMode nvarchar(16),
    @PermissionCode nvarchar(16),
    @SetColor bit = 0,
    @Color nvarchar(max) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @@TRANCOUNT = 0 OR XACT_STATE() <> 1
        THROW 51030, 'Anchor save requires a caller-owned transaction.', 1;

    IF @AnchorType IS NULL
       OR @AnchorType COLLATE Latin1_General_100_BIN2
          NOT IN (N'system', N'group', N'place')
        THROW 50000, 'Invalid anchor type.', 1;

    SET @DisplayName = TRIM(@DisplayName);
    SET @Description = NULLIF(TRIM(@Description), N'');

    IF @DisplayName IS NULL OR DATALENGTH(@DisplayName) = 0
       OR DATALENGTH(@DisplayName) >
          CASE WHEN @AnchorType = N'group' THEN 400 ELSE 1020 END
        THROW 50000, 'Invalid anchor name.', 1;

    IF @SetColor IS NULL OR (@SetColor = 0 AND @Color IS NOT NULL)
        THROW 50000, 'Color requires an explicit color change.', 1;
    IF @SetColor = 1 AND @Color IS NOT NULL AND
       NOT ((DATALENGTH(@Color) = 14 AND @Color COLLATE Latin1_General_100_BIN2 LIKE N'#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]')
         OR (DATALENGTH(@Color) = 18 AND @Color COLLATE Latin1_General_100_BIN2 LIKE N'#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'))
        THROW 50000, 'Color must be a hexadecimal RGB or RGBA value.', 1;

    IF @VisibilityMode IS NULL
       OR @VisibilityMode NOT IN (N'inherit', N'unset', N'explicit')
       OR (@VisibilityMode = N'explicit'
           AND (@VisibilityTypeId IS NULL
                OR @VisibilityTypeId NOT IN (1,2,3,5,6,7,8,9)))
       OR (@VisibilityMode <> N'explicit' AND @VisibilityTypeId IS NOT NULL)
        THROW 50000, 'Invalid visibility policy.', 1;

    IF @PermissionMode IS NULL
       OR @PermissionMode NOT IN (N'inherit', N'unset', N'explicit')
       OR (@PermissionMode = N'explicit'
           AND (@PermissionCode IS NULL
                OR @PermissionCode NOT IN (N'viewer', N'editor', N'manager', N'owner')))
       OR (@PermissionMode <> N'explicit' AND @PermissionCode IS NOT NULL)
        THROW 50000, 'Invalid permission policy.', 1;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.pb_account_object_placements WITH (UPDLOCK,HOLDLOCK)
        WHERE AccountId = @AccountId
          AND ChildObjectType = @AnchorType
          AND TRY_CONVERT(uniqueidentifier, ChildObjectId) = @AnchorId
          AND ParentObjectType = @ParentType
          AND TRY_CONVERT(uniqueidentifier, ParentObjectId) = @ParentId
    )
        THROW 51021, 'Anchor placement no longer exists.', 1;

    DECLARE @Now datetime2(7) = SYSUTCDATETIME();
    DECLARE @Updated int = 0;

    IF @AnchorType = N'system'
    BEGIN
        UPDATE dbo.pb_systems
        SET SystemName = @DisplayName,
            Description = @Description,
            Color = CASE WHEN @SetColor = 1 THEN @Color ELSE Color END,
            UpdatedAtUtc = @Now
        WHERE SystemId = @AnchorId;
        SET @Updated = @@ROWCOUNT;
    END
    ELSE IF @AnchorType = N'group'
    BEGIN
        UPDATE dbo.pb_groups
        SET GroupName = @DisplayName,
            GroupDesc = @Description,
            Color = CASE WHEN @SetColor = 1 THEN @Color ELSE Color END,
            UpdatedAtUtc = @Now
        WHERE GroupId = @AnchorId;
        SET @Updated = @@ROWCOUNT;
    END
    ELSE
    BEGIN
        UPDATE dbo.pb_places
        SET PlaceName = @DisplayName,
            Description = @Description,
            Color = CASE WHEN @SetColor = 1 THEN @Color ELSE Color END,
            UpdatedAtUtc = @Now
        WHERE PlaceId = @AnchorId;
        SET @Updated = @@ROWCOUNT;
    END;

    IF @Updated <> 1
        THROW 50000, 'Anchor not found.', 1;

    UPDATE dbo.pb_anchor_visibility_permissions WITH (UPDLOCK,HOLDLOCK)
    SET VisibilityMode = @VisibilityMode,
        VisibilityTypeId = @VisibilityTypeId,
        PermissionMode = @PermissionMode,
        PermissionCode = @PermissionCode,
        UpdatedAtUtc = @Now
    WHERE AccountId = @AccountId
      AND (
           (@AnchorType = N'system' AND SystemId = @AnchorId)
        OR (@AnchorType = N'group'  AND GroupId = @AnchorId)
        OR (@AnchorType = N'place'  AND PlaceId = @AnchorId)
      );

    IF @@ROWCOUNT = 0
        INSERT dbo.pb_anchor_visibility_permissions
        (
            AccountId, SystemId, GroupId, PlaceId,
            VisibilityMode, VisibilityTypeId,
            PermissionMode, PermissionCode, UpdatedAtUtc
        )
        VALUES
        (
            @AccountId,
            CASE WHEN @AnchorType = N'system' THEN @AnchorId END,
            CASE WHEN @AnchorType = N'group' THEN @AnchorId END,
            CASE WHEN @AnchorType = N'place' THEN @AnchorId END,
            @VisibilityMode, @VisibilityTypeId,
            @PermissionMode, @PermissionCode, @Now
        );
END;

GO
