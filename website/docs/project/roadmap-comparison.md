# PluralBridge Roadmap — Existing vs. Current Direction

This comparison is a full outer join of the existing roadmap and the current PluralBridge development direction. A dash on the left indicates an item absent from the original roadmap. Every right-hand entry includes a status.

**Status:** Done · In progress · Planned

Statuses reflect the agreed alpha scope where applicable. Planned reviews and proposed removals concern roadmap decisions, rather than commitments to implement obsolete functionality. Items without a confirmed implementation status are identified as requiring review.

The [original roadmap](roadmap.html) and [January 2027 roadmap](roadmap-2027-01.html) are available as separate documents.

## 1. Architecture and infrastructure

| Existing roadmap | Current direction and status |
|---|---|
| Preservation-first development | Data preservation, interoperability and a comprehensive Plural Map application — **In progress** |
| Local C# REST service | Hosted REST API — **Done** for alpha |
| Read-only REST service | Read/write REST API — **Done** for alpha |
| SQL Server backend | SQL Server backend established — **Done** |
| REST as the common boundary for all clients | Common application contract exposed through REST and native interfaces — **Planned** for native interface and common contract separation |
| MVC-style service architecture | Independent interfaces, Relationship Engine and data layer — **In progress** |
| SQL Server repository implementation | Data-layer abstraction and SQL Server separation — **In progress** |
| SQLite migration after service stabilization | SQLite as an alternative local data store — **Planned** |
| — | Alternative data store implementations — **Planned** |
| — | Incremental data-layer decoupling and refactoring — **In progress** |
| Local service as initial deployment | Hosted application as initial deployment — **In progress** |
| Azure migration | Azure as the primary hosting platform — **In progress** |
| AWS migration | Future hosting alternative; review scope — **Planned** (review) |
| Console-hosted service | Proposed removal from initial release requirements — **Planned** (roadmap decision) |

## 2. API contracts and development

| Existing roadmap | Current direction and status |
|---|---|
| Read-only GET endpoints | Read/write operations — **Done** for alpha |
| PluralBridge-native API routes | Working PluralBridge API — **Done** for implemented alpha functionality |
| Simply Plural compatibility API | Review whether we still intend to expose this API — **Planned** (review) |
| Versioned API contracts | Retain; review actual implementation and coverage — **Planned** (review) |
| Draft, preview, stable and deprecated contract lifecycle | Contract management policy — **Planned** |
| OpenAPI/Swagger documentation | Review and update documentation — **Planned** (review) |
| Contract-centered testing | Retain and expand test coverage — **In progress** |
| Read-only contract guarantees | Replace with authorized read/write guarantees; review contract tests — **In progress** |
| — | Shared application contract independent of HTTP — **Planned** |
| — | Native in-process interface; technology TBD — **Planned** |
| — | Documented component-level contracts for outside developers — **Planned** |
| — | Updated public API endpoint reference — **Planned** |

## 3. Application platforms

| Existing roadmap | Current direction and status |
|---|---|
| Console/shell client | Proposed removal from active roadmap — **Planned** (roadmap decision) |
| C++ reference client | Proposed removal from active roadmap — **Planned** (roadmap decision) |
| Win32 C++ desktop viewer | Browser-based PluralBridge application — **In progress** |
| Windows 7 SP1 through Windows 11 compatibility | Modern browser compatibility — **In progress** |
| Separate 32-bit and 64-bit Windows builds | Proposed removal — **Planned** (roadmap decision) |
| Local viewer with member and avatar display | Full member profile management — **Done** for alpha |
| Web client — long-term objective | Initial release platform — **In progress** |
| Linux tooling/support | Browser-based Linux access — **In progress** |
| Native macOS deferred | Browser-based macOS access — **In progress** |
| Native Android application | Native Android application — **Planned** |
| Native iOS/iPadOS application | Native iOS/iPadOS application — **Planned** |
| Android SQLite/Room implementation | Local storage; technology selection TBD — **Planned** |
| iOS SQLite-backed storage | Local storage; technology selection TBD — **Planned** |
| — | Hosted and fully standalone configurations — **Planned** for standalone support |
| — | Interactive public demonstration — **In progress** |

## 4. Alpha application functionality

