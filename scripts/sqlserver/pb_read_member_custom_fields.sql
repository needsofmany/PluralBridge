-- Current canonical SQL module: dbo.pb_read_member_custom_fields.
-- Source: verified Step 37i SSMS export.
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.pb_read_member_custom_fields
    @AccountId uniqueidentifier,
    @MemberId uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;
    SELECT f.CustomFieldId,f.FieldName,f.Description,f.[Rank],f.CreatedAtUtc,f.UpdatedAtUtc
    FROM dbo.pb_custom_fields AS f
    WHERE f.AccountId=@AccountId AND f.CustomFieldTypeCode=5
      AND f.ObjectType COLLATE Latin1_General_100_BIN2=N'member'
      AND f.ObjectId=@MemberId
      AND EXISTS (SELECT 1 FROM dbo.pb_members AS m WHERE m.MemberId=@MemberId)
      AND EXISTS (SELECT 1 FROM dbo.pb_accounts AS a WHERE a.AccountId=@AccountId)
      AND EXISTS
      (
          SELECT 1 FROM dbo.pb_account_object_placements AS p
          WHERE p.AccountId=@AccountId AND p.ChildObjectType=N'member'
            AND TRY_CONVERT(uniqueidentifier,p.ChildObjectId)=@MemberId
            AND p.ParentObjectType IN(N'system',N'group',N'place')
            AND TRY_CONVERT(uniqueidentifier,p.ParentObjectId) IS NOT NULL
      )
    ORDER BY CASE WHEN f.[Rank] IS NULL THEN 1 ELSE 0 END,
             f.[Rank],f.FieldName COLLATE Latin1_General_100_BIN2,f.CustomFieldId;
END;
GO
