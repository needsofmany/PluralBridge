# PluralBridge Release and Development History — January 2027

This January update summarizes developments since the older release and tag task history. The last entry in the earlier recorded tag ledger is 0.9.0 (Expanded System Model Support). That ledger remains available in its original form, including the detailed work associated with each tag.

The following development milestones describe work reviewed during the January planning exercise. They do not assign release numbers or assert that untagged branch work has shipped.

## Earlier tagged milestones

- Preservation tooling and documentation, including recovery research and the SQL Server datastore.
- Hosted browser and API proofs, followed by account authentication and development of application functionality.
- Account registration and email delivery, role-aware authorization and frontend build synchronization.
- Expanded System model support (0.9.0), including the nine original examples and synthetic examples.

For the complete chronological record, see the [original release and tag task history](tag_tasks.html).

## Evolution of the Plural Map

The application moved from the earlier System-centered designs to a flexible model built from Anchors, Members and relationships. Systems are optional, and a map requires at least one Anchor. Groups are collections and Places are destinations.

The original nine examples have evolved, and three new models have been added. Relationships, tree navigation, member profiles, fronting, and visibility and permissions are implemented for the intended alpha scope. Graph navigation remains in progress.

## Account security and application development

Account registration and authentication, email verification, session management, session heartbeat and expiration, and API session validation have been developed. Ongoing work includes auditing coverage, global custom-field editing, data import review and reporting.

## Portability and synthetic testing

Recovery documentation has expanded to include the verified Samsung Galaxy S24+ Smart Switch path, observed internal Simply Plural data structures and related references. Additional mobile recovery research continues.

Synthetic data work with Joshua Reid and Lighthouse supports deterministic fixtures, the expanded Plural Map models, relationships, and additional import/export formats. The first application import targets remain in progress.

## Website and public documentation

The public website and technical documentation are being modernized, with shared navigation, reusable components, versioned design notes, datastore and API references, and improved user guidance. Work continues on an interactive public demonstration using synthetic records.

## Release planning and tag maintenance

Our target is the first application alpha during January 2027. The [January roadmap](roadmap-2027-01.html) tracks the agreed development scope.

When a new public release is tagged, record its actual tag, changes, relevant pull requests, testing and release notes in the repository's tag task history. Confirm the tag and release scope at the time of release. A development milestone or a feature branch does not establish a public release.

