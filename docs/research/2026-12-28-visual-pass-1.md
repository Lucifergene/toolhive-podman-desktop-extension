# Visual verification pass 1 — 2026-12-28

## Scope and evidence

- Built the frontend and backend from the worktree with Node 24: `npm ci` and `npm run build` both completed successfully.
- Captured the production frontend bundle with `?mockApi=1` and the locked mockup in a 1440×900 browser viewport. The extension fixture renders the mockup's 12 server names and status categories; all five status filters, row selection, bulk feedback, Registry cards/list/filter, Settings sections, and Detail overview/recovery/logs were exercised.
- Screenshots are in [`visual-pass-1/`](visual-pass-1/). The `servers-all-*` viewport screenshots are paired at 1440×900; `servers-all-bottom-*` show the scrolled end of the list. `servers-all-full-*` are supplemental full-page captures.
- **Native screenshot limitation:** `curl http://localhost:9222/json` and the browser both received connection-refused. Podman Desktop itself is running, but its window is in another Stage Manager stage and Orca could not capture its pixels. Its accessibility tree confirms a persistent left-side `AppNavigation` containing Containers, Images, and other host pages; an attempted background navigation click was refused before sending. I did not bring the window forward or change Podman Desktop state. Therefore the native-shell note below is provisional, not a direct pixel comparison, and there is no `*-native.png` evidence.

## MCP Servers

1. [NATIVE] severity(med) — The route navigation is a separate full-width 53px strip at the top of the webview: links start 16px from the edge, the active link has a tinted rounded fill plus a distinct bottom accent, and “Powered by ToolHive” is pushed to the far right on that same strip. That reads as an extra application-chrome band rather than a page-local section selector. — where [`servers-all-app.png`](visual-pass-1/servers-all-app.png), `nav[aria-label="Main"]` — native reference: the live app tree shows Podman Desktop already has its own persistent left navigation; the existing native UI research describes `NavPage` for page title/actions and `Tab` for in-page sections. The live screenshot comparison is blocked by the Stage Manager/CDP limitation above; this does not report a mockup color difference. — suggested file: `packages/frontend/src/lib/Nav.svelte` and `packages/frontend/src/app.css`.

2. [STRUCTURE] severity(high) — No MCP server icon appears before any row name in this build; the checkbox is the only leading item. In particular, the Running `kubernetes-server` row has no green icon. The owner-requested icon is not present yet; record as **in flight** per the task. The locked mockup itself has no icon, so this is the additional owner requirement, not a mockup-style deviation. — where [`servers-all-app.png`](visual-pass-1/servers-all-app.png), `kubernetes-server` name cell; compare [`servers-all-mockup.png`](visual-pass-1/servers-all-mockup.png) — mockup: checkbox then name; owner requirement: icon before each name and green when Running. — suggested file: `packages/frontend/src/routes/Workloads.svelte`.

3. [STRUCTURE] severity(med) — Remote rows put a local proxy endpoint in the column still labeled “Image / upstream.” For example, `docs-remote` shows `http://127.0.0.1:43127/mcp` in the extension but `https://mcp.example.test/docs` in the mockup; the same issue appears on the other remote examples. The value is a proxy URL, not the upstream reference promised by the column label. — where [`servers-all-app.png`](visual-pass-1/servers-all-app.png), `docs-remote` / “Image / upstream”; compare [`servers-all-mockup.png`](visual-pass-1/servers-all-mockup.png) — mockup: upstream URLs for remote rows — suggested file: `packages/frontend/src/routes/Workloads.svelte`.

4. [STATE] severity(med) — The same bulk selection produces a different result: selecting `atlassian` and `playwright` yields “2 accepted, 0 failed” in the extension and changes both rows to Starting, while the locked mockup reports one failure for `atlassian` and one accepted start for `playwright`. Selection and feedback both render, but the failure/partial-success state is not reproduced. — where [`servers-bulk-feedback-app.png`](visual-pass-1/servers-bulk-feedback-app.png), feedback region and the two selected rows; compare [`servers-bulk-feedback-mockup.png`](visual-pass-1/servers-bulk-feedback-mockup.png) — mockup: “1 accepted, 1 failed” and `atlassian` remains Unhealthy — suggested file: `packages/frontend/src/api/mock/mock-client.ts`.

## Registry

