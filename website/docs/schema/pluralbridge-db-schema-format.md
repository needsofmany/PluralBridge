# PluralBridge SQL Server Data Store

## Scope

Alpha schema snapshot: **December 31, 2026** (`PluralBridgeAlpha`).

This catalog documents the physical SQL Server implementation from the supplied schema script. The table groups are editorial classifications. Object references without a declared foreign key are represented by their actual columns.

- 36 physical tables; 318 columns; 43 declared foreign keys.
- 2 views; 1 function; 2 table types; 41 stored procedures.
- 51 check constraints; 35 separately created indexes, in addition to primary and unique constraints.

[Download SQL schema snapshot](script.sql)

[View data store relationship diagram](diagram-viewer.html?v=4)

[Download supplied diagram](PluralBridgeAlpha.webp)

This snapshot describes SQL Server storage. The public API contract and relationship engine are documented separately. Actual SQL constraint predicates, index options and stored procedure implementations are available in the downloadable source script.

## Accounts, authentication and security

### pb_accounts

Account identity and verification state.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AccountId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `Email` | `nvarchar(320)` | No | — |
| `DisplayName` | `nvarchar(255)` | Yes | — |
| `AccountStatusId` | `int` | No | FK |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |
| `Username` | `nvarchar(100)` | Yes | — |
| `NormalizedUsername` | `nvarchar(100)` | Yes | — |
| `NormalizedEmail` | `nvarchar(320)` | Yes | — |
| `IsEmailVerified` | `bit` | No | Default: `((0))` |
| `LastLoginAtUtc` | `datetime2(3)` | Yes | — |

**Keys and constraints**

- `PK_pb_accounts` — PRIMARY KEY: `AccountId`.
- `UQ_pb_accounts_Email` — UNIQUE: `Email`.
- `FK_pb_accounts_pb_account_statuses` — `AccountStatusId` → `pb_account_statuses` (`AccountStatusId`).
- `CK_pb_accounts_Email_NotBlank` — check constraint.

**Additional indexes**

- `IX_pb_accounts_AccountStatusId`.
- `UX_pb_accounts_NormalizedEmail` — unique.
- `UX_pb_accounts_NormalizedUsername` — unique.

### pb_account_statuses

Account status lookup.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AccountStatusId` | `int` | No | PK |
| `StatusName` | `nvarchar(64)` | No | — |
| `StatusDesc` | `nvarchar(500)` | No | — |
| `DisplayOrder` | `int` | No | — |
| `IsActive` | `bit` | No | Default: `((1))` |

**Keys and constraints**

- `PK_pb_account_statuses` — PRIMARY KEY: `AccountStatusId`.
- `UQ_pb_account_statuses_StatusName` — UNIQUE: `StatusName`.
- `CK_pb_account_statuses_DisplayOrder_Positive` — check constraint.

### pb_account_credentials

Account credential hashes and algorithm metadata.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AccountCredentialId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `AccountId` | `uniqueidentifier` | No | FK |
| `PasswordHash` | `varbinary(256)` | No | — |
| `PasswordHashAlgorithm` | `nvarchar(50)` | No | — |
| `PasswordHashVersion` | `int` | No | Default: `((1))` |
| `PasswordChangedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |

**Keys and constraints**

- `PK_pb_account_credentials` — PRIMARY KEY: `AccountCredentialId`.
- `FK_pb_account_credentials_pb_accounts` — `AccountId` → `pb_accounts` (`AccountId`).

**Additional indexes**

- `UX_pb_account_credentials_AccountId` — unique.

### pb_account_codes

