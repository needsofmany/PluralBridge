-- Step 1 start
-- Tested peer to the account-scoped relationship label reader.
-- Existing graph and label procedures are unchanged.
CREATE OR ALTER PROCEDURE dbo.pb_show_tree_relationship_rows_for_account
    @AccountId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @AccountId IS NULL
        THROW 50001, '@AccountId is required.', 1;

    ;WITH VisibleStatements AS
    (
        SELECT r.AnchorRelationshipId, r.RelationshipTypeCode,
               r.EndpointObjectType, r.EndpointObjectId,
               r.OtherObjectType, r.OtherObjectId, r.IsIncoming,
               cf.CustomFieldId, cf.FieldName
        FROM dbo.pb_relationship_directions AS r
        INNER JOIN dbo.pb_custom_fields AS cf
            ON cf.CustomFieldId = r.CustomFieldId
           AND cf.AccountId = r.AccountId
           AND cf.RelationshipTypeCode = r.RelationshipTypeCode
        WHERE r.AccountId = @AccountId
    ),
    NamedStatements AS
    (
        SELECT v.*,
            CASE WHEN v.OtherObjectId IS NULL THEN NULL
                 ELSE COALESCE(s.SystemName, g.GroupName, p.PlaceName,
                     m.DisplayName, N'(missing endpoint)')
            END AS OtherObjectName
        FROM VisibleStatements AS v
        LEFT JOIN dbo.pb_systems AS s ON v.OtherObjectType = N'system' AND s.SystemId = v.OtherObjectId
        LEFT JOIN dbo.pb_groups AS g ON v.OtherObjectType = N'group' AND g.GroupId = v.OtherObjectId
        LEFT JOIN dbo.pb_places AS p ON v.OtherObjectType = N'place' AND p.PlaceId = v.OtherObjectId
        LEFT JOIN dbo.pb_members AS m ON v.OtherObjectType = N'member' AND m.MemberId = v.OtherObjectId
    ),
    RankedRows AS
    (
        SELECT EndpointObjectType AS ObjectType, EndpointObjectId AS ObjectId,
               OtherObjectType, OtherObjectId, IsIncoming, RelationshipTypeCode,
               CustomFieldId, AnchorRelationshipId, FieldName, OtherObjectName,
               CONVERT(NVARCHAR(MAX), FieldName)
               + CASE WHEN OtherObjectId IS NULL THEN N''
                      ELSE CASE WHEN IsIncoming = 1 THEN N'<-' ELSE N'->' END
                           + OtherObjectName END AS LabelText,
               ROW_NUMBER() OVER
               (
                   PARTITION BY EndpointObjectType, EndpointObjectId
                   ORDER BY OtherObjectType COLLATE Latin1_General_100_BIN2, OtherObjectId,
                            IsIncoming, RelationshipTypeCode COLLATE Latin1_General_100_BIN2,
                            CustomFieldId, AnchorRelationshipId
               ) AS RelationshipRowRank
        FROM NamedStatements
    )
    SELECT rr.ObjectType, rr.ObjectId, rr.OtherObjectType, rr.OtherObjectId,
           rr.IsIncoming, rr.RelationshipTypeCode, rr.CustomFieldId,
           rr.AnchorRelationshipId, rr.FieldName, rr.OtherObjectName,
           rr.LabelText, rr.RelationshipRowRank
    FROM RankedRows AS rr
    ORDER BY rr.ObjectType COLLATE Latin1_General_100_BIN2, rr.ObjectId, rr.RelationshipRowRank;
END;
GO
-- Step 1 end
