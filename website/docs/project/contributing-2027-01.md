# Contributing to PluralBridge — January 2027

PluralBridge is a free, open-source project by Needs of the Many. We welcome contributions from software developers, members of the plural community, professionals, documentation writers, testers, accessibility specialists and people interested in data preservation and interoperability.

## Start here

- Read [What PluralBridge is building](/browser-app.html), the [current roadmap](roadmap-2027-01.html) and [Help Build PluralBridge](/developer-workflow.html).
- Discuss significant proposals before implementing them.
- Start ordinary feature work from `dev`, keep it focused and testable, and submit a pull request into `dev`.
- Use exclusively synthetic or appropriately redacted test data. Never disclose private plural records or credentials.

## Where discussions happen

- [GitHub Discussions](https://github.com/needsofmany/PluralBridge/discussions): design proposals, questions and ideas before scope is accepted.
- [GitHub Issues](https://github.com/needsofmany/PluralBridge/issues): actionable work.
- Pull requests: review of changes, reasoning, tests and documentation.
- Community spaces and project email: informal conversation and outreach.

Capture decisions affecting code, data formats, privacy, release scope, architecture or public messaging in GitHub. Use the project's [security reporting path](https://github.com/needsofmany/PluralBridge/security) for sensitive reports rather than public threads.

## Ways to contribute

| Area | Opportunities |
|---|---|
| Application | Web development, graph visualization, map-level custom field editing, reporting, accessibility and testing |
| API and engine | C#/.NET development, contract definition, relationship engine boundaries, incremental refactoring, security and audit coverage |
| Data layer | SQL Server review, datastore separation, future SQLite and alternative storage, reports and validation |
| Native clients | Android and iOS architecture and standalone storage design |
| Interoperability | Importers, export formats, synthetic fixtures, documentation and mobile recovery |
| Community and professional input | Review workflows, language, consent, privacy, usability and accessibility with synthetic examples |
| Documentation | Website improvements, technical references, user guides and contribution onboarding |

Refactoring and reducing technical debt are valuable contributions. The architecture is intended to allow developers to reuse individual components, subject to defined interfaces and license requirements.

## Branch workflow

| Branch | Role |
|---|---|
| `master` | Public production release. Keep deployable; release identity is established through tags. |
| `dev` | Stable integration branch for reviewed development work. |
| `feature/...` | Focused proposal or implementation branch created from `dev`, with a pull request back into `dev`. |
| `patch/...` | Exceptional, maintainer-approved production correction created from `master`. |

Ordinary changes go through reviewed feature branches into `dev`, then through release pull requests into `master`. For an approved production patch, keep the scope narrow, review it before merging into `master`, tag if release identity changes and merge the fix back into `dev`.

Discuss significant architectural changes, database and export formats, import logic, privacy/security boundaries, API compatibility, large refactors, new dependencies, public website design and user-facing workflow changes before coding. Maintainers decide whether a proposed change fits the project and its current release scope.

## Testing and deployment

Keep unrelated changes in separate pull requests. Include a clear summary, rationale, affected components, tests performed and any deployment implications. Update documentation when behavior changes.

For website pull requests, inspect the Cloudflare Pages preview when available. API, app and database changes require their applicable build and test procedures. Native client release automation remains future work. Do not confuse a successful website preview with a successful deployment of the application or API.

## Privacy and user agency

Use synthetic records for public examples, automated tests, fixtures, screenshots, logs and discussions. Carefully redacted examples must remove private values, stable identifiers, credentials and any information that could expose a real user or plural map.

Never publish real exports, tokens, passwords, authorization headers, account identifiers, IP addresses, private notes, messages, avatar images, friend data, fronting history, private custom fields, access settings or databases created from real records.

Official exports can contain sensitive and secret-bearing material; users retain control of their own backups. Do not request that users send private files for troubleshooting. Direct people to public guidance and report security or privacy issues privately.

## Community conduct and project independence

Respect the user's own terminology and representation of their plurality. A Plural Map requires at least one Anchor, and a System is optional. Avoid assumptions about hierarchy, diagnosis, legitimacy, identity or authority. Keep support practical and consent-aware.

PluralBridge is independent of Simply Plural and Apparyllis. Interoperability work uses user-owned export data, authorized public documentation and independently developed interfaces. Do not copy private implementation materials, copied branding, proprietary interfaces or authentication implementations.

## Contribution license

By submitting a pull request, patch or other contribution, you agree that it is provided under the project's license: GNU General Public License, version 3 or, at your option, any later version (GPL-3.0-or-later). Preserve existing copyright and license notices.

