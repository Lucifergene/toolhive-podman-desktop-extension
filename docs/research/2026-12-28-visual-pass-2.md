# Visual verification pass 2 — 2026-12-28

## Scope and evidence

- Built with `npm ci && npm run build`; both completed successfully. The shell used for the install/build was Node `v22.18.0` and emitted the repository's Node `>=24` engine warning. The production preview used Node `v24.24.0` and was inspected at `http://127.0.0.1:4173/?mockApi=1` in a 1440×900 viewport.
- Captured the production bundle, not the locked mockup. Pass-1 screenshots are retained under [`visual-pass-1/`](visual-pass-1/); this pass's app and native-reference evidence is under [`visual-pass-2/`](visual-pass-2/).
- Coverage: MCP Servers All/Running/Starting-stopping/Stopped/Needs attention filters, row selection, bulk confirmation and partial-failure feedback; Registry cards/list and local/remote filters; all four Settings sections including secret entry, masking and delete confirmation; all four Detail tabs and unhealthy/unauthenticated recovery states, plus populated, searched and no-match log states.
- Read-only Podman Desktop references for Containers and Images were captured through CDP at the live window's 2000×1334 resolution ([Containers](visual-pass-2/podman-containers.png), [Images](visual-pass-2/podman-images.png)). Only navigation links were clicked; no Podman settings or workloads were changed. The references are dark-theme native screens, while the standalone production preview uses its light fallback; theme/color differences are not findings.
- Secret write and delete dialogs were opened only for visual checks and canceled. The dummy secret value was masked and not submitted. No source files were edited.
- Tools coverage found only workloads with no configured tool filter. Their explicit “configuration, not discovery” copy and empty state were verified; a populated-filter state was not available in these fixtures.

## MCP Servers

1. [NATIVE] severity(med) — The primary route navigation remains a full-width horizontal strip above the page content, with “Powered by ToolHive” at the far right. The live Podman shell already has a persistent left navigation rail containing “MCP Servers,” so the extra route strip duplicates host-level navigation rather than following the native page-navigation pattern. — where [`servers-all.png`](visual-pass-2/servers-all.png), top navigation — reference: [`podman-containers.png`](visual-pass-2/podman-containers.png) and [`podman-images.png`](visual-pass-2/podman-images.png) — suggested files: `packages/frontend/src/lib/Nav.svelte`, `packages/frontend/src/app.css`.

2. [STATE] severity(med) — The active status filter is not visually distinct: All, Running, Starting / stopping, Stopped, and Needs attention each show a dark underline of comparable weight. The selected filter therefore cannot be identified reliably from the tab styling alone. — where [`servers-all.png`](visual-pass-2/servers-all.png), status filter row — reference: [`servers-all-mockup.png`](visual-pass-1/servers-all-mockup.png) shows only All accented; native Containers reference shows only its selected filter accented in [`podman-containers.png`](visual-pass-2/podman-containers.png) — suggested file: `packages/frontend/src/routes/Workloads.svelte`.

## Registry

- No residual structural/state finding observed. Cards and list both show nine catalog entries; local and remote filters work, and Configure source is available from the Registry heading. Evidence: [`registry-cards.png`](visual-pass-2/registry-cards.png), [`registry-list.png`](visual-pass-2/registry-list.png), [`registry-filter-local.png`](visual-pass-2/registry-filter-local.png), [`registry-filter-remote.png`](visual-pass-2/registry-filter-remote.png).
- Collections were canceled as a product requirement and are not reopened here. The catalog's honest Tools-filter-not-inventory copy is also intentionally not reported.

## Settings

1. [NATIVE] severity(med) — The Write a secret modal surface/backdrop is transparent enough for the underlying secrets-page note to show through the modal and overlap its heading. This is a readability defect, not a finding against the approved custom-dialog fallback. — where [`settings-secrets-write-dialog.png`](visual-pass-2/settings-secrets-write-dialog.png) — reference: the opaque confirmation surface in [`servers-bulk-confirm.png`](visual-pass-2/servers-bulk-confirm.png) — suggested file: `packages/frontend/src/routes/Settings.svelte` (or the shared dialog surface styles used there).

