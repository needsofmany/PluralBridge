-- Current canonical SQL module: dbo.pb_save_member_custom_field.
-- Source: verified Step 37i SSMS export.
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.pb_save_member_custom_field
    @AccountId uniqueidentifier,
    @MemberId uniqueidentifier,
    @Operation nvarchar(16),
    @CustomFieldId uniqueidentifier=NULL,
    @FieldName nvarchar(max)=NULL,
    @Description nvarchar(max)=NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @Result int=0,@OwnTransaction bit=0,@MemberFound bit=0,@Archived bit=0;
    DECLARE @Now datetime2(3),@NextRank bigint;
    DECLARE @EmptyId uniqueidentifier='00000000-0000-0000-0000-000000000000';
    DECLARE @Saved table
    (
        CustomFieldId uniqueidentifier,FieldName nvarchar(510),Description nvarchar(max),
        [Rank] int,CreatedAtUtc datetime2(3),UpdatedAtUtc datetime2(3),IsDeleted bit
    );

    -- Expected validation failures return a status and zero rows.
    -- The caller can map these to HTTP responses without dooming its transaction.
    IF @AccountId IS NULL OR @AccountId=@EmptyId OR @MemberId IS NULL OR @MemberId=@EmptyId
        SET @Result=1;
    ELSE IF @Operation IS NULL OR @Operation COLLATE Latin1_General_100_BIN2 NOT IN(N'add',N'update',N'delete')
        SET @Result=1;
    ELSE IF (@Operation=N'add' AND @CustomFieldId IS NOT NULL)
         OR (@Operation IN(N'update',N'delete') AND (@CustomFieldId IS NULL OR @CustomFieldId=@EmptyId))
        SET @Result=1;
    ELSE IF @Operation IN(N'add',N'update')
    BEGIN
        -- The name fits the existing nvarchar(510) column. Validate before
        -- converting to avoid silently truncating an oversized input.
        SET @FieldName=LTRIM(RTRIM(@FieldName));
        IF @FieldName IS NULL OR DATALENGTH(@FieldName)=0 OR DATALENGTH(@FieldName)>1020
           OR CHARINDEX(NCHAR(9),@FieldName COLLATE Latin1_General_100_BIN2)>0
           OR CHARINDEX(NCHAR(10),@FieldName COLLATE Latin1_General_100_BIN2)>0 OR CHARINDEX(NCHAR(13),@FieldName COLLATE Latin1_General_100_BIN2)>0
           OR CHARINDEX(NCHAR(133),@FieldName COLLATE Latin1_General_100_BIN2)>0 OR CHARINDEX(NCHAR(8232),@FieldName COLLATE Latin1_General_100_BIN2)>0 OR CHARINDEX(NCHAR(8233),@FieldName COLLATE Latin1_General_100_BIN2)>0
           OR CHARINDEX(NCHAR(10),@Description COLLATE Latin1_General_100_BIN2)>0 OR CHARINDEX(NCHAR(13),@Description COLLATE Latin1_General_100_BIN2)>0
           OR CHARINDEX(NCHAR(133),@Description COLLATE Latin1_General_100_BIN2)>0 OR CHARINDEX(NCHAR(8232),@Description COLLATE Latin1_General_100_BIN2)>0 OR CHARINDEX(NCHAR(8233),@Description COLLATE Latin1_General_100_BIN2)>0
            SET @Result=1;
    END;

    IF @Result=0
    BEGIN
    BEGIN TRY
        IF @@TRANCOUNT=0
        BEGIN
            BEGIN TRANSACTION;
            SET @OwnTransaction=1;
        END;

        -- This is the account/member storage-scope gate. The authenticated API
        -- must also enforce the existing selected-anchor branch authorization
        -- in the same caller transaction before invoking this procedure.
        SELECT @MemberFound=1,@Archived=ISNULL(m.IsArchived,0)
        FROM dbo.pb_members AS m WITH(UPDLOCK,HOLDLOCK)
        WHERE m.MemberId=@MemberId;
        IF @MemberFound=0
           OR NOT EXISTS (SELECT 1 FROM dbo.pb_accounts AS a WITH(HOLDLOCK) WHERE a.AccountId=@AccountId)
           OR NOT EXISTS
           (
               SELECT 1 FROM dbo.pb_account_object_placements AS p WITH(UPDLOCK,HOLDLOCK)
               WHERE p.AccountId=@AccountId AND p.ChildObjectType=N'member'
                 AND TRY_CONVERT(uniqueidentifier,p.ChildObjectId)=@MemberId
                 AND p.ParentObjectType IN(N'system',N'group',N'place')
                 AND TRY_CONVERT(uniqueidentifier,p.ParentObjectId) IS NOT NULL
           )
            SET @Result=2;
        ELSE IF @Archived=1
            SET @Result=3;
        ELSE IF @Operation IN(N'update',N'delete')
            AND NOT EXISTS
            (
                SELECT 1 FROM dbo.pb_custom_fields AS f WITH(UPDLOCK,HOLDLOCK)
                WHERE f.CustomFieldId=@CustomFieldId AND f.AccountId=@AccountId
                  AND f.CustomFieldTypeCode=5 AND f.ObjectType COLLATE Latin1_General_100_BIN2=N'member'
                  AND f.ObjectId=@MemberId
                  AND NOT EXISTS (SELECT 1 FROM dbo.pb_anchor_relationships AS r WITH(HOLDLOCK)
                                  WHERE r.CustomFieldId=f.CustomFieldId)
            )
            SET @Result=4;

        IF @Result=0 AND @Operation=N'add'
        BEGIN
            SELECT @NextRank=COALESCE(MAX(CONVERT(bigint,f.[Rank])),0)+1
            FROM dbo.pb_custom_fields AS f WITH(UPDLOCK,HOLDLOCK)
            WHERE f.AccountId=@AccountId AND f.CustomFieldTypeCode=5
              AND f.ObjectType COLLATE Latin1_General_100_BIN2=N'member' AND f.ObjectId=@MemberId
              AND f.[Rank] IS NOT NULL;
            IF @NextRank>2147483647
                SET @Result=5;
            ELSE
            BEGIN
                SET @Now=SYSUTCDATETIME();
                INSERT dbo.pb_custom_fields
                (
                    FieldName,Description,CreatedAtUtc,UpdatedAtUtc,AccountId,
                    CustomFieldTypeCode,[Rank],ObjectId,ObjectType
                )
                OUTPUT inserted.CustomFieldId,inserted.FieldName,inserted.Description,inserted.[Rank],
                       inserted.CreatedAtUtc,inserted.UpdatedAtUtc,CONVERT(bit,0) INTO @Saved
                VALUES(CONVERT(nvarchar(510),@FieldName),@Description,
                       @Now,NULL,@AccountId,5,CONVERT(int,@NextRank),@MemberId,N'member');
            END;
        END
        ELSE IF @Result=0 AND @Operation=N'update'
        BEGIN
            SET @Now=SYSUTCDATETIME();
            UPDATE dbo.pb_custom_fields
            SET FieldName=CONVERT(nvarchar(510),@FieldName),Description=@Description,UpdatedAtUtc=@Now
            OUTPUT inserted.CustomFieldId,inserted.FieldName,inserted.Description,inserted.[Rank],
                   inserted.CreatedAtUtc,inserted.UpdatedAtUtc,CONVERT(bit,0) INTO @Saved
            WHERE CustomFieldId=@CustomFieldId AND AccountId=@AccountId AND CustomFieldTypeCode=5
              AND ObjectType COLLATE Latin1_General_100_BIN2=N'member' AND ObjectId=@MemberId;
        END
        ELSE IF @Result=0 AND @Operation=N'delete'
        BEGIN
            DELETE dbo.pb_custom_fields
            OUTPUT deleted.CustomFieldId,deleted.FieldName,deleted.Description,deleted.[Rank],
                   deleted.CreatedAtUtc,deleted.UpdatedAtUtc,CONVERT(bit,1) INTO @Saved
            WHERE CustomFieldId=@CustomFieldId AND AccountId=@AccountId AND CustomFieldTypeCode=5
              AND ObjectType COLLATE Latin1_General_100_BIN2=N'member' AND ObjectId=@MemberId;
        END;

        IF @Result=0 AND (SELECT COUNT(*) FROM @Saved)<>1
            THROW 51251,'Exactly one member custom field must be affected by a successful save.',1;

        IF @OwnTransaction=1 COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @OwnTransaction=1 AND XACT_STATE()<>0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
    END;

    SELECT CustomFieldId,FieldName,Description,[Rank],CreatedAtUtc,UpdatedAtUtc,IsDeleted FROM @Saved;
    RETURN @Result;
END;
GO