Verification code lifecycle.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AccountCodeId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `AccountId` | `uniqueidentifier` | Yes | FK |
| `CodePurpose` | `nvarchar(50)` | No | — |
| `DestinationType` | `nvarchar(50)` | No | — |
| `DestinationNormalized` | `nvarchar(320)` | No | — |
| `CodeHash` | `varbinary(256)` | No | — |
| `CodeHashAlgorithm` | `nvarchar(50)` | No | — |
| `CodeHashVersion` | `int` | No | Default: `((1))` |
| `ExpiresAtUtc` | `datetime2(3)` | No | — |
| `ConsumedAtUtc` | `datetime2(3)` | Yes | — |
| `AttemptCount` | `int` | No | Default: `((0))` |
| `MaxAttempts` | `int` | No | Default: `((5))` |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `IssuedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `LastAttemptAtUtc` | `datetime2(3)` | Yes | — |
| `CorrelationId` | `nvarchar(100)` | No | — |

**Keys and constraints**

- `PK_pb_account_codes` — PRIMARY KEY: `AccountCodeId`.
- `FK_pb_account_codes_pb_accounts` — `AccountId` → `pb_accounts` (`AccountId`).
- `CK_pb_account_codes_AttemptCount` — check constraint.
- `CK_pb_account_codes_AttemptCountMaxAttempts` — check constraint.
- `CK_pb_account_codes_CodePurpose` — check constraint.
- `CK_pb_account_codes_DestinationType` — check constraint.
- `CK_pb_account_codes_MaxAttempts` — check constraint.

**Additional indexes**

- `IX_pb_account_codes_AccountId_CodePurpose`.
- `IX_pb_account_codes_CorrelationId`.
- `IX_pb_account_codes_DestinationNormalized_CodePurpose`.

### pb_account_code_delivery_outbox

Code delivery outbox.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `OutboxId` | `uniqueidentifier` | No | PK |
| `CreatedAtUtc` | `datetime2(7)` | No | Default: `(sysutcdatetime())` |
| `AccountId` | `uniqueidentifier` | No | — |
| `CodePurpose` | `nvarchar(100)` | No | — |
| `DestinationType` | `nvarchar(50)` | No | — |
| `DestinationNormalized` | `nvarchar(320)` | No | — |
| `PlaintextCode` | `nvarchar(50)` | No | — |
| `CorrelationId` | `nvarchar(100)` | No | — |
| `ConsumedForTestAtUtc` | `datetime2(7)` | Yes | — |

**Keys and constraints**

- `PK_pb_account_code_delivery_outbox` — PRIMARY KEY: `OutboxId`.

**Additional indexes**

- `IX_pb_account_code_delivery_outbox_AccountId`.
- `IX_pb_account_code_delivery_outbox_Destination`.

### pb_account_sessions

Account sessions and activity.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `SessionId` | `uniqueidentifier` | No | PK |
| `AccountId` | `uniqueidentifier` | No | FK |
| `Device` | `nvarchar(128)` | Yes | — |
| `Browser` | `nvarchar(128)` | Yes | — |
| `IpAddress` | `varchar(45)` | Yes | — |
| `CountryCode` | `char(2)` | Yes | — |
| `CreatedAtUtc` | `datetime2(7)` | No | — |
| `LastActivityAtUtc` | `datetime2(7)` | No | — |
| `ExpiresAtUtc` | `datetime2(7)` | No | — |
| `EndedAtUtc` | `datetime2(7)` | Yes | — |

**Keys and constraints**

- `PK_pb_account_sessions` — PRIMARY KEY: `SessionId`.
- `FK_pb_account_sessions_AccountId` — `AccountId` → `pb_accounts` (`AccountId`).

### pb_account_audit_events

Account and object audit events.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AccountAuditEventId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `CreatedAtUtc` | `datetime2(7)` | No | Default: `(sysutcdatetime())` |
| `EventName` | `nvarchar(100)` | No | — |
| `Outcome` | `nvarchar(30)` | No | — |
| `ReasonCode` | `nvarchar(80)` | No | — |
| `ActorAccountId` | `uniqueidentifier` | Yes | FK |
| `TargetAccountId` | `uniqueidentifier` | Yes | FK |
| `CorrelationId` | `nvarchar(100)` | No | — |
| `Source` | `nvarchar(30)` | No | — |
| `SafeSubject` | `nvarchar(100)` | Yes | — |
| `SafeDetailJson` | `nvarchar(max)` | Yes | — |
| `SchemaVersion` | `int` | No | Default: `((1))` |
| `SessionId` | `uniqueidentifier` | Yes | — |
| `ObjectType` | `nvarchar(64)` | Yes | — |
| `ObjectId` | `nvarchar(128)` | Yes | — |
| `AnchorObjectType` | `nvarchar(64)` | Yes | — |
| `AnchorObjectId` | `nvarchar(128)` | Yes | — |

**Keys and constraints**

- `PK_pb_account_audit_events` — PRIMARY KEY: `AccountAuditEventId`.
- `FK_pb_account_audit_events_ActorAccount` — `ActorAccountId` → `pb_accounts` (`AccountId`).
- `FK_pb_account_audit_events_TargetAccount` — `TargetAccountId` → `pb_accounts` (`AccountId`).
- `CK_pb_account_audit_events_EventName` — check constraint.
- `CK_pb_account_audit_events_Outcome` — check constraint.
- `CK_pb_account_audit_events_ReasonCode` — check constraint.
- `CK_pb_account_audit_events_SafeDetailJson` — check constraint.
- `CK_pb_account_audit_events_SchemaVersion` — check constraint.
- `CK_pb_account_audit_events_Source` — check constraint.

**Additional indexes**

- `IX_pb_account_audit_events_ActorAccountId_CreatedAtUtc`.
- `IX_pb_account_audit_events_CorrelationId`.
- `IX_pb_account_audit_events_CreatedAtUtc`.
- `IX_pb_account_audit_events_EventName_CreatedAtUtc`.
- `IX_pb_account_audit_events_TargetAccountId_CreatedAtUtc`.

### pb_account_settings

Account preferences and settings.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AccountId` | `uniqueidentifier` | No | PK; FK |
| `Pronouns` | `nvarchar(510)` | Yes | — |
| `Description` | `nvarchar(max)` | Yes | — |
| `CreatedAtUtc` | `datetime2(7)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(7)` | Yes | — |
| `LanguageCode` | `nvarchar(35)` | No | Default: `(N'en')` |
| `Appearance` | `nvarchar(10)` | No | Default: `(N'system')` |
| `TimeZoneId` | `nvarchar(128)` | No | Default: `(N'UTC')` |
| `ShowArchivedMembers` | `bit` | No | Default: `((0))` |