| Existing roadmap | Current direction and status |
|---|---|
| Display alters/slivers | Member profiles — **Done** |
| Display avatar images | Member profile/avatar functionality — **Done** |
| — | Systems, Groups and Places — **Done** |
| — | Multiple and optional System Anchors — **Done** |
| — | Flexible Plural Map structures — **Done** for implemented alpha modeling functionality |
| — | Twelve documented Plural Map models — **Done** |
| — | Relationships — **Done** |
| — | Tree navigation — **Done** |
| — | Graph navigation — **In progress** (50%) |
| — | Custom fields — **In progress** (80%) |
| — | Plural Map-level global custom field editing — **Planned** (remaining custom field work) |
| — | Fronting — **Done** |
| — | Reporting, including Fronting History — **In progress** |
| — | Visibility and permissions — **Done** |
| — | Consent and audit trails — **In progress** (50%) |
| — | Extended auditing coverage — **In progress** |

## 5. Authentication, security and privacy

| Existing roadmap | Current direction and status |
|---|---|
| Localhost-only default binding | Hosted application security model — **Done** for alpha |
| Optional LAN access | Security requirements for future standalone applications — **Planned** (requirements TBD) |
| Generated local bearer credentials | PluralBridge-owned account authentication — **Done** for alpha |
| Simply Plural tokens kept separate from application credentials | Independent authentication — **Done** for alpha |
| Future hosted identity design | Hosted identity functionality — **Done** for alpha |
| Future passkeys/WebAuthn | Future enhancement — **Planned** |
| Account recovery | Review current implementation and remaining requirements — **Planned** (review) |
| Authenticator management | Review future requirements — **Planned** (review) |
| Separation of authentication and authorization | Retained architectural principle — **Done** for alpha |
| — | Account registration — **Done** |
| — | Email verification — **Done** |
| — | Account security and session management — **Done** |
| — | Automatic session heartbeat — **Done** |
| — | Idle session expiration — **Done** |
| — | API session validation — **Done** |
| — | Visibility and permission inheritance — **Done** for alpha |
| — | Relationship-level visibility and permissions — **Done** for alpha scope |
| — | Login-event and active-session management — **Done** for alpha |

## 6. Data import, export and interoperability

| Existing roadmap | Current direction and status |
|---|---|
| Preserve Simply Plural exported JSON | Retain preservation of original exports — **Done** for the preservation documentation/scripts baseline |
| Import preserved JSON, notes and avatars | Data import and review — **In progress** (50% overall) |
| Exporter preservation layout | Review existing preservation tools — **Planned** (review) |
| Export manifests and source endpoint mapping | Review existing preservation tools — **Planned** (review) |
| Notes filename anonymization | Retain as a privacy requirement; review current coverage — **Planned** (review) |
| Avatar manifests | Retain as a preservation requirement; review current coverage — **Planned** (review) |
| JSON as an interchange format | JSON format definition and documentation — **In progress** |
| — | PluralBridge native JSON export format — **Planned** (application exporter; synthetic format implemented) |
| — | Simply Plural official JSON export format — **In progress** (initial import target) |
| — | Simply Plural internal simply.db JSON format — **Planned** (additional import/recovery target; format observed) |
| — | PluralKit import — **In progress** (initial import target) |
| — | PluralPort interoperability — **In progress** (initial import target) |
| — | BerryTree import — **Planned** |
| — | InteriPlural import — **Planned** |
| — | Ourcana import — **Planned** |
| — | Octocon import — **Planned** |
| — | Plural Star import — **Planned** |
| — | Import review before committing data to a Plural Map — **In progress** |
| — | Preservation of source archive settings — **In progress** (part of import workflow) |
| — | Public documentation of application export formats — **In progress** |
| — | Additional third-party export destinations; scope TBD — **Planned** (scope review) |

## 7. Mobile data recovery and forensics

| Existing roadmap | Current direction and status |
|---|---|
| Samsung phone recovery research | Structured data extraction confirmed — **Done** for verified Galaxy S24+ path |
| — | Samsung Galaxy S24+ avatar mapping — **In progress** |
| Google Pixel recovery research | Google Pixel 10a recovery — **In progress** |
| Apple iPhone recovery research | Apple iPhone 16 recovery — **In progress** |
| Recovery findings inform import fidelity | Incorporate findings into format documentation and importer design — **In progress** |
| — | Samsung Smart Switch recovery procedure documented — **Done** |
| — | Native simply.db format documented — **Done** for observed reference |
| — | Samsung PHOTO_INFO format documented — **Done** for observed reference |
| — | Samsung backup layout documented — **Done** for observed reference |
| — | Recovery documentation and scripts — **Done** for alpha |

## 8. Synthetic data and testing

