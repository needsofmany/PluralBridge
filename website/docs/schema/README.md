# Technical Documentation Overview

Technical resources for developers working with PluralBridge, application interoperability, data migration and data recovery.

Our public specifications and observed data structures provide a common reference for contributors developing importers, exporters, recovery tools and data store implementations.

## Using our technical references

- Treat observed data structures as references for understanding source applications.
- Prefer officially documented export formats where available.
- Use recovered application data structures when standard exports are unavailable.
- Distinguish published specifications, inferred schemas and working implementation snapshots.

> **Privacy reminder:** Never commit personal backups, authentication tokens, signed URLs or member-identifying sample data to a public repository.

## Application Export Formats (JSON)

References for understanding application export structures and developing compatible import and export functionality.

### [Simply Plural export format](simply-plural-export-format.md)

Documented observations of the standard Simply Plural JSON export.

[Download inferred JSON schema](simply_plural_last_export.inferred.schema.json)

### [Updated Simply Plural export format notes](simply-plural-export-format-updated-from-pluralkit.md)

Supplementary observations addressing gaps in the original format reference.

### [Simply Plural internal simply.db JSON format](samsung-smart-switch-simply-db-format.md)

Observed internal data structures recovered from Android devices using Samsung Smart Switch.

[Download inferred JSON schema](samsung_smart_switch_simply_db.inferred.schema.json)

## PluralBridge Data Store

Technical references describing the structures and relationships within the PluralBridge data store.

### [SQL Server schema reference](pluralbridge-db-schema-format.md)

Documentation describing the working SQL Server implementation.

### [Data store relationship diagram](diagram-viewer.html?v=3)

Visual representation of stored objects and their relationships.

### SQL Server schema snapshot

SQL script providing the source for the documented schema reference.

[Download SQL script](script.sql)

<!-- Repository-only reference retained from the source overview: account-deletion-dependency-map.md documents the account-deletion dependency map for the 22 November 2026 catalog script. Repository evidence only. -->

## Mobile Data Recovery & Forensics

Technical observations supporting the extraction, identification and interpretation of data recovered from mobile devices.

### [Samsung Smart Switch backup layout](samsung-smart-switch-backup-layout.md)

Documented backup directory structures and application artifacts.

### [Samsung Smart Switch PHOTO_INFO format](samsung-smart-switch-photo-info-format.md)

Observed media metadata structures used to correlate recovered images and other assets.

### [Simply Plural recovery notes](samsung-smart-switch-sp-recovery.md)

Technical findings connecting recovered backup artifacts to data migration and import planning.

## Where to begin

### Import and export developers

Begin with the relevant application's JSON format specification and any available inferred schemas.

### Data store developers

Review the PluralBridge schema reference, relationship diagram and corresponding SQL snapshot.

### Data recovery developers

Review the mobile recovery documentation and recovered application data structures relevant to your work.

## Documentation provenance

Our technical documentation is maintained in our public source repository. Generated schemas and published documentation are derived from version-controlled source material, allowing contributors to examine assumptions, validate observations and propose corrections.
