# Updated Reference Model Direction

January 2027 design update to the July 2026 Reference Model Direction Note.

## Purpose

PluralBridge provides a whiteboard for your plural world. People should be able to preserve their records and represent their own experiences using structures that make sense to them.

The project began with the need to preserve data from Simply Plural. It has grown into an open-source effort supporting relationships, flexible plural maps, privacy, data portability and interoperability.

## The model has evolved

The July design was centered on flexible System structures. The current model uses Anchors, Members and relationships within a Plural Map. A map requires at least one Anchor; a System is optional. Groups are collections of Members, while Places are destinations. Members may participate in multiple structures without losing their identity as the same alter.

The data model gives people the means to describe their own world. Clinical terminology, organizational hierarchies and structural examples should remain optional tools for expression.

## Portability and interoperability

Records should remain useful when an application changes or ceases operation. Import and export work must preserve meaning, provenance and source identifiers where practical. Any unsupported or lossy mappings should be made explicit.

The supported and planned interoperability work encompasses PluralBridge, Simply Plural, PluralKit, PluralPort, Octocon, Plural Star and BerryTree formats. Individual format implementations have their own development status. The shared synthetic data project, including collaboration with Joshua Reid and Lighthouse, helps exercise those formats using artificial records rather than private plural data.

## Architecture and collaboration

A public contract, reusable Relationship Engine and distinct data-layer boundary provide opportunities for developers to reuse parts of the project. The intended architecture includes hosted and local-only applications and alternative data stores.

Our ambition is for PluralBridge to become an open reference model from which other developers can draw, adapt ideas and contribute their own insights. Through collaboration, we hope to advance data portability, interoperability, privacy and user agency across the plurality application ecosystem.

## Shared principles

- The person using the application controls the representation of their plural world.
- Exported records should be understandable and portable.
- Access follows explicit permissions and consent.
- Public development and testing use synthetic data.
- The reference model and its interfaces should evolve through documented decisions and community collaboration.

