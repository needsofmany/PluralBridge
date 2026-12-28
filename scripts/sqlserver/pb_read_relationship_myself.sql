-- Current canonical SQL module: dbo.pb_read_relationship_myself.
-- Source: verified Step 37i SSMS export.
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.pb_read_relationship_myself
    @AccountId uniqueidentifier,
    @ObjectType nvarchar(max),
    @ObjectId uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;
    SET @ObjectType = LOWER(LTRIM(RTRIM(@ObjectType)));
    DECLARE @Name nvarchar(max);
    EXEC dbo.pb_relationship_validate_object @AccountId, @ObjectType, @ObjectId, 0, @Name OUTPUT;
    DECLARE @Evolving bit, @Unknown bit, @Archived bit;
    SELECT @Evolving = CONVERT(bit, COALESCE(MAX(CASE WHEN definition.RelationshipTypeCode = N'evolving' THEN 1 ELSE 0 END), 0)),
           @Unknown = CONVERT(bit, COALESCE(MAX(CASE WHEN definition.RelationshipTypeCode = N'unknown' THEN 1 ELSE 0 END), 0)),
           @Archived = CONVERT(bit, COALESCE(MAX(CASE WHEN definition.RelationshipTypeCode = N'archived' THEN 1 ELSE 0 END), 0))
    FROM dbo.pb_anchor_relationships AS relationship
    INNER JOIN dbo.pb_relationship_definition_map AS definition
        ON definition.SourceCustomFieldId = relationship.CustomFieldId
       AND (definition.SourceAccountId = relationship.AccountId OR definition.SourceAccountId IS NULL)
       AND definition.RelationshipTypeCode = relationship.RelationshipTypeCode COLLATE Latin1_General_100_BIN2
       AND definition.CustomFieldTypeCode = 1
    WHERE relationship.AccountId = @AccountId AND relationship.SourceObjectType = @ObjectType
      AND relationship.SourceObjectId = @ObjectId AND relationship.TargetObjectId IS NULL;
    IF @ObjectType = N'member'
        SELECT @Archived = ISNULL(IsArchived, 0) FROM dbo.pb_members WHERE MemberId = @ObjectId;

    DECLARE @VisibilityMode nvarchar(32) = N'inherit', @VisibilityTypeId int = NULL,
            @PermissionMode nvarchar(32) = N'inherit', @PermissionCode nvarchar(16) = NULL;
    SELECT @VisibilityMode = VisibilityMode, @VisibilityTypeId = VisibilityTypeId,
           @PermissionMode = PermissionMode, @PermissionCode = PermissionCode
    FROM dbo.pb_myself_relationship_policies
    WHERE AccountId = @AccountId AND ObjectType = @ObjectType AND ObjectId = @ObjectId;

    SELECT @ObjectType AS ObjectType, @ObjectId AS ObjectId, @Name AS ObjectName,
           @Evolving AS IsEvolving, @Unknown AS IsUnknown, @Archived AS IsArchived,
           @VisibilityMode AS VisibilityMode, @VisibilityTypeId AS VisibilityTypeId,
           @PermissionMode AS PermissionMode, @PermissionCode AS PermissionCode;
END;
GO