**Keys and constraints**

- `PK_pb_account_settings` — PRIMARY KEY: `AccountId`.
- `FK_pb_account_settings_Account` — `AccountId` → `pb_accounts` (`AccountId`).

### pb_account_avatars

Account avatar assets.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AccountId` | `uniqueidentifier` | No | PK; FK |
| `ContentType` | `nvarchar(32)` | No | — |
| `Width` | `int` | No | — |
| `Height` | `int` | No | — |
| `ByteSize` | `int` | No | — |
| `ImageBytes` | `varbinary(max)` | No | — |
| `CreatedAtUtc` | `datetime2(7)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(7)` | No | Default: `(sysutcdatetime())` |

**Keys and constraints**

- `PK_pb_account_avatars` — PRIMARY KEY: `AccountId`.
- `FK_pb_account_avatars_Account` — `AccountId` → `pb_accounts` (`AccountId`).
- `CK_pb_account_avatars_ByteSize` — check constraint.
- `CK_pb_account_avatars_ContentType` — check constraint.
- `CK_pb_account_avatars_Dimensions` — check constraint.

## Plural map anchors and placement

### pb_systems

System anchors.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `SystemId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `SystemName` | `nvarchar(510)` | Yes | — |
| `Description` | `nvarchar(max)` | Yes | — |
| `Color` | `nvarchar(9)` | Yes | — |
| `AvatarUrl` | `nvarchar(2000)` | Yes | — |
| `AvatarUuid` | `nvarchar(128)` | Yes | — |
| `SourceCreatedAtMs` | `bigint` | Yes | — |
| `LastOperationTimeMs` | `bigint` | Yes | — |
| `ImportedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |
| `SystemStatus` | `nvarchar(64)` | Yes | — |
| `IsArchived` | `bit` | Yes | — |
| `ArchivedAtUtc` | `datetime2(3)` | Yes | — |
| `ArchivedReason` | `nvarchar(max)` | Yes | — |

**Keys and constraints**

- `PK_pb_systems` — PRIMARY KEY: `SystemId`.

### pb_groups

Group anchors and source hierarchy metadata.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `GroupId` | `uniqueidentifier` | No | PK |
| `SourceGroupId` | `nvarchar(128)` | Yes | — |
| `ParentGroupId` | `uniqueidentifier` | Yes | FK |
| `ParentSourceGroupId` | `nvarchar(128)` | Yes | — |
| `GroupName` | `nvarchar(200)` | No | — |
| `Color` | `nvarchar(9)` | Yes | — |
| `GroupDesc` | `nvarchar(max)` | Yes | — |
| `GroupEmoji` | `nvarchar(64)` | Yes | — |
| `SupportsDescMarkdown` | `bit` | No | Default: `((0))` |
| `SourceExists` | `bit` | No | Default: `((1))` |
| `LastOperationTimeUnixMs` | `bigint` | Yes | — |
| `LastOperationAtUtc` | `datetime2(3)` | Yes | — |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |

**Keys and constraints**

- `PK_pb_groups` — PRIMARY KEY: `GroupId`.
- `FK_pb_groups_pb_groups_ParentGroupId` — `ParentGroupId` → `pb_groups` (`GroupId`).

### pb_places

Place anchors.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `PlaceId` | `uniqueidentifier` | No | PK |
| `AccountId` | `uniqueidentifier` | No | FK |
| `PlaceName` | `nvarchar(510)` | No | — |
| `Description` | `nvarchar(max)` | Yes | — |
| `CreatedAtUtc` | `datetime2(7)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(7)` | Yes | — |
| `Color` | `nvarchar(9)` | Yes | — |

**Keys and constraints**

- `PK_pb_places` — PRIMARY KEY: `PlaceId`.
- `FK_pb_places_AccountId` — `AccountId` → `pb_accounts` (`AccountId`).
- `CK_pb_places_PlaceName_NotBlank` — check constraint.

**Additional indexes**

- `UX_pb_places_AccountId_PlaceName` — unique.

### pb_members

Member anchors and profile attributes.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `MemberId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `DisplayName` | `nvarchar(510)` | No | — |
| `Pronouns` | `nvarchar(510)` | Yes | — |
| `Description` | `nvarchar(max)` | Yes | — |
| `Color` | `nvarchar(64)` | Yes | — |
| `IsArchived` | `bit` | Yes | — |
| `ArchivedReason` | `nvarchar(max)` | Yes | — |
| `IsPrivate` | `bit` | Yes | — |
| `PreventTrusted` | `bit` | Yes | — |
| `PreventsFrontNotifications` | `bit` | Yes | — |
| `ReceiveMessageBoardNotifications` | `bit` | Yes | — |
| `SupportsDescriptionMarkdown` | `bit` | Yes | — |
| `LastOperationTimeMs` | `bigint` | Yes | — |
| `ImportedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |
| `VisibilityTypeId` | `int` | Yes | FK |

**Keys and constraints**

- `PK_pb_members` — PRIMARY KEY: `MemberId`.
- `FK_pb_members_VisibilityTypeId` — `VisibilityTypeId` → `pb_visibility_types` (`VisibilityTypeId`).

### pb_account_object_links

Account-to-object links.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AccountObjectLinkId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `AccountId` | `uniqueidentifier` | No | FK |
| `ObjectType` | `nvarchar(64)` | No | — |
| `ObjectId` | `nvarchar(128)` | No | — |
| `LinkRole` | `nvarchar(128)` | Yes | — |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |

**Keys and constraints**

- `PK_pb_account_object_links` — PRIMARY KEY: `AccountObjectLinkId`.
- `FK_pb_account_object_links_pb_accounts_AccountId` — `AccountId` → `pb_accounts` (`AccountId`).
- `CK_pb_account_object_links_ObjectType` — check constraint.

**Additional indexes**

- `IX_pb_account_object_links_AccountId`.
- `IX_pb_account_object_links_ObjectType_ObjectId`.
- `UQ_pb_account_object_links_Account_Object_Role` — unique.

### pb_account_object_placements

Account-scoped parent and child object placements.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AccountObjectPlacementId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `AccountId` | `uniqueidentifier` | No | FK |
| `ParentObjectType` | `nvarchar(64)` | No | — |
| `ParentObjectId` | `nvarchar(128)` | No | — |
| `ChildObjectType` | `nvarchar(64)` | No | — |
| `ChildObjectId` | `nvarchar(128)` | No | — |
| `PlacementRole` | `nvarchar(128)` | Yes | — |
| `PlacementRank` | `int` | Yes | — |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |

**Keys and constraints**

- `PK_pb_account_object_placements` — PRIMARY KEY: `AccountObjectPlacementId`.
- `FK_pb_account_object_placements_pb_accounts_AccountId` — `AccountId` → `pb_accounts` (`AccountId`).
- `CK_pb_account_object_placements_ChildObjectType` — check constraint.
- `CK_pb_account_object_placements_NoSelfLoop` — check constraint.
- `CK_pb_account_object_placements_ParentObjectType` — check constraint.
- `CK_pb_account_object_placements_PlacementRank` — check constraint.

**Additional indexes**

- `IX_pb_account_object_placements_Account_Child`.
- `IX_pb_account_object_placements_Account_Parent`.
- `UQ_pb_account_object_placements_Account_Parent_Child` — unique.

## Relationships, metadata and custom fields

### pb_anchor_relationships

Relationships between anchors and their associated policies.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AnchorRelationshipId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `SourceObjectType` | `nvarchar(64)` | No | — |
| `SourceObjectId` | `uniqueidentifier` | No | — |
| `TargetObjectType` | `nvarchar(64)` | Yes | — |
| `TargetObjectId` | `uniqueidentifier` | Yes | — |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |
| `CustomFieldId` | `uniqueidentifier` | No | FK |
| `AccountId` | `uniqueidentifier` | No | FK |
| `RelationshipTypeCode` | `nvarchar(16)` | No | — |
| `VisibilityMode` | `nvarchar(16)` | No | Default: `(N'inherit')` |
| `VisibilityTypeId` | `int` | Yes | FK; Default: `(NULL)` |
| `PermissionMode` | `nvarchar(16)` | No | Default: `(N'inherit')` |
| `PermissionCode` | `nvarchar(16)` | Yes | — |

**Keys and constraints**

- `PK_pb_anchor_relationships` — PRIMARY KEY: `AnchorRelationshipId`.
- `FK_pb_anchor_relationships_Account` — `AccountId` → `pb_accounts` (`AccountId`).
- `FK_pb_anchor_relationships_CustomField` — `CustomFieldId` → `pb_custom_fields` (`CustomFieldId`).
- `FK_pb_anchor_relationships_VisibilityType` — `VisibilityTypeId` → `pb_visibility_types` (`VisibilityTypeId`).
- `CK_pb_anchor_relationships_Category` — check constraint.
- `CK_pb_anchor_relationships_FriendMembersOnly` — check constraint.
- `CK_pb_anchor_relationships_MemberArchiveBit` — check constraint.
- `CK_pb_anchor_relationships_NoSelfReference` — check constraint.
- `CK_pb_anchor_relationships_Permission` — check constraint.
- `CK_pb_anchor_relationships_ScopeAndType` — check constraint.
- `CK_pb_anchor_relationships_SourceType` — check constraint.
- `CK_pb_anchor_relationships_TargetType` — check constraint.
- `CK_pb_anchor_relationships_Visibility` — check constraint.

**Additional indexes**

- `IX_pb_anchor_relationships_Source`.
- `IX_pb_anchor_relationships_Target`.
- `UX_pb_anchor_relationships_MyselfType` — unique.
- `UX_pb_anchor_relationships_OtherPair` — unique.

### pb_myself_relationship_policies

Relationship policies for an account and object.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AccountId` | `uniqueidentifier` | No | PK; FK |
| `ObjectType` | `nvarchar(64)` | No | PK |
| `ObjectId` | `uniqueidentifier` | No | PK |
| `VisibilityMode` | `nvarchar(32)` | No | — |
| `VisibilityTypeId` | `int` | Yes | FK |
| `PermissionMode` | `nvarchar(32)` | No | — |
| `PermissionCode` | `nvarchar(16)` | Yes | — |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |

**Keys and constraints**

- `PK_pb_myself_relationship_policies` — PRIMARY KEY: `AccountId`, `ObjectType`, `ObjectId`.
- `FK_pb_myself_relationship_policies_Account` — `AccountId` → `pb_accounts` (`AccountId`).
- `FK_pb_myself_relationship_policies_Visibility` — `VisibilityTypeId` → `pb_visibility_types` (`VisibilityTypeId`).
- `CK_pb_myself_relationship_policies_Object` — check constraint.
- `CK_pb_myself_relationship_policies_Permission` — check constraint.
- `CK_pb_myself_relationship_policies_Visibility` — check constraint.

### pb_custom_fields

Custom field definitions and ownership.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `CustomFieldId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `FieldName` | `nvarchar(510)` | No | — |
| `Description` | `nvarchar(max)` | Yes | — |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |
| `AccountId` | `uniqueidentifier` | Yes | FK |
| `CustomFieldTypeCode` | `tinyint` | Yes | FK |
| `Rank` | `int` | Yes | — |
| `ObjectId` | `uniqueidentifier` | Yes | — |
| `ObjectType` | `nvarchar(64)` | Yes | — |

**Keys and constraints**

- `PK_pb_custom_fields` — PRIMARY KEY: `CustomFieldId`.
- `FK_pb_custom_fields_AccountId` — `AccountId` → `pb_accounts` (`AccountId`).
- `FK_pb_custom_fields_CustomFieldTypeCode` — `CustomFieldTypeCode` → `pb_field_type_codes` (`FieldTypeCode`).
- `CK_pb_custom_fields_AccountOwnership` — check constraint.
- `CK_pb_custom_fields_ObjectScope` — check constraint.

**Additional indexes**

- `IX_pb_custom_fields_AccountId`.
- `UX_pb_custom_fields_DefinitionScope` — unique.

### pb_field_type_codes

Custom field type lookup.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `FieldTypeCode` | `tinyint` | No | PK |
| `FieldTypeName` | `nvarchar(64)` | No | — |

**Keys and constraints**

- `PK_pb_field_type_codes` — PRIMARY KEY: `FieldTypeCode`.

## Membership, roles and visibility

### pb_object_memberships

Account membership of typed objects.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `ObjectMembershipId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `AccountId` | `uniqueidentifier` | No | FK |
| `ObjectType` | `nvarchar(64)` | No | — |
| `ObjectId` | `nvarchar(128)` | No | — |
| `MembershipStatusId` | `int` | No | FK |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |

