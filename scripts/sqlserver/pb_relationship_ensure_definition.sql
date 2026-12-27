/****** Object:  StoredProcedure [dbo].[pb_relationship_ensure_definition]    Script Date: 12/27/2026 2:11:10 PM ******/
SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO

CREATE   PROCEDURE [dbo].[pb_relationship_ensure_definition]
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

    SELECT @CustomFieldId = CustomFieldId
    FROM dbo.pb_custom_fields WITH (UPDLOCK, HOLDLOCK)
    WHERE AccountId = @AccountId AND RelationshipTypeCode = @Code AND RelationshipTypeCode IS NOT NULL;
    IF @CustomFieldId IS NULL
    BEGIN
        SET @CustomFieldId = NEWID();
        INSERT dbo.pb_custom_fields
            (CustomFieldId, AccountId, RelationshipTypeCode, FieldName, ImportedAtUtc, CreatedAtUtc)
        VALUES
            (@CustomFieldId, @AccountId, @Code, @Code, SYSUTCDATETIME(), SYSUTCDATETIME());
    END;
END;
GO


