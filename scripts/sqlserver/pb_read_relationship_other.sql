/****** Object:  StoredProcedure [dbo].[pb_read_relationship_other]    Script Date: 12/26/2026 9:05:43 PM ******/
SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO

CREATE   PROCEDURE [dbo].[pb_read_relationship_other]
    @AccountId uniqueidentifier,
    @SourceObjectType nvarchar(max),
    @SourceObjectId uniqueidentifier,
    @TargetObjectType nvarchar(max),
    @TargetObjectId uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @SourceType nvarchar(64), @TargetType nvarchar(64), @SourceId uniqueidentifier, @TargetId uniqueidentifier;
    DECLARE @SourceName nvarchar(max), @TargetName nvarchar(max);
    EXEC dbo.pb_relationship_validate_pair @AccountId, @SourceObjectType, @SourceObjectId,
        @TargetObjectType, @TargetObjectId, 0,
        @SourceType OUTPUT, @SourceId OUTPUT, @TargetType OUTPUT, @TargetId OUTPUT, @SourceName OUTPUT, @TargetName OUTPUT;

    DECLARE @Id uniqueidentifier = NULL, @Type nvarchar(16) = N'none', @Label nvarchar(510) = N'None';
    DECLARE @VisibilityMode nvarchar(16) = NULL, @VisibilityTypeId int = NULL,
            @PermissionMode nvarchar(16) = NULL, @PermissionCode nvarchar(16) = NULL;
    DECLARE @Created datetime2(3) = NULL, @Updated datetime2(3) = NULL;
    SELECT @Id = r.AnchorRelationshipId, @Type = r.RelationshipTypeCode, @Label = cf.FieldName,
           @VisibilityMode = r.VisibilityMode, @VisibilityTypeId = r.VisibilityTypeId,
           @PermissionMode = r.PermissionMode, @PermissionCode = r.PermissionCode,
           @Created = r.CreatedAtUtc, @Updated = r.UpdatedAtUtc
    FROM dbo.pb_anchor_relationships AS r
    INNER JOIN dbo.pb_custom_fields AS cf
      ON cf.CustomFieldId = r.CustomFieldId AND cf.AccountId = r.AccountId
     AND cf.RelationshipTypeCode = r.RelationshipTypeCode
    WHERE r.AccountId = @AccountId
      AND r.SourceObjectType = @SourceType AND r.SourceObjectId = @SourceId
      AND r.TargetObjectType = @TargetType AND r.TargetObjectId = @TargetId
      AND r.TargetObjectId IS NOT NULL;

    -- None describes absence in this direction only; no reverse row is read.
    SELECT @AccountId AS AccountId,
           @SourceType AS SourceObjectType, @SourceId AS SourceObjectId, @SourceName AS SourceName,
           @TargetType AS TargetObjectType, @TargetId AS TargetObjectId, @TargetName AS TargetName,
           @Id AS AnchorRelationshipId, @Type AS RelationshipTypeCode, @Label AS RelationshipLabel,
           @VisibilityMode AS VisibilityMode, @VisibilityTypeId AS VisibilityTypeId,
           @PermissionMode AS PermissionMode, @PermissionCode AS PermissionCode,
           @Created AS CreatedAtUtc, @Updated AS UpdatedAtUtc;
END;
GO