**Keys and constraints**

- `PK_pb_object_memberships` — PRIMARY KEY: `ObjectMembershipId`.
- `UQ_pb_object_memberships_Account_Object` — UNIQUE: `AccountId`, `ObjectType`, `ObjectId`.
- `FK_pb_object_memberships_pb_accounts_AccountId` — `AccountId` → `pb_accounts` (`AccountId`).
- `FK_pb_object_memberships_pb_system_membership_statuses_MembershipStatusId` — `MembershipStatusId` → `pb_system_membership_statuses` (`MembershipStatusId`).
- `CK_pb_object_memberships_ObjectId_NotBlank` — check constraint.
- `CK_pb_object_memberships_ObjectType_NotBlank` — check constraint.

**Additional indexes**

- `IX_pb_object_memberships_AccountId`.
- `IX_pb_object_memberships_Object`.

### pb_object_membership_roles

Roles assigned to object memberships.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `ObjectMembershipId` | `uniqueidentifier` | No | PK; FK |
| `RoleId` | `int` | No | PK; FK |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |

**Keys and constraints**

- `PK_pb_object_membership_roles` — PRIMARY KEY: `ObjectMembershipId`, `RoleId`.
- `FK_pb_object_membership_roles_pb_object_memberships` — `ObjectMembershipId` → `pb_object_memberships` (`ObjectMembershipId`).
- `FK_pb_object_membership_roles_pb_roles` — `RoleId` → `pb_roles` (`RoleId`).

**Additional indexes**

- `IX_pb_object_membership_roles_RoleId`.

### pb_roles

Role lookup.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `RoleId` | `int` | No | PK |
| `RoleName` | `nvarchar(64)` | No | — |
| `RoleDesc` | `nvarchar(500)` | No | — |
| `DisplayOrder` | `int` | No | — |
| `IsActive` | `bit` | No | Default: `((1))` |

**Keys and constraints**

- `PK_pb_roles` — PRIMARY KEY: `RoleId`.
- `UQ_pb_roles_RoleName` — UNIQUE: `RoleName`.
- `CK_pb_roles_DisplayOrder_Positive` — check constraint.

