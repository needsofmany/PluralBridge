# REST API Endpoint Reference

Generated from the PluralBridge OpenAPI contract.

Refresh with `py -3 tools/update_api_reference.py` while the API is running.

The [OpenAPI contract](pluralbridge-api.openapi.json) contains the declared schemas.

Missing authentication metadata does not establish anonymous access.

## Account

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| POST | `/api/account/change-password` | Not declared in OpenAPI |  |
| PUT | `/api/account/contact` | Not declared in OpenAPI |  |
| POST | `/api/account/continue` | Not declared in OpenAPI |  |
| POST | `/api/account/forgot-password` | Not declared in OpenAPI |  |
| POST | `/api/account/forgot-username` | Not declared in OpenAPI |  |
| POST | `/api/account/login` | Not declared in OpenAPI |  |
| PUT | `/api/account/profile` | Not declared in OpenAPI |  |
| POST | `/api/account/register` | Not declared in OpenAPI |  |
| POST | `/api/account/resend-registration-code` | Not declared in OpenAPI |  |
| POST | `/api/account/reset-password` | Not declared in OpenAPI |  |
| POST | `/api/account/verify-contact` | Not declared in OpenAPI |  |
| POST | `/api/account/verify-registration` | Not declared in OpenAPI |  |

## Anchor Creation

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| POST | `/api/me/anchors` | Not declared in OpenAPI |  |

## Anchor Edit Read

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| POST | `/api/me/anchors/edit/read` | Not declared in OpenAPI |  |

## Custom Fields

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/systems/{systemId}/custom-fields` | Not declared in OpenAPI |  |

## Front History

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/systems/{systemId}/front-history` | Not declared in OpenAPI |  |

## Import Batches

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/systems/{systemId}/import-batches` | Not declared in OpenAPI |  |

## Import Metadata

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/systems/{systemId}/import-metadata` | Not declared in OpenAPI |  |

## Me

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/Me` | Not declared in OpenAPI |  |
| GET | `/api/Me/anchor-member-profiles` | Not declared in OpenAPI |  |
| PUT | `/api/Me/anchor-member-profiles/{memberId}` | Not declared in OpenAPI |  |
| POST | `/api/Me/anchor-members` | Not declared in OpenAPI |  |
| GET | `/api/Me/members/{memberId}/avatar` | Not declared in OpenAPI |  |
| PUT | `/api/Me/members/{memberId}/fronting` | Not declared in OpenAPI |  |
| GET | `/api/Me/plural-map` | Not declared in OpenAPI |  |

## Member Notes

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/me/members/{memberId}/notes` | Not declared in OpenAPI |  |
| POST | `/api/me/members/{memberId}/notes` | Not declared in OpenAPI |  |
| PUT | `/api/me/members/{memberId}/notes/{noteId}` | Not declared in OpenAPI |  |

## Members

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/systems/{systemId}/members` | Not declared in OpenAPI |  |
| POST | `/api/systems/{systemId}/members` | Not declared in OpenAPI |  |
| GET | `/api/systems/{systemId}/members/{memberId}` | Not declared in OpenAPI |  |
| PUT | `/api/systems/{systemId}/members/{memberId}` | Not declared in OpenAPI |  |

## Privacy Buckets

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/systems/{systemId}/privacy-buckets` | Not declared in OpenAPI |  |

## Relationships

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| PUT | `/api/me/relationships/dialog` | Not declared in OpenAPI |  |
| POST | `/api/me/relationships/dialog/read` | Not declared in OpenAPI |  |
| PUT | `/api/me/relationships/myself` | Not declared in OpenAPI |  |
| POST | `/api/me/relationships/myself/read` | Not declared in OpenAPI |  |
| PUT | `/api/me/relationships/other` | Not declared in OpenAPI |  |
| POST | `/api/me/relationships/other/outgoing/read` | Not declared in OpenAPI |  |
| POST | `/api/me/relationships/other/read` | Not declared in OpenAPI |  |

## Source Id Mappings

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/systems/{systemId}/source-id-mappings` | Not declared in OpenAPI |  |

## Source Records

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/systems/{systemId}/source-records` | Not declared in OpenAPI |  |

## Source Systems

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/source-systems` | Not declared in OpenAPI |  |

## Systems

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/systems` | Not declared in OpenAPI |  |

## Workspace Tree

| Method | Endpoint | Authentication | Summary |
|---|---|---|---|
| GET | `/api/me/workspace-tree` | Not declared in OpenAPI |  |
| DELETE | `/api/me/workspace-tree/{contextId}` | Not declared in OpenAPI |  |
| GET | `/api/me/workspace-tree/{contextId}/member-avatars` | Not declared in OpenAPI |  |
| GET | `/api/me/workspace-tree/{contextId}/member-details` | Not declared in OpenAPI |  |