| Existing roadmap | Current direction and status |
|---|---|
| Contract-centered testing | Retain and expand — **In progress** |
| Synthetic/redacted fixtures for SQLite validation | Synthetic data required throughout public development and testing — **Done** as project policy |
| Safety checks for tokens and private data | Retain; review coverage — **Planned** (review) |
| Schema and version validation | Retain and expand — **In progress** |
| — | Collaboration with Joshua Reid and Lighthouse — **In progress** |
| — | Discussions involving SiteRelEnby and sheaf; confirm project affiliations and scope — **In progress** |
| — | Clarify InteriPlural / BerryTree collaboration scope and attribution — **Planned** (review) |
| — | Public synthetic data generator — **In progress** (additional format and model coverage) |
| — | Synthetic PluralBridge JSON — **Done** |
| — | Synthetic Simply Plural JSON — **Done** |
| — | Synthetic PluralKit JSON — **Done** |
| — | Synthetic PluralPort JSON — **Done** |
| — | Synthetic BerryTree JSON — **Planned** |
| — | Synthetic InteriPlural JSON — **Planned** |
| — | Synthetic Ourcana JSON — **Planned** |
| — | Synthetic Simply Plural internal format — **Planned** |
| — | Synthetic Octocon JSON — **Planned** |
| — | Synthetic Plural Star JSON — **Planned** |
| — | Deterministic test fixtures — **Done** |
| — | Twelve structural model examples — **Done** |
| — | Relationship and custom field test coverage — **In progress** (existing tests; continue expanding coverage) |

## 9. Documentation and user guidance

| Existing roadmap | Current direction and status |
|---|---|
| Standalone Microsoft Word user guide | Website-based user documentation — **In progress** |
| Instructions for opening Word documents | Proposed removal — **Planned** (roadmap decision) |
| Public schema documentation | Published baseline — **Done**; content modernization in progress |
| SQLite workflow documentation | SQLite workflow documentation — **Planned** |
| Validation queries and sample reports | Application reporting and future data-store validation — **In progress** for reporting |
| — | Start Here user guidance — **Done** |
| — | Public Documentation Home — **In progress** (reorganization) |
| — | Application JSON export specifications — **In progress** |
| — | PluralBridge Data Store documentation — **In progress** (existing references require review) |
| — | Mobile Data Recovery & Forensics documentation — **In progress** (existing references require review) |
| — | Subject Matter Expert contributions — **In progress** (documentation organization) |
| — | API Contracts & Reference documentation — **Planned** (update against actual API) |
| — | Documentation generator — **Done** for existing generation capability |
| — | Technical documentation modernization — **In progress** |

## 10. Community, collaboration and outreach

| Existing roadmap | Current direction and status |
|---|---|
| Email support — details TBD | Public contact and support channels established — **Done** |
| GitHub issues with contributor labels | Contributor workflow established; issue categorization review — **Planned** (review) |
| Discord outreach with moderator permission | Review outreach strategy — **Planned** (review) |
| Contact adjacent plurality-tool maintainers | Active interoperability collaboration — **In progress** |
| Position PluralBridge as an import/preservation bridge | Independent, comprehensive plurality application — **In progress** |
| Scale contributor onboarding | Contributor documentation and Help Build page established — **Done** |
| — | Public PluralBridge website — **In progress** (website refresh) |
| — | Needs of the Many umbrella website — **In progress** (site established; remaining setup) |
| — | GitHub Discussions — **Done** for established channel |
| — | Community outreach through Reddit and other channels — **In progress** |
| — | Subject Matter Expert participation — **In progress** |
| — | Shared architectural foundations for the Bridge projects — **In progress** |
| — | Public demonstration of the actual application experience — **In progress** |

## 11. Release planning

| Existing roadmap | Current direction and status |
|---|---|
| Post-public-repository-release task list | First public application alpha release — **In progress** |
| Now / Next / Later classifications | Component-level alpha completion tracking — **Done** |
| Complete read-only service before developing clients | Web application, REST API and data store developed in parallel — **In progress** |
| SQLite before broader platform expansion | Hosted web application first; standalone native clients to follow — **In progress** for hosted web application |
| Future cloud roadmap | Hosted architecture established as initial direction — **In progress** |
| — | Target: end of January 2027 — **Planned** |
| — | Interactive public demonstration — **In progress** |
| — | Separate alpha requirements from future enhancements and technical debt — **In progress** |

---

This is a working comparison for review. Proposed removals, reviews and statuses inferred from the current development direction are subject to confirmation before rewriting the official roadmap.
