# P1 · Branding & packaging

> **GH issue:** [#16](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/16) · **Wave:** 1 Build · **Journey step:** Trust
> **Depends on:** — (can run in parallel from the start) · **Unblocks:** —

## Outcome

Production naming, attribution and icon match the approved decisions:
**MCP Servers** in the sidebar, **ToolHive MCP Servers** in the catalog,
scope description "Manage local and remote MCP servers through ToolHive",
subtle "Powered by ToolHive" attribution, a community/not-endorsed
statement, and the approved transparent outlined icon.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: e2e create test and any manifest-referencing tests updated
and green; icon assets verified (transparent PNG, correct hash recorded).

## Scope

- `packages/backend/package.json` manifest, `packages/backend/src/extension.ts`
  title/labels, README, Settings/About copy.
- Icon swap: packaged PNG regenerated from
  `docs/design/icon/mcp-servers-icon.svg`.
- Preserve extension ID `toolhive`, `toolhive.*` keys, command IDs, view
  type and stored data.
- Keep `engines.podman-desktop: >=1.12.0` (verified against the Podman
  Desktop v1.12.0 API surface; `@podman-desktop/api` 1.31.0 is a dev-time
  typing dependency).

## Invariants

- Extension ID, command IDs, view type, configuration keys, stored user
  data: unchanged.
- Naming keeps precise ToolHive connection/version/Secrets labels; the
  community statement says the extension is not endorsed by ToolHive.

## Negative constraints

- Does NOT use the ToolHive or MCP logos without permission.
- Does NOT bump the Podman Desktop engine floor.

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| P1-01 | story | Manifest + extension title/labels + scope description | — |
| P1-02 | story | Attribution & community statement in README (frontend placements moved to F1-07) | — |
| P1-03 | story | Icon: regenerate packaged PNG from approved vector | — |
| P1-04 | story | Update tests/e2e referencing manifest or naming | P1-01 |

## References

- Icon assets & notes: [`../../../../design/icon/README.md`](../../../../design/icon/README.md)
- Naming decisions: [`../../../../design/toolhive-ui/README.md`](../../../../design/toolhive-ui/README.md)
