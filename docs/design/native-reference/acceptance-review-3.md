# Independent acceptance review 3 — closing pass

**Verdict: ITERATE — AC09 remains open at Refresh catalog.**

**Reviewer:** SOL, lead UI architect; configured model `enmaas-openai/gpt-6.1-sol`.  
**Date:** 2026-12-28. **Reference:** Podman Desktop v1.31.0.  
**Tested merged revision:** `340218e8df1f56d52cd2f0327893df959e668577`.  
**Loaded bundle:** **`media/index-B4HMb8Ve.js`**.  
**Result:** **11 PASS, 1 retained EXCEPTION, 1 FAIL.**

**R02's detail-tab remainder, R07's status-filter clipping and R05's 6px Refresh radius all close.** The lifted detail row stays below the dialog overlay, and its complete ring legitimately crosses the divider without changing detail height. However, the coordinator's additional Refresh top-stroke change **does not resolve that clipping location**: the top horizontal stroke is absent in two independent captures per theme. This is the sole blocking item, recorded as R08 below. Passing tests and the correct computed padding do not override the raw paint evidence.

## Provenance, method and safety

- Read the [specification](spec.md), [AC01–AC13 contract](discrepancies.md#acceptance-criteria), and [review 2](acceptance-review-2.md), including its accepted adjudications. Inspected the complete frontend diff from review 2's `16f87c8` to this merged revision, plus the affected Registry composition.
- Independently verified the live guest at host CDP `http://localhost:9222`, including after explicit-theme reloads: **`index-B4HMb8Ve.js`**, Nav child **`flex flex-row items-end px-5 pt-4 pb-2`**, **10 `.status-tile` elements**, **exactly one `.status-tile-error`**, and Servers **`.filters` computed `padding-top:4px`**. Final post-disconnect verification finds the same bundle and markers.
- Fresh evidence is under [`captures-review-3/`](captures-review-3/): **103 raw PNGs**, all **1440×900**, no resized/composited images or non-PNG files. Includes the complete **40 application + 12 native** required matrix, targeted keyboard/hover/dialog evidence, independent repeats, narrow/short-pane checks and theme restoration.
- Retained physical renderer **1539×958**, existing DPR **1.0954451561**, zoom **0.5**, sidebar approximately **187 CSS px**. Capture emulation produces host approximately **1315×822**, guest **1127×763 CSS px**. Measurements below are CSS px unless explicitly labeled screenshot pixels. Existing zoom rasterizes authored 2px outline and 2px offset to computed **1.82574px each**.
- Reused the prior CDP routines **in memory**, suppressing JSON/log/script writes and updating the bundle gate and actual sort-label measurement. Added only read-only measurement/navigation and raw PNG captures. Two capture-driver setup attempts stopped before their intended additional captures (one indentation error, one guest-attachment race); the latter's `finally` restored theme/route, and the successful repeat verified all scrutiny evidence. Neither was an application failure.
- Themes were selected through host Appearance and the guest reloaded. Effective page/card/detail tokens establish theme, not `html.dark`. Registry order and logs remain dynamic; different entry names are not theme drift. Measured stable shell/title/tab/control geometry has **0.0px** paired deltas for the comparisons recorded below.
- No source edits, dependencies installed, builds, git mutations, pushes, live catalog refresh, workload start/stop/restart/delete, registry Apply, authentication operation, group write or secret write/delete. Dialogs were opened and canceled only. Tests use mocks, not the live server.
- **Restoration:** persisted Appearance **`system`** restored through the host dropdown; [verified capture](captures-review-3/appearance-restored-system-verified-native.png). Both CDP device overrides cleared. A separate post-disconnect probe confirms host **1539×958**, DPR unchanged, guest **`#/`**, MCP Servers → **All** selected, **zero dialogs**, 10 tiles/one error tile. No physical window/zoom/sidebar adjustment was made.

## Per-criterion acceptance

All screenshot stems below are in `captures-review-3/`. Each light/dark pair is compared against its same-theme native analogue; retained adjudications are not silently reopened.

| Criterion | Decision | Evidence and measured result |
| --- | --- | --- |
| **AC01 — Current build** | **PASS** | Merged revision and **B4HMb8Ve** identity above; current Nav, **10 tiles / one error tile**, Servers **4px top padding** live after reload. [All light](captures-review-3/servers-all-light-app.png) / [dark](captures-review-3/servers-all-dark-app.png). |
| **AC02 — One gutter / columns** | **PASS** | Servers title/table, Registry title/results and Settings content start at **19.998px**. Header/body Name/Type/Group/Image/Actions track-origin deltas remain **0.913 / 0.513 / 0.242 / 0.029 / 0.913px**, within 1px. No extra gutter introduced by either clearance change. Servers pair versus [Containers light](captures-review-3/containers-light-native.png) / [dark](captures-review-3/containers-dark-native.png). |
| **AC03 — Rhythm / type** | **PASS** | H1 **16/700/24**, detail title **16/700/20**, detail h2 **14/600** in the secondary detail role; retained 11px/600 uppercase headers, 12px body and 10px state hierarchy. Servers filters **4px gap**, new clearance **4px padding / −4px margin**; Settings shell remains at **y=111.969, h=37.613**, same in both themes. Registry card **16px padding/gap**, list **6px 12px** padding; accepted native **1.997px** sort-glyph separation retained. [Settings light](captures-review-3/settings-connection-light-app.png) / [dark](captures-review-3/settings-connection-dark-app.png), Registry/detail pairs. |
| **AC04 — Density** | **EXCEPTION (retained): 400px catalog only** | Servers content rows remain **48.953px**, authored **48px min / 6px cell padding / 8px separation / 28px header**. Secrets retains separately bounded 48px-minimum rows. Desktop Registry List **48.625px**, ~8px separation; at **400px** it remains **80.618px**, actual two-tier content with both actions rather than empty fixed space. [400 light](captures-review-3/registry-list-400-light-app.png) / [dark](captures-review-3/registry-list-400-dark-app.png). No new density exception. |
| **AC05 — Surfaces** | **PASS** | Page **#f6f6f6 / #222222**, card **#fefefe / #18181b**, detail **#f9fafb / #0f0f11**. Resource strokes/radii remain authored **1px / 8px**, Registry Cards **16px padding/gap**, Secrets has bounded rows without doubled dividers. [Cards light](captures-review-3/registry-cards-light-app.png) / [dark](captures-review-3/registry-cards-dark-app.png), [Secrets light](captures-review-3/settings-secrets-light-app.png) / [dark](captures-review-3/settings-secrets-dark-app.png), native Images/Volumes pairs. |
| **AC06 — Component / equivalent** | **PASS — R05 closed** | Refresh now computes **27.999px height, 28px minimum, 6px radius** in both themes. Cards/List retain 28px/6px action geometry. Inline flex sort label/icon composition, native input shells, separate detail/resource tab roles and the accepted wrapper-span test-ID contract are unchanged. [Focused Refresh light](captures-review-3/focus-refresh-light-app.png) / [dark](captures-review-3/focus-refresh-dark-app.png). This geometry PASS does **not** waive its clipped focus under AC09. |
| **AC07 — Status hierarchy / honesty** | **PASS** | **27.985px** solid tiles, white glyphs, distinct error **#b1380b / #f0561d** and advisory **#b45309 / #f59e0b**. Running green and inactive outline roles remain. Exact ERROR/UNHEALTHY labels and action eligibility unchanged. [Attention light](captures-review-3/servers-attention-light-app.png) / [dark](captures-review-3/servers-attention-dark-app.png). Transition-spinner honesty adaptation and split-tone tests retained. |
| **AC08 — Empty/loading/error** | **PASS** | Centered transition-empty icon/title/body/Clear filter; title remains **16px/400/24**. Clearing restores All with rows. [Empty light](captures-review-3/servers-transitioning-light-app.png) / [dark](captures-review-3/servers-transitioning-dark-app.png), [cleared light](captures-review-3/servers-cleared-light-app.png) / [dark](captures-review-3/servers-cleared-dark-app.png), native Pods pair. Focused tests still distinguish pending first fetch, API failure/retry, actual zero resources and filter exclusion. No live failure fabricated. |
| **AC09 — Focus / hover / disabled** | **FAIL — R08 only** | **R02 and R07 close:** complete detail-tab and status-filter rings in both themes, independently repeated detail focus. Sort/selection/route/row-action/input/dialog keyboard and hover evidence retained fresh; selection Space and sort Enter restored afterward, menus escaped, dialogs canceled. **Refresh catalog's top ring remains absent** despite toolbar 4px/−4px composition. [Filter light](captures-review-3/focus-filter-light-app.png) / [dark](captures-review-3/focus-filter-dark-app.png); [detail light](captures-review-3/focus-detail-tab-light-app.png) / [dark](captures-review-3/focus-detail-tab-dark-app.png); [Refresh repeat light](captures-review-3/focus-refresh-repeat-light-app.png) / [dark](captures-review-3/focus-refresh-repeat-dark-app.png). |
| **AC10 — Full-height details** | **PASS** | Tab-content boundary remains **y=195.739**, available pane **567.421px**, metadata headings **y=227.733**: **31.993px** inset. All four tabs retain detail surface to pane bottom; short Tools still does not expose the page fill. Metadata pitch and multiline growth unchanged. Configuration/Logs short-pane scroll checks retain chrome and controls. [Tools light](captures-review-3/detail-tools-light-app.png) / [dark](captures-review-3/detail-tools-dark-app.png), native Summary pair, short-pane captures. |
| **AC11 — Paired coverage** | **PASS** | Complete fresh **20 app pairs + 6 native pairs**, all required views at 1440×900. Effective roles verified after reload; measured stable title/filter/tab/detail/Refresh boxes have **0.0px paired x/y/w/h deltas**. Dynamic catalog/log differences documented, original persisted mode/route/viewport restored. Coverage is not a waiver for R08. |
| **AC12 — Function preserved** | **PASS** | Independently ran **22 focused files / 528 tests PASS**, exit 0, and full frontend **37 files / 694 tests PASS**, exit 0, against **340218e** in the dependency-equipped primary checkout. No assertions removed/weakened; the only test diff since review 2 adds the Refresh radius guard. Mock-only behavioral coverage includes the five accepted Settings seam tests. Details below. |
| **AC13 — Boundaries** | **PASS** | No Collections/tool inventory introduced; Tools still explicitly says configuration, not discovery; **“Image / endpoint”** retained. Approved **620px** RegistryDetailsDialog unchanged, opened/closed in both themes. Edit retains **five native selects**, opened/canceled with dialog overlay above tabs. [Registry dialog light](captures-review-3/registry-details-dialog-light-app.png) / [dark](captures-review-3/registry-details-dialog-dark-app.png), [Edit light](captures-review-3/edit-dialog-native-selects-light-app.png) / [dark](captures-review-3/edit-dialog-native-selects-dark-app.png). Run/Edit source unchanged. |

## Four-fix evidence and three scrutiny adjudications

### Status-filter clearance — R07 closes

Focused Running is **unselected**, while All retains its underline; this is keyboard focus, not selected-state paint. Both themes measure Running **x=78.122, y=141.538, w=78.093, h=27.999**. Its scroll container is now **y=137.544, h=35.987**, **`padding:4px 8px; margin:-4px 0; gap:4px; overflow:auto`**. The outline's expected vertical extent **137.886–173.189** fits within that box, unlike review 2.

Raw PNGs show complete top/bottom horizontal strokes at screenshot **y=193–194 / 230–231**, spanning **93 pixels** within the measured ring region, plus both vertical strokes, in **both themes**: [light](captures-review-3/focus-filter-light-app.png) / [dark](captures-review-3/focus-filter-dark-app.png). The button geometry/selected underline remains at review 2's coordinates. Filtering/clearing and the existing horizontal overflow declaration are retained.

### 1. Lifted detail-tab row versus dialogs — accepted

The detail row computes **`position:relative; z-index:1; overflow:auto`**. Edit's ancestor is **`position:fixed; z-index:50`**, outside that row's stacking context. In both themes, `elementFromPoint(130,174)` over the Tools tab returns the **dialog presentation backdrop**, not the tab; a sample inside the panel resolves to a dialog descendant. The panel is opaque, the row is faded, and five native selects remain: [overlay light](captures-review-3/overlay-detail-tabs-light-app.png) / [dark](captures-review-3/overlay-detail-tabs-dark-app.png). Escape cancels. The lift does not place tabs above the modal.

At a **240px guest**, keyboard traversal still reaches Logs through the existing **enclosing horizontal scroll** ([light](captures-review-3/detail-tabs-240-light-app.png) / [dark](captures-review-3/detail-tabs-240-dark-app.png)). The inner row itself remains approximately **323px** wide (`clientWidth=scrollWidth=323`), so this evidence is **not** a claim that the inner row independently shrinks to 240px, or a new mobile-layout certification.

### 2. Detail ring crossing the divider — accepted; R02 closes

Tools focus box is unchanged: **x=100.573, y=154.118, w=61.904, h=40.708**. Scroll row remains **x=11.981, y=150.124, w=322.529, h=48.696**. Tab Content still starts at **y=195.739** and retains **567.421px** available height. Maximum paired geometry delta is **0.0px**.

The ring's expected bottom reaches approximately **198.478**, below the divider but within the scroll runway ending **198.820**. It now actually paints there: raw screenshot top **y=207–208** and bottom **y=257–258**, each **76 pixels** across the ring, with both side strokes. Review 2 had no bottom stroke. See [light](captures-review-3/focus-detail-tab-light-app.png) / [dark](captures-review-3/focus-detail-tab-dark-app.png), repeated [light](captures-review-3/focus-detail-tab-repeat-light-app.png) / [dark](captures-review-3/focus-detail-tab-repeat-dark-app.png).

This is the already accepted Settings outcome: a focus ring may cross the divider onto the detail surface. It is **not** an extra selected underline, background-height regression or reason to move the 32px content inset.

### 3. Refresh catalog radius/top stroke — radius accepted, top stroke rejected

The radius fix is real: **6px**, **28px min-height**, measured **27.999px** height, native focus role in both themes. The toolbar also really computes **`padding:4px 0; margin:-4px 0`**. However, **that does not create clearance at the clipping ancestor**. The focused button top and NavPage `overflow-auto` content top are **both y=148.470**. Its top outline must paint between approximately **144.818 and 146.644**, outside that ancestor. The toolbar's own box starts at **144.476**, but its negative margin cancels that runway relative to the parent content box.

The screenshots show a rounded **U**, not a complete ring: [initial light](captures-review-3/focus-refresh-light-app.png) / [dark](captures-review-3/focus-refresh-dark-app.png), independent [repeat light](captures-review-3/focus-refresh-repeat-light-app.png) / [dark](captures-review-3/focus-refresh-repeat-dark-app.png). Pixel scanning confirms the bottom horizontal stroke at **y=237–238**; there is **no corresponding top horizontal stroke**. The underline beneath the label is ordinary link styling, not the missing top focus boundary. **AC06 passes; AC09 cannot pass.**

Raw screenshot RGB is color-profile transformed relative to CSS tokens (e.g. the solid focus pixels sample approximately **100/0/231 light** and **148/107/252 dark**). Stroke measurements used the actual image colors, not an assumption that raw PNG channels exactly equal CSS `#7000ed / #9f78ff`.

## Remaining finding

### R08 — Medium / P2 — provide actual ancestor clearance for Refresh catalog's top focus stroke

- **Violation:** **AC09 / S8**. This is the coordinator-follow-up location, not a reopening of the now-correct R05 radius or closed detail/status-filter fixes.
- **Reproduce without writes:** Registry → Cards; click Cards, then **Tab → List → Tab → Refresh catalog** without pressing Enter. The button is confirmed `:focus-visible` and remains enabled. Reproduced after independent guest reloads in explicit light and dark. The page/content ancestors are at **scrollTop 0**; this is not residual user scroll.
- **Source/composition:** [`packages/frontend/src/app.css:509–512`](../../../packages/frontend/src/app.css) adds padding/negative margin to `.registry-toolbar-row`; [`Registry.svelte:279–304`](../../../packages/frontend/src/routes/Registry.svelte) places it as the first child of a zero-top-padding content wrapper inside NavPage's `overflow-auto`. Toolbar **y=144.476**, button/content clipping edge **y=148.470**. The top stroke is clipped despite the local padding declaration.
- **Required outcome / implementer:** coordinator or GLM must finish the ancestor paint/clearance composition, preserving native geometry, page gutter, catalog spacing, independent Cards/List/filter state and overflow. Verify the **top horizontal stroke in raw paired screenshots**, not merely computed toolbar padding or the 6px-radius test. No live refresh needs to be invoked. No source fix was made by this reviewer.

No other new blocking finding identified in this pass. In particular, **R02/R07 are not still open**, and no speculative modal-stacking defect is assigned.

## Functional verification and changed-test audit

This review worktree has no dependencies. Tests ran in existing dependency-equipped **`/Users/akundu/Desktop/AIOpenShift/toolhive-podman-desktop-extension`**, independently verified at the **same full merged revision**. Its sole pre-existing working-tree modification was **`.vscode/settings.json`**, unchanged after both runs; no application/test source modification was present. No dependency installation, cache/coverage output or source edits were requested. Tests were executed with caching and coverage disabled.

```sh
node node_modules/vitest/vitest.mjs run -c packages/frontend/vite.config.js \
  --coverage=false --cache=false --reporter=verbose \
  Workloads.spec Settings.spec WorkloadDetail.spec serverTable.spec \
  serverTableNameCell.spec serverTableActionsCell.spec StatusTile.spec \
  RowMenu.spec BulkStartDialog.spec Registry.spec RegistryCard.spec \
  RegistryConfigureDialog.spec RegistryDetailsDialog.spec RegistryFilterBar.spec \
  DetailOverview.spec DetailConfiguration.spec DetailTools.spec LogViewer.spec \
  EditConfigurationDialog.spec RunForm.spec appStyles.spec detailRecovery.spec
# 22 files / 528 tests PASS, exit 0; duration 5.34s

node node_modules/vitest/vitest.mjs run -c packages/frontend/vite.config.js \
  --coverage=false --cache=false
# 37 files / 694 tests PASS, exit 0; duration 5.89s
```

The complete diff since review 2 changes only the three focus-clearance locations, Refresh radius and its **additive** appStyles radius assertion. No existing behavior/assertion was removed or weakened. The five Settings behavior tests accepted in review 2 still pass: connect-only false persistence and rollback, private-IP true review/apply, pending-state disabling, and preventing a stale private-IP flag in default-source requests. Workloads still asserts the hard-error/advisory **split** rather than conflation.

Focused coverage also retains search/token/type/group synchronization, accessible sorting, stable-row polling/focus, selection/bulk preview, menu focus/escape, capability gating, registry review/apply, secrets names-only/write/delete/cancel/refresh, detail/configuration/log/recovery and Run/Edit forms. The radius assertion is **not** a paint/ancestor-clipping regression test; R08 survives it. Expected experimental Vite 8/tinro/legacy Svelte notices do not fail either run. This is not a backend or live-write certification.

## Capture matrix and restoration map

Each app stem expands to `STEM-light-app.png` / `STEM-dark-app.png`; native stems to `STEM-light-native.png` / `STEM-dark-native.png`.

- **Servers — 8 pairs:** `servers-all`, `servers-running`, `servers-transitioning`, `servers-stopped`, `servers-attention`, `servers-type-local`, `servers-type-remote`, `servers-group-default`. Native: `containers`, `pods`.
- **Registry — 4 pairs:** `registry-cards`, `registry-list`, `registry-type-local`, `registry-type-remote`. Native: `images`, `volumes`.
- **Settings — 4 pairs:** `settings-connection`, `settings-registry`, `settings-secrets`, `settings-diagnostics`. Native: `preferences-appearance`, `volumes`.
- **Detail — 4 pairs:** `detail-overview`, `detail-tools`, `detail-configuration`, `detail-logs`. Native: `container-detail` with Summary selected.
- **Fresh interaction/supplemental pairs:** `servers-cleared`, `registry-details-dialog`, `focus-route`, `focus-filter`, `focus-selection`, `keyboard-selection-checked`, `focus-sort`, `keyboard-sort-descending`, `focus-rowaction`, `hover-rowaction`, `row-menu-keyboard`, `focus-dialog`, `focus-oauth-input`, `hover-oauth-field`, `focus-detail-tab`, `edit-dialog-native-selects`, `focus-refresh`, `detail-configuration-short-scroll`, `detail-logs-short`, `registry-list-400`, `focus-refresh-repeat`, `focus-detail-tab-repeat`, `overlay-detail-tabs`, `detail-tabs-240`.
- **Three restoration PNGs:** `appearance-restored-system-native`, `appearance-restored-system-final-native`, `appearance-restored-system-verified-native`. The final physical-state probe was performed **after disconnect**, avoiding the earlier routine's emulated pre-detach viewport being mistaken for physical restoration.

## Stop decision

**ITERATE. Blocking list: R08 only — Refresh catalog's top focus stroke, AC09.**

**Closed:** R02 detail bottom stroke; R07 status-filter top/bottom strokes; R05 Refresh radius. **Retained:** all ten prior PASS criteria, the accepted AC04 **80.618px at 400px** content-growth exception, state-error role, wrapper-span test-ID seam, mirrored 2px sort inset, Settings paired/divider geometry, and header/body alignment. AC06 now passes; **AC09 remains the only failed criterion**.

The loop cannot close on padding/radius declarations while a required focus edge is demonstrably absent. No exception was invented and no source was changed to obtain acceptance.

### Completed review checklist

- [x] Read contract/prior adjudications; inspect current merged diff and prove live bundle/markers.
- [x] Capture complete fresh explicit-theme matrix and targeted four-fix evidence.
- [x] Independently repeat detail and Refresh focus; measure ancestor clipping and raw strokes.
- [x] Verify dialog stacking, divider crossing, full-height detail and retained regression criteria.
- [x] Run focused/full frontend suites at exact merged revision; inspect changed assertions.
- [x] Restore original persisted theme mode, route and physical viewport; verify PNGs and edit boundary.