- Connection & startup, Registry, ToolHive Secrets, and Diagnostics were all opened. The socket path and connect-only copy are present; the Registry source state renders; the secret list and masked input are present; delete confirmation is available and was canceled. Evidence: [`settings-connection.png`](visual-pass-2/settings-connection.png), [`settings-registry.png`](visual-pass-2/settings-registry.png), [`settings-secrets.png`](visual-pass-2/settings-secrets.png), [`settings-secrets-masked.png`](visual-pass-2/settings-secrets-masked.png), [`settings-secrets-delete-dialog.png`](visual-pass-2/settings-secrets-delete-dialog.png), [`settings-diagnostics.png`](visual-pass-2/settings-diagnostics.png).

## Detail

- No residual structural/state finding observed. Overview, Tools, Configuration, and Logs are present. Unhealthy local and unauthenticated remote states provide relevant recovery actions; Logs exposes MCP/Proxy selection, search, copy-filtered, refresh, and a truthful no-match state. Evidence: [`detail-atlassian-overview.png`](visual-pass-2/detail-atlassian-overview.png), [`detail-github-recovery.png`](visual-pass-2/detail-github-recovery.png), [`detail-tools.png`](visual-pass-2/detail-tools.png), [`detail-configuration.png`](visual-pass-2/detail-configuration.png), [`detail-logs-search.png`](visual-pass-2/detail-logs-search.png), [`detail-logs-proxy.png`](visual-pass-2/detail-logs-proxy.png).
- The endpoint label “Image / endpoint” is intentional and is not reported. No populated configured-tools-filter fixture was available; the unconfigured state was checked on multiple workloads.

## Pass-1 finding verification

| # | Pass-1 finding | Pass-2 result |
|---|---|---|
| 1 | Main navigation layout | **PARTIAL** — still a horizontal top strip above content while the host has a left navigation rail; see MCP Servers finding 1. |
| 2 | Per-server glyph and Running color | **FIXED** — every row now has a server glyph; only the Running `kubernetes-server` glyph is green ([`servers-all.png`](visual-pass-2/servers-all.png)). |
| 3 | “Image / upstream” label vs remote endpoint value | **ACCEPTED / NOT REOPENED** — the column now reads “Image / endpoint”; this is intentional per pass-2 scope. |
| 4 | Bulk start result did not reproduce partial failure | **FIXED** — atlassian remains unhealthy, playwright starts, and feedback says one accepted / one failed ([`servers-bulk-feedback.png`](visual-pass-2/servers-bulk-feedback.png)). |
| 5 | Registry omitted entries and Collections filter | **ACCEPTED / NOT REOPENED** — Collections was canceled; current catalog has nine entries and is not being held to the canceled filter requirement ([`registry-cards.png`](visual-pass-2/registry-cards.png)). |
| 6 | Missing Configure source action on Registry | **FIXED** — action is present and routes to Registry settings ([`registry-cards.png`](visual-pass-2/registry-cards.png), [`settings-registry.png`](visual-pass-2/settings-registry.png)). |
| 7 | Missing ToolHive Secrets section | **FIXED** — section, secret row, and New secret / Replace value / Delete controls are present; create and delete dialogs were opened and canceled without mutation. |
| 8 | Missing connection socket path | **FIXED** — `/tmp/toolhive-ext-501.sock` is shown ([`settings-connection.png`](visual-pass-2/settings-connection.png)). |
| 9 | Connect-only copy differed | **FIXED** — “Connect only to an existing ToolHive server” is shown ([`settings-connection.png`](visual-pass-2/settings-connection.png)). |
| 10 | Missing Detail Tools and Configuration sections | **FIXED** — both sections are available and render content ([`detail-tools.png`](visual-pass-2/detail-tools.png), [`detail-configuration.png`](visual-pass-2/detail-configuration.png)). |
| 11 | Logs omitted search, copy, and refresh | **FIXED** — all three controls are present and search filters the log output ([`detail-logs-search.png`](visual-pass-2/detail-logs-search.png)). |

## Verdict

**CONVERGED** — no high-severity residual findings remain and all pass-1 high-severity gaps are visually resolved. Medium-priority follow-up: make the current navigation/filter state unambiguous and give the secret-write modal an opaque readable surface. These do not block convergence under the pass-2 exit rule.
