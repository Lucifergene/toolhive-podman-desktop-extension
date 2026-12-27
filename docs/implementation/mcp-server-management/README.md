# MCP Server Management Implementation Reference

This folder is the entry point for implementing the approved MCP server
management design. The UI design is locked; production implementation planning
will be written separately when requested. No implementation plan is created
yet.

## Source of truth

- **Approved interactive UI mockup:** [`docs/design/toolhive-ui/index.html`](../../design/toolhive-ui/index.html)
- **Mockup notes and preview instructions:** [`docs/design/toolhive-ui/README.md`](../../design/toolhive-ui/README.md)
- **Approved status and search behavior:** [`docs/superpowers/specs/2026-12-27-toolhive-server-status-search-design.md`](../../superpowers/specs/2026-12-27-toolhive-server-status-search-design.md)
- **Approved bulk-start behavior:** [`docs/superpowers/specs/2026-12-27-toolhive-bulk-start-design.md`](../../superpowers/specs/2026-12-27-toolhive-bulk-start-design.md)

## Research and constraints

- [Podman-native UI research](../../research/2026-12-27-podman-native-ui-research.md)
- [Studio parity and Podman integration research](../../research/2026-12-27-studio-parity-and-podman-integration.md)
- [Project architecture and verification commands](../../../AGENTS.md)
- [Architecture decision records](../../adr/README.md)

The mockup uses illustrative data and previews flows; it does not mean those
flows already exist in production. Before implementation, verify API behavior
against the repository and the pinned ToolHive/Podman Desktop research. In
particular, reconcile older specification notes with current upstream API
evidence rather than copying stale endpoint assumptions into the implementation.

## Breakdown (source of truth)

The strategy, epics and stories live in
[`breakdown/`](breakdown/README.md) and are finalized there before being
mirrored to the [GitHub board](https://github.com/users/Lucifergene/projects/5).
Start with [`breakdown/strategy-s1.md`](breakdown/strategy-s1.md).

## Future implementation plan

When requested, place the approved implementation plan at
`docs/implementation/mcp-server-management/implementation-plan.md` and link it
here. Keep the mockup and the original approved behavior specifications as
references; do not copy them into this folder.

