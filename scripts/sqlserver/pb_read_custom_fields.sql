-- Current canonical SQL module: dbo.pb_read_custom_fields.
-- Source: verified Step 37i SSMS export.
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.pb_read_custom_fields
    @AccountId UNIQUEIDENTIFIER,
    @CustomFieldTypeCode TINYINT,
    @ObjectId UNIQUEIDENTIFIER = NULL,
    @ObjectType NVARCHAR(64) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @AccountId IS NULL OR NOT EXISTS
    (
        SELECT 1
        FROM dbo.pb_accounts
        WHERE AccountId = @AccountId
    )
        THROW 50001, 'Invalid AccountId.', 1;

    IF NOT EXISTS
    (
        SELECT 1
        FROM dbo.pb_field_type_codes
        WHERE FieldTypeCode = @CustomFieldTypeCode
    )
        THROW 50002, 'Invalid CustomFieldTypeCode.', 1;

    IF (@ObjectId IS NULL AND @ObjectType IS NOT NULL)
       OR
       (@ObjectId IS NOT NULL AND @ObjectType IS NULL)
        THROW 50003, 'ObjectId and ObjectType must be supplied together.', 1;

    SELECT
        f.CustomFieldId,
        f.CustomFieldTypeCode,
        f.FieldName,
        f.Description,
        f.[Rank],
        f.AccountId,
        f.ObjectId,
        f.ObjectType
    FROM dbo.pb_custom_fields AS f
    WHERE f.CustomFieldTypeCode = @CustomFieldTypeCode
      AND
      (
          -- Global definitions
          (
              f.AccountId IS NULL
              AND f.ObjectId IS NULL
              AND f.ObjectType IS NULL
          )

          OR

          -- Applicable object-specific definitions
          (
              f.AccountId = @AccountId
              AND f.ObjectId = @ObjectId
              AND f.ObjectType = @ObjectType
          )
      )
    ORDER BY
        CASE WHEN f.[Rank] IS NULL THEN 1 ELSE 0 END,
        f.[Rank],
        f.FieldName,
        f.CustomFieldId;
END;
GO