### pb_system_membership_statuses

Membership status lookup.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `MembershipStatusId` | `int` | No | PK |
| `StatusName` | `nvarchar(64)` | No | — |
| `StatusDesc` | `nvarchar(500)` | No | — |
| `DisplayOrder` | `int` | No | — |
| `IsActive` | `bit` | No | Default: `((1))` |

**Keys and constraints**

- `PK_pb_system_membership_statuses` — PRIMARY KEY: `MembershipStatusId`.
- `UQ_pb_system_membership_statuses_StatusName` — UNIQUE: `StatusName`.
- `CK_pb_system_membership_statuses_DisplayOrder_Positive` — check constraint.

### pb_anchor_visibility_permissions

Anchor visibility and permission rules.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `AnchorVisibilityPermissionId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `AccountId` | `uniqueidentifier` | No | FK |
| `SystemId` | `uniqueidentifier` | Yes | FK |
| `GroupId` | `uniqueidentifier` | Yes | FK |
| `PlaceId` | `uniqueidentifier` | Yes | FK |
| `VisibilityMode` | `nvarchar(16)` | No | — |
| `VisibilityTypeId` | `int` | Yes | FK |
| `PermissionMode` | `nvarchar(16)` | No | — |
| `PermissionCode` | `nvarchar(16)` | Yes | — |
| `UpdatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |

**Keys and constraints**

- `PK_pb_anchor_visibility_permissions` — PRIMARY KEY: `AnchorVisibilityPermissionId`.
- `FK_pb_anchor_visibility_permissions_pb_accounts` — `AccountId` → `pb_accounts` (`AccountId`).
- `FK_pb_anchor_visibility_permissions_pb_groups` — `GroupId` → `pb_groups` (`GroupId`).
- `FK_pb_anchor_visibility_permissions_pb_places` — `PlaceId` → `pb_places` (`PlaceId`).
- `FK_pb_anchor_visibility_permissions_pb_systems` — `SystemId` → `pb_systems` (`SystemId`).
- `FK_pb_anchor_visibility_permissions_pb_visibility_types` — `VisibilityTypeId` → `pb_visibility_types` (`VisibilityTypeId`).
- `CK_pb_anchor_visibility_permissions_Permission` — check constraint.
- `CK_pb_anchor_visibility_permissions_Target` — check constraint.
- `CK_pb_anchor_visibility_permissions_Visibility` — check constraint.

**Additional indexes**

- `UQ_pb_anchor_visibility_permissions_Account_Group` — unique.
- `UQ_pb_anchor_visibility_permissions_Account_Place` — unique.
- `UQ_pb_anchor_visibility_permissions_Account_System` — unique.

### pb_member_visibility_permissions

Member visibility and permission rules.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `MemberVisibilityPermissionId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `VisibilityMode` | `nvarchar(16)` | No | — |
| `VisibilityTypeId` | `int` | Yes | FK |
| `PermissionMode` | `nvarchar(16)` | No | — |
| `PermissionCode` | `nvarchar(16)` | Yes | — |
| `UpdatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `AccountObjectPlacementId` | `uniqueidentifier` | Yes | FK |

**Keys and constraints**

- `PK_pb_member_visibility_permissions` — PRIMARY KEY: `MemberVisibilityPermissionId`.
- `FK_pb_member_visibility_permissions_pb_visibility_types` — `VisibilityTypeId` → `pb_visibility_types` (`VisibilityTypeId`).
- `FK_pb_member_visibility_permissions_placement` — `AccountObjectPlacementId` → `pb_account_object_placements` (`AccountObjectPlacementId`).
- `CK_pb_member_visibility_permissions_Permission` — check constraint.
- `CK_pb_member_visibility_permissions_Target` — check constraint.
- `CK_pb_member_visibility_permissions_Visibility` — check constraint.

**Additional indexes**

- `UQ_pb_member_visibility_permissions_Placement` — unique.

### pb_visibility_types

Visibility type lookup.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `VisibilityTypeId` | `int` | No | PK |
| `VisibilityCode` | `nvarchar(64)` | No | — |
| `DisplayName` | `nvarchar(128)` | No | — |
| `Description` | `nvarchar(510)` | No | — |

**Keys and constraints**

- `PK_pb_visibility_types` — PRIMARY KEY: `VisibilityTypeId`.
- `UQ_pb_visibility_types_VisibilityCode` — UNIQUE: `VisibilityCode`.

### pb_privacy_buckets

Privacy bucket definitions.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `PrivacyBucketId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `SystemId` | `uniqueidentifier` | No | FK |
| `BucketName` | `nvarchar(510)` | No | — |
| `Description` | `nvarchar(max)` | Yes | — |
| `Color` | `nvarchar(64)` | Yes | — |
| `Icon` | `nvarchar(510)` | Yes | — |
| `RankText` | `nvarchar(128)` | Yes | — |
| `ImportedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |

**Keys and constraints**

- `PK_pb_privacy_buckets` — PRIMARY KEY: `PrivacyBucketId`.
- `FK_pb_privacy_buckets_pb_systems` — `SystemId` → `pb_systems` (`SystemId`).

