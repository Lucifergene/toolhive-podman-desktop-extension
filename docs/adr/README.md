# Architecture Decision Records

This directory records the architectural decisions that shaped the ToolHive
Podman Desktop extension. Each ADR is a numbered, immutable document: once
`Accepted`, it is never edited — a later decision that changes course gets a
new ADR that supersedes the old one, and the old one's status is updated to
`Superseded by ADR-NNNN` (the status line is the only editable part).

## Format

- `# ADR NNNN: <short title>`
- `## Status` — Accepted / Superseded by ADR-NNNN, plus the decision date
- `## Context` — the forces at play when the decision was made
- `## Decision` — what was decided and the key reasons
- `## Consequences` — what becomes easier, what becomes harder

## Index

- [ADR 0001: Monorepo structure and typed RPC contract](0001-monorepo-rpc-contract.md)
- [ADR 0002: ToolHive server lifecycle — discover, adopt, spawn](0002-toolhive-server-lifecycle.md)
- [ADR 0003: Custom local-server creation and secrets handling](0003-custom-server-create-and-secrets.md)
- [ADR 0004: Runtime-unavailable recovery](0004-runtime-unavailable-recovery.md)
- [ADR 0005: OCI-only distribution via GHCR with provenance](0005-oci-distribution.md)
- [ADR 0006: CDP-driven end-to-end testing](0006-cdp-e2e-testing.md)

When you make a significant architectural decision, add an ADR here before
implementing it.
