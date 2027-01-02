# Relationship Engine Architecture

January 2027 design update to the July 2026 Focused System Context Spine Note.

## The Plural Map

The Plural Map is the context in which people represent their plurality. A map requires at least one Anchor. A System is optional.

- Systems support existing System-based organization and interoperability with other applications.
- Groups are collections used to organize one or more Members.
- Places are destinations within the plural world.
- Members represent alters, including alters whose identities or experiences differ from those of the body.

A map may contain multiple root Anchors. The same Member may be placed in multiple locations without creating a duplicate Member record.

## Relationships, placement and authority

The Relationship Engine provides the common foundation for the map. Structural placement, relationships, membership and access permissions have distinct meanings. A relationship or a position in the tree conveys no inherent authority. Authorization follows explicit permissions, membership and applicable policies, including defined inheritance rules.

The tree provides a navigational representation of the map. The graph represents connections that need not fit a hierarchy. Both views describe the same underlying model.

## Focus and fronting

Focus identifies the context being viewed or worked on. Fronting describes a separate aspect of the plural experience. Navigating to an Anchor or Member neither changes fronting nor grants access. The July concepts of a focused context and context stack remain useful design ideas; their final implementation and contract require verification against the current application.

The account and map provide context for operations. A mandatory System identifier would exclude valid non-System maps. Imports must preserve source identifiers and relationship information while mapping source-specific structures to PluralBridge's model.

## Application and engine boundaries

The intended architecture supports the web application and native Android and iOS applications. The public contract defines the operations exposed by the Relationship Engine. The web application accesses those operations through HTTPS; native applications should also be able to use equivalent operations locally without requiring an HTTP server.

The Relationship Engine and data layer have an explicit boundary. The data layer's final interface remains to be defined. Azure SQL Server, SQLite and alternative data stores are intended options. Local-only operation is part of the architectural direction. Separating the existing SQL-dependent code from the engine is incremental refactoring work.

These boundaries are opportunities for other developers to reuse the components relevant to their own applications.

## Alpha implementation status

The following is the January design review's assessment of the first release:

| Capability | Status |
|---|---|
| Tree navigation | Implemented |
| Relationships | Implemented |
| Visibility and permissions | Implemented |
| Fronting | Implemented |
| Graph visualization | Approximately 50% |
| Custom fields | Approximately 80%; map-wide editing remains |
| Data import | Approximately 50% |
| Auditing | Approximately 50%; coverage review remains |
| Reports, including fronting history | In progress |

The percentages are development estimates. Native application delivery and the datastore abstraction remain planned architecture.

## Design boundaries

- A supported plural map requires at least one Anchor.
- Systems are optional.
- Relationships describe the user's world; authorization is evaluated separately.
- Focus, fronting and structural placement are distinct concepts.
- Privacy and user agency apply to hosted and local-only implementations.