1. [STRUCTURE] severity(med) — Registry renders 8 entries instead of the mockup's 9: “Curated server collection” and “Documentation (remote)” are absent. The Type filter consequently has no “Collections” option, so the mockup's collection-filter state cannot be reached. — where [`registry-cards-app.png`](visual-pass-1/registry-cards-app.png), catalog count/cards and Type control; compare [`registry-cards-mockup.png`](visual-pass-1/registry-cards-mockup.png) and [`registry-filter-collection-mockup.png`](visual-pass-1/registry-filter-collection-mockup.png) — mockup: 9 entries, including the collection and documentation server, with a Collections filter — suggested files: `packages/frontend/src/routes/Registry.svelte`, `packages/frontend/src/lib/RegistryFilterBar.svelte`, and registry fixtures.

2. [STRUCTURE] severity(med) — The Registry heading omits the “Configure source” action; only “Add custom server” is available there. The source settings are reachable via Settings → Registry, but the mockup's direct Registry-page affordance is missing. — where [`registry-cards-app.png`](visual-pass-1/registry-cards-app.png), Registry heading actions; compare [`registry-cards-mockup.png`](visual-pass-1/registry-cards-mockup.png) — mockup: “Configure source” alongside “Add custom server” — suggested file: `packages/frontend/src/routes/Registry.svelte`.

## Settings

1. [STRUCTURE] severity(high) — The Settings section navigation has only Connection & startup, Registry, and Diagnostics. The “ToolHive Secrets” section and its New secret/table/actions are absent, despite being a full mockup-defined state. — where [`settings-connection-app.png`](visual-pass-1/settings-connection-app.png), Settings sections group; compare [`settings-secrets-mockup.png`](visual-pass-1/settings-secrets-mockup.png) — mockup: four sections, with a ToolHive Secrets page — suggested file: `packages/frontend/src/routes/Settings.svelte`.

2. [STRUCTURE] severity(med) — Connection & startup shows Server mode and thv version but no Socket path. The mockup displays `/tmp/toolhive-ext-501.sock`; the screenshot's mock server info does not supply one, so the UI's conditional Socket path row never appears. — where [`settings-connection-app.png`](visual-pass-1/settings-connection-app.png), connection summary — mockup: Server mode, Connection path, and connect-only control — suggested file: `packages/frontend/src/api/mock/fixtures/server.ts`.

3. [STRUCTURE] severity(low) — The connect-only checkbox copy changes from “Connect only to an existing ToolHive server” to “Connect only (never spawn thv).” The intent is similar, but the mockup's exact explanatory copy is not present. — where [`settings-connection-app.png`](visual-pass-1/settings-connection-app.png), checkbox label — mockup: “Connect only to an existing ToolHive server” — suggested file: `packages/frontend/src/routes/Settings.svelte`.

## Detail

1. [STRUCTURE] severity(high) — Detail exposes only Overview and Logs. The mockup-defined Tools and Configuration sections are missing, so their content and state cannot be reached. — where [`detail-overview-app.png`](visual-pass-1/detail-overview-app.png), Server detail sections; compare [`detail-overview-mockup.png`](visual-pass-1/detail-overview-mockup.png) — mockup: Overview, Tools, Configuration, Logs — suggested file: `packages/frontend/src/routes/WorkloadDetail.svelte`.

2. [STRUCTURE] severity(med) — The Logs view has MCP logs and Proxy logs toggles but omits Search logs, Copy filtered logs, and Refresh. — where [`detail-logs-app.png`](visual-pass-1/detail-logs-app.png), Logs toolbar — mockup: search field plus MCP logs, Proxy logs, Copy filtered logs, and Refresh controls in [`detail-logs-mockup.png`](visual-pass-1/detail-logs-mockup.png) — suggested file: `packages/frontend/src/routes/WorkloadDetail.svelte` and its log-viewer component.

## Five highest-impact fixes

1. Restore the Detail Tools and Configuration sections.
2. Add the mockup-defined ToolHive Secrets Settings section.
3. Land the requested per-server icon before row names; it is absent in this captured build (in flight).
4. Complete the Registry catalog and Collection filter to match the nine mockup entries.
5. Add the missing Logs search, copy, and refresh controls.

ITERATE — blocking findings: Detail Tools/Configuration and Settings ToolHive Secrets are missing; the requested row icons are absent from this build (in flight).
