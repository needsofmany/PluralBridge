-- Current canonical SQL module: dbo.pb_relationship_definition_map.
-- Source: verified Step 37i SSMS export.
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER VIEW dbo.pb_relationship_definition_map
AS
    SELECT
        globalField.CustomFieldId AS SourceCustomFieldId,
        globalField.AccountId AS SourceAccountId,
        CONVERT(nvarchar(16), canonical.Code) COLLATE Latin1_General_100_BIN2 AS RelationshipTypeCode,
        globalField.CustomFieldId AS GlobalCustomFieldId,
        globalField.CustomFieldTypeCode,
        globalField.FieldName AS GlobalFieldName,
        globalField.[Rank]
    FROM
    (
        VALUES
            (1, N'evolving',   N'Evolving'),
            (1, N'unknown',    N'Unknown'),
            (1, N'archived',   N'Archived'),
            (2, N'friend',     N'Friend'),
            (2, N'sibling',    N'Sibling'),
            (2, N'associated', N'Associated'),
            (2, N'related',    N'Related')
    ) AS canonical(TypeCode, Code, GlobalName)
    INNER JOIN dbo.pb_custom_fields AS globalField
        ON globalField.CustomFieldTypeCode = canonical.TypeCode
       AND globalField.AccountId IS NULL
       AND globalField.ObjectId IS NULL
       AND globalField.ObjectType IS NULL
       AND globalField.FieldName COLLATE Latin1_General_100_BIN2 =
           canonical.GlobalName COLLATE Latin1_General_100_BIN2;
GO
