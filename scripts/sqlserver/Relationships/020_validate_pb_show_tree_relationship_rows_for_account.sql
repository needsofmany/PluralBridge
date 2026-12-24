-- Step 1 start
-- Reconstruct the existing aggregated labels from the peer's directional rows.
-- Set @AccountId to the account to validate. No persisted data is modified.
SET NOCOUNT ON;

DECLARE @AccountId UNIQUEIDENTIFIER = NULL;
IF @AccountId IS NULL
    THROW 50003, 'Set @AccountId before running this validation.', 1;

DROP TABLE IF EXISTS #RelationshipRows;
CREATE TABLE #RelationshipRows
(
    ObjectType NVARCHAR(32) COLLATE Latin1_General_100_BIN2,
    ObjectId UNIQUEIDENTIFIER,
    OtherObjectType NVARCHAR(32),
    OtherObjectId UNIQUEIDENTIFIER,
    IsIncoming BIT,
    RelationshipTypeCode NVARCHAR(128),
    CustomFieldId NVARCHAR(128),
    AnchorRelationshipId UNIQUEIDENTIFIER,
    FieldName NVARCHAR(MAX),
    OtherObjectName NVARCHAR(MAX),
    LabelText NVARCHAR(MAX),
    RelationshipRowRank BIGINT
);

INSERT INTO #RelationshipRows
EXEC dbo.pb_show_tree_relationship_rows_for_account @AccountId = @AccountId;

SELECT ObjectType, ObjectId, OtherObjectName, RelationshipTypeCode,
       IsIncoming, LabelText, RelationshipRowRank
FROM #RelationshipRows
ORDER BY ObjectType, ObjectId, RelationshipRowRank;

DECLARE @Differences INT;
;WITH Reconstructed AS
(
    SELECT ObjectType, ObjectId,
           STRING_AGG(LabelText, N'; ') WITHIN GROUP (ORDER BY RelationshipRowRank) AS EdgeLabel
    FROM #RelationshipRows
    GROUP BY ObjectType, ObjectId
), Original AS
(
    SELECT ObjectType, ObjectId, EdgeLabel
    FROM dbo.pb_relationship_labels_for_account(@AccountId)
)
SELECT @Differences = COUNT(*)
FROM Original AS o
FULL OUTER JOIN Reconstructed AS r
    ON o.ObjectType COLLATE Latin1_General_100_BIN2 = r.ObjectType COLLATE Latin1_General_100_BIN2
    AND o.ObjectId = r.ObjectId
WHERE o.ObjectId IS NULL OR r.ObjectId IS NULL
   OR ISNULL(o.EdgeLabel, N'') COLLATE Latin1_General_100_BIN2
      <> ISNULL(r.EdgeLabel, N'') COLLATE Latin1_General_100_BIN2;

SELECT CASE WHEN @Differences = 0 THEN 'PASS' ELSE 'FAIL' END AS TestResult,
       @Differences AS LabelDifferences,
       (SELECT COUNT(*) FROM #RelationshipRows) AS RelationshipRowCount;
DROP TABLE #RelationshipRows;
-- Step 1 end