## Fronting, notes and member assets

### pb_front_history

Fronting records and anchor context.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `FrontHistoryId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `MemberId` | `uniqueidentifier` | No | FK |
| `StartTimeMs` | `bigint` | No | — |
| `EndTimeMs` | `bigint` | Yes | — |
| `IsLive` | `bit` | Yes | — |
| `IsCustom` | `bit` | Yes | — |
| `CustomStatus` | `nvarchar(510)` | Yes | — |
| `LastOperationTimeMs` | `bigint` | Yes | — |
| `ImportedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |
| `AnchorObjectType` | `nvarchar(64)` | Yes | — |
| `AnchorObjectId` | `nvarchar(128)` | Yes | — |
| `AccountId` | `uniqueidentifier` | No | FK |

**Keys and constraints**

- `PK_pb_front_history` — PRIMARY KEY: `FrontHistoryId`.
- `FK_pb_front_history_pb_accounts` — `AccountId` → `pb_accounts` (`AccountId`).
- `FK_pb_front_history_pb_members` — `MemberId` → `pb_members` (`MemberId`).
- `CK_pb_front_history_AnchorContext` — check constraint.

**Additional indexes**

- `UQ_pb_front_history_OneOpenInterval` — unique.

### pb_notes

Note content and metadata.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `NoteId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `Title` | `nvarchar(510)` | No | — |
| `Body` | `nvarchar(max)` | Yes | — |
| `SupportsMarkdown` | `bit` | Yes | — |
| `IsArchived` | `bit` | Yes | — |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `UpdatedAtUtc` | `datetime2(3)` | Yes | — |

**Keys and constraints**

- `PK_pb_notes` — PRIMARY KEY: `NoteId`.

### pb_member_notes

Member-to-note associations.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `NoteId` | `uniqueidentifier` | No | PK; FK |
| `MemberId` | `uniqueidentifier` | No | PK; FK |

**Keys and constraints**

- `PK_pb_member_notes` — PRIMARY KEY: `MemberId`, `NoteId`.
- `FK_pb_member_notes_pb_members` — `MemberId` → `pb_members` (`MemberId`).
- `FK_pb_member_notes_pb_notes` — `NoteId` → `pb_notes` (`NoteId`).

### pb_member_avatars

Member avatar assets.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `MemberId` | `uniqueidentifier` | No | PK; FK |
| `ContentType` | `nvarchar(32)` | No | — |
| `Width` | `int` | No | — |
| `Height` | `int` | No | — |
| `ByteSize` | `int` | No | — |
| `ImageBytes` | `varbinary(max)` | No | — |
| `UpdatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |

**Keys and constraints**

- `PK_pb_member_avatars` — PRIMARY KEY: `MemberId`.
- `FK_pb_member_avatars_pb_members` — `MemberId` → `pb_members` (`MemberId`).
- `CK_pb_member_avatars_ByteSize` — check constraint.
- `CK_pb_member_avatars_ContentType` — check constraint.
- `CK_pb_member_avatars_Dimensions` — check constraint.

## Import, source fidelity and provenance

### pb_source_systems

Source application lookup.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `SourceSystemCode` | `nvarchar(64)` | No | PK |
| `DisplayName` | `nvarchar(510)` | No | — |
| `Description` | `nvarchar(max)` | Yes | — |
| `ApiBaseUrl` | `nvarchar(2000)` | Yes | — |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |

**Keys and constraints**

- `PK_pb_source_systems` — PRIMARY KEY: `SourceSystemCode`.

### pb_import_batches

Import batch metadata.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `ImportBatchId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `SourceSystemCode` | `nvarchar(64)` | No | FK |
| `ImportStartedAtUtc` | `datetime2(3)` | No | — |
| `ImportCompletedAtUtc` | `datetime2(3)` | Yes | — |
| `ImportToolName` | `nvarchar(510)` | Yes | — |
| `ImportToolVersion` | `nvarchar(128)` | Yes | — |
| `SourceExportName` | `nvarchar(1000)` | Yes | — |
| `SourceExportSha256` | `varbinary(32)` | Yes | — |
| `Notes` | `nvarchar(max)` | Yes | — |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |

**Keys and constraints**

- `PK_pb_import_batches` — PRIMARY KEY: `ImportBatchId`.
- `FK_pb_import_batches_pb_source_systems` — `SourceSystemCode` → `pb_source_systems` (`SourceSystemCode`).

### pb_source_records

Source record payloads and metadata.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `SourceRecordId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `ImportBatchId` | `uniqueidentifier` | No | FK |
| `SourceSystemCode` | `nvarchar(64)` | No | FK |
| `SourceEntityTypeCode` | `nvarchar(128)` | No | — |
| `SourceId` | `nvarchar(256)` | Yes | — |
| `SourceEndpoint` | `nvarchar(2000)` | Yes | — |
| `RawJson` | `nvarchar(max)` | Yes | — |
| `RawJsonSha256` | `varbinary(32)` | Yes | — |
| `ImportedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |

**Keys and constraints**

- `PK_pb_source_records` — PRIMARY KEY: `SourceRecordId`.
- `FK_pb_source_records_pb_import_batches` — `ImportBatchId` → `pb_import_batches` (`ImportBatchId`).
- `FK_pb_source_records_pb_source_systems` — `SourceSystemCode` → `pb_source_systems` (`SourceSystemCode`).

### pb_source_id_map

Source identifier mappings.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `SourceIdMapId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `SourceSystemCode` | `nvarchar(64)` | No | FK |
| `SourceEntityTypeCode` | `nvarchar(128)` | No | — |
| `SourceId` | `nvarchar(256)` | No | — |
| `PluralBridgeEntityTypeCode` | `nvarchar(128)` | No | — |
| `PluralBridgeId` | `uniqueidentifier` | No | — |
| `ImportBatchId` | `uniqueidentifier` | No | FK |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |

**Keys and constraints**

- `PK_pb_source_id_map` — PRIMARY KEY: `SourceIdMapId`.
- `UQ_pb_source_id_map_SourceIdentity` — UNIQUE: `SourceSystemCode`, `SourceEntityTypeCode`, `SourceId`.
- `FK_pb_source_id_map_pb_import_batches` — `ImportBatchId` → `pb_import_batches` (`ImportBatchId`).
- `FK_pb_source_id_map_pb_source_systems` — `SourceSystemCode` → `pb_source_systems` (`SourceSystemCode`).

### pb_model_provenance

Model source and mapping provenance.

| Column | SQL type | Nullable | Key / default |
|---|---|---|---|
| `ModelProvenanceId` | `uniqueidentifier` | No | PK; Default: `(newsequentialid())` |
| `Source` | `nvarchar(64)` | No | — |
| `SourceGenerator` | `nvarchar(256)` | Yes | — |
| `SourceIdsPreserved` | `bit` | Yes | — |
| `LossyMappingsJson` | `nvarchar(max)` | Yes | — |
| `CreatedAtUtc` | `datetime2(3)` | No | Default: `(sysutcdatetime())` |
| `AccountId` | `uniqueidentifier` | No | FK |

**Keys and constraints**

- `PK_pb_model_provenance` — PRIMARY KEY: `ModelProvenanceId`.
- `FK_pb_model_provenance_pb_accounts` — `AccountId` → `pb_accounts` (`AccountId`).
- `CK_pb_model_provenance_LossyMappingsJson` — check constraint.

## Additional database objects

Names of additional objects defined by the SQL snapshot. The public REST endpoints are documented separately.

### Table types

- `pb_GraphEdgeRows`
- `pb_WalkTopologyRows`

### Views

- `pb_relationship_definition_map`
- `pb_relationship_directions`

### Functions

- `pb_relationship_labels_for_account`

### Stored procedures

- `pb_create_account_session`
- `pb_create_anchor_with_destination`
- `pb_create_member_with_destination`
- `pb_delete_member`
- `pb_end_account_session`
- `pb_get_anchor_member_profiles_by_email`
- `pb_read_account_login_events`
- `pb_read_account_profile`
- `pb_read_account_security`
- `pb_read_anchor_for_edit`
- `pb_read_custom_fields`
- `pb_read_member_custom_fields`
- `pb_read_relationship_dialog`
- `pb_read_relationship_myself`
- `pb_read_relationship_other`
- `pb_read_session_counts`
- `pb_relationship_ensure_definition`
- `pb_relationship_validate_object`
- `pb_relationship_validate_pair`
- `pb_relationship_validate_policies`
- `pb_save_account_profile`
- `pb_save_anchor_edit`
- `pb_save_member_custom_field`
- `pb_save_relationship_myself`
- `pb_save_relationship_other`
- `pb_set_member_archive`
- `pb_show_tree_relationship_rows_for_account`
- `pb_show_tree_step1_roots_by_email`
- `pb_show_tree_step2_hierarchy_by_email`
- `pb_show_tree_step3_graph_by_email`
- `pb_show_tree_step4_members_by_email`
- `pb_show_tree_step4_render_layer`
- `pb_show_tree_step5_final_graph_walk_and_node_labeler`
- `pb_show_tree_step5_graph_expansion`
- `pb_show_tree_step5_render_layer`
- `pb_show_tree_step5_topology_seed_builder`
- `pb_show_tree_step5_topology_walker`
- `pb_show_tree_step6_ordering_by_email`
- `pb_update_account_session_activity`
- `pb_validate_account_session`
- `pb_verify_tree_step5_root_mode_by_email`

## Provenance

Source: `PluralBridgeAlpha-123126.sql`, exported 12/31/2026 11:18:08 PM (timestamp recorded in the supplied script).

The downloadable `script.sql` retains the supplied SQL bytes. SHA-256:

`be4ab996da09465089f9f357579bcf4841d40ada14a901529542fbe95d9340dd`

The relationship diagram is the supplied `PluralBridgeAlpha.webp` image. The generated graph uses declared SQL foreign keys; polymorphic object links may have no physical foreign-key edge.
