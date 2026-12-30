/****** Object:  StoredProcedure [dbo].[pb_relationship_validate_policies]    Script Date: 12/29/2026 7:59:27 PM ******/
SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO

CREATE OR ALTER PROCEDURE [dbo].[pb_relationship_validate_policies]
    @VisibilityMode nvarchar(max) OUTPUT,
    @VisibilityTypeId int,
    @PermissionMode nvarchar(max) OUTPUT,
    @PermissionCode nvarchar(max) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @VisibilityMode = LOWER(LTRIM(RTRIM(@VisibilityMode)));
    SET @PermissionMode = LOWER(LTRIM(RTRIM(@PermissionMode)));
    SET @PermissionCode = LOWER(LTRIM(RTRIM(@PermissionCode)));

    IF @VisibilityMode IS NULL
       OR @VisibilityMode COLLATE Latin1_General_100_BIN2 NOT IN (N'unset', N'inherit', N'explicit')
        THROW 51100, 'Visibility mode must be unset, inherit, or explicit.', 1;
    IF (@VisibilityMode IN (N'unset', N'inherit') AND @VisibilityTypeId IS NOT NULL)
       OR (@VisibilityMode = N'explicit' AND (@VisibilityTypeId IS NULL OR @VisibilityTypeId NOT IN (1, 2, 3, 5, 6, 7, 8, 9)))
        THROW 51100, 'Explicit visibility requires type 1, 2, 3, 5, 6, 7, 8, or 9; unset/inherit requires no type.', 1;
    IF @VisibilityTypeId IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM dbo.pb_visibility_types WHERE VisibilityTypeId = @VisibilityTypeId)
        THROW 51100, 'The requested visibility type is not installed.', 1;

    IF @PermissionMode IS NULL
       OR @PermissionMode COLLATE Latin1_General_100_BIN2 NOT IN (N'unset', N'inherit', N'explicit')
        THROW 51100, 'Permission mode must be unset, inherit, or explicit.', 1;
    IF (@PermissionMode IN (N'unset', N'inherit') AND @PermissionCode IS NOT NULL)
       OR (@PermissionMode = N'explicit' AND
           (@PermissionCode IS NULL OR @PermissionCode COLLATE Latin1_General_100_BIN2
               NOT IN (N'viewer', N'editor', N'manager', N'owner')))
        THROW 51100, 'Explicit permission requires viewer, editor, manager, or owner; unset/inherit requires no code.', 1;
END;
GO


