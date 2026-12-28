# Traceability index

The chain every acceptance criterion must be able to walk:
**AC → test → story → epic → journey step → strategy success criterion.**

This file is maintained as stories land. Until stories are implemented,
it records the plan: which story owns which acceptance criterion. Rows are
added when a story's acceptance criteria are written (before
implementation) and its *Test* column is filled when the test exists.

## Journey steps

| # | Step | Epics |
|---|---|---|
| 1 | Discover | F3 |
| 2 | Run | F3, E0 |
| 3 | Monitor | F1, B1 |
| 4 | Understand | F4, B1 |
| 5 | Act | F1, F2, B2 |
| 6 | Maintain | F5, F6, B3 |
| 7 | Trust | P1 |

## Spike findings registry

| Spike | Question it answers | Findings doc | Gates |
|---|---|---|---|
| [E0-01](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/22) | Which workload fields does thv v0.80 actually return? | [`2026-12-27-thv-workload-payload-spike.md`](../../../research/2026-12-27-thv-workload-payload-spike.md) — all 13 fields mapped; `started_at` always zero-time in list; `created_at` local offset; `package`="remote" for remotes; always `all=true` | E0-02, E0-03, B1-01 |
| [B2-01](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/23) | Does the bulk restart endpoint return per-item outcomes? | [`2026-12-27-thv-bulk-restart-spike.md`](../../../research/2026-12-27-thv-bulk-restart-spike.md) — No; aggregate `202` only. Decision: fan out per-name restarts, compose outcomes in `api-impl` | E0-03, B2-02 |
| [B3-01](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/24) | Which edit/groups/remote-auth endpoints exist? | [`2026-12-27-thv-edit-groups-remote-auth-spike.md`](../../../research/2026-12-27-thv-edit-groups-remote-auth-spike.md) — Edit supported (full-replace recreate); groups CRUD supported, no move/rename; remote auth two surfaces, re-auth = restart | E0-03, B3-02..05, F5, F6 |
| [F3-01](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/25) | Do registry collections exist upstream? | [`2026-12-27-thv-registry-collections-spike.md`](../../../research/2026-12-27-thv-registry-collections-spike.md) — No; `Groups` unreachable at v0.80.0. Decision: filter dropped, deferred | E0-03, ~~F3-05~~ (cancelled) |

## Story → acceptance criteria → tests

