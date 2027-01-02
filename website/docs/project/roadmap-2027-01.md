# PluralBridge Roadmap and Development Plan — January 2027

Our original roadmap began with data preservation following the Simply Plural shutdown. The project now encompasses a comprehensive Plural Map application, data portability and interoperability, and an architecture intended to support both hosted and standalone applications.

This is our January assessment of the first public application alpha. Development estimates reflect the agreed scope of that release. Future enhancements and technical debt are tracked separately. Our target remains January 2027.

## First alpha release

| Capability | Status |
|---|---|
| Recovery documentation and scripts | **Implemented** |
| Public schema documentation | **Implemented**; modernization continues |
| Account registration and authentication | **Implemented** |
| Account security and session management | **Implemented** |
| Systems, Groups and Places | **Implemented** |
| Member profiles | **Implemented** |
| Relationships | **Implemented** |
| Tree navigation | **Implemented** |
| Visibility and permissions | **Implemented** |
| Fronting | **Implemented** |
| Graph navigation | **50% complete** |
| Data import and review | **50% complete** |
| Custom fields | **80% complete**; map-level global editing remains |
| Consent and audit trails | **50% complete**; extend existing auditing coverage |
| Reporting, including Fronting History | **In progress** |
| Interactive public demonstration | **In progress** |

The alpha is intended to provide a browser-based application backed by the PluralBridge API and SQL Server. The twelve documented Plural Map examples reflect our flexible Anchor model: a map requires at least one Anchor, and a System is optional.

## Architecture and application platforms

| Workstream | Status |
|---|---|
| Hosted browser application and REST API | **In progress**; authorized read/write operations exist |
| SQL Server datastore | **Implemented** for current application |
| Separate public application contract, Relationship Engine and data layer | **In progress**; incremental decoupling, interface definitions TBD |
| Native Android application | **Planned** |
| Native iOS application | **Planned** |
| Native in-process contract interface for local-only use | **Planned** |
| SQLite and alternative datastore implementations | **Planned** |

Native clients should be able to use the Relationship Engine through a native interface for local-only operation. The REST API supports HTTPS access. The data-layer boundary will enable Azure SQL Server, SQLite and alternative datastores. The specific interfaces and native implementation technologies remain design work.

The original console client and Win32 viewer proposals, separate Windows builds, compatibility-style service routes, and AWS expansion are subjects for roadmap review. They are outside the stated first-alpha scope.

## Data preservation, import and interoperability

The data-preservation work remains part of PluralBridge's foundation. Public format documentation distinguishes the Simply Plural official JSON export from the observed internal simply.db structure.

| Workstream | Status |
|---|---|
| Initial import formats: Simply Plural, PluralKit and PluralPort | **In progress**; import and review workflow |
| PluralBridge JSON application export | **Planned**; synthetic format exists |
| Simply Plural internal data recovery/import | **Planned** for importer; observed format documented |
| BerryTree, InteriPlural, Ourcana, Octocon and Plural Star import formats | **Planned** |
| Preservation of source data, identifiers and provenance | **In progress** |
| Synthetic data generator and additional formats | **In progress** |
| Samsung Galaxy S24+ structured recovery | **Implemented** for the verified path; avatar mapping in progress |
| Google Pixel 10a and Apple iPhone 16 recovery research | **In progress** |

Work with Joshua Reid and Lighthouse, and conversations about other plural-tool formats, support this effort. Collaboration and format research are distinct from completed application importers. The [Synthetic Data Generator](/synthetic-data-generator.html) page tracks intended format support.

## Security, privacy and validation

Registration, email verification, account authentication, session management, automatic heartbeat, idle session expiration, visibility and permissions are implemented for the agreed alpha scope. Passkeys and other authentication enhancements are outside that scope.

Auditing uses existing infrastructure; extending coverage remains work in progress. Contract tests, privacy-safe synthetic fixtures, importer validation, and documentation updates remain active priorities. User data and consent must remain central to both hosted and standalone implementations.

## Documentation, community and contributor opportunities

The public website, documentation collection, demonstration, technical references and developer resources support our development and community outreach. We welcome technical refactoring, testing, accessibility review, privacy-conscious design feedback, documentation and interoperability contributions.

Current work includes the documentation generator, API endpoint reference, datastore schemas, application export format references and recovery guides. Professional and community feedback informs our design decisions. See [Help Build PluralBridge](/developer-workflow.html) for contribution opportunities.

## After alpha

Further work includes native applications, standalone data storage, documented application contracts and datastore interfaces, additional interoperability formats, enhanced reporting and auditing, and maintenance of supported API versions. Specific sequencing depends on the remaining alpha work and contributor participation.

The [roadmap comparison](roadmap-comparison.html) retains the full earlier-to-current review, including proposals for removal or further evaluation. The prior roadmap remains available as a historical document.

