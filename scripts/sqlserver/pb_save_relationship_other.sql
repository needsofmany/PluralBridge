-- Current canonical SQL module: dbo.pb_save_relationship_other.
-- Source: verified Step 37i SSMS export.
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.pb_save_relationship_other
    @AccountId uniqueidentifier,
    @SourceObjectType nvarchar(max),
    @SourceObjectId uniqueidentifier,
    @TargetObjectType nvarchar(max),
    @TargetObjectId uniqueidentifier,
    @RelationshipTypeCode nvarchar(max),
    @VisibilityMode nvarchar(max),
    @VisibilityTypeId int,
    @PermissionMode nvarchar(max),
    @PermissionCode nvarchar(max),
    @ExpectedAnchorRelationshipId uniqueidentifier,
    @ExpectedRelationshipTypeCode nvarchar(max),
    @ExpectedVisibilityMode nvarchar(max),
    @ExpectedVisibilityTypeId int,
    @ExpectedPermissionMode nvarchar(max),
    @ExpectedPermissionCode nvarchar(max)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF @@TRANCOUNT = 0 OR XACT_STATE() <> 1
        THROW 51103, 'Relationship writes require an active, committable caller-owned transaction.', 1;

    SET @RelationshipTypeCode = LOWER(LTRIM(RTRIM(@RelationshipTypeCode)));
    SET @ExpectedRelationshipTypeCode = LOWER(LTRIM(RTRIM(@ExpectedRelationshipTypeCode)));
    IF @RelationshipTypeCode IS NULL OR @ExpectedRelationshipTypeCode IS NULL
       OR @RelationshipTypeCode COLLATE Latin1_General_100_BIN2 NOT IN (N'none', N'friend', N'sibling', N'associated', N'related')
       OR @ExpectedRelationshipTypeCode COLLATE Latin1_General_100_BIN2 NOT IN (N'none', N'friend', N'sibling', N'associated', N'related')
        THROW 51100, 'New and expected Other types must be none, friend, sibling, associated, or related.', 1;

    -- None has no policies. Reject supplied policy values instead of silently dropping them.
    IF @RelationshipTypeCode = N'none'
    BEGIN
        IF @VisibilityMode IS NOT NULL OR @VisibilityTypeId IS NOT NULL OR @PermissionMode IS NOT NULL OR @PermissionCode IS NOT NULL
            THROW 51100, 'None requires NULL new policy fields because it removes the source statement.', 1;
    END
    ELSE
        EXEC dbo.pb_relationship_validate_policies
            @VisibilityMode OUTPUT, @VisibilityTypeId, @PermissionMode OUTPUT, @PermissionCode OUTPUT;

    IF @ExpectedRelationshipTypeCode = N'none'
    BEGIN
        IF @ExpectedAnchorRelationshipId IS NOT NULL OR @ExpectedVisibilityMode IS NOT NULL
           OR @ExpectedVisibilityTypeId IS NOT NULL OR @ExpectedPermissionMode IS NOT NULL OR @ExpectedPermissionCode IS NOT NULL
            THROW 51100, 'Expected None requires NULL relationship ID and policy fields.', 1;
    END
    ELSE
    BEGIN
        IF @ExpectedAnchorRelationshipId IS NULL OR @ExpectedAnchorRelationshipId = '00000000-0000-0000-0000-000000000000'
            THROW 51100, 'An existing statement requires its loaded relationship ID.', 1;
        EXEC dbo.pb_relationship_validate_policies
            @ExpectedVisibilityMode OUTPUT, @ExpectedVisibilityTypeId, @ExpectedPermissionMode OUTPUT, @ExpectedPermissionCode OUTPUT;
    END;

    DECLARE @SourceType nvarchar(64), @TargetType nvarchar(64), @SourceId uniqueidentifier, @TargetId uniqueidentifier;
    DECLARE @SourceName nvarchar(max), @TargetName nvarchar(max);
    EXEC dbo.pb_relationship_validate_pair @AccountId, @SourceObjectType, @SourceObjectId,
        @TargetObjectType, @TargetObjectId, 1,
        @SourceType OUTPUT, @SourceId OUTPUT, @TargetType OUTPUT, @TargetId OUTPUT, @SourceName OUTPUT, @TargetName OUTPUT;
    IF (@RelationshipTypeCode = N'friend' OR @ExpectedRelationshipTypeCode = N'friend') AND @SourceType <> N'member'
        THROW 51100, 'Friend is available only between Members.', 1;

    DECLARE @Id uniqueidentifier = NULL, @CurrentType nvarchar(16) = N'none';
    DECLARE @CurrentVisibilityMode nvarchar(16) = NULL, @CurrentVisibilityTypeId int = NULL,
            @CurrentPermissionMode nvarchar(16) = NULL, @CurrentPermissionCode nvarchar(16) = NULL;
    -- Match the Other reader's eligible global mapping. Fail closed if a
    -- stored directed statement has become ineligible instead of treating
    -- it as absent and risking duplicate creation or silent deletion.
    IF EXISTS
    (
        SELECT 1 FROM dbo.pb_anchor_relationships AS r WITH (UPDLOCK, HOLDLOCK)
        WHERE r.AccountId = @AccountId AND r.SourceObjectType = @SourceType AND r.SourceObjectId = @SourceId
          AND r.TargetObjectType = @TargetType AND r.TargetObjectId = @TargetId AND r.TargetObjectId IS NOT NULL
          AND 1 <> (SELECT COUNT(*) FROM dbo.pb_relationship_definition_map AS d
                    WHERE d.SourceCustomFieldId = r.CustomFieldId
                      AND (d.SourceAccountId = r.AccountId OR d.SourceAccountId IS NULL)
                      AND d.RelationshipTypeCode = r.RelationshipTypeCode COLLATE Latin1_General_100_BIN2
                      AND d.CustomFieldTypeCode = 2)
    )
        THROW 51102, 'This source statement has an invalid relationship definition. Reload before saving.', 1;

    SELECT @Id = r.AnchorRelationshipId, @CurrentType = d.RelationshipTypeCode,
           @CurrentVisibilityMode = r.VisibilityMode, @CurrentVisibilityTypeId = r.VisibilityTypeId,
           @CurrentPermissionMode = r.PermissionMode, @CurrentPermissionCode = r.PermissionCode
    FROM dbo.pb_anchor_relationships AS r WITH (UPDLOCK, HOLDLOCK)
    INNER JOIN dbo.pb_relationship_definition_map AS d
        ON d.SourceCustomFieldId = r.CustomFieldId
       AND (d.SourceAccountId = r.AccountId OR d.SourceAccountId IS NULL)
       AND d.RelationshipTypeCode = r.RelationshipTypeCode COLLATE Latin1_General_100_BIN2
       AND d.CustomFieldTypeCode = 2
    WHERE r.AccountId = @AccountId AND r.SourceObjectType = @SourceType AND r.SourceObjectId = @SourceId
      AND r.TargetObjectType = @TargetType AND r.TargetObjectId = @TargetId AND r.TargetObjectId IS NOT NULL;

    -- EXCEPT compares NULLs as equal. The loaded ID also detects deletion/recreation.
    IF EXISTS
    (
        SELECT @Id, @CurrentType, @CurrentVisibilityMode, @CurrentVisibilityTypeId, @CurrentPermissionMode, @CurrentPermissionCode
        EXCEPT
        SELECT @ExpectedAnchorRelationshipId, @ExpectedRelationshipTypeCode, @ExpectedVisibilityMode,
               @ExpectedVisibilityTypeId, @ExpectedPermissionMode, @ExpectedPermissionCode
    )
        THROW 51102, 'This source statement or its policies changed since it was loaded. Reload before saving.', 1;

    IF @RelationshipTypeCode = N'none'
    BEGIN
        IF @Id IS NOT NULL
            DELETE FROM dbo.pb_anchor_relationships
            WHERE AnchorRelationshipId = @Id AND AccountId = @AccountId
              AND SourceObjectType = @SourceType AND SourceObjectId = @SourceId
              AND TargetObjectType = @TargetType AND TargetObjectId = @TargetId;
    END
    ELSE IF @Id IS NULL OR EXISTS
    (
        SELECT @CurrentType, @CurrentVisibilityMode, @CurrentVisibilityTypeId, @CurrentPermissionMode, @CurrentPermissionCode
        EXCEPT
        SELECT @RelationshipTypeCode, @VisibilityMode, @VisibilityTypeId, @PermissionMode, @PermissionCode
    )
    BEGIN
        DECLARE @DefinitionId uniqueidentifier;
        SELECT @DefinitionId = GlobalCustomFieldId
        FROM dbo.pb_relationship_definition_map
        WHERE SourceAccountId IS NULL AND SourceCustomFieldId = GlobalCustomFieldId
          AND CustomFieldTypeCode = 2
          AND RelationshipTypeCode = @RelationshipTypeCode COLLATE Latin1_General_100_BIN2;
        IF @@ROWCOUNT <> 1 OR @DefinitionId IS NULL
            THROW 51102, 'Required global Other definition is missing or ambiguous. Reload before saving.', 1;
        IF @Id IS NULL
            INSERT dbo.pb_anchor_relationships
                (AnchorRelationshipId, AccountId, SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId,
                 RelationshipTypeCode, CustomFieldId, VisibilityMode, VisibilityTypeId, PermissionMode, PermissionCode, CreatedAtUtc)
            VALUES
                (NEWID(), @AccountId, @SourceType, @SourceId, @TargetType, @TargetId,
                 @RelationshipTypeCode, @DefinitionId, @VisibilityMode, @VisibilityTypeId, @PermissionMode, @PermissionCode, SYSUTCDATETIME());
        ELSE
            UPDATE dbo.pb_anchor_relationships
            SET RelationshipTypeCode = @RelationshipTypeCode, CustomFieldId = @DefinitionId,
                VisibilityMode = @VisibilityMode, VisibilityTypeId = @VisibilityTypeId,
                PermissionMode = @PermissionMode, PermissionCode = @PermissionCode, UpdatedAtUtc = SYSUTCDATETIME()
            WHERE AnchorRelationshipId = @Id AND AccountId = @AccountId
              AND SourceObjectType = @SourceType AND SourceObjectId = @SourceId
              AND TargetObjectType = @TargetType AND TargetObjectId = @TargetId;
    END;

    -- No-op writes leave both timestamps alone. Result remains provisional until caller commits.
    EXEC dbo.pb_read_relationship_other @AccountId, @SourceType, @SourceId, @TargetType, @TargetId;
END;
GO
