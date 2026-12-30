-- Transactional migration for the existing PluralBridgeAlpha database.
-- Expands stored visibility choices only. It does not grant external access.
-- Do not execute from this change set until independent review approves it.
--
-- Execution:
--   1. Confirm the session database is PluralBridgeAlpha.
--   2. Run this script in SSMS with SQLCMD mode disabled.
--   3. Confirm the verification result sets at the end.
--
-- Rollback requirements:
--   Restore the four visibility CHECK constraints to IDs 1, 2, and 3.
--   Restore the five stored procedures to the pre-migration 1/2/3 validation.
--   Delete the five new type 3 definitions and visibility types 5 through 9
--   only when no stored policy still references those IDs.
--   Use PluralBridgeAlpha-VisibilityCatalog-Rollback.sql for that reverse path.
--
-- This script is one executable batch. The transaction is enclosed in
-- BEGIN TRY / BEGIN CATCH. Each CREATE OR ALTER PROCEDURE is deployed
-- through sys.sp_executesql so a compilation error rolls the transaction back.

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

IF @@TRANCOUNT <> 0
    THROW 50000, 'Stop: this script must not run inside an existing transaction.', 1;

IF DB_NAME() <> N'PluralBridgeAlpha'
    THROW 50000, 'Stop: set the query window database dropdown to PluralBridgeAlpha.', 1;

DECLARE @ScriptTransaction bit = 0;

BEGIN TRY
    BEGIN TRANSACTION;
    SET @ScriptTransaction = 1;


IF OBJECT_ID(N'dbo.pb_visibility_types', N'U') IS NULL
    THROW 50000, 'Stop: dbo.pb_visibility_types is missing.', 1;
IF OBJECT_ID(N'dbo.pb_custom_fields', N'U') IS NULL
    THROW 50000, 'Stop: dbo.pb_custom_fields is missing.', 1;
IF OBJECT_ID(N'dbo.pb_anchor_relationships', N'U') IS NULL
    THROW 50000, 'Stop: dbo.pb_anchor_relationships is missing.', 1;
IF OBJECT_ID(N'dbo.pb_anchor_visibility_permissions', N'U') IS NULL
    THROW 50000, 'Stop: dbo.pb_anchor_visibility_permissions is missing.', 1;
IF OBJECT_ID(N'dbo.pb_member_visibility_permissions', N'U') IS NULL
    THROW 50000, 'Stop: dbo.pb_member_visibility_permissions is missing.', 1;
IF OBJECT_ID(N'dbo.pb_myself_relationship_policies', N'U') IS NULL
    THROW 50000, 'Stop: dbo.pb_myself_relationship_policies is missing.', 1;

IF EXISTS
(
    SELECT 1
    FROM (VALUES
        (1, N'ONLY_YOU', N'Only you'),
        (2, N'TRUSTED_FRIENDS', N'Trusted friends'),
        (3, N'ALL_FRIENDS', N'All friends'),
        (4, N'SELECTED_PEOPLE', N'Selected people')
    ) AS expected(VisibilityTypeId, VisibilityCode, DisplayName)
    WHERE NOT EXISTS
    (
        SELECT 1
        FROM dbo.pb_visibility_types AS installed
        WHERE installed.VisibilityTypeId = expected.VisibilityTypeId
          AND installed.VisibilityCode = expected.VisibilityCode
          AND installed.DisplayName = expected.DisplayName
    )
)
    THROW 50000, 'Stop: visibility type IDs 1 through 4 are missing or do not match the preserved catalog.', 1;

IF EXISTS
(
    SELECT 1
    FROM dbo.pb_visibility_types AS installed
    INNER JOIN (VALUES
        (5, N'THERAPISTS', N'Therapists'),
        (6, N'PHYSICIANS', N'Physicians'),
        (7, N'FAMILY_MEMBERS', N'Family members'),
        (8, N'PARTNERS', N'Partners'),
        (9, N'CAREGIVERS', N'Caregivers')
    ) AS proposed(VisibilityTypeId, VisibilityCode, DisplayName)
        ON installed.VisibilityTypeId = proposed.VisibilityTypeId
        OR installed.VisibilityCode = proposed.VisibilityCode
    WHERE installed.VisibilityTypeId <> proposed.VisibilityTypeId
       OR installed.VisibilityCode <> proposed.VisibilityCode
       OR installed.DisplayName <> proposed.DisplayName
)
    THROW 50000, 'Stop: a proposed visibility type ID or code is already installed with a different definition.', 1;

INSERT dbo.pb_visibility_types (VisibilityTypeId, VisibilityCode, DisplayName, Description)
SELECT proposed.VisibilityTypeId, proposed.VisibilityCode, proposed.DisplayName, proposed.Description
FROM (VALUES
    (5, N'THERAPISTS', N'Therapists', N'Stored audience choice for therapists. This choice does not grant access.'),
    (6, N'PHYSICIANS', N'Physicians', N'Stored audience choice for physicians. This choice does not grant access.'),
    (7, N'FAMILY_MEMBERS', N'Family members', N'Stored audience choice for family members. This choice does not grant access.'),
    (8, N'PARTNERS', N'Partners', N'Stored audience choice for partners. This choice does not grant access.'),
    (9, N'CAREGIVERS', N'Caregivers', N'Stored audience choice for caregivers. This choice does not grant access.')
) AS proposed(VisibilityTypeId, VisibilityCode, DisplayName, Description)
WHERE NOT EXISTS
(
    SELECT 1
    FROM dbo.pb_visibility_types AS installed
    WHERE installed.VisibilityTypeId = proposed.VisibilityTypeId
);

IF EXISTS
(
    SELECT 1
    FROM (VALUES
        (N'Not set'), (N'Inherit'), (N'Explicit'), (N'Only you'),
        (N'Trusted friends'), (N'All friends'), (N'Selected people'),
        (N'Archive'), (N'Restore')
    ) AS expected(FieldName)
    WHERE NOT EXISTS
    (
        SELECT 1
        FROM dbo.pb_custom_fields AS installed
        WHERE installed.CustomFieldTypeCode = 3
          AND installed.AccountId IS NULL
          AND installed.ObjectId IS NULL
          AND installed.ObjectType IS NULL
          AND installed.FieldName = expected.FieldName
    )
)
    THROW 50000, 'Stop: one or more existing global type 3 definitions are missing.', 1;

IF EXISTS
(
    SELECT FieldName
    FROM dbo.pb_custom_fields
    WHERE CustomFieldTypeCode = 3
      AND AccountId IS NULL
      AND ObjectId IS NULL
      AND ObjectType IS NULL
      AND FieldName IN (
          N'Not set', N'Inherit', N'Explicit', N'Only you',
          N'Trusted friends', N'All friends', N'Selected people',
          N'Archive', N'Restore')
    GROUP BY FieldName
    HAVING COUNT(*) <> 1
)
    THROW 50000, 'Stop: an existing global type 3 definition is duplicated.', 1;

IF EXISTS
(
    SELECT 1
    FROM dbo.pb_custom_fields AS installed
    INNER JOIN (VALUES
        ('b0e3d918-2d9e-4c5f-8ddf-0b51c454b864', N'Therapists', 10),
        ('a3ed4355-0147-42e2-be2f-06ed17d45bac', N'Physicians', 11),
        ('23e5e143-1969-407d-8274-e3921199964c', N'Family members', 12),
        ('07501a02-c8c0-44eb-86d5-e0fc5ea0aad0', N'Partners', 13),
        ('e789f211-1c3b-4ec9-bab6-cc10bb1d441a', N'Caregivers', 14)
    ) AS proposed(CustomFieldId, FieldName, Rank)
        ON installed.CustomFieldId = proposed.CustomFieldId
    WHERE installed.CustomFieldTypeCode <> 3
       OR installed.AccountId IS NOT NULL
       OR installed.ObjectId IS NOT NULL
       OR installed.ObjectType IS NOT NULL
       OR installed.FieldName <> proposed.FieldName
       OR installed.[Rank] IS NULL
       OR installed.[Rank] <> proposed.Rank
)
    THROW 50000, 'Stop: a proposed type 3 definition GUID conflicts with an existing row.', 1;

IF EXISTS
(
    SELECT 1
    FROM dbo.pb_custom_fields AS installed
    INNER JOIN (VALUES
        ('b0e3d918-2d9e-4c5f-8ddf-0b51c454b864', N'Therapists', 10),
        ('a3ed4355-0147-42e2-be2f-06ed17d45bac', N'Physicians', 11),
        ('23e5e143-1969-407d-8274-e3921199964c', N'Family members', 12),
        ('07501a02-c8c0-44eb-86d5-e0fc5ea0aad0', N'Partners', 13),
        ('e789f211-1c3b-4ec9-bab6-cc10bb1d441a', N'Caregivers', 14)
    ) AS proposed(CustomFieldId, FieldName, Rank)
        ON installed.CustomFieldTypeCode = 3
       AND installed.AccountId IS NULL
       AND installed.ObjectId IS NULL
       AND installed.ObjectType IS NULL
       AND installed.FieldName = proposed.FieldName
    WHERE installed.CustomFieldId <> proposed.CustomFieldId
       OR installed.[Rank] IS NULL
       OR installed.[Rank] <> proposed.Rank
)
    THROW 50000, 'Stop: a proposed type 3 definition name conflicts with an existing global type 3 row.', 1;

