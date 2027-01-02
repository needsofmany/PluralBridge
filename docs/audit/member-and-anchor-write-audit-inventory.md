# Member and anchor write-audit inventory

## Description

This is the read-only inventory of member and anchor write operations performed on 24 December 2026. It lists the places where a write-audit record would be added.

Scope:

- Members
- Systems, groups and places
- Their placements and memberships
- Their relationships
- Their visibility and permissions
- Their profile attributes, notes and avatars

Out of scope:

- Authentication
- Session management
- Account operations
- Fronting
- Import
- Export
- Workspace-context delete
- Read-only endpoints

For Save or Apply operations, each independently editable field is a separate auditing task. Each changed field generates its own audit record, grouped by a common `WorkflowId`.

At inventory time, current member auditing wrote one `member.add` or `member.edit` row. It did not write one row per changed field, and it did not store `WorkflowId`.

`PUT /api/me/relationships/dialog` is listed once as a consolidating entry point. It calls the same Myself and Other save implementations.

This document records the 24 December 2026 inventory. It is not a fresh re-read of the current tree.

---

## 1. ADD

### Members

1. **Canonical member add**
   - API: `POST /api/me/anchor-members` → `MeController.CreateAnchorMember`
   - Implementation: `CreateMemberAtDestinationAsync` → `dbo.pb_create_member_with_destination`
   - Fields: `DisplayName`, `Pronouns`, `Description`, `Color`; destination placement; placement visibility and permission; optional avatar
   - Persistence: `MeController` commits after the procedure and `RequireMemberWriteAsync`
   - Auditing: yes, one `member.add` row inside the procedure
   - Implemented: yes

2. **Legacy system-scoped member add**
   - API: `POST /api/systems/{systemId}/members` → `MembersController.Create`
   - Implementation: `MembersController.CreateMemberAsync`
   - Fields: `DisplayName`, `Pronouns`, `Description`, `Color`, `IsPrivate`, `PreventTrusted`, `PreventsFrontNotifications`, `ReceiveMessageBoardNotifications`, `SupportsDescriptionMarkdown`; system placement
   - Persistence: `CreateMemberAsync` commits the member and placement insert
   - Auditing: yes, one `member.add` row after commit through `MemberWriteAuditWriter`
   - Implemented: yes

### Systems, groups, and places

3. **System add**
   - API: `POST /api/me/anchors` → `AnchorCreationController.Create`
   - Implementation: `SqlAnchorCreationGateway.CreateAsync` → `dbo.pb_create_anchor_with_destination` with `AnchorType=system`
   - Fields: `SystemName`, `Description`, `Color`; destination placement; owner membership and role; visibility and permission
   - Persistence: gateway commits after the procedure
   - Auditing: no
   - Implemented: yes

4. **Group add**
   - Same API and implementation as item 3, with `AnchorType=group`
   - Fields: `GroupName`, `GroupDesc`, `Color`; destination placement; owner membership and role; visibility and permission
   - Persistence: gateway commit
   - Auditing: no
   - Implemented: yes

5. **Place add**
   - Same API and implementation as item 3, with `AnchorType=place`
   - Fields: `PlaceName`, `Description`, `Color`; destination placement; owner membership and role; visibility and permission
   - Persistence: gateway commit
   - Auditing: no
   - Implemented: yes

### Notes

6. **Member note add**
   - API: `POST /api/me/members/{memberId}/notes` → `MemberNotesController.Create`
   - Implementation: `SqlMemberNotesGateway.SaveAsync` with no note id
   - Fields: `Title`, `Body`; `SupportsMarkdown=1`; `IsArchived=0`; member-note link
   - Persistence: notes gateway commits after the insert
   - Auditing: no
   - Implemented: yes

### Relationships

7. **Other relationship add**
   - API: `PUT /api/me/relationships/other` → `RelationshipsController.SaveOther`; also reached from `PUT /api/me/relationships/dialog` → `SaveDialogAsync`
   - Implementation: `RelationshipGateway.SaveOtherAsync` → `dbo.pb_save_relationship_other` when expected type is `none` and new type is not `none`
   - Fields: `RelationshipTypeCode`, visibility policy, permission policy
   - Persistence: relationship gateway commits the session transaction
   - Auditing: no
   - Implemented: yes
   - At inventory time, the procedure body was not in the repository scripts; fields were taken from the C# save contract

---

## 2. EDIT

### Members — canonical profile Save

Entry point: `PUT /api/me/anchor-member-profiles/{memberId}` → `MeController.SaveAnchorMemberProfile`. Persistence for items 8–15 is the same `CommitAsync` after `ExecuteAsync`, optional `ApplyPlacementAsync`, and optional avatar write. Current auditing is one `member.edit` row from `ExecuteAsync`, not one row per changed field.

8. **Member DisplayName edit** — `pb_members.DisplayName`. Implemented: yes
9. **Member Pronouns edit** — `pb_members.Pronouns`. Implemented: yes
10. **Member Description edit** — `pb_members.Description`. Implemented: yes
11. **Member Color edit** — `pb_members.Color`. Implemented: yes
12. **Member placement visibility edit** — `pb_member_visibility_permissions.VisibilityMode` and `VisibilityTypeId`. Implemented: yes
13. **Member placement permission edit** — `pb_member_visibility_permissions.PermissionMode` and `PermissionCode`. Implemented: yes
14. **Member avatar store or replace** — `pb_member_avatars` content type, size, and bytes through `ApplyAvatarAsync`. Implemented: yes
15. **Member avatar remove** — delete from `pb_member_avatars` through `RemoveAvatarAsync`. Implemented: yes

