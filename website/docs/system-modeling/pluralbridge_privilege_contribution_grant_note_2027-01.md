# Updated Privilege Contribution Grant Note

January 2027 design update to the July 2026 Privilege Contribution Grant Note. The contribution-grant workflow remains a design concept for review.

## Purpose

One Member may wish to contribute a description or observation concerning another Member. An explicit, scoped grant could allow that contribution while preserving attribution and the subject's control over what is shared.

The current model places the target Member within a Plural Map, regardless of whether the map contains a System. Membership, placement and relationships do not independently confer permission to edit another Member's records.

## Attributed contributions

An attributed contribution should be distinct from the subject's own canonical description. The source of a contribution, its intended audience and its approval state should be clear. A signed-in account is an authenticated actor; Member attribution is a separate claim that should be recorded accurately.

The design needs to distinguish adding an attributed observation, proposing a revision and directly editing an existing record.

## Grant boundaries

A grant should identify the grantor's authority, the grantee, the target Member, allowed actions, permitted audience, applicable time limits and revocation conditions. These are conceptual requirements, with the final data contract to be determined.

The July note used a release-of-information-shaped prompt as a design metaphor for specificity and consent. Any actual prompt should explain who may do what, with which information, and for how long.

## Contribution modes for review

The professional review should consider the following possible modes:

- **Closed:** Only the subject can edit or annotate their description.
- **Append with consent:** Another Member can append attributed notes with explicit consent.
- **Append by role:** A defined role could authorize an attributed contribution under explicit policy and consent boundaries. A placement alone provides no such authority.
- **Append pending approval:** A contribution is submitted for review by the subject or an explicitly authorized reviewer.
- **Private contribution:** A contribution is visible only to a defined, authorized audience.
- **Therapist-facing contribution:** A contribution may appear in an explicitly user-controlled export.

The modes are proposals for discussion. The exact interaction and authorization rules require further review.

## Auditing, privacy and revocation

Visibility and permissions are implemented for the alpha scope, and the audit infrastructure exists. Audit coverage remains in progress. The contribution grant workflow has not been established as implemented.

Audit events should preserve accountability with minimal sensitive content. Revocation should prevent future unauthorized operations; treatment of existing contributions, copies and prior exports requires an explicit policy.

## Design questions

- How does a Member authorize or withdraw a contribution grant?
- What should remain visible to the subject, contributor and other authorized viewers?
- How should disputed attribution and proposed revisions be handled?
- How should changes to consent affect existing contributions?
- What should be recorded in auditing without exposing private descriptions?

The design should be evaluated against safety, consent, user agency and privacy before implementation.