IF EXISTS
(
    SELECT 1
    FROM dbo.pb_custom_fields AS installed
    INNER JOIN (VALUES
        ('b0e3d918-2d9e-4c5f-8ddf-0b51c454b864', N'Therapists', 10),
        ('a3ed4355-0147-42e2-be2f-06ed17d45bac', N'Physicians', 11),
        ('23e5e143-1969-407d-8274-e3921199964c', N'Family members', 12),
        ('07501a02-c8c0-44eb-86d5-e0fc5ea0aad0', N'Partners', 13),
        ('e789f211-1c3b-4ec9-bab6-cc10bb1d441a', N'Caregivers', 14)
    ) AS proposed(CustomFieldId, FieldName, Rank)
        ON installed.CustomFieldTypeCode = 3
       AND installed.AccountId IS NULL
       AND installed.ObjectId IS NULL
       AND installed.ObjectType IS NULL
       AND installed.[Rank] = proposed.Rank
    WHERE installed.CustomFieldId <> proposed.CustomFieldId
       OR installed.FieldName <> proposed.FieldName
)
    THROW 50000, 'Stop: a proposed type 3 definition rank is already occupied.', 1;

INSERT dbo.pb_custom_fields
(
    CustomFieldId, FieldName, Description, CreatedAtUtc, UpdatedAtUtc,
    AccountId, CustomFieldTypeCode, [Rank], ObjectId, ObjectType
)
SELECT
    proposed.CustomFieldId, proposed.FieldName, NULL, SYSUTCDATETIME(), NULL,
    NULL, 3, proposed.Rank, NULL, NULL
FROM (VALUES
    ('b0e3d918-2d9e-4c5f-8ddf-0b51c454b864', N'Therapists', 10),
    ('a3ed4355-0147-42e2-be2f-06ed17d45bac', N'Physicians', 11),
    ('23e5e143-1969-407d-8274-e3921199964c', N'Family members', 12),
    ('07501a02-c8c0-44eb-86d5-e0fc5ea0aad0', N'Partners', 13),
    ('e789f211-1c3b-4ec9-bab6-cc10bb1d441a', N'Caregivers', 14)
) AS proposed(CustomFieldId, FieldName, Rank)
WHERE NOT EXISTS
(
    SELECT 1
    FROM dbo.pb_custom_fields AS installed
    WHERE installed.CustomFieldId = proposed.CustomFieldId
);

IF OBJECT_ID(N'dbo.CK_pb_anchor_relationships_Visibility', N'C') IS NULL
    THROW 50000, 'Stop: CK_pb_anchor_relationships_Visibility is missing.', 1;
IF OBJECT_ID(N'dbo.CK_pb_anchor_visibility_permissions_Visibility', N'C') IS NULL
    THROW 50000, 'Stop: CK_pb_anchor_visibility_permissions_Visibility is missing.', 1;
IF OBJECT_ID(N'dbo.CK_pb_member_visibility_permissions_Visibility', N'C') IS NULL
    THROW 50000, 'Stop: CK_pb_member_visibility_permissions_Visibility is missing.', 1;
IF OBJECT_ID(N'dbo.CK_pb_myself_relationship_policies_Visibility', N'C') IS NULL
    THROW 50000, 'Stop: CK_pb_myself_relationship_policies_Visibility is missing.', 1;

ALTER TABLE dbo.pb_anchor_relationships DROP CONSTRAINT CK_pb_anchor_relationships_Visibility;
ALTER TABLE dbo.pb_anchor_visibility_permissions DROP CONSTRAINT CK_pb_anchor_visibility_permissions_Visibility;
ALTER TABLE dbo.pb_member_visibility_permissions DROP CONSTRAINT CK_pb_member_visibility_permissions_Visibility;
ALTER TABLE dbo.pb_myself_relationship_policies DROP CONSTRAINT CK_pb_myself_relationship_policies_Visibility;

ALTER TABLE dbo.pb_anchor_relationships WITH CHECK
ADD CONSTRAINT CK_pb_anchor_relationships_Visibility CHECK (
    ((([VisibilityMode]) COLLATE Latin1_General_100_BIN2=N'inherit'
    OR ([VisibilityMode]) COLLATE Latin1_General_100_BIN2=N'unset')
    AND [VisibilityTypeId] IS NULL
    OR ([VisibilityMode]) COLLATE Latin1_General_100_BIN2=N'explicit'
    AND [VisibilityTypeId] IS NOT NULL
    AND ([VisibilityTypeId]=(3)
    OR [VisibilityTypeId]=(2)
    OR [VisibilityTypeId]=(1)
    OR [VisibilityTypeId]=(5)
    OR [VisibilityTypeId]=(6)
    OR [VisibilityTypeId]=(7)
    OR [VisibilityTypeId]=(8)
    OR [VisibilityTypeId]=(9)))
);
ALTER TABLE dbo.pb_anchor_relationships CHECK CONSTRAINT CK_pb_anchor_relationships_Visibility;

ALTER TABLE dbo.pb_anchor_visibility_permissions WITH CHECK
ADD CONSTRAINT CK_pb_anchor_visibility_permissions_Visibility CHECK (
    ([VisibilityMode]=N'unset' AND [VisibilityTypeId] IS NULL
    OR [VisibilityMode]=N'inherit' AND [VisibilityTypeId] IS NULL
    OR [VisibilityMode]=N'explicit'
    AND [VisibilityTypeId] IS NOT NULL
    AND ([VisibilityTypeId]=(3)
    OR [VisibilityTypeId]=(2)
    OR [VisibilityTypeId]=(1)
    OR [VisibilityTypeId]=(5)
    OR [VisibilityTypeId]=(6)
    OR [VisibilityTypeId]=(7)
    OR [VisibilityTypeId]=(8)
    OR [VisibilityTypeId]=(9)))
);
ALTER TABLE dbo.pb_anchor_visibility_permissions CHECK CONSTRAINT CK_pb_anchor_visibility_permissions_Visibility;

ALTER TABLE dbo.pb_member_visibility_permissions WITH CHECK
ADD CONSTRAINT CK_pb_member_visibility_permissions_Visibility CHECK (
    ([VisibilityMode]=N'unset' AND [VisibilityTypeId] IS NULL
    OR [VisibilityMode]=N'inherit' AND [VisibilityTypeId] IS NULL
    OR [VisibilityMode]=N'explicit'
    AND [VisibilityTypeId] IS NOT NULL
    AND ([VisibilityTypeId]=(3)
    OR [VisibilityTypeId]=(2)
    OR [VisibilityTypeId]=(1)
    OR [VisibilityTypeId]=(5)
    OR [VisibilityTypeId]=(6)
    OR [VisibilityTypeId]=(7)
    OR [VisibilityTypeId]=(8)
    OR [VisibilityTypeId]=(9)))
);
ALTER TABLE dbo.pb_member_visibility_permissions CHECK CONSTRAINT CK_pb_member_visibility_permissions_Visibility;

ALTER TABLE dbo.pb_myself_relationship_policies WITH CHECK
ADD CONSTRAINT CK_pb_myself_relationship_policies_Visibility CHECK (
    (([VisibilityMode]=N'unset' OR [VisibilityMode]=N'inherit')
    AND [VisibilityTypeId] IS NULL
    OR [VisibilityMode]=N'explicit'
    AND [VisibilityTypeId] IS NOT NULL
    AND ([VisibilityTypeId]=(3)
    OR [VisibilityTypeId]=(2)
    OR [VisibilityTypeId]=(1)
    OR [VisibilityTypeId]=(5)
    OR [VisibilityTypeId]=(6)
    OR [VisibilityTypeId]=(7)
    OR [VisibilityTypeId]=(8)
    OR [VisibilityTypeId]=(9)))
);
ALTER TABLE dbo.pb_myself_relationship_policies CHECK CONSTRAINT CK_pb_myself_relationship_policies_Visibility;

EXEC sys.sp_executesql N'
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
       OR @VisibilityMode COLLATE Latin1_General_100_BIN2 NOT IN (N''unset'', N''inherit'', N''explicit'')
        THROW 51100, ''Visibility mode must be unset, inherit, or explicit.'', 1;
    IF (@VisibilityMode IN (N''unset'', N''inherit'') AND @VisibilityTypeId IS NOT NULL)
       OR (@VisibilityMode = N''explicit'' AND (@VisibilityTypeId IS NULL OR @VisibilityTypeId NOT IN (1, 2, 3, 5, 6, 7, 8, 9)))
        THROW 51100, ''Explicit visibility requires type 1, 2, 3, 5, 6, 7, 8, or 9; unset/inherit requires no type.'', 1;
    IF @VisibilityTypeId IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM dbo.pb_visibility_types WHERE VisibilityTypeId = @VisibilityTypeId)
        THROW 51100, ''The requested visibility type is not installed.'', 1;

    IF @PermissionMode IS NULL
       OR @PermissionMode COLLATE Latin1_General_100_BIN2 NOT IN (N''unset'', N''inherit'', N''explicit'')
        THROW 51100, ''Permission mode must be unset, inherit, or explicit.'', 1;
    IF (@PermissionMode IN (N''unset'', N''inherit'') AND @PermissionCode IS NOT NULL)
       OR (@PermissionMode = N''explicit'' AND
           (@PermissionCode IS NULL OR @PermissionCode COLLATE Latin1_General_100_BIN2
               NOT IN (N''viewer'', N''editor'', N''manager'', N''owner'')))
        THROW 51100, ''Explicit permission requires viewer, editor, manager, or owner; unset/inherit requires no code.'', 1;
END;
';

-- Copyright (c) 2026 Needs of the Many
-- SPDX-License-Identifier: GPL-3.0-or-later

