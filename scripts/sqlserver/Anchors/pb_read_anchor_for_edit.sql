-- Copyright (c) 2026 Needs of the Many
-- SPDX-License-Identifier: GPL-3.0-or-later
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.pb_read_anchor_for_edit
    @AccountId uniqueidentifier,
    @AnchorType nvarchar(32),
    @AnchorId uniqueidentifier,
    @ParentType nvarchar(32),
    @ParentId uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    -- Internal read: API resolves the authenticated account and authorizes
    -- the complete canonical occurrence branch before calling this procedure.
    -- Use the same connection and transaction as the authorization.
    IF @@TRANCOUNT=0 OR XACT_STATE()<>1
        THROW 51030, 'Anchor edit read requires a caller-owned transaction.', 1;

    IF @AccountId IS NULL OR @AnchorId IS NULL OR @ParentId IS NULL
       OR @AnchorType IS NULL OR @ParentType IS NULL
       OR @AnchorType COLLATE Latin1_General_100_BIN2 NOT IN (N'system',N'group',N'place')
       OR @ParentType COLLATE Latin1_General_100_BIN2 NOT IN (N'account',N'system',N'group',N'place')
       OR (@ParentType=N'account' AND @ParentId<>@AccountId)
        THROW 50000, 'Invalid anchor edit occurrence.', 1;

    -- One exact placement and one account-specific policy. No inferred
    -- SystemId ownership, parent changes, relationship or member reads.
    ;WITH AnchorProfile AS
    (
        SELECT SystemId AS AnchorId, SystemName AS DisplayName, Description, Color COLLATE DATABASE_DEFAULT AS Color
        FROM dbo.pb_systems WHERE @AnchorType=N'system' AND SystemId=@AnchorId
        UNION ALL
        SELECT GroupId, GroupName, GroupDesc, Color COLLATE DATABASE_DEFAULT
        FROM dbo.pb_groups WHERE @AnchorType=N'group' AND GroupId=@AnchorId
        UNION ALL
        SELECT PlaceId, PlaceName, Description, Color COLLATE DATABASE_DEFAULT
        FROM dbo.pb_places WHERE @AnchorType=N'place' AND PlaceId=@AnchorId
    )
    SELECT @AnchorType AS AnchorType,a.AnchorId,a.DisplayName,a.Description,
           @ParentType AS ParentType,@ParentId AS ParentId,
           CONVERT(bit,CASE WHEN p.AnchorVisibilityPermissionId IS NULL THEN 0 ELSE 1 END) AS HasStoredPolicy,
           p.VisibilityMode,p.VisibilityTypeId,p.PermissionMode,p.PermissionCode,a.Color
    FROM AnchorProfile a
    LEFT JOIN dbo.pb_anchor_visibility_permissions p ON p.AccountId=@AccountId AND
       ((@AnchorType=N'system' AND p.SystemId=a.AnchorId)
        OR (@AnchorType=N'group' AND p.GroupId=a.AnchorId)
        OR (@AnchorType=N'place' AND p.PlaceId=a.AnchorId))
    WHERE EXISTS
    (
        SELECT 1 FROM dbo.pb_accounts ac
        JOIN dbo.pb_account_statuses st ON st.AccountStatusId=ac.AccountStatusId
        WHERE ac.AccountId=@AccountId AND st.IsActive=1
    )
    AND EXISTS
    (
        SELECT 1 FROM dbo.pb_account_object_placements e
        WHERE e.AccountId=@AccountId
          AND e.ChildObjectType COLLATE Latin1_General_100_BIN2=@AnchorType COLLATE Latin1_General_100_BIN2
          AND TRY_CONVERT(uniqueidentifier,e.ChildObjectId)=a.AnchorId
          AND e.ParentObjectType COLLATE Latin1_General_100_BIN2=@ParentType COLLATE Latin1_General_100_BIN2
          AND TRY_CONVERT(uniqueidentifier,e.ParentObjectId)=@ParentId
    );
END;
GO
