-- Current canonical SQL module: dbo.pb_relationship_ensure_definition.
-- Source: verified Step 37i SSMS export.
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[pb_relationship_ensure_definition]
    @AccountId uniqueidentifier,
    @RelationshipTypeCode nvarchar(max),
    @CustomFieldId uniqueidentifier OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET @CustomFieldId = NULL;
    IF @@TRANCOUNT = 0 OR XACT_STATE() <> 1
        THROW 51103, 'Relationship definitions require an active, committable caller-owned transaction.', 1;
    IF @AccountId IS NULL OR @AccountId = '00000000-0000-0000-0000-000000000000' OR NOT EXISTS (SELECT 1 FROM dbo.pb_accounts WHERE AccountId = @AccountId)
        THROW 51101, 'The account was not found.', 1;
    SET @RelationshipTypeCode = LOWER(LTRIM(RTRIM(@RelationshipTypeCode)));
    IF @RelationshipTypeCode IS NULL OR @RelationshipTypeCode COLLATE Latin1_General_100_BIN2
       NOT IN (N'evolving', N'unknown', N'archived', N'friend', N'sibling', N'associated', N'related')
        THROW 51100, 'Unsupported relationship type code.', 1;
    DECLARE @Code nvarchar(16) = CONVERT(nvarchar(16), @RelationshipTypeCode);

    DECLARE @MatchCount bigint, @ResolvedId uniqueidentifier;
    SELECT @MatchCount = COUNT_BIG(*),
           @ResolvedId = CONVERT(uniqueidentifier, MIN(CONVERT(char(36), GlobalCustomFieldId)))
    FROM dbo.pb_relationship_definition_map
    WHERE SourceAccountId IS NULL
      AND SourceCustomFieldId = GlobalCustomFieldId
      AND CustomFieldTypeCode = CASE WHEN @Code COLLATE Latin1_General_100_BIN2
          IN (N'evolving', N'unknown', N'archived') THEN 1 ELSE 2 END
      AND RelationshipTypeCode = @Code COLLATE Latin1_General_100_BIN2;

    IF @MatchCount <> 1 OR @ResolvedId IS NULL
        THROW 51102, 'Exactly one eligible global relationship definition is required.', 1;

    SET @CustomFieldId = @ResolvedId;
END;
GO