| Story | Epic | ACs | Tests | Status |
|---|---|---|---|---|
| E0-02 | E0 | workload/registry types + taxonomy | `types.spec.ts` (conformance, taxonomy exhaustive, isZeroTimestamp) + `workload-status.spec.ts` | **done** — merged in `6312124` |
| E0-03 | E0 | redesign RPC surface (additive) | `types.spec.ts` additivity pins (274-288) + mock-client contract tests | **done** — merged in `6312124` |
| E0-04 | E0 | fixture-backed mock client | `mock-client.spec.ts` (kick-off/poll, full-replace, default-group 400) | **done** — merged in `6312124` |
| E0-05 | E0 | mockup-state fixtures (12 rows, all 11 statuses) | `fixtures.spec.ts` + consumed by every F-spec | **done** — merged in `6312124` |
| E0-projection | E0 | listRegistry carries real fields | `toolhive-rest-client.spec.ts` (full projection incl. sensitive-headers exclusion) | **done** — H1-A blocker fix on the integration branch |
| E0-01 | E0 | 4 | n/a (spike) | **done** — verified vs upstream v0.80.0 source by coordinator |
| B2-02 | B2 | fan-out composition | `api-impl.spec.ts` (mixed 404/400, all-success) | **done** — merged in `b1f78e8`, checks re-run by coordinator |
| B2-03 | B2 | partial failure + transport loss | `api-impl.spec.ts` (ECONNREFUSED/ETIMEDOUT per item, input order, empty batch, no-server) | **done** — merged in `b1f78e8` |
| B1-01 | B1 | full-field pass-through contract | `toolhive-rest-client.ts` doc comment (projection was already pass-through post-E0) | **done** — merged in `9f370fa` |
| B1-02 | B1 | all 11 status shapes + live capture | `toolhive-rest-client.spec.ts` (8 tests, mutation-checked) | **done** — merged in `9f370fa` |
| P1-01 | P1 | manifest + panel naming + scope description | `extension.spec.ts` (title expectations) | **done** — merged in `5f45783` |
| P1-02 | P1 | README attribution + not-endorsed statement | n/a (docs) | **done** — merged in `5f45783` |
| P1-03 | P1 | icon regeneration | verified by coordinator (1024×1024 RGBA, alpha-0 corners, SHA-256 `3e3c97…c364`) | **done** — merged in `5f45783` |
| P1-04 | P1 | tests/e2e naming updates | `extension.spec.ts` + e2e specs (27) | **done** — merged in `5f45783` |
| B3-02 | B3 | interface adoption + capability gates | `api-impl.spec.ts` + `create-workload.ts` (four flags at ≥ v0.80.0) | **done** — merged in `82995e0` |
| B3-03 | B3 | edit surface (update/getConfig/export) | `toolhive-rest-client.spec.ts` (full-replace, long timeout, 400/404) | **done** — merged in `82995e0` |
| B3-04 | B3 | groups CRUD | `api-impl.spec.ts` (201/409/204, default-400 typed) | **done** — merged in `82995e0` |
| B3-05 | B3 | registry auth + typed 503 hydration | `toolhive-rest-client.spec.ts` (structured error, login fast-window) | **done** — merged in `82995e0` |
| F1-01..04 | F1 | table layout/tabs/selection/actions | `Workloads.spec.ts` (72 tests) + `serverTable.spec.ts` (26) + `RowMenu`/`StatusInfo` specs | **done** — merged in `f44ff73`, live-verified in browser; ⋮ container/terminal links deferred (strategy *Deferred*: needs navigation API + container-id path) |
| F1-05 | F1 | status ⓘ popover → detail link | `StatusInfo.spec.ts` (7) | **done** — merged in `f44ff73` |
| F1-06 | F1 | existing states preserved | all 39 pre-existing behavior tests kept green (12 legitimately updated) | **done** — merged in `f44ff73` |
| F1-07 | F1 | nav attribution + Settings community statement | `Nav.spec.ts` | **done** — merged in `f44ff73` |
| F3-02 | F3 | cards/search/type filter/toggle (Collections cancelled) | `Registry.spec.ts` (16) + `RegistryFilterBar.spec.ts` | **done** — merged in `9f602e5` |
| F3-03 | F3 | configure flow (Local installs; Remote reviews) | `RegistryConfigureDialog.spec.ts` (10) | **done** — merged in `9f602e5`; remote install deferred (create contract image-only) |
| F3-04 | F3 | more details + add custom server | `RegistryDetailsDialog.spec.ts` (3) | **done** — merged in `9f602e5` |
| hydrate | F3 | ToolHiveRegistryError case (E0 handoff) | `hydrate.spec.ts` (+2) | **done** — merged in `9f602e5` |
| F2-01 | F2 | preview dialog with eligibility split | `BulkStartDialog.spec.ts` | **done** — merged in `1654da8` |
| F2-02 | F2 | execute + per-item results (issued—starting honesty) | `BulkStartFeedback.spec.ts` | **done** — merged in `1654da8`, live-browser verified |
| F2-03 | F2 | e2e partial failure / 404 / no-server / dismissal | `Workloads.spec.ts` (24 new) | **done** — merged in `1654da8` |
| F4-01 | F4 | Overview with exact status + full context | `DetailOverview.spec.ts` (24) | **done** — merged in `b8a78e9`, browser-smoked |
| F4-02 | F4 | per-class recovery guidance | `detailRecovery.spec.ts` + route tests | **done** — merged in `b8a78e9` |
| F4-03 | F4 | logs preserved + detail tests | `WorkloadDetail.spec.ts` (77 new) | **done** — merged in `b8a78e9`; log-search/copy controls bounded out (restyle only) |
| F5-01 | F5 | edit dialog wired to supported fields | `EditConfigurationDialog.spec.ts` | **done** — merged in `b5096f4` |
| F5-02 | F5 | groups create/assign/delete UI | `GroupsDialog.spec.ts` | **done** — merged in `b5096f4` |
| F5-03 | F5 | gating tests: absent controls when unsupported | edit/groups absence assertions in route specs | **done** — merged in `b5096f4` |
| F6-01 | F6 | auth surfacing + workload re-auth action | `ReauthDialog.spec.ts` | **done** — merged in `9d68e33` |
| F6-02 | F6 | registry sign-in/out flow | `RegistryAuthBanner.spec.ts` + `registryAuthFlow` | **done** — merged in `9d68e33` |
| F7 | F5/F1 completion | unified Add server ▾ dialog (Local/Package/Remote-honest-deferral) | `AddServerDialog.spec.ts` (8) + `Workloads.spec.ts` (4) | **done** — merged in `7783ea5` |
| H1 fix wave 1 | H1 | volume round-trip, default-group guard, dialog focus restore | `EditConfigurationDialog.spec.ts` (+7), `GroupsDialog.spec.ts` (+1), focus tests (+3) | **done** — merged in `948612f` |
| H1 fix wave 2 | H1 | copy-URL restore, dead-end removal, --pd-border alias, WARNING_STATUSES single-source, formatStatus | `DetailOverview.spec.ts`, `RegistryAuthBanner.spec.ts`, shared pinning test | **done** — merged in `40cd8ba` (via `Lucifergene/h1b-fixes` 2c99e2e) |
| I1-01 | I1 | live runtime verification vs real Podman Desktop + real ToolHive | `e2e/smoke.mjs` — **all checks pass**: 9 workload rows, 109 registry entries, Add server→RunForm hand-off | **done** — e2e selectors updated for the redesign (`40cd8ba`) |
| PA | polish | delete-confirm modal + keyboard focus (H1-C finding) | `DeleteConfirmDialog.spec.ts` (5) + `Workloads.spec.ts` (2) | **done** — merged in `8e4d267` |
| PB | polish | View-logs deep link, aria-controls, live region, Settings banner | RowMenu/StatusInfo/WorkloadDetail/Settings specs (+9) | **done** — merged in `c17ae5f` |
| CL | feature | native container links (1.12-verified APIs; thv-label id resolution) | `api-impl.spec.ts` (+17 backend), `RowMenu`/`Workloads` specs (+9) | **done** — merged in `15bf256` |
| US1 | adoption Stage 1 | dependency pin + engines ≥1.31.0 + token layer (proven A/B Tailwind scan) | `appStyles.spec.ts` (both alias layers guarded) | **done** — merged in `bcae687` |
| RI | feature | remote (url) installs end-to-end (contract XOR validation, mock, both dialogs) | `create-workload.spec.ts` (new), mock + dialog specs | **done** — merged in `3a72bd0`; strategy Deferred entry closed |
| AE | feature | async edit status (EditStatus/edits[]/dismissEdit, kick-off, banners) | `api-impl.spec.ts` (+edit orchestrator suite), dialog + Workloads banner tests | **done** — merged in `2a552c1`; H1-A SHOULD-FIX closed; updateWorkload returns {name} |
| US2 | adoption Stage 2 | primitives across 19 files; alias removal; selector surface preserved | `appStyles.spec.ts` (+2 guards) | **done** — merged in `069e671` |
| US2b | adoption Stage 2b | RI dialogs on primitives; --pd-border retired (zero consumers) | append-only appStyles guard (merged with US2's) | **done** — merged in `79d3111`, alias retired in `bd7a11b` |
| RG | feature | registry OAuth configure (contract + backend + Settings Registry tab) | rest-client/api-impl specs, Settings/RegistryAuthBanner specs, mock fixtures | **done** — merged in `f626685`; H1-A known limitation closed; Secrets tab stays deferred |
| US3 | adoption Stage 3 | NavPage/DetailsPage + native Table (stable row cache + keyboard-sort headers, both mitigation-proven) | focus-survives-poll test, adapter/cell specs, e2e 27/27 | **done** — merged in `3a6d2f3`; svelte warnings 8 → 5 |
| US4 | adoption Stage 4 | Modal for small confirms + modal-* wide shells; dialog family --thv-* free | dialog focus-restore suites, Playwright pass on all flows | **done** — merged in `ef8ea5b`; adoption complete |
| FR-B | final review | RG false-confirm blocker fixed (source-string matching + stale-window test); openContainerView additivity pin | `Settings.spec.ts` (same-bucket slow apply), `types.spec.ts` pin | **done** — fixed in `923bfe0` |
| FR-A | final review | checkbox focus (WCAG 2.4.7), Escape ownership, in-table headers — all fixed with regression tests | `Workloads.spec.ts` (rowgroup adoption), `WorkloadDetail.spec.ts` (Escape pair) | **done** — fixed in `7cb057a`; NOTEs resolved |
| VP-GLM-1 | visual cycle | MCP row icon (green-when-running) + native nav tabs | icon/nav specs (+13) | **done** — merged in `674bb9d` |
| VP-A | visual cycle | Detail Tools/Configuration tabs + Logs search/copy/refresh | 54 new detail specs | **done** — merged in `d28f599` |
| VP-B | visual cycle | Settings Secrets section + secrets RPCs (upstream-verified) + bulk parity | 26 new tests | **done** — merged in `9282801`; deep link superseded `d7dc077` in `4a958f7` |
| VP-C | visual cycle | Configure source restored, "Image / endpoint" label, fixture parity | registry/table specs (+4) | **done** — merged in `0459ee4` |
| VP-F | visual cycle | page-local nav, accent filter states, opaque modals | appStyles guards (+2), nav specs | **done** — merged in `83a04f5` |
| LUNA 1→2→3 | visual verification | gpt-6-luna: screenshot evidence + delta reports per pass; pass 2 CONVERGED (3 mediums), pass 3 CONVERGED (0 findings) | `docs/research/2026-12-28-visual-pass-{1,2,3}.md` + 97 screenshots | **done** — cycle complete |
| SOL spec | native design | gpt-6.1-sol: source-backed reference spec, 12 discrepancies, 13 acceptance criteria, 53 theme-paired captures | `docs/design/native-reference/spec.md` + `discrepancies.md` | **done** — merged in `e092d9d` |
| TERRA-1 | native design | D02–D05, D07–D09 structural alignment + toolchain scoping | measured gutter/density/height/spacing evidence | **done** — merged in `03654af` |
| GLM wave | native design | D01, D06, D10–D12 refinement + hit-area carryover | 18 new tests (683 frontend) | **done** — merged in `bab15f5` |
| SOL review 1 | acceptance | 93 screenshots; ITERATE on AC03/06/07/09/12 (6 residuals R01–R06) | `acceptance-review-1.md` | **done** — merged in `53743bd` |
| GLM-R | acceptance | R01–R06: error role split, focus rings, private-IP tests, inline glyph, 28px controls, 4px rhythm | 11 new tests (694 frontend) | **done** — merged in `16f87c8` |
| SOL review 2 | acceptance | 101 PNGs; ITERATE narrowed to AC06/AC09 (3 remainders) | `acceptance-review-2.md` | **done** — merged in `6bd859c` |
| GLM-R2 + follow-up | acceptance | detail-tab z-lift, .filters clearance, 6px radius, scroll-origin clearance | Playwright pixel-verified rings | **done** — merged in `b23d925` + `340218e` + `cb5d49f` |
| SOL review 3 | acceptance | 103 PNGs; ITERATE on R08 only (scroll-origin clip) | `acceptance-review-3.md` | **done** — merged in `9b9ad60` |
| SOL review 4 | acceptance | **ACCEPTED** — R08 closed, no regressions, loop complete | `acceptance-review-4.md` | **done** — the native design quality loop is CLOSED |
| B2-01 | B2 | 4 | n/a (spike) | **done** — verified vs upstream v0.80.0 source by coordinator |
| B3-01 | B3 | 5 | n/a (spike) | **done** — verified vs upstream v0.80.0 source by coordinator |
| F3-01 | F3 | 4 | n/a (spike) | **done** — verified vs upstream v0.80.0 source by coordinator; F3-05 cancelled, deferral recorded |

*Remaining rows are added as story files are detailed in
[`stories/`](stories/).*
