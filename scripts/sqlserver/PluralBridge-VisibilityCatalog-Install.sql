-- Visibility catalog installation for current PluralBridge databases.
-- Adds stored visibility choices only. It does not grant external access.
-- Preserves visibility type IDs 1 through 4 and the nine existing type 3 definitions.
-- Selected people (ID 4) remains reserved and unavailable for explicit selection.
-- Idempotent and transactional. A failed check rolls the transaction back.

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

DECLARE @ScriptTransaction bit = 0;

BEGIN TRY
    IF @@TRANCOUNT <> 0
        THROW 50000, 'Stop: this script must not run inside an existing transaction.', 1;

    BEGIN TRANSACTION;
    SET @ScriptTransaction = 1;

    IF OBJECT_ID(N'dbo.pb_visibility_types', N'U') IS NULL
        THROW 50000, 'Stop: dbo.pb_visibility_types is missing.', 1;
    IF OBJECT_ID(N'dbo.pb_custom_fields', N'U') IS NULL
        THROW 50000, 'Stop: dbo.pb_custom_fields is missing.', 1;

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

    IF OBJECT_ID(N'dbo.CK_pb_anchor_relationships_Visibility', N'C') IS NOT NULL
        ALTER TABLE dbo.pb_anchor_relationships DROP CONSTRAINT CK_pb_anchor_relationships_Visibility;
    IF OBJECT_ID(N'dbo.CK_pb_anchor_visibility_permissions_Visibility', N'C') IS NOT NULL
        ALTER TABLE dbo.pb_anchor_visibility_permissions DROP CONSTRAINT CK_pb_anchor_visibility_permissions_Visibility;
    IF OBJECT_ID(N'dbo.CK_pb_member_visibility_permissions_Visibility', N'C') IS NOT NULL
        ALTER TABLE dbo.pb_member_visibility_permissions DROP CONSTRAINT CK_pb_member_visibility_permissions_Visibility;
    IF OBJECT_ID(N'dbo.CK_pb_myself_relationship_policies_Visibility', N'C') IS NOT NULL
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

    COMMIT TRANSACTION;
    SET @ScriptTransaction = 0;
END TRY
BEGIN CATCH
    IF @ScriptTransaction = 1 AND @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
