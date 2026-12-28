-- Current canonical SQL module: dbo.pb_relationship_labels_for_account.
-- Source: verified Step 37i SSMS export.
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER FUNCTION dbo.pb_relationship_labels_for_account
(
    @AccountId uniqueidentifier
)
RETURNS TABLE
AS
RETURN
(
    WITH VisibleStatements AS
    (
        SELECT r.AnchorRelationshipId, r.RelationshipTypeCode,
               r.EndpointObjectType, r.EndpointObjectId, r.OtherObjectType, r.OtherObjectId,
               r.IsIncoming, r.CustomFieldId,
               LOWER(d.GlobalFieldName) AS FieldName
        FROM dbo.pb_relationship_directions AS r
        INNER JOIN dbo.pb_relationship_definition_map AS d
          ON d.SourceCustomFieldId = r.CustomFieldId
         AND (d.SourceAccountId = r.AccountId OR d.SourceAccountId IS NULL)
         AND d.RelationshipTypeCode = r.RelationshipTypeCode COLLATE Latin1_General_100_BIN2
         AND d.CustomFieldTypeCode = CASE WHEN r.TargetObjectId IS NULL THEN 1 ELSE 2 END
        -- The authenticated owning/viewing account is still the only audience.
        -- A global definition does not grant access to a relationship statement.
        WHERE r.AccountId = @AccountId
    ),
    LabelRows AS
    (
        SELECT v.EndpointObjectType, v.EndpointObjectId, v.OtherObjectType, v.OtherObjectId,
               v.IsIncoming, v.RelationshipTypeCode, v.CustomFieldId, v.AnchorRelationshipId,
               CONVERT(nvarchar(max), v.FieldName)
               + CASE
                   WHEN v.OtherObjectId IS NULL THEN N''
                   ELSE CASE WHEN v.IsIncoming = 1 THEN N'<-' ELSE N'->' END
                        + COALESCE(s.SystemName, g.GroupName, p.PlaceName, m.DisplayName, N'(missing endpoint)')
                 END AS LabelText
        FROM VisibleStatements AS v
        LEFT JOIN dbo.pb_systems AS s ON v.OtherObjectType = N'system' AND s.SystemId = v.OtherObjectId
        LEFT JOIN dbo.pb_groups AS g ON v.OtherObjectType = N'group' AND g.GroupId = v.OtherObjectId
        LEFT JOIN dbo.pb_places AS p ON v.OtherObjectType = N'place' AND p.PlaceId = v.OtherObjectId
        LEFT JOIN dbo.pb_members AS m ON v.OtherObjectType = N'member' AND m.MemberId = v.OtherObjectId
    )
    SELECT EndpointObjectType AS ObjectType, EndpointObjectId AS ObjectId,
           STRING_AGG(LabelText, N'; ') WITHIN GROUP
           (
               ORDER BY OtherObjectType COLLATE Latin1_General_100_BIN2, OtherObjectId,
                        IsIncoming, RelationshipTypeCode COLLATE Latin1_General_100_BIN2,
                        CustomFieldId, AnchorRelationshipId
           ) AS EdgeLabel
    FROM LabelRows
    GROUP BY EndpointObjectType, EndpointObjectId
);
GO
