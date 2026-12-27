/****** Object:  StoredProcedure [dbo].[pb_save_relationship_myself]    Script Date: 12/26/2026 9:28:21 PM ******/
SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO

CREATE   PROCEDURE [dbo].[pb_save_relationship_myself]
    @AccountId uniqueidentifier,
    @ObjectType nvarchar(max),
    @ObjectId uniqueidentifier,
    @IsEvolving bit,
    @IsUnknown bit,
    @IsArchived bit,
    @ExpectedIsEvolving bit,
    @ExpectedIsUnknown bit,
    @ExpectedIsArchived bit,
    @VisibilityMode nvarchar(max) = NULL,
    @VisibilityTypeId int = NULL,
    @PermissionMode nvarchar(max) = NULL,
    @PermissionCode nvarchar(max) = NULL,
    @ExpectedVisibilityMode nvarchar(max) = NULL,
    @ExpectedVisibilityTypeId int = NULL,
    @ExpectedPermissionMode nvarchar(max) = NULL,
    @ExpectedPermissionCode nvarchar(max) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF @@TRANCOUNT = 0 OR XACT_STATE() <> 1
        THROW 51103, 'Relationship writes require an active, committable caller-owned transaction.', 1;
    IF @IsEvolving IS NULL OR @IsUnknown IS NULL OR @IsArchived IS NULL
       OR @ExpectedIsEvolving IS NULL OR @ExpectedIsUnknown IS NULL OR @ExpectedIsArchived IS NULL
        THROW 51100, 'All new and expected Myself checkbox states are required.', 1;
    SET @ObjectType = LOWER(LTRIM(RTRIM(@ObjectType)));
    DECLARE @Name nvarchar(max);
    EXEC dbo.pb_relationship_validate_object @AccountId, @ObjectType, @ObjectId, 1, @Name OUTPUT;
    -- A policy request supplies both new and expected modes; flag-only callers
    -- omit all eight parameters and preserve the collection's current policy.
    DECLARE @SetPolicy bit = CASE WHEN
        @VisibilityMode IS NOT NULL OR @VisibilityTypeId IS NOT NULL
        OR @PermissionMode IS NOT NULL OR @PermissionCode IS NOT NULL
        OR @ExpectedVisibilityMode IS NOT NULL OR @ExpectedVisibilityTypeId IS NOT NULL
        OR @ExpectedPermissionMode IS NOT NULL OR @ExpectedPermissionCode IS NOT NULL
        THEN 1 ELSE 0 END;
    IF @SetPolicy = 1
    BEGIN
        EXEC dbo.pb_relationship_validate_policies
            @VisibilityMode OUTPUT, @VisibilityTypeId, @PermissionMode OUTPUT, @PermissionCode OUTPUT;
        EXEC dbo.pb_relationship_validate_policies
            @ExpectedVisibilityMode OUTPUT, @ExpectedVisibilityTypeId,
            @ExpectedPermissionMode OUTPUT, @ExpectedPermissionCode OUTPUT;
    END;

    DECLARE @PolicyFound bit = 0;
    DECLARE @CurrentVisibilityMode nvarchar(32) = N'inherit', @CurrentVisibilityTypeId int = NULL,
            @CurrentPermissionMode nvarchar(32) = N'inherit', @CurrentPermissionCode nvarchar(16) = NULL;
    SELECT @PolicyFound = 1, @CurrentVisibilityMode = VisibilityMode,
           @CurrentVisibilityTypeId = VisibilityTypeId,
           @CurrentPermissionMode = PermissionMode, @CurrentPermissionCode = PermissionCode
    FROM dbo.pb_myself_relationship_policies WITH (UPDLOCK, HOLDLOCK)
    WHERE AccountId = @AccountId AND ObjectType = @ObjectType AND ObjectId = @ObjectId;

    IF @SetPolicy = 1 AND EXISTS
    (
        SELECT @CurrentVisibilityMode, @CurrentVisibilityTypeId, @CurrentPermissionMode, @CurrentPermissionCode
        EXCEPT
        SELECT @ExpectedVisibilityMode, @ExpectedVisibilityTypeId, @ExpectedPermissionMode, @ExpectedPermissionCode
    )
        THROW 51102, 'Myself relationship policies changed since they were loaded. Reload before saving.', 1;

    DECLARE @CurrentEvolving bit, @CurrentUnknown bit, @CurrentArchived bit;
    SELECT @CurrentEvolving = CONVERT(bit, COALESCE(MAX(CASE WHEN RelationshipTypeCode = N'evolving' THEN 1 ELSE 0 END), 0)),
           @CurrentUnknown = CONVERT(bit, COALESCE(MAX(CASE WHEN RelationshipTypeCode = N'unknown' THEN 1 ELSE 0 END), 0)),
           @CurrentArchived = CONVERT(bit, COALESCE(MAX(CASE WHEN RelationshipTypeCode = N'archived' THEN 1 ELSE 0 END), 0))
    FROM dbo.pb_anchor_relationships WITH (UPDLOCK, HOLDLOCK)
    WHERE AccountId = @AccountId AND SourceObjectType = @ObjectType
      AND SourceObjectId = @ObjectId AND TargetObjectId IS NULL;
    IF @ObjectType = N'member'
        SELECT @CurrentArchived = ISNULL(IsArchived, 0) FROM dbo.pb_members WITH (UPDLOCK, HOLDLOCK) WHERE MemberId = @ObjectId;
    IF @CurrentEvolving <> @ExpectedIsEvolving OR @CurrentUnknown <> @ExpectedIsUnknown OR @CurrentArchived <> @ExpectedIsArchived
        THROW 51102, 'Myself settings changed since they were loaded. Reload before saving.', 1;

    DELETE FROM dbo.pb_anchor_relationships
    WHERE AccountId = @AccountId AND SourceObjectType = @ObjectType AND SourceObjectId = @ObjectId AND TargetObjectId IS NULL
      AND ((RelationshipTypeCode = N'evolving' AND @IsEvolving = 0)
        OR (RelationshipTypeCode = N'unknown' AND @IsUnknown = 0)
        OR (RelationshipTypeCode = N'archived' AND @IsArchived = 0));

    DECLARE @DefinitionId uniqueidentifier;
    IF @IsEvolving = 1 AND @CurrentEvolving = 0
    BEGIN
        EXEC dbo.pb_relationship_ensure_definition @AccountId, N'evolving', @DefinitionId OUTPUT;
        INSERT dbo.pb_anchor_relationships
            (AnchorRelationshipId, AccountId, SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId, RelationshipTypeCode, CustomFieldId, CreatedAtUtc)
        VALUES (NEWID(), @AccountId, @ObjectType, @ObjectId, NULL, NULL, N'evolving', @DefinitionId, SYSUTCDATETIME());
    END;
    IF @IsUnknown = 1 AND @CurrentUnknown = 0
    BEGIN
        EXEC dbo.pb_relationship_ensure_definition @AccountId, N'unknown', @DefinitionId OUTPUT;
        INSERT dbo.pb_anchor_relationships
            (AnchorRelationshipId, AccountId, SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId, RelationshipTypeCode, CustomFieldId, CreatedAtUtc)
        VALUES (NEWID(), @AccountId, @ObjectType, @ObjectId, NULL, NULL, N'unknown', @DefinitionId, SYSUTCDATETIME());
    END;
    IF @ObjectType = N'member'
    BEGIN
        IF @IsArchived <> @CurrentArchived
            UPDATE dbo.pb_members SET IsArchived = @IsArchived, UpdatedAtUtc = SYSUTCDATETIME() WHERE MemberId = @ObjectId;
    END
    ELSE IF @IsArchived = 1 AND @CurrentArchived = 0
    BEGIN
        EXEC dbo.pb_relationship_ensure_definition @AccountId, N'archived', @DefinitionId OUTPUT;
        INSERT dbo.pb_anchor_relationships
            (AnchorRelationshipId, AccountId, SourceObjectType, SourceObjectId, TargetObjectType, TargetObjectId, RelationshipTypeCode, CustomFieldId, CreatedAtUtc)
        VALUES (NEWID(), @AccountId, @ObjectType, @ObjectId, NULL, NULL, N'archived', @DefinitionId, SYSUTCDATETIME());
    END;
    IF @SetPolicy = 1
    BEGIN
        IF @PolicyFound = 0
            INSERT dbo.pb_myself_relationship_policies
                (AccountId, ObjectType, ObjectId, VisibilityMode, VisibilityTypeId, PermissionMode, PermissionCode)
            VALUES
                (@AccountId, @ObjectType, @ObjectId, @VisibilityMode, @VisibilityTypeId, @PermissionMode, @PermissionCode);
        ELSE IF EXISTS
        (
            SELECT @CurrentVisibilityMode, @CurrentVisibilityTypeId, @CurrentPermissionMode, @CurrentPermissionCode
            EXCEPT
            SELECT @VisibilityMode, @VisibilityTypeId, @PermissionMode, @PermissionCode
        )
            UPDATE dbo.pb_myself_relationship_policies
            SET VisibilityMode = @VisibilityMode, VisibilityTypeId = @VisibilityTypeId,
                PermissionMode = @PermissionMode, PermissionCode = @PermissionCode,
                UpdatedAtUtc = SYSUTCDATETIME()
            WHERE AccountId = @AccountId AND ObjectType = @ObjectType AND ObjectId = @ObjectId;

        SET @CurrentVisibilityMode = @VisibilityMode;
        SET @CurrentVisibilityTypeId = @VisibilityTypeId;
        SET @CurrentPermissionMode = @PermissionMode;
        SET @CurrentPermissionCode = @PermissionCode;
    END;

    -- Existing attribute rows are projections of the single collection policy.
    -- Keep their policy columns consistent, including newly checked attributes.
    UPDATE dbo.pb_anchor_relationships
    SET VisibilityMode = @CurrentVisibilityMode, VisibilityTypeId = @CurrentVisibilityTypeId,
        PermissionMode = @CurrentPermissionMode, PermissionCode = @CurrentPermissionCode,
        UpdatedAtUtc = SYSUTCDATETIME()
    WHERE AccountId = @AccountId AND SourceObjectType = @ObjectType
      AND SourceObjectId = @ObjectId AND TargetObjectId IS NULL
      AND EXISTS
      (
          SELECT VisibilityMode, VisibilityTypeId, PermissionMode, PermissionCode
          EXCEPT
          SELECT @CurrentVisibilityMode, @CurrentVisibilityTypeId, @CurrentPermissionMode, @CurrentPermissionCode
      );

    -- Returns the provisional state inside the caller's transaction.
    EXEC dbo.pb_read_relationship_myself @AccountId, @ObjectType, @ObjectId;
END;
GO


