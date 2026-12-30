USE [PluralBridgeAlpha];

SELECT
    a.Email AS AccountEmail,
    m.DisplayName AS MemberName,
    f.FieldName,
    f.Description AS FieldValue,
    f.[Rank],
    f.MemberId
FROM
(
    SELECT *, ObjectId AS MemberId
    FROM dbo.pb_custom_fields
    WHERE CustomFieldTypeCode = 5
) AS f
LEFT JOIN dbo.pb_accounts AS a
    ON a.AccountId = f.AccountId
LEFT JOIN dbo.pb_members AS m
    ON m.MemberId = f.MemberId
ORDER BY
    a.Email,
    m.DisplayName,
    f.[Rank],
    f.FieldName;