### Members — archive and restore

Entry point: `PUT /api/me/anchor-members/{memberId}/archive` → `MemberArchiveController.SetMemberArchive` → `dbo.pb_set_member_archive`. Persistence: controller commit. Auditing: no. Implemented: yes.

16. **Member archive** — `pb_members.IsArchived = 1`
17. **Member restore** — `pb_members.IsArchived = 0`

### Members — legacy system-scoped edit

Entry point: `PUT /api/systems/{systemId}/members/{memberId}` → `MembersController.Edit` → `UpdateMemberAsync`. Persistence: autocommit `UPDATE`. Current auditing: one `member.edit` row after the update. Implemented: yes. Still reachable from `apiClient.editMember`.

18. **Legacy DisplayName edit**
19. **Legacy Pronouns edit**
20. **Legacy Description edit**
21. **Legacy Color edit**
22. **Legacy IsPrivate edit**
23. **Legacy PreventTrusted edit**
24. **Legacy PreventsFrontNotifications edit**
25. **Legacy ReceiveMessageBoardNotifications edit**
26. **Legacy SupportsDescriptionMarkdown edit**

### Systems — anchor edit Save

Entry point: `PUT /api/me/anchors/edit` → `AnchorEditSaveController.Save` → `SqlAnchorEditSaveGateway.SaveAsync` → `dbo.pb_save_anchor_edit`. Persistence: gateway commit. Auditing: no. Implemented: yes.

27. **System name edit** — `pb_systems.SystemName`
28. **System description edit** — `pb_systems.Description`
29. **System color edit** — `pb_systems.Color` when `SetColor=1`
30. **System visibility edit** — `pb_anchor_visibility_permissions` visibility mode and type
31. **System permission edit** — `pb_anchor_visibility_permissions` permission mode and code

### Groups — anchor edit Save

Same entry point and procedure as items 27–31.

32. **Group name edit** — `pb_groups.GroupName`
33. **Group description edit** — `pb_groups.GroupDesc`
34. **Group color edit** — `pb_groups.Color` when `SetColor=1`
35. **Group visibility edit**
36. **Group permission edit**

### Places — anchor edit Save

Same entry point and procedure as items 27–31.

37. **Place name edit** — `pb_places.PlaceName`
38. **Place description edit** — `pb_places.Description`
39. **Place color edit** — `pb_places.Color` when `SetColor=1`
40. **Place visibility edit**
41. **Place permission edit**

### Notes

Entry point: `PUT /api/me/members/{memberId}/notes/{noteId}` → `MemberNotesController.Update` → `SqlMemberNotesGateway.SaveAsync`. Persistence: notes gateway commit. Auditing: no. Implemented: yes.

42. **Note Title edit** — `pb_notes.Title`
43. **Note Body edit** — `pb_notes.Body`

### Relationships — Myself Save

Entry points: `PUT /api/me/relationships/myself` → `SaveMyself`; also `PUT /api/me/relationships/dialog`. Implementation: `RelationshipGateway.SaveMyselfAsync` → `dbo.pb_save_relationship_myself`. Persistence: relationship gateway commit. Auditing: no. Implemented: yes.

44. **Myself Evolving edit** — `IsEvolving`
45. **Myself Unknown edit** — `IsUnknown`
46. **Myself Archived-statement edit** — `IsArchived` on the Myself relationship, distinct from member archive
47. **Myself visibility edit** — Myself policy visibility mode and type
48. **Myself permission edit** — Myself policy permission mode and code

### Relationships — Other Save

Same Other implementation as item 7. Persistence: relationship gateway commit. Auditing: no. Implemented: yes.

49. **Other relationship type edit** — `RelationshipTypeCode` when a statement already exists
50. **Other visibility edit**
51. **Other permission edit**

---

## 3. DELETE

### Members

52. **Member delete**
    - API: `DELETE /api/me/anchor-members/{memberId}` → `MemberDeletionController.DeleteMember`
    - Implementation: `dbo.pb_delete_member`
    - Fields removed: member row; placements; visibility and permission rows; avatar; notes links; group and place memberships; member relationships; Myself policies; object memberships and roles; existing `pb_member_write_audit` rows for that member
    - Persistence: controller commit
    - Auditing: no. The procedure deletes prior member audit rows
    - Implemented: yes

### Relationships

53. **Other relationship remove**
    - Same Other save path as item 7, when new type is `none`
    - Fields: removes the directional statement and its policy
    - Persistence: relationship gateway commit
    - Auditing: no
    - Implemented: yes

---

## In-scope writes that were not implemented

These belonged in the inventory. They were not auditing tasks until a write path existed.

- Note delete: no API
- Note archive or restore: `pb_notes.IsArchived` is stored, never changed by the notes save
- System, group, or place delete: no API
- Independent placement move or reparent: no API
- Independent membership or role grant: membership is written only during anchor add, and removed during member delete
- Custom-field or privacy-bucket writes: read-only controllers only
- Avatar-only or placement-only canonical member Save: current `TryPrepare` rejects a save that submits no profile text field