EXEC sys.sp_executesql N'
CREATE OR ALTER PROCEDURE dbo.pb_create_anchor_with_destination
    @AccountId uniqueidentifier,
    @AnchorType nvarchar(max),
    @DestinationType nvarchar(max),
    @DestinationId uniqueidentifier,
    @DisplayName nvarchar(max),
    @Description nvarchar(max) = NULL,
    @VisibilityMode nvarchar(max) = N''inherit'',
    @VisibilityTypeId int = NULL,
    @PermissionMode nvarchar(max) = N''inherit'',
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
        THROW 51030, ''Anchor creation requires a committable caller-owned transaction.'', 1;
    SET XACT_ABORT ON;

    DECLARE @EmptyId uniqueidentifier = ''00000000-0000-0000-0000-000000000000'';
    DECLARE @NewId uniqueidentifier = NEWID(), @MembershipId uniqueidentifier = NEWID();
    DECLARE @Now datetime2(7) = SYSUTCDATETIME();
    DECLARE @StatusId int, @RoleId int, @DestinationFound bit = 0;
    DECLARE @Whitespace nvarchar(32) = NCHAR(9)+NCHAR(10)+NCHAR(11)+NCHAR(12)+NCHAR(13)
        +NCHAR(32)+NCHAR(133)+NCHAR(160)+NCHAR(5760)+NCHAR(8192)+NCHAR(8193)
        +NCHAR(8194)+NCHAR(8195)+NCHAR(8196)+NCHAR(8197)+NCHAR(8198)+NCHAR(8199)
        +NCHAR(8200)+NCHAR(8201)+NCHAR(8202)+NCHAR(8232)+NCHAR(8233)+NCHAR(8239)
        +NCHAR(8287)+NCHAR(12288);

    IF @AccountId IS NULL OR @AccountId = @EmptyId OR @DestinationId IS NULL OR @DestinationId = @EmptyId
        THROW 50000, ''The account and destination are required.'', 1;
    IF @AnchorType IS NULL OR @AnchorType COLLATE Latin1_General_100_BIN2 NOT IN (N''system'', N''group'', N''place'')
        THROW 50000, ''Anchor type must be system, group, or place.'', 1;
    IF @DestinationType IS NULL OR @DestinationType COLLATE Latin1_General_100_BIN2 NOT IN (N''account'', N''system'', N''group'', N''place'')
        THROW 50000, ''Destination type must be account, system, group, or place.'', 1;
    IF @DestinationType = N''account'' AND @DestinationId <> @AccountId
        THROW 50000, ''The account destination must be the authenticated account.'', 1;

    SET @DisplayName = TRIM(@Whitespace FROM @DisplayName COLLATE Latin1_General_100_BIN2);
    SET @Description = NULLIF(TRIM(@Whitespace FROM @Description COLLATE Latin1_General_100_BIN2), N'''');
    IF @DisplayName IS NULL OR DATALENGTH(@DisplayName) = 0
        THROW 50000, ''Name is required.'', 1;
    IF (@AnchorType = N''group'' AND DATALENGTH(@DisplayName) > 400)
       OR DATALENGTH(@DisplayName) > 1020
        THROW 50000, ''Name exceeds the selected anchor type storage limit.'', 1;
    IF @Color IS NOT NULL AND
       NOT ((DATALENGTH(@Color) = 14 AND @Color COLLATE Latin1_General_100_BIN2 LIKE N''#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'')
         OR (DATALENGTH(@Color) = 18 AND @Color COLLATE Latin1_General_100_BIN2 LIKE N''#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]''))
        THROW 50000, ''Color must be a hexadecimal RGB or RGBA value.'', 1;

    IF @VisibilityMode IS NULL OR @VisibilityMode COLLATE Latin1_General_100_BIN2 NOT IN (N''inherit'', N''unset'', N''explicit'')
        THROW 50000, ''Invalid visibility mode.'', 1;
    IF (@VisibilityMode = N''explicit'' AND (@VisibilityTypeId IS NULL OR @VisibilityTypeId NOT IN (1,2,3,5,6,7,8,9)))
       OR (@VisibilityMode <> N''explicit'' AND @VisibilityTypeId IS NOT NULL)
        THROW 50000, ''Invalid visibility mode and type combination.'', 1;
    IF @PermissionMode IS NULL OR @PermissionMode COLLATE Latin1_General_100_BIN2 NOT IN (N''inherit'', N''unset'', N''explicit'')
        THROW 50000, ''Invalid permission mode.'', 1;
    IF (@PermissionMode = N''explicit'' AND (@PermissionCode IS NULL OR @PermissionCode COLLATE Latin1_General_100_BIN2 NOT IN (N''viewer'', N''editor'', N''manager'', N''owner'')))
       OR (@PermissionMode <> N''explicit'' AND @PermissionCode IS NOT NULL)
        THROW 50000, ''Invalid permission mode and code combination.'', 1;

    -- Serialize creation for this account.
    IF NOT EXISTS (SELECT 1 FROM dbo.pb_accounts a WITH (UPDLOCK,HOLDLOCK)
        JOIN dbo.pb_account_statuses s ON s.AccountStatusId = a.AccountStatusId
        WHERE a.AccountId = @AccountId AND s.IsActive = 1)
        THROW 51401, ''The authenticated account is unavailable.'', 1;

    SELECT @StatusId = MembershipStatusId FROM dbo.pb_system_membership_statuses
    WHERE StatusName = N''Active'' AND IsActive = 1;
    SELECT @RoleId = RoleId FROM dbo.pb_roles WHERE RoleName = N''Owner'' AND IsActive = 1;
    IF @StatusId IS NULL OR @RoleId IS NULL
        THROW 51031, ''The Active membership status or Owner role is unavailable.'', 1;

    IF @DestinationType = N''account'' SET @DestinationFound = 1;
    ELSE IF @DestinationType = N''system''
        SELECT @DestinationFound = 1 FROM dbo.pb_systems WITH (UPDLOCK,HOLDLOCK) WHERE SystemId = @DestinationId;
    ELSE IF @DestinationType = N''group''
        SELECT @DestinationFound = 1 FROM dbo.pb_groups WITH (UPDLOCK,HOLDLOCK) WHERE GroupId = @DestinationId;
    ELSE IF @DestinationType = N''place''
        SELECT @DestinationFound = 1 FROM dbo.pb_places WITH (UPDLOCK,HOLDLOCK) WHERE PlaceId = @DestinationId;
    IF @DestinationFound = 0 THROW 50000, ''The selected destination was not found.'', 1;

    -- Account-scoped placements are the only containment writes.
    IF @AnchorType = N''system''
        INSERT dbo.pb_systems (SystemId,SystemName,Description,Color,IsArchived,ImportedAtUtc,CreatedAtUtc,UpdatedAtUtc)
        VALUES (@NewId,@DisplayName,@Description,@Color,0,@Now,@Now,@Now);
    ELSE IF @AnchorType = N''group''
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
    VALUES (@AccountId,CASE WHEN @AnchorType=N''system'' THEN @NewId END,
        CASE WHEN @AnchorType=N''group'' THEN @NewId END,CASE WHEN @AnchorType=N''place'' THEN @NewId END,
        @VisibilityMode,@VisibilityTypeId,@PermissionMode,@PermissionCode,@Now);

    SET @AnchorId = @NewId;
END;
';

-- Copyright (c) 2026 Needs of the Many
-- SPDX-License-Identifier: GPL-3.0-or-later

EXEC sys.sp_executesql N'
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
        THROW 51030, ''Anchor save requires a caller-owned transaction.'', 1;

    IF @AnchorType IS NULL
       OR @AnchorType COLLATE Latin1_General_100_BIN2
          NOT IN (N''system'', N''group'', N''place'')
        THROW 50000, ''Invalid anchor type.'', 1;

    SET @DisplayName = TRIM(@DisplayName);
    SET @Description = NULLIF(TRIM(@Description), N'''');

    IF @DisplayName IS NULL OR DATALENGTH(@DisplayName) = 0
       OR DATALENGTH(@DisplayName) >
          CASE WHEN @AnchorType = N''group'' THEN 400 ELSE 1020 END
        THROW 50000, ''Invalid anchor name.'', 1;

    IF @SetColor IS NULL OR (@SetColor = 0 AND @Color IS NOT NULL)
        THROW 50000, ''Color requires an explicit color change.'', 1;
    IF @SetColor = 1 AND @Color IS NOT NULL AND
       NOT ((DATALENGTH(@Color) = 14 AND @Color COLLATE Latin1_General_100_BIN2 LIKE N''#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'')
         OR (DATALENGTH(@Color) = 18 AND @Color COLLATE Latin1_General_100_BIN2 LIKE N''#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]''))
        THROW 50000, ''Color must be a hexadecimal RGB or RGBA value.'', 1;

    IF @VisibilityMode IS NULL
       OR @VisibilityMode NOT IN (N''inherit'', N''unset'', N''explicit'')
       OR (@VisibilityMode = N''explicit''
           AND (@VisibilityTypeId IS NULL
                OR @VisibilityTypeId NOT IN (1,2,3,5,6,7,8,9)))
       OR (@VisibilityMode <> N''explicit'' AND @VisibilityTypeId IS NOT NULL)
        THROW 50000, ''Invalid visibility policy.'', 1;

    IF @PermissionMode IS NULL
       OR @PermissionMode NOT IN (N''inherit'', N''unset'', N''explicit'')
       OR (@PermissionMode = N''explicit''
           AND (@PermissionCode IS NULL
                OR @PermissionCode NOT IN (N''viewer'', N''editor'', N''manager'', N''owner'')))
       OR (@PermissionMode <> N''explicit'' AND @PermissionCode IS NOT NULL)
        THROW 50000, ''Invalid permission policy.'', 1;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.pb_account_object_placements WITH (UPDLOCK,HOLDLOCK)
        WHERE AccountId = @AccountId
          AND ChildObjectType = @AnchorType
          AND TRY_CONVERT(uniqueidentifier, ChildObjectId) = @AnchorId
          AND ParentObjectType = @ParentType
          AND TRY_CONVERT(uniqueidentifier, ParentObjectId) = @ParentId
    )
        THROW 51021, ''Anchor placement no longer exists.'', 1;

    DECLARE @Now datetime2(7) = SYSUTCDATETIME();
    DECLARE @Updated int = 0;

    IF @AnchorType = N''system''
    BEGIN
        UPDATE dbo.pb_systems
        SET SystemName = @DisplayName,
            Description = @Description,
            Color = CASE WHEN @SetColor = 1 THEN @Color ELSE Color END,
            UpdatedAtUtc = @Now
        WHERE SystemId = @AnchorId;
        SET @Updated = @@ROWCOUNT;
    END
    ELSE IF @AnchorType = N''group''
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
        THROW 50000, ''Anchor not found.'', 1;

    UPDATE dbo.pb_anchor_visibility_permissions WITH (UPDLOCK,HOLDLOCK)
    SET VisibilityMode = @VisibilityMode,
        VisibilityTypeId = @VisibilityTypeId,
        PermissionMode = @PermissionMode,
        PermissionCode = @PermissionCode,
        UpdatedAtUtc = @Now
    WHERE AccountId = @AccountId
      AND (
           (@AnchorType = N''system'' AND SystemId = @AnchorId)
        OR (@AnchorType = N''group''  AND GroupId = @AnchorId)
        OR (@AnchorType = N''place''  AND PlaceId = @AnchorId)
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
            CASE WHEN @AnchorType = N''system'' THEN @AnchorId END,
            CASE WHEN @AnchorType = N''group'' THEN @AnchorId END,
            CASE WHEN @AnchorType = N''place'' THEN @AnchorId END,
            @VisibilityMode, @VisibilityTypeId,
            @PermissionMode, @PermissionCode, @Now
        );
END;
';

/****** Object:  StoredProcedure [dbo].[pb_create_member_with_destination]    Script Date: 12/24/2026 12:27:45 PM ******/

EXEC sys.sp_executesql N'
CREATE OR ALTER PROCEDURE [dbo].[pb_create_member_with_destination]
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
        IF @VisibilityTypeId IS NULL OR @VisibilityTypeId NOT IN (1, 2, 3, 5, 6, 7, 8, 9)
            THROW 50000, ''Explicit visibility requires type 1, 2, 3, 5, 6, 7, 8, or 9.'', 1;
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
END;
';

-- Current canonical SQL module: dbo.pb_read_relationship_dialog.
-- Source: verified Step 37i SSMS export.

EXEC sys.sp_executesql N'
CREATE OR ALTER PROCEDURE dbo.pb_read_relationship_dialog
    @AccountId uniqueidentifier,
    @Occurrences nvarchar(max)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @@TRANCOUNT = 0
        THROW 51402, ''The dialog read requires an open transaction.'', 1;

    IF @AccountId IS NULL
        THROW 51401, ''The signed-in account could not be resolved.'', 1;

    IF NOT EXISTS
    (
        SELECT 1
        FROM dbo.pb_accounts AS a
        INNER JOIN dbo.pb_account_statuses AS s
            ON s.AccountStatusId = a.AccountStatusId
        WHERE a.AccountId = @AccountId
          AND s.IsActive = 1
    )
        THROW 51401, ''The signed-in account could not be resolved.'', 1;

    IF @Occurrences IS NULL OR ISJSON(@Occurrences) <> 1
        THROW 51400, ''Supply the occurrences from the current map.'', 1;

    DECLARE @Definitions TABLE
    (
        ColumnName sysname NOT NULL PRIMARY KEY,
        Definition nvarchar(max) NULL,
        Literal nvarchar(max) NULL
    );

    INSERT INTO @Definitions (ColumnName, Definition)
    SELECT c.name, d.definition
    FROM sys.columns AS c
    LEFT JOIN sys.default_constraints AS d
        ON d.parent_object_id = c.object_id
       AND d.parent_column_id = c.column_id
    WHERE c.object_id = OBJECT_ID(N''dbo.pb_anchor_relationships'')
      AND c.name IN (N''VisibilityMode'', N''VisibilityTypeId'', N''PermissionMode'', N''PermissionCode'');

    IF (SELECT COUNT(*) FROM @Definitions) <> 4
        THROW 51403, ''Relationship policy column is missing.'', 1;

    -- Normalize all four default definitions together. Only nested
    -- parentheses require iteration; each pass shortens the literal.
    UPDATE @Definitions
    SET Literal = LTRIM(RTRIM(Definition));

    WHILE EXISTS
    (
        SELECT 1 FROM @Definitions
        WHERE LEFT(Literal, 1) = N''(''
          AND RIGHT(Literal, 1) = N'')''
          AND LEN(Literal) >= 2
    )
    BEGIN
        UPDATE @Definitions
        SET Literal = LTRIM(RTRIM(SUBSTRING(Literal, 2, LEN(Literal) - 2)))
        WHERE LEFT(Literal, 1) = N''(''
          AND RIGHT(Literal, 1) = N'')''
          AND LEN(Literal) >= 2;
    END;

    UPDATE @Definitions
    SET Literal = CASE
        WHEN UPPER(Literal) = N''NULL'' THEN NULL
        WHEN LEFT(Literal, 2) = N''N'''''' AND RIGHT(Literal, 1) = N'''''''' AND LEN(Literal) >= 3
            THEN REPLACE(SUBSTRING(Literal, 3, LEN(Literal) - 3), N'''''''''''', N'''''''')
        WHEN LEFT(Literal, 1) = N'''''''' AND RIGHT(Literal, 1) = N'''''''' AND LEN(Literal) >= 2
            THEN REPLACE(SUBSTRING(Literal, 2, LEN(Literal) - 2), N'''''''''''', N'''''''')
        ELSE Literal
    END;

    DECLARE @DefaultVisibilityMode nvarchar(max) = (SELECT Literal FROM @Definitions WHERE ColumnName = N''VisibilityMode'');
    DECLARE @DefaultVisibilityTypeText nvarchar(max) = (SELECT Literal FROM @Definitions WHERE ColumnName = N''VisibilityTypeId'');
    DECLARE @DefaultPermissionMode nvarchar(max) = (SELECT Literal FROM @Definitions WHERE ColumnName = N''PermissionMode'');
    DECLARE @DefaultPermissionCode nvarchar(max) = (SELECT Literal FROM @Definitions WHERE ColumnName = N''PermissionCode'');
    DECLARE @DefaultVisibilityTypeId int = NULL;

    IF @DefaultVisibilityTypeText IS NOT NULL
    BEGIN
        IF TRY_CONVERT(int, @DefaultVisibilityTypeText) IS NULL
            THROW 51403, ''Unsupported database visibility default.'', 1;
        SET @DefaultVisibilityTypeId = CONVERT(int, @DefaultVisibilityTypeText);
    END

    IF @DefaultVisibilityMode IS NULL
       OR @DefaultVisibilityMode NOT IN (N''unset'', N''inherit'', N''explicit'')
       OR (@DefaultVisibilityMode = N''explicit'' AND (@DefaultVisibilityTypeId IS NULL OR @DefaultVisibilityTypeId NOT IN (1, 2, 3, 5, 6, 7, 8, 9)))
       OR (@DefaultVisibilityMode <> N''explicit'' AND @DefaultVisibilityTypeId IS NOT NULL)
       OR @DefaultPermissionMode IS NULL
       OR @DefaultPermissionMode NOT IN (N''unset'', N''inherit'', N''explicit'')
       OR (@DefaultPermissionMode = N''explicit'' AND (@DefaultPermissionCode IS NULL OR @DefaultPermissionCode NOT IN (N''viewer'', N''editor'', N''manager'', N''owner'')))
       OR (@DefaultPermissionMode <> N''explicit'' AND @DefaultPermissionCode IS NOT NULL)
        THROW 51403, ''Invalid database relationship defaults.'', 1;

    CREATE TABLE #Occurrences
    (
        OccurrenceIndex int NOT NULL PRIMARY KEY,
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        ObjectId uniqueidentifier NULL,
        AnchorObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        AnchorObjectId uniqueidentifier NULL,
        Branch nvarchar(2048) COLLATE DATABASE_DEFAULT NULL,
        BranchParsed bit NOT NULL,
        BranchReadable bit NOT NULL,
        ObjectExists bit NOT NULL,
        Readable bit NOT NULL
    );

    CREATE TABLE #BranchNodes
    (
        BranchIndex int NOT NULL,
        Ordinal int NOT NULL,
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        ObjectId uniqueidentifier NOT NULL,
        ParentObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        ParentObjectId uniqueidentifier NULL,
        PRIMARY KEY (BranchIndex, Ordinal)
    );

    CREATE TABLE #BranchFacts
    (
        BranchIndex int NOT NULL,
        Ordinal int NOT NULL,
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        ObjectId uniqueidentifier NOT NULL,
        PermissionMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        HasActiveOwner bit NOT NULL,
        LinkedToNext bit NOT NULL,
        AccountChild bit NOT NULL,
        PRIMARY KEY (BranchIndex, Ordinal)
    );

    CREATE TABLE #ExistingObjects
    (
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        ObjectId uniqueidentifier NOT NULL,
        PRIMARY KEY (ObjectType, ObjectId)
    );

    CREATE TABLE #LockedMembers
    (
        MemberId uniqueidentifier NOT NULL PRIMARY KEY
    );

    CREATE TABLE #MemberChildren
    (
        AnchorObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        AnchorObjectId uniqueidentifier NOT NULL,
        MemberId uniqueidentifier NOT NULL,
        PRIMARY KEY (AnchorObjectType, AnchorObjectId, MemberId)
    );

    CREATE TABLE #Myself
    (
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        ObjectId uniqueidentifier NOT NULL,
        ObjectName nvarchar(max) COLLATE DATABASE_DEFAULT NULL,
        IsEvolving bit NOT NULL,
        IsUnknown bit NOT NULL,
        IsArchived bit NOT NULL,
        VisibilityMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        VisibilityTypeId int NULL,
        PermissionMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PermissionCode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PRIMARY KEY (ObjectType, ObjectId)
    );

    CREATE TABLE #Outgoing
    (
        SourceObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        SourceObjectId uniqueidentifier NOT NULL,
        TargetObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        TargetObjectId uniqueidentifier NOT NULL,
        RelationshipTypeCode nvarchar(64) COLLATE DATABASE_DEFAULT NOT NULL
    );

    CREATE TABLE #Pairs
    (
        SourceObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        SourceObjectId uniqueidentifier NOT NULL,
        TargetObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        TargetObjectId uniqueidentifier NOT NULL,
        AnchorRelationshipId uniqueidentifier NOT NULL,
        RelationshipTypeCode nvarchar(64) COLLATE DATABASE_DEFAULT NOT NULL,
        VisibilityMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        VisibilityTypeId int NULL,
        PermissionMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PermissionCode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PRIMARY KEY (SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId)
    );

    CREATE TABLE #SourceRows
    (
        OccurrenceIndex int NOT NULL PRIMARY KEY,
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
        ObjectId uniqueidentifier NOT NULL,
        ObjectName nvarchar(max) COLLATE DATABASE_DEFAULT NULL,
        IsEvolving bit NOT NULL,
        IsUnknown bit NOT NULL,
        IsArchived bit NOT NULL,
        VisibilityMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        VisibilityTypeId int NULL,
        PermissionMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PermissionCode nvarchar(32) COLLATE DATABASE_DEFAULT NULL
    );

    CREATE TABLE #OutgoingRows
    (
        SourceOccurrenceIndex int NOT NULL,
        TargetOccurrenceIndex int NOT NULL,
        RelationshipTypeCode nvarchar(64) COLLATE DATABASE_DEFAULT NOT NULL,
        AnchorRelationshipId uniqueidentifier NOT NULL,
        VisibilityMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        VisibilityTypeId int NULL,
        PermissionMode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PermissionCode nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        PRIMARY KEY (SourceOccurrenceIndex, TargetOccurrenceIndex)
    );

    INSERT INTO #Occurrences
    (
        OccurrenceIndex, ObjectType, ObjectId, AnchorObjectType, AnchorObjectId, Branch,
        BranchParsed, BranchReadable, ObjectExists, Readable
    )
    SELECT
        occurrence.OccurrenceIndex,
        occurrence.ObjectType,
        occurrence.ObjectId,
        occurrence.AnchorObjectType,
        occurrence.AnchorObjectId,
        occurrence.Branch,
        0, 0, 0, 0
    FROM OPENJSON(@Occurrences)
    WITH
    (
        OccurrenceIndex int ''$.occurrenceIndex'',
        ObjectType nvarchar(32) ''$.objectType'',
        ObjectId uniqueidentifier ''$.objectId'',
        AnchorObjectType nvarchar(32) ''$.anchorObjectType'',
        AnchorObjectId uniqueidentifier ''$.anchorObjectId'',
        Branch nvarchar(2048) ''$.branch''
    ) AS occurrence;

    IF EXISTS
    (
        SELECT 1
        FROM #Occurrences
        WHERE OccurrenceIndex IS NULL
           OR OccurrenceIndex < 0
    )
        THROW 51400, ''Supply the occurrences from the current map.'', 1;

    -- Split and validate every submitted branch as a set. Invalid branches
    -- contribute no nodes to the subsequent authorization checks.
    CREATE TABLE #BranchSegments
    (
        BranchIndex int NOT NULL,
        Ordinal int NOT NULL,
        ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NULL,
        ObjectId uniqueidentifier NULL,
        PRIMARY KEY (BranchIndex, Ordinal)
    );

    INSERT INTO #BranchSegments (BranchIndex, Ordinal, ObjectType, ObjectId)
    SELECT
        occurrence.OccurrenceIndex,
        CONVERT(int, segment.ordinal - 1),
        CASE WHEN separator.Colon > 1 THEN
            CONVERT(nvarchar(32), LTRIM(RTRIM(LEFT(trimmed.SegmentText,
                CASE WHEN separator.Colon > 1 THEN separator.Colon - 1 ELSE 0 END))))
        END,
        CASE WHEN separator.Colon > 1 THEN
            TRY_CONVERT(uniqueidentifier,
                LTRIM(RTRIM(SUBSTRING(trimmed.SegmentText, separator.Colon + 1, 256))))
        END
    FROM #Occurrences AS occurrence
    CROSS APPLY STRING_SPLIT(occurrence.Branch, N'','', 1) AS segment
    CROSS APPLY (VALUES (CONVERT(nvarchar(256), LTRIM(RTRIM(segment.value))))) AS trimmed(SegmentText)
    CROSS APPLY (VALUES (CHARINDEX(N'':'', trimmed.SegmentText))) AS separator(Colon)
    WHERE occurrence.Branch IS NOT NULL
      AND LTRIM(RTRIM(occurrence.Branch)) <> N'''';

    UPDATE occurrence
    SET BranchParsed = 1
    FROM #Occurrences AS occurrence
    WHERE (SELECT COUNT(*) FROM #BranchSegments AS segment
           WHERE segment.BranchIndex = occurrence.OccurrenceIndex) BETWEEN 1 AND 32
      AND EXISTS
      (
          SELECT 1
          FROM #BranchSegments AS firstSegment
          WHERE firstSegment.BranchIndex = occurrence.OccurrenceIndex
            AND firstSegment.Ordinal = 0
            AND firstSegment.ObjectType = occurrence.AnchorObjectType
            AND firstSegment.ObjectId = occurrence.AnchorObjectId
      )
      AND NOT EXISTS
      (
          SELECT 1
          FROM #BranchSegments AS segment
          WHERE segment.BranchIndex = occurrence.OccurrenceIndex
            AND (
                segment.ObjectType IS NULL
                OR segment.ObjectType NOT IN (N''system'', N''group'', N''place'')
                OR segment.ObjectId IS NULL
                OR segment.ObjectId = ''00000000-0000-0000-0000-000000000000''
            )
      )
      AND NOT EXISTS
      (
          SELECT segment.ObjectType, segment.ObjectId
          FROM #BranchSegments AS segment
          WHERE segment.BranchIndex = occurrence.OccurrenceIndex
          GROUP BY segment.ObjectType, segment.ObjectId
          HAVING COUNT(*) > 1
      );

    INSERT INTO #BranchNodes
    (
        BranchIndex, Ordinal, ObjectType, ObjectId,
        ParentObjectType, ParentObjectId
    )
    SELECT
        node.BranchIndex, node.Ordinal, node.ObjectType, node.ObjectId,
        parent.ObjectType, parent.ObjectId
    FROM #BranchSegments AS node
    INNER JOIN #Occurrences AS occurrence
        ON occurrence.OccurrenceIndex = node.BranchIndex
       AND occurrence.BranchParsed = 1
    LEFT JOIN #BranchSegments AS parent
        ON parent.BranchIndex = node.BranchIndex
       AND parent.Ordinal = node.Ordinal + 1;

    IF EXISTS (SELECT 1 FROM #BranchNodes)
    BEGIN
        INSERT INTO #BranchFacts
        (
            BranchIndex, Ordinal, ObjectType, ObjectId, PermissionMode,
            HasActiveOwner, LinkedToNext, AccountChild
        )
        SELECT
            node.BranchIndex,
            node.Ordinal,
            node.ObjectType,
            node.ObjectId,
            setting.PermissionMode,
            CASE WHEN EXISTS
            (
                SELECT 1
                FROM dbo.pb_object_memberships AS om WITH (UPDLOCK, HOLDLOCK)
                INNER JOIN dbo.pb_system_membership_statuses AS status
                    ON status.MembershipStatusId = om.MembershipStatusId
                INNER JOIN dbo.pb_object_membership_roles AS mr WITH (UPDLOCK, HOLDLOCK)
                    ON mr.ObjectMembershipId = om.ObjectMembershipId
                INNER JOIN dbo.pb_roles AS role
                    ON role.RoleId = mr.RoleId
                WHERE om.AccountId = @AccountId
                  AND om.ObjectType COLLATE Latin1_General_100_BIN2
                      = node.ObjectType COLLATE Latin1_General_100_BIN2
                  AND TRY_CONVERT(uniqueidentifier, om.ObjectId) = node.ObjectId
                  AND status.StatusName = N''Active''
                  AND status.IsActive = 1
                  AND role.RoleName = N''Owner''
                  AND role.IsActive = 1
            ) THEN CAST(1 AS bit) ELSE CAST(0 AS bit) END,
            CASE
                WHEN node.ParentObjectId IS NULL THEN CAST(1 AS bit)
                WHEN EXISTS
                (
                    SELECT 1
                    FROM dbo.pb_account_object_placements AS placement WITH (UPDLOCK, HOLDLOCK)
                    WHERE placement.AccountId = @AccountId
                      AND placement.ParentObjectType COLLATE Latin1_General_100_BIN2
                          = node.ParentObjectType COLLATE Latin1_General_100_BIN2
                      AND TRY_CONVERT(uniqueidentifier, placement.ParentObjectId) = node.ParentObjectId
                      AND placement.ChildObjectType COLLATE Latin1_General_100_BIN2
                          = node.ObjectType COLLATE Latin1_General_100_BIN2
                      AND TRY_CONVERT(uniqueidentifier, placement.ChildObjectId) = node.ObjectId
                )
                
                 THEN CAST(1 AS bit)
                ELSE CAST(0 AS bit)
            END,
            CASE
                WHEN EXISTS
                (
                    SELECT 1
                    FROM dbo.pb_account_object_placements AS placement WITH (UPDLOCK, HOLDLOCK)
                    WHERE placement.AccountId = @AccountId
                      AND placement.ParentObjectType = N''account''
                      AND TRY_CONVERT(uniqueidentifier, placement.ParentObjectId) = @AccountId
                      AND placement.ChildObjectType COLLATE Latin1_General_100_BIN2
                          = node.ObjectType COLLATE Latin1_General_100_BIN2
                      AND TRY_CONVERT(uniqueidentifier, placement.ChildObjectId) = node.ObjectId
                ) THEN CAST(1 AS bit)
                WHEN node.ObjectType = N''system''
                 AND NOT EXISTS
                 (
                     SELECT 1
                     FROM dbo.pb_account_object_placements AS placementRoot WITH (UPDLOCK, HOLDLOCK)
                     WHERE placementRoot.AccountId = @AccountId
                       AND placementRoot.ParentObjectType = N''account''
                       AND placementRoot.ChildObjectType IN (N''group'', N''system'', N''place'')
                 )
                 AND EXISTS
                 (
                     SELECT 1
                     FROM dbo.pb_object_memberships AS membership WITH (UPDLOCK, HOLDLOCK)
                     INNER JOIN dbo.pb_system_membership_statuses AS status
                         ON status.MembershipStatusId = membership.MembershipStatusId
                     WHERE membership.AccountId = @AccountId
                       AND membership.ObjectType = N''system'' AND TRY_CONVERT(uniqueidentifier, membership.ObjectId) = node.ObjectId
                       AND status.StatusName = N''Active''
                       AND status.IsActive = 1
                 )
                 AND NOT EXISTS
                 (
                     SELECT 1
                     FROM dbo.pb_account_object_placements AS relationship WITH (UPDLOCK, HOLDLOCK)
      WHERE relationship.AccountId = @AccountId
        AND relationship.ChildObjectType = N''system''
        AND TRY_CONVERT(uniqueidentifier, relationship.ChildObjectId) = node.ObjectId
        AND relationship.ParentObjectType = N''system''
                 ) THEN CAST(1 AS bit)
                ELSE CAST(0 AS bit)
            END
        FROM #BranchNodes AS node
        LEFT JOIN dbo.pb_anchor_visibility_permissions AS setting WITH (UPDLOCK, HOLDLOCK)
            ON setting.AccountId = @AccountId
           AND (
                (node.ObjectType = N''system'' AND setting.SystemId = node.ObjectId)
                OR (node.ObjectType = N''group'' AND setting.GroupId = node.ObjectId)
                OR (node.ObjectType = N''place'' AND setting.PlaceId = node.ObjectId)
           );
    END

    UPDATE occurrence
    SET BranchReadable = 1
    FROM #Occurrences AS occurrence
    WHERE occurrence.BranchParsed = 1
      AND occurrence.AnchorObjectId IS NOT NULL
      AND occurrence.AnchorObjectId <> ''00000000-0000-0000-0000-000000000000''
      AND (SELECT COUNT(*) FROM #BranchFacts WHERE BranchIndex = occurrence.OccurrenceIndex)
          = (SELECT COUNT(*) FROM #BranchNodes WHERE BranchIndex = occurrence.OccurrenceIndex)
      AND (SELECT COUNT(*) FROM #BranchFacts WHERE BranchIndex = occurrence.OccurrenceIndex) BETWEEN 1 AND 32
      AND EXISTS
      (
          SELECT 1
          FROM #BranchFacts AS firstFact
          WHERE firstFact.BranchIndex = occurrence.OccurrenceIndex
            AND firstFact.Ordinal = 0
            AND firstFact.ObjectType = occurrence.AnchorObjectType
            AND firstFact.ObjectId = occurrence.AnchorObjectId
      )
      AND NOT EXISTS
      (
          SELECT 1
          FROM #BranchFacts AS fact
          LEFT JOIN #BranchNodes AS node
            ON node.BranchIndex = fact.BranchIndex
           AND node.Ordinal = fact.Ordinal
          WHERE fact.BranchIndex = occurrence.OccurrenceIndex
            AND (
                    node.Ordinal IS NULL
                 OR fact.ObjectType <> node.ObjectType
                 OR fact.ObjectId <> node.ObjectId
                 OR fact.ObjectId = ''00000000-0000-0000-0000-000000000000''
                 OR fact.ObjectType NOT IN (N''system'', N''group'', N''place'')
                 OR (
                        fact.Ordinal < (SELECT MAX(lastFact.Ordinal) FROM #BranchFacts AS lastFact WHERE lastFact.BranchIndex = occurrence.OccurrenceIndex)
                    AND fact.LinkedToNext = 0
                    )
                 OR (
                        fact.Ordinal = (SELECT MAX(lastFact.Ordinal) FROM #BranchFacts AS lastFact WHERE lastFact.BranchIndex = occurrence.OccurrenceIndex)
                    AND fact.AccountChild = 0
                    )
                )
      )
      AND NOT EXISTS
      (
          SELECT fact.ObjectType, fact.ObjectId
          FROM #BranchFacts AS fact
          WHERE fact.BranchIndex = occurrence.OccurrenceIndex
          GROUP BY fact.ObjectType, fact.ObjectId
          HAVING COUNT(*) > 1
      );

    IF EXISTS
    (
        SELECT 1
        FROM #Occurrences
        WHERE BranchReadable = 1
          AND ObjectType = N''member''
          AND ObjectId IS NOT NULL
    )
    BEGIN
        INSERT INTO #LockedMembers (MemberId)
        SELECT DISTINCT member.MemberId
        FROM dbo.pb_members AS member WITH (UPDLOCK, HOLDLOCK)
        WHERE member.MemberId IN
        (
            SELECT occurrence.ObjectId
            FROM #Occurrences AS occurrence
            WHERE occurrence.BranchReadable = 1
              AND occurrence.ObjectType = N''member''
              AND occurrence.ObjectId IS NOT NULL
        );

        DECLARE @LockedGroupRows int;
        DECLARE @LockedPlaceRows int;

        SELECT @LockedGroupRows = COUNT(*)
        FROM dbo.pb_account_object_placements WITH (UPDLOCK, HOLDLOCK)
        WHERE AccountId = @AccountId
          AND ParentObjectType = N''group''
          AND ChildObjectType = N''member''
          AND TRY_CONVERT(uniqueidentifier, ChildObjectId) IN
        (
            SELECT occurrence.ObjectId
            FROM #Occurrences AS occurrence
            WHERE occurrence.BranchReadable = 1
              AND occurrence.ObjectType = N''member''
              AND occurrence.ObjectId IS NOT NULL
        );

        SELECT @LockedPlaceRows = COUNT(*)
        FROM dbo.pb_account_object_placements WITH (UPDLOCK, HOLDLOCK)
        WHERE AccountId = @AccountId
          AND ParentObjectType = N''place''
          AND ChildObjectType = N''member''
          AND TRY_CONVERT(uniqueidentifier, ChildObjectId) IN
        (
            SELECT occurrence.ObjectId
            FROM #Occurrences AS occurrence
            WHERE occurrence.BranchReadable = 1
              AND occurrence.ObjectType = N''member''
              AND occurrence.ObjectId IS NOT NULL
        );

        CREATE TABLE #TopologyEdges
        (
            ParentObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ParentObjectId uniqueidentifier NOT NULL,
            ChildObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ChildObjectId uniqueidentifier NOT NULL,
            EdgeRank int NOT NULL,
            EdgeSource nvarchar(64) COLLATE DATABASE_DEFAULT NOT NULL
        );

        CREATE TABLE #SystemEdgeLabels
        (
            SystemId uniqueidentifier NOT NULL PRIMARY KEY,
            EdgeLabel nvarchar(max) COLLATE DATABASE_DEFAULT NULL
        );

        CREATE TABLE #WalkTopology
        (
            ParentObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ParentObjectId uniqueidentifier NOT NULL,
            ObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ObjectId uniqueidentifier NOT NULL,
            Depth int NOT NULL,
            PathKey nvarchar(max) COLLATE DATABASE_DEFAULT NOT NULL
        );

        CREATE TABLE #GraphEdges
        (
            ParentObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ParentObjectId uniqueidentifier NOT NULL,
            ChildObjectType nvarchar(32) COLLATE DATABASE_DEFAULT NOT NULL,
            ChildObjectId uniqueidentifier NOT NULL,
            EdgeRank int NOT NULL,
            EdgeSource nvarchar(64) COLLATE DATABASE_DEFAULT NOT NULL
        );

        DECLARE @SeedRows TABLE
        (
            RowKind nvarchar(8) NOT NULL,
            ParentObjectType nvarchar(32) NULL,
            ParentObjectId uniqueidentifier NULL,
            ChildObjectType nvarchar(32) NULL,
            ChildObjectId uniqueidentifier NULL,
            EdgeRank int NULL,
            EdgeSource nvarchar(64) NULL,
            SystemId uniqueidentifier NULL,
            EdgeLabel nvarchar(max) NULL
        );

        INSERT INTO @SeedRows
        (
            RowKind, ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId,
            EdgeRank, EdgeSource, SystemId, EdgeLabel
        )
        EXEC dbo.pb_show_tree_step5_topology_seed_builder @AccountId = @AccountId;

        INSERT INTO #TopologyEdges
        (
            ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        )
        SELECT ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        FROM @SeedRows
        WHERE RowKind = N''edge'';

        INSERT INTO #SystemEdgeLabels (SystemId, EdgeLabel)
        SELECT SystemId, EdgeLabel
        FROM @SeedRows
        WHERE RowKind = N''label'';

        EXEC dbo.pb_show_tree_step5_topology_walker @AccountId = @AccountId;

        DECLARE @WalkTopology dbo.pb_WalkTopologyRows;
        DECLARE @TopologyEdges dbo.pb_GraphEdgeRows;
        DECLARE @ExistingGraphEdges dbo.pb_GraphEdgeRows;
        DECLARE @ExpansionRows TABLE
        (
            ParentObjectType nvarchar(32) NOT NULL,
            ParentObjectId uniqueidentifier NOT NULL,
            ChildObjectType nvarchar(32) NOT NULL,
            ChildObjectId uniqueidentifier NOT NULL,
            EdgeRank int NOT NULL,
            EdgeSource nvarchar(64) NOT NULL
        );

        INSERT INTO @WalkTopology (ParentObjectType, ParentObjectId, ObjectType, ObjectId, Depth, PathKey)
        SELECT ParentObjectType, ParentObjectId, ObjectType, ObjectId, Depth, PathKey
        FROM #WalkTopology;

        INSERT INTO @TopologyEdges (ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource)
        SELECT ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        FROM #TopologyEdges;

        INSERT INTO @ExistingGraphEdges (ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource)
        SELECT ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        FROM #GraphEdges;

        INSERT INTO @ExpansionRows
        (
            ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        )
        EXEC dbo.pb_show_tree_step5_graph_expansion
            @AccountId = @AccountId,
            @InputContractVersion = 1,
            @WalkTopology = @WalkTopology,
            @TopologyEdges = @TopologyEdges,
            @ExistingGraphEdges = @ExistingGraphEdges;

        INSERT INTO #GraphEdges
        (
            ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        )
        SELECT ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, EdgeRank, EdgeSource
        FROM @ExpansionRows;

        INSERT INTO #MemberChildren (AnchorObjectType, AnchorObjectId, MemberId)
        SELECT DISTINCT ParentObjectType, ParentObjectId, ChildObjectId
        FROM #GraphEdges
        WHERE ChildObjectType = N''member'';
    END

    INSERT INTO #ExistingObjects (ObjectType, ObjectId)
    SELECT N''system'', SystemId
    FROM dbo.pb_systems
    WHERE SystemId IN (SELECT ObjectId FROM #Occurrences WHERE ObjectType = N''system'' AND ObjectId IS NOT NULL)
    UNION
    SELECT N''group'', GroupId
    FROM dbo.pb_groups
    WHERE GroupId IN (SELECT ObjectId FROM #Occurrences WHERE ObjectType = N''group'' AND ObjectId IS NOT NULL)
    UNION
    SELECT N''place'', PlaceId
    FROM dbo.pb_places
    WHERE PlaceId IN (SELECT ObjectId FROM #Occurrences WHERE ObjectType = N''place'' AND ObjectId IS NOT NULL)
    UNION
    SELECT N''member'', MemberId
    FROM dbo.pb_members
    WHERE MemberId IN (SELECT ObjectId FROM #Occurrences WHERE ObjectType = N''member'' AND ObjectId IS NOT NULL);

    UPDATE occurrence
    SET ObjectExists = 1
    FROM #Occurrences AS occurrence
    INNER JOIN #ExistingObjects AS existing
        ON existing.ObjectType = occurrence.ObjectType
       AND existing.ObjectId = occurrence.ObjectId;

    UPDATE occurrence
    SET Readable = 1
    FROM #Occurrences AS occurrence
    WHERE occurrence.BranchReadable = 1
      AND (
            occurrence.ObjectType <> N''member''
            OR (
                EXISTS (SELECT 1 FROM #LockedMembers WHERE MemberId = occurrence.ObjectId)
                AND EXISTS
                (
                    SELECT 1
                    FROM #MemberChildren AS child
                    WHERE child.AnchorObjectType = occurrence.AnchorObjectType
                      AND child.AnchorObjectId = occurrence.AnchorObjectId
                      AND child.MemberId = occurrence.ObjectId
                )
            )
          );

    INSERT INTO #Myself
    (
        ObjectType, ObjectId, ObjectName, IsEvolving, IsUnknown, IsArchived,
        VisibilityMode, VisibilityTypeId, PermissionMode, PermissionCode
    )
    SELECT
        source.ObjectType,
        source.ObjectId,
        COALESCE(system.SystemName, grp.GroupName, place.PlaceName, member.DisplayName),
        CONVERT(bit, COALESCE(MAX(CASE WHEN selfDefinition.RelationshipTypeCode = N''evolving'' THEN 1 ELSE 0 END), 0)),
        CONVERT(bit, COALESCE(MAX(CASE WHEN selfDefinition.RelationshipTypeCode = N''unknown'' THEN 1 ELSE 0 END), 0)),
        CONVERT(bit, CASE WHEN source.ObjectType = N''member'' THEN ISNULL(member.IsArchived, 0)
            ELSE COALESCE(MAX(CASE WHEN selfDefinition.RelationshipTypeCode = N''archived'' THEN 1 ELSE 0 END), 0) END),
        COALESCE(policy.VisibilityMode, @DefaultVisibilityMode),
        CASE WHEN policy.ObjectId IS NULL THEN @DefaultVisibilityTypeId ELSE policy.VisibilityTypeId END,
        COALESCE(policy.PermissionMode, @DefaultPermissionMode),
        CASE WHEN policy.ObjectId IS NULL THEN @DefaultPermissionCode ELSE policy.PermissionCode END
    FROM
    (
        SELECT DISTINCT ObjectType, ObjectId
        FROM #Occurrences
        WHERE Readable = 1
          AND ObjectExists = 1
    ) AS source
    LEFT JOIN dbo.pb_systems AS system ON source.ObjectType = N''system'' AND system.SystemId = source.ObjectId
    LEFT JOIN dbo.pb_groups AS grp ON source.ObjectType = N''group'' AND grp.GroupId = source.ObjectId
    LEFT JOIN dbo.pb_places AS place ON source.ObjectType = N''place'' AND place.PlaceId = source.ObjectId
    LEFT JOIN dbo.pb_members AS member ON source.ObjectType = N''member'' AND member.MemberId = source.ObjectId
    LEFT JOIN dbo.pb_anchor_relationships AS relationship
        ON relationship.AccountId = @AccountId
       AND relationship.SourceObjectType = source.ObjectType
       AND relationship.SourceObjectId = source.ObjectId
       AND relationship.TargetObjectId IS NULL
    LEFT JOIN dbo.pb_relationship_definition_map AS selfDefinition
        ON selfDefinition.SourceCustomFieldId = relationship.CustomFieldId
       AND (selfDefinition.SourceAccountId = relationship.AccountId OR selfDefinition.SourceAccountId IS NULL)
       AND selfDefinition.RelationshipTypeCode = relationship.RelationshipTypeCode COLLATE Latin1_General_100_BIN2
       AND selfDefinition.CustomFieldTypeCode = 1
    LEFT JOIN dbo.pb_myself_relationship_policies AS policy
        ON policy.AccountId = @AccountId
       AND policy.ObjectType = source.ObjectType COLLATE Latin1_General_100_BIN2
       AND policy.ObjectId = source.ObjectId
    WHERE (source.ObjectType = N''system'' AND system.SystemId IS NOT NULL)
       OR (source.ObjectType = N''group'' AND grp.GroupId IS NOT NULL)
       OR (source.ObjectType = N''place'' AND place.PlaceId IS NOT NULL)
       OR (source.ObjectType = N''member'' AND member.MemberId IS NOT NULL)
    GROUP BY source.ObjectType, source.ObjectId, system.SystemName, grp.GroupName, place.PlaceName, member.DisplayName,
             member.IsArchived, policy.ObjectId, policy.VisibilityMode, policy.VisibilityTypeId, policy.PermissionMode, policy.PermissionCode;

    INSERT INTO #Outgoing
    (
        SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId, RelationshipTypeCode
    )
    SELECT
        relationship.SourceObjectType,
        relationship.SourceObjectId,
        relationship.TargetObjectType,
        relationship.TargetObjectId,
        otherDefinition.RelationshipTypeCode
    FROM dbo.pb_anchor_relationships AS relationship
    INNER JOIN dbo.pb_relationship_definition_map AS otherDefinition
        ON otherDefinition.SourceCustomFieldId = relationship.CustomFieldId
       AND (otherDefinition.SourceAccountId = relationship.AccountId OR otherDefinition.SourceAccountId IS NULL)
       AND otherDefinition.RelationshipTypeCode = relationship.RelationshipTypeCode COLLATE Latin1_General_100_BIN2
       AND otherDefinition.CustomFieldTypeCode = 2
    INNER JOIN
    (
        SELECT DISTINCT ObjectType, ObjectId
        FROM #Occurrences
        WHERE Readable = 1
          AND ObjectExists = 1
    ) AS source
        ON relationship.SourceObjectType = source.ObjectType
       AND relationship.SourceObjectId = source.ObjectId
    WHERE relationship.AccountId = @AccountId
      AND relationship.TargetObjectId IS NOT NULL
    ORDER BY relationship.SourceObjectType, relationship.SourceObjectId, relationship.TargetObjectType, relationship.TargetObjectId;

    INSERT INTO #Pairs
    (
        SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId,
        AnchorRelationshipId, RelationshipTypeCode, VisibilityMode, VisibilityTypeId,
        PermissionMode, PermissionCode
    )
    SELECT
        outgoing.SourceObjectType,
        outgoing.SourceObjectId,
        outgoing.TargetObjectType,
        outgoing.TargetObjectId,
        relationship.AnchorRelationshipId,
        otherDefinition.RelationshipTypeCode,
        relationship.VisibilityMode,
        relationship.VisibilityTypeId,
        relationship.PermissionMode,
        relationship.PermissionCode
    FROM
    (
        SELECT DISTINCT SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId
        FROM #Outgoing
    ) AS outgoing
    INNER JOIN dbo.pb_anchor_relationships AS relationship
        ON relationship.AccountId = @AccountId
       AND relationship.SourceObjectType = outgoing.SourceObjectType
       AND relationship.SourceObjectId = outgoing.SourceObjectId
       AND relationship.TargetObjectType = outgoing.TargetObjectType
       AND relationship.TargetObjectId = outgoing.TargetObjectId
       AND relationship.TargetObjectId IS NOT NULL
    INNER JOIN dbo.pb_relationship_definition_map AS otherDefinition
        ON otherDefinition.SourceCustomFieldId = relationship.CustomFieldId
       AND (otherDefinition.SourceAccountId = relationship.AccountId OR otherDefinition.SourceAccountId IS NULL)
       AND otherDefinition.RelationshipTypeCode = relationship.RelationshipTypeCode COLLATE Latin1_General_100_BIN2
       AND otherDefinition.CustomFieldTypeCode = 2;

    INSERT INTO #SourceRows
    (
        OccurrenceIndex, ObjectType, ObjectId, ObjectName, IsEvolving, IsUnknown, IsArchived,
        VisibilityMode, VisibilityTypeId, PermissionMode, PermissionCode
    )
    SELECT
        occurrence.OccurrenceIndex,
        occurrence.ObjectType,
        occurrence.ObjectId,
        myself.ObjectName,
        myself.IsEvolving,
        myself.IsUnknown,
        myself.IsArchived,
        myself.VisibilityMode,
        myself.VisibilityTypeId,
        myself.PermissionMode,
        myself.PermissionCode
    FROM #Occurrences AS occurrence
    INNER JOIN #Myself AS myself
        ON myself.ObjectType = occurrence.ObjectType
       AND myself.ObjectId = occurrence.ObjectId
    WHERE occurrence.Readable = 1;

    -- Each relationship resolves to the first readable occurrence of its
    -- target, in request order, even when that target appears on many branches.
    -- Preserve the member/anchor boundary and exclude self relationships.
    ;WITH FirstReadableTargets AS
    (
        SELECT ObjectType, ObjectId, MIN(OccurrenceIndex) AS OccurrenceIndex
        FROM #Occurrences
        WHERE Readable = 1
          AND ObjectExists = 1
        GROUP BY ObjectType, ObjectId
    )
    INSERT INTO #OutgoingRows
    (
        SourceOccurrenceIndex, TargetOccurrenceIndex, RelationshipTypeCode,
        AnchorRelationshipId, VisibilityMode, VisibilityTypeId, PermissionMode, PermissionCode
    )
    SELECT
        source.OccurrenceIndex,
        target.OccurrenceIndex,
        pair.RelationshipTypeCode,
        pair.AnchorRelationshipId,
        pair.VisibilityMode,
        pair.VisibilityTypeId,
        pair.PermissionMode,
        pair.PermissionCode
    FROM #SourceRows AS source
    INNER JOIN #Pairs AS pair
        ON pair.SourceObjectType = source.ObjectType
       AND pair.SourceObjectId = source.ObjectId
    INNER JOIN FirstReadableTargets AS target
        ON target.ObjectType = pair.TargetObjectType
       AND target.ObjectId = pair.TargetObjectId
    WHERE NOT
    (
        (source.ObjectType = N''member'' AND target.ObjectType <> N''member'')
        OR (source.ObjectType <> N''member'' AND target.ObjectType = N''member'')
        OR (source.ObjectType = target.ObjectType AND source.ObjectId = target.ObjectId)
    );

    SELECT
        @DefaultVisibilityMode AS VisibilityMode,
        @DefaultVisibilityTypeId AS VisibilityTypeId,
        @DefaultPermissionMode AS PermissionMode,
        @DefaultPermissionCode AS PermissionCode;

    SELECT
        OccurrenceIndex,
        ObjectType,
        ObjectId,
        ObjectName,
        IsEvolving,
        IsUnknown,
        IsArchived,
        VisibilityMode,
        VisibilityTypeId,
        PermissionMode,
        PermissionCode
    FROM #SourceRows
    ORDER BY OccurrenceIndex;

    SELECT
        SourceOccurrenceIndex,
        TargetOccurrenceIndex,
        RelationshipTypeCode,
        AnchorRelationshipId,
        VisibilityMode,
        VisibilityTypeId,
        PermissionMode,
        PermissionCode
    FROM #OutgoingRows
    ORDER BY SourceOccurrenceIndex, TargetOccurrenceIndex;
END
';


IF (SELECT COUNT(*) FROM dbo.pb_visibility_types WHERE VisibilityTypeId BETWEEN 1 AND 9) <> 9
    THROW 50000, 'Stop: visibility types 1 through 9 are not all installed.', 1;

IF (SELECT COUNT(*) FROM dbo.pb_custom_fields
    WHERE CustomFieldTypeCode = 3 AND AccountId IS NULL AND ObjectId IS NULL AND ObjectType IS NULL
      AND FieldName IN (N'Therapists', N'Physicians', N'Family members', N'Partners', N'Caregivers')) <> 5
    THROW 50000, 'Stop: the five new global type 3 definitions are not installed.', 1;

IF EXISTS
(
    SELECT 1
    FROM (VALUES
        ('b0e3d918-2d9e-4c5f-8ddf-0b51c454b864', N'Therapists', 10),
        ('a3ed4355-0147-42e2-be2f-06ed17d45bac', N'Physicians', 11),
        ('23e5e143-1969-407d-8274-e3921199964c', N'Family members', 12),
        ('07501a02-c8c0-44eb-86d5-e0fc5ea0aad0', N'Partners', 13),
        ('e789f211-1c3b-4ec9-bab6-cc10bb1d441a', N'Caregivers', 14)
    ) AS expected(CustomFieldId, FieldName, Rank)
    WHERE NOT EXISTS
    (
        SELECT 1
        FROM dbo.pb_custom_fields AS installed
        WHERE installed.CustomFieldId = expected.CustomFieldId
          AND installed.CustomFieldTypeCode = 3
          AND installed.AccountId IS NULL
          AND installed.ObjectId IS NULL
          AND installed.ObjectType IS NULL
          AND installed.FieldName = expected.FieldName
          AND installed.[Rank] = expected.Rank
    )
)
    THROW 50000, 'Stop: a new global type 3 definition is missing or does not match its GUID, name, and rank.', 1;

IF OBJECT_ID(N'dbo.pb_relationship_validate_policies', N'P') IS NULL
    OR OBJECT_ID(N'dbo.pb_create_anchor_with_destination', N'P') IS NULL
    OR OBJECT_ID(N'dbo.pb_save_anchor_edit', N'P') IS NULL
    OR OBJECT_ID(N'dbo.pb_create_member_with_destination', N'P') IS NULL
    OR OBJECT_ID(N'dbo.pb_read_relationship_dialog', N'P') IS NULL
    THROW 50000, 'Stop: a migrated stored procedure is missing.', 1;

IF EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name IN (
        N'CK_pb_anchor_relationships_Visibility',
        N'CK_pb_anchor_visibility_permissions_Visibility',
        N'CK_pb_member_visibility_permissions_Visibility',
        N'CK_pb_myself_relationship_policies_Visibility'
    )
      AND (is_disabled = 1 OR is_not_trusted = 1)
)
    THROW 50000, 'Stop: a visibility CHECK constraint is disabled or untrusted.', 1;

IF @@TRANCOUNT = 0 OR XACT_STATE() <> 1
    THROW 50000, 'Stop: the visibility catalog migration transaction is not open.', 1;

    COMMIT TRANSACTION;
    SET @ScriptTransaction = 0;
END TRY
BEGIN CATCH
    IF @ScriptTransaction = 1 AND XACT_STATE() <> 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SELECT VisibilityTypeId, VisibilityCode, DisplayName
FROM dbo.pb_visibility_types
ORDER BY VisibilityTypeId;

SELECT CustomFieldId, FieldName, [Rank]
FROM dbo.pb_custom_fields
WHERE CustomFieldTypeCode = 3
  AND AccountId IS NULL AND ObjectId IS NULL AND ObjectType IS NULL
ORDER BY [Rank], FieldName;

SELECT name, is_disabled, is_not_trusted, definition
FROM sys.check_constraints
WHERE name IN (
    N'CK_pb_anchor_relationships_Visibility',
    N'CK_pb_anchor_visibility_permissions_Visibility',
    N'CK_pb_member_visibility_permissions_Visibility',
    N'CK_pb_myself_relationship_policies_Visibility'
)
ORDER BY name;
