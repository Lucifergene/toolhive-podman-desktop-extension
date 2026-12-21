# TODOS

## Client registration UI (thv clients) — v1.1 priority

- **What:** Expose ToolHive's client-registration capability (register an MCP server endpoint into AI clients like Claude Desktop/Cursor/VS Code) as a screen in the extension.
- **Why:** The CEO review identified this as the adoption lever — it closes the loop from "manage MCP servers" to "get a working endpoint into your AI client," which is the actual job-to-be-done. Declined for v1 by user constraint ("Only MCP needed"); recorded here per gate decision uc1b.
- **Pros:** Turns the extension from an operations surface into the complete MCP workflow; the natural next thing every user hits after running their first server.
- **Cons:** Additional screen + `thv` clients API surface; v1 scope was deliberately held to MCP workload management.
- **Context:** The extension v1 ships workload lifecycle + registry + run + logs + settings (docs/superpowers/plans/2026-12-16-toolhive-podman-desktop-extension.md). The clients API exists in thv v0.79+ (`/api/v1beta/clients`, `/api/v1beta/clients/register`). Start in `packages/frontend/src/routes/` with a new screen + `ToolHiveApi` methods mirroring the endpoints.
- **Effort estimate:** human M / CC+gstack S
- **Priority:** P1 (top v1.1 candidate)
- **Depends on / blocked by:** v1 plan Task 12 (Settings) landing first; workload detail flows exist to register from.

## Workload env-var edit UI

- **What:** Add an "Edit" action to the workload detail screen exposing env vars, group, and name-safe fields via `POST /api/v1beta/workloads/{name}/edit`.
- **Why:** After creating a workload with a wrong env var (e.g. a rotated token), the only path today is delete + re-create, losing the workload record.
- **Pros:** No destructive round-trip to fix config; matches ToolHive app capability.
- **Cons:** Extra form surface + edit semantics (the API rejects runtime_config changes unless echoed exactly — must GET first and diff); moderate test surface.
- **Context:** The extension v1 (docs/superpowers/plans/2026-12-16-toolhive-podman-desktop-extension.md) ships read + lifecycle + create only. The edit endpoint exists in thv v0.79+ (`POST /workloads/{name}/edit`; see swagger). Start in `packages/frontend/src/routes/WorkloadDetail.svelte` + `ToolHiveApi.editWorkload`. Caution: the API's edit contract rejects `runtime_config` unless it exactly matches persisted config and image/url are unchanged (inert echo) — always GET the workload first and send back only changed fields.
- **Effort estimate:** human M / CC+gstack S
- **Priority:** P2
- **Depends on / blocked by:** v1 plan Task 10 (WorkloadDetail screen) landing first.
