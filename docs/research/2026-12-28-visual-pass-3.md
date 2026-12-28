# Visual verification pass 3 — 2026-12-28

## Scope and evidence

- `npm ci && npm run build` completed successfully. The shell used Node `v22.18.0` / npm `11.8.0`; npm emitted the repository's Node `>=24.0.0` engine warning, but both frontend and backend builds passed.
- Served the fresh production bundle at `http://127.0.0.1:4173/?mockApi=1` and inspected it at **1440×900**. The 26 screenshots in [`visual-pass-3/`](visual-pass-3/) are all 1440×900.
- Coverage: MCP Servers All/Running/Starting-stopping/Stopped/Needs attention, selected rows, bulk-start preview and partial-failure feedback; Registry cards/list and local/remote filters; all four Settings sections, secret write and delete dialogs; all four Detail tabs, unhealthy/unauthenticated/policy-stopped recovery, and re-auth dialog. Also checked the workload-delete confirmation as another library-Modal surface.
- Used the existing read-only Podman Desktop references from pass 2 ([Containers](visual-pass-2/podman-containers.png), [Images](visual-pass-2/podman-images.png)) for native comparison. The live CDP session was not used to change Podman Desktop state.
- Secret write/delete dialogs, workload-delete confirmation, and re-auth dialog were canceled. The temporary write-dialog value was masked and never submitted; no secret or workload mutation was performed.

## Fix verification

| Pass-2 residual | Result | Evidence |
|---|---|---|
| Main navigation reads as full-width host chrome rather than a page-local selector. | **FIXED** — the selector has a transparent background, zero bottom-border width, content-rhythm padding, and the attribution sits at the right edge of that content row. Only the current route is accented. | [servers-all.png](visual-pass-3/servers-all.png); compared against [pass-2 servers-all](visual-pass-2/servers-all.png) and the native [Containers](visual-pass-2/podman-containers.png) / [Images](visual-pass-2/podman-images.png) references. |
| Status tabs are ambiguous because every tab carries a similar underline. | **FIXED** — All, Running, Starting / stopping, Stopped, and Needs attention each show one accented selected tab; inactive tabs have transparent underlines. The active route and Settings/Detail section tabs follow the same single-active-state pattern. | [servers-all.png](visual-pass-3/servers-all.png), [servers-running.png](visual-pass-3/servers-running.png), [servers-transitioning.png](visual-pass-3/servers-transitioning.png), [servers-stopped.png](visual-pass-3/servers-stopped.png), [servers-attention.png](visual-pass-3/servers-attention.png). |
| The library-Modal-hosted secret-write panel is translucent and underlying text bleeds across it. | **FIXED** — the write and delete panels are opaque (`rgb(249, 250, 251)`, border `rgb(200, 200, 200)`); the surrounding page is faded only outside the panel. The workload-delete and re-auth Modal panels also report the same opaque surface. | [settings-secrets-write-dialog.png](visual-pass-3/settings-secrets-write-dialog.png), [settings-secrets-delete-dialog.png](visual-pass-3/settings-secrets-delete-dialog.png), [servers-delete-dialog.png](visual-pass-3/servers-delete-dialog.png), [detail-reauth-dialog.png](visual-pass-3/detail-reauth-dialog.png). |

Registry layout and filters remain intact: Cards/List switches views, the Local filter shows four entries, and Remote shows five. The view switch remains a segmented toggle (not a tab row); no additional filter-state finding was observed. Evidence: [registry-cards.png](visual-pass-3/registry-cards.png), [registry-list.png](visual-pass-3/registry-list.png), [registry-filter-local.png](visual-pass-3/registry-filter-local.png), [registry-filter-remote.png](visual-pass-3/registry-filter-remote.png).

## New findings

None. No high-severity visual/state issue or medium regression was found in the covered states.

## Deliberate decisions retained

- Collections remains canceled; no Collections filter was expected.
- The Tools section's “configuration, not discovery” honesty copy is intentional and remains appropriate for the available fixtures.
- “Image / endpoint” remains the approved label for the mixed local-image/remote-endpoint column.
- `ui-svelte` component styling and the previously recorded dialog fallbacks remain accepted decisions.

## Screenshot index

All files below are in [`visual-pass-3/`](visual-pass-3/) and are 1440×900.

- Servers: [all](visual-pass-3/servers-all.png), [running](visual-pass-3/servers-running.png), [transitioning](visual-pass-3/servers-transitioning.png), [stopped](visual-pass-3/servers-stopped.png), [needs attention](visual-pass-3/servers-attention.png), [selection](visual-pass-3/servers-selection.png), [bulk confirmation](visual-pass-3/servers-bulk-confirm.png), [bulk feedback](visual-pass-3/servers-bulk-feedback.png), [delete confirmation](visual-pass-3/servers-delete-dialog.png).
- Registry: [cards](visual-pass-3/registry-cards.png), [list](visual-pass-3/registry-list.png), [local](visual-pass-3/registry-filter-local.png), [remote](visual-pass-3/registry-filter-remote.png).
- Settings: [Connection & startup](visual-pass-3/settings-connection.png), [Registry](visual-pass-3/settings-registry.png), [ToolHive Secrets](visual-pass-3/settings-secrets.png), [secret write](visual-pass-3/settings-secrets-write-dialog.png), [secret delete](visual-pass-3/settings-secrets-delete-dialog.png), [Diagnostics](visual-pass-3/settings-diagnostics.png).
- Detail: [unhealthy overview](visual-pass-3/detail-atlassian-overview.png), [Tools](visual-pass-3/detail-tools.png), [Configuration](visual-pass-3/detail-configuration.png), [Logs](visual-pass-3/detail-logs-empty.png), [unauthenticated recovery](visual-pass-3/detail-github-recovery.png), [re-auth dialog](visual-pass-3/detail-reauth-dialog.png), [policy-stopped recovery](visual-pass-3/detail-policy-recovery.png).

## Verdict

**CONVERGED** — all three pass-2 medium residuals are fixed, no high-severity findings remain, and no previously fixed medium finding regressed. **Blocking list: none.**
