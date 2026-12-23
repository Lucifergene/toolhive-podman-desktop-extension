# ADR 0004: Runtime-unavailable recovery

## Status

Accepted — 2026-12-22

## Context

Relaunching Podman Desktop can bounce the whole Podman machine, and the
extension's activation-time `thv serve` spawn raced it: `thv` probed for a
container runtime one second before the machine's API socket existed, exited
with `no container runtime available`, and never retried. Users saw raw JSON
stderr with no guidance, indistinguishable from a genuine runtime outage.

## Decision

- **Bounded background retry of the activation-time spawn.** `activate()`
  still creates the panel first (never gated on server availability);
  `ensureServer()` retries the spawn within a fixed window instead of
  trying once.
- **Classify, don't guess:** "runtime unavailable" is detected by matching
  the known ToolHive error text, not by exit codes — a corrupt `thv` binary
  must not masquerade as a runtime problem.
- **Actionable diagnostics:** a typed `ServerInfo.reason` (shared enum)
  drives a specific recovery checklist in both MCP Servers and Settings,
  replacing raw stderr.
- **Late version refresh:** when startup health succeeds but the bounded
  version lookup can't finish in time, one independently bounded metadata
  refresh updates the cached server state — only if it still belongs to the
  same client — so custom-workload capabilities are retained instead of
  lost to a slow first response.
- No general-purpose retry framework; scoping stays on the activation spawn.

## Consequences

- Transient machine-restart races self-heal without user action; genuine
  outages still surface, but with guidance instead of a stderr wall.
- The retry window is bounded — a truly broken setup fails visibly rather
  than retrying forever.
- The classification is coupled to ToolHive's error text and needs updating
  if ToolHive changes its wording.
