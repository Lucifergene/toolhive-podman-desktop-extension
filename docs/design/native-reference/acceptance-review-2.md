# Independent acceptance review 2

**Verdict: ITERATE — AC06 and AC09 remain open.**

**Reviewer:** SOL, independent lead UI architect; configured model `enmaas-openai/gpt-6.1-sol`.  
**Date:** 2026-12-28. **Reference:** Podman Desktop v1.31.0.  
**Tested revision:** `16f87c80ac651c74e561a367e523eaffdebf0b3a` (GLM-R, R01–R06).  
**Result:** **10 PASS, 1 recorded EXCEPTION, 2 FAIL.** R01/R03/R04/R06 close; R02/R05 are partially resolved. One additionally identified focus-clipping location is recorded as R07 below.

The second wave materially improves the result: errors are distinct from advisory amber, header selection and sorting have complete rings, sort glyphs are inline, Settings' new scroll/divider composition works, the private-IP behavior seam is tested, and the named spacing residuals are normalized. However, **the detail-tab ring still loses its bottom edge**, and the Servers status-filter ring loses both horizontal edges. Passing tests do not override that live paint evidence.

## Provenance, method and safety

- The live guest at host CDP `http://localhost:9222` serves **`media/index-DLeGV2Oi.js`**. Independently checked after reload in both explicit themes: Nav class **`flex flex-row items-end px-5 pt-4 pb-2`**, **10 `.status-tile` elements**, **exactly one `.status-tile-error`**, and all four sort buttons computed **`display:flex`**. This is the requested current build, not either rejected/prior bundle. The SVG itself may remain `display:block`: its parent flex row now makes it inline with the label.
- All screenshots in [`captures-review-2/`](captures-review-2/) are raw **1440×900** host captures, not resized/composited. Verified **101 PNGs**, no other files in that directory, and no missing required matrix image: **40 application + 12 native matrix PNGs**, with supplemental focus, hover, keyboard, canceled-dialog, narrow/short-pane and restoration captures.
- Main capture guest: **1127×763 CSS px**; effective host viewport during capture approximately **1315×822 CSS px**. Existing DPR **1.0954451561**, zoom **0.5**, sidebar approximately **187 CSS px** retained. Measurements below are CSS px; authored 1px/2px strokes rasterize to approximately **0.913/1.826px** at this existing zoom.
- Reused the review-1 CDP capture/interaction routines **in memory**, changing the output directory and current-bundle gate, and measuring the sort label's actual `.sort-label` contents rather than its whitespace first child. Suppressed their JSON/script/log writes to honor this task's **document + screenshots only** boundary. Numeric evidence is recorded in this document. No source edits, dependency installation, build, git mutation or push occurred.
- Both light and dark were selected through host Appearance, followed by guest reload. Effective tokens establish theme, not `html.dark`. Registry reorders after reload; catalog names and live log/uptime contents are not a whole-image identity test. Matched stable shell/title/tab/control boxes have **0.0px** paired geometry delta in the measured comparisons below.
- Live interactions: navigation, client-side filters, sorting, selection, scrolling, open/cancel dialogs, and host theme changes only. The private-IP wrapper was inspected after changing the **unsaved** source-type selector to URL, then resetting it without Review/Apply. No workload start/stop/restart/delete, registry refresh/submission, sign-in/out, preference toggle, group write or secret write/delete was invoked. Behavior tests use mocks, not the live server.
- Original persisted **`system`** appearance mode restored; see [final Appearance capture](captures-review-2/appearance-restored-system-final-verified-native.png). Final independent post-disconnect probe: host **1539×958**, DPR unchanged; guest **`#/`**, MCP Servers → **All**, **zero dialogs**, 10 tiles/one error tile. That is this run's original physical renderer viewport, not review-1's historical 1753×958. CDP emulation was cleared and no physical window/zoom/sidebar adjustment was made.

## Per-criterion acceptance

Every screenshot stem below is under `captures-review-2/`; `light` and `dark` links are same-theme evidence, not cross-theme visual comparisons.

| Criterion | Decision | Evidence and measured result |
| --- | --- | --- |
| **AC01 — Current build** | **PASS** | Revision above; **`index-DLeGV2Oi.js`**, current gutter/Nav marker, **10 status tiles / exactly one error-role tile**, four **flex** sort buttons after theme-specific reload. [Servers light](captures-review-2/servers-all-light-app.png) / [dark](captures-review-2/servers-all-dark-app.png). |
| **AC02 — One gutter / columns** | **PASS** | Titles and Servers table / Registry collection / Settings content start at **19.998px**. Name/Type/Group/Image/Actions header-to-body track-origin deltas **0.913 / 0.513 / 0.242 / 0.029 / 0.913px**, all within 1px. Sort text begins at its header track origin, not a newly padded button inset. Compare Servers pair with [native Containers light](captures-review-2/containers-light-native.png) / [dark](captures-review-2/containers-dark-native.png). Scrollbar reservation is not a second gutter. |
| **AC03 — Rhythm and type** | **PASS — R06 closed** | Settings tabs **4px gap / 8px 12px padding**, Servers filters **4px gap**, status row **4px gap / 4px top margin**, Registry toolbar-left **12px gap**. H1 remains **16/700/24**, detail title **16/700/20**; headers **11/600 uppercase**, body **12**, state **10**, detail h2 **14/600** in the detail-secondary role. [Settings light](captures-review-2/settings-connection-light-app.png) / [dark](captures-review-2/settings-connection-dark-app.png), Registry/Servers/Detail pairs. Mirrored sort-icon **2px** internal adjudicated below. |
| **AC04 — Density** | **EXCEPTION (retained): 400px catalog only** | Servers measured content row **48.953px**, authored 48px minimum / 6px cell padding / 8px row separation / 28px header; the slightly taller content follows the normalized name/status spacing. Secrets' 48px minimum, 6px padding and 8px separation retained. Desktop Registry List **48.625px**, **8px** gap. At 400 CSS px, List again measures **80.618px**, with two occupied tiers and both actions, not empty fixed height. [Narrow light](captures-review-2/registry-list-400-light-app.png) / [dark](captures-review-2/registry-list-400-dark-app.png). Review-1's accepted **80.6px** exception remains unchanged. |
| **AC05 — Surfaces** | **PASS** | Card/row **#fefefe / #18181b**, page **#f6f6f6 / #222222**, detail **#f9fafb / #0f0f11**; authored 1px resource strokes, **8px radius**, Registry Cards **16px padding/gap** retained. Secrets remains separately bounded rows without doubled dividers. [Registry Cards light](captures-review-2/registry-cards-light-app.png) / [dark](captures-review-2/registry-cards-dark-app.png), [Secrets light](captures-review-2/settings-secrets-light-app.png) / [dark](captures-review-2/settings-secrets-dark-app.png), native Images/Volumes pairs. |
| **AC06 — Component / exact equivalent** | **FAIL — R05 remainder** | **R04 closes:** label and 11px SVG share one flex row. Private-IP ID is restored as an explicitly documented wrapper contract; native input/Checkbox accessibility remains. Cards/List now **28.0px / 6px radius**; Refresh catalog now **28.0px** but still **0px radius**, versus native non-tab Button's 6px, including `type="link"`. No agreed equivalence exception covers this remaining geometry. [Registry light](captures-review-2/registry-list-light-app.png) / [dark](captures-review-2/registry-list-dark-app.png). Focus composition is separately failed under AC09. |
| **AC07 — Status hierarchy / honesty** | **PASS — R01 closed** | Error tile **#b1380b / #f0561d**, unhealthy/advisory tile **#b45309 / #f59e0b**, white contrast glyph, both **27.985px**. Error text also has the distinct error role; exact ERROR/UNHEALTHY labels remain. Running green/inactive neutral unchanged. [Attention light](captures-review-2/servers-attention-light-app.png) / [dark](captures-review-2/servers-attention-dark-app.png). Transition-spinner honesty adaptation retained; transitions tested without manufacturing live state. |
| **AC08 — Empty/loading/error separation** | **PASS** | Centered transition-empty icon/title/body/Clear filter remains; title **16px/400/24**. Clearing restores All. [Transition empty light](captures-review-2/servers-transitioning-light-app.png) / [dark](captures-review-2/servers-transitioning-dark-app.png), [cleared light](captures-review-2/servers-cleared-light-app.png) / [dark](captures-review-2/servers-cleared-dark-app.png), native Pods pairs. Focused tests still prove pending-first-fetch, errors/retry, real zero resources, text/type/group exclusion and clearing all filters. No live API failure fabricated. |
| **AC09 — Focus / hover / disabled** | **FAIL — R02 remainder + R07** | Sort and selection now have **complete** native-role 2px/2px rings; Settings tabs also complete. Detail tabs recover the top but **not the bottom** edge. Servers status filters retain only vertical ring edges. Both defects reproduced twice per theme; numeric evidence below. Route/input/dialog/row-action keyboard, hover, menu ArrowDown/Escape, selection Space and sort Enter exercised without writes. [Detail focus light](captures-review-2/focus-detail-tab-light-app.png) / [dark](captures-review-2/focus-detail-tab-dark-app.png), [filter focus light](captures-review-2/focus-filter-light-app.png) / [dark](captures-review-2/focus-filter-dark-app.png). |
| **AC10 — Full-height details** | **PASS** | All four tabs retain the surface to the pane bottom. Tab-content boundary **y=195.739**, pane **567.421px**, section heading **y=227.733**: **31.993px** inset. Metadata remains approximately **22px** pitch; multiline content grows. Short Tools stays full-height; Configuration and Logs short-pane scroll checks retain chrome/controls. [Tools light](captures-review-2/detail-tools-light-app.png) / [dark](captures-review-2/detail-tools-dark-app.png), native Summary pair and short-pane captures. This does not waive the ring occlusion at that boundary. |
| **AC11 — Paired coverage** | **PASS** | Fresh **20 application pairs + 6 native pairs**, all **1440×900**, no required matrix omissions. Effective theme tokens and measured stable tab/shell/control geometry agree, **0.0px paired deltas** for the scrutiny comparisons. Dynamic Registry/log caveat and physical-state restoration recorded above. Coverage PASS does not waive visual FAILs. |
| **AC12 — Function preserved** | **PASS — R03 closed** | Independently reran **22 focused files / 528 tests PASS**, exit 0; full frontend **37 files / 694 tests PASS**, exit 0, on the exact same revision in dependency-equipped `glm-r-residuals`. **All five new Settings behavior tests pass**. Workloads' old conflation test now explicitly asserts the **split**, including negative opposite-class assertions. No prior Settings behavioral assertion deleted or weakened; details below. |
| **AC13 — Boundaries retained** | **PASS** | No Collections/tool inventory invented; Tools' configuration-not-discovery explanation and **“Image / endpoint”** retained. Approved **620px RegistryDetailsDialog** unchanged, opened/closed in both themes. Native Run/Edit selects preserved; Edit opened/canceled in both themes. [Registry dialog light](captures-review-2/registry-details-dialog-light-app.png) / [dark](captures-review-2/registry-details-dialog-dark-app.png), [Edit light](captures-review-2/edit-dialog-native-selects-light-app.png) / [dark](captures-review-2/edit-dialog-native-selects-dark-app.png), Tools pairs and focused tests. |

## Five requested scrutiny adjudications

### 1. Both tab rows / Settings divider-shell geometry

**Settings restructure accepted; detail paint fix incomplete.** The same coordinates were measured in both themes, with **maximum paired x/y/w/h delta 0.0px**:

| Element | x | y | width | height |
| --- | ---: | ---: | ---: | ---: |
| Settings divider shell, Connection section | 19.998 | 111.969 | 1087.400 | 37.613 |
| Settings inner scroll row | 16.004 | 107.976 | 1095.388 | 44.688 |
| Settings first tab | 19.998 | 111.969 | 144.604 | 36.700 |
| Settings Registry tab | 168.596 | 111.969 | 70.505 | 36.700 |
| Detail scroll row | 11.981 | 150.124 | 322.529 | 48.696 |
| Detail Overview tab | 15.975 | 154.118 | 84.597 | 40.708 |
| Detail Tools tab | 100.573 | 154.118 | 61.904 | 40.708 |
| Detail content boundary/pane | 0.000 | 195.739 | 1127.396 | 567.421 |

Settings' **4px padding / −4px margin** is now confined to the inner scroll row; the outer divider remains correctly placed. Its full focus ring is visible across the divider: [light](captures-review-2/focus-settings-tab-light-app.png) / [dark](captures-review-2/focus-settings-tab-dark-app.png). Registry Settings reserves its normal scrollbar, making the shell 1073.707px wide in **both** themes; that content-driven width change is not theme drift.

The detail row has comparable inner clearance, but the later detail surface still covers the bottom ring where it extends beyond the divider shell. Geometry equality alone does not establish unclipped paint; see R02.

### 2. Sort-header label origin versus body columns

**Accepted.** Actual Name label origin **x=75.982**, body Name cell/status-tile track **x=76.895**: **0.913px** delta. Type **314.184/314.698**, Group **477.232/477.474**, Image **640.279/640.251**, Actions **968.713/967.800**. The Name text block is intentionally to the right of the status tile; comparing the header against the resource-name text after that icon would conflate internal composition with column alignment. No new inset was introduced by the flex button.

Name label text **y=185.099, h=13.693**; icon **y=186.925, h=10.997**, in a common **16.489px-high** flex control. Their vertical extents overlap instead of stacking. Same geometry in both themes. [Keyboard sort light](captures-review-2/keyboard-sort-descending-light-app.png) / [dark](captures-review-2/keyboard-sort-descending-dark-app.png) shows the retained keyboard mechanism and descending glyph; Enter was pressed again to restore ascending.

### 3. Error token `--pd-state-error`

**Accepted as the correct available host semantic role.** The v1.31.0 status family does not define `--pd-status-error`; spec S5 explicitly names the general **state-error** role for a real error distinct from warning/stopped. Runtime values are **#b1380b light / #f0561d dark**, independently different from degraded **#b45309 / #f59e0b**. `StatusTile.svelte:41` uses that actual host variable, not a guessed pseudo-token. Tile geometry and contrast role remain native-sized. This does not rewrite shared backend taxonomy, exact labels or action eligibility. No broader accessibility-contrast certification is implied.

### 4. R03 wrapper-span test-ID contract

**Accepted as a documented replacement seam, not as an input-element identity claim.** `Settings.svelte:897–911` explicitly restores **`registry-allow-private-ip` on a SPAN** because the library Checkbox does not forward rest props. Live light/dark probes find that span containing one enabled, initially unchecked checkbox and the accessible **“Allow private IP addresses”** name: [light](captures-review-2/private-ip-wrapper-light-app.png) / [dark](captures-review-2/private-ip-wrapper-dark-app.png).

`Settings.spec.ts:498–504` correctly uses `within(wrapper).getByRole('checkbox', { name: ... })`; it does not call `toBeChecked()` on the wrapper or pretend the span is focusable. Old callers requiring an input at the ID would need this documented descendant contract; none was removed to conceal that change. The five passing new behavior tests provide the missing binding/persistence evidence below. No live Apply was used as a substitute.

### 5. Two-pixel sort-glyph inset

**Accepted mirrored native internal, not an AC03 exception requiring arbitrary rounding.** Retained upstream snapshot `sources/packages/ui/src/lib/table/Table.svelte:521` uses **`class="fas pl-0.5"`** on its sort glyph. The adapter's **2px margin-left** is the equivalent label/icon separation: measured Name text right **109.887**, icon left **111.884**, gap **1.997px**. The same glyph family and 11px height remain. This is precisely the library-internal category S1 permits, unlike the retired custom 5/13/14px layout values.

## Remaining findings — review-1 severity/format

### R02 (residual) — Medium — detail-tab bottom focus edge is still occluded

- **What / violated:** **AC09 / S8**. Header selection and sort are fixed; native focus color is fixed; detail tabs are only partially fixed. Their top and sides now paint, but the **bottom horizontal edge is absent**, in both themes.
- **Evidence pair:** [focused Tools light](captures-review-2/focus-detail-tab-light-app.png) / [dark](captures-review-2/focus-detail-tab-dark-app.png). Independently repeated: [light](captures-review-2/focus-detail-tab-repeat-light-app.png) / [dark](captures-review-2/focus-detail-tab-repeat-dark-app.png). Actual click Overview → Tab, not scripted `focus()`; Tools remains unselected, separating focus from selected underline.
- **Metrics / source confirmation:** focused tab **y=154.118, h=40.708**, border bottom **194.827**; authored **2px outline + 2px offset**, measured **1.826 + 1.826**. Its outer bottom should paint to approximately **198.478**, inside the scroll row ending **198.820**. However, the divider shell ends and Tab Content begins at **195.739**; the subsequent full-height detail surface covers the lower edge. In the raw dark PNG, the purple top spans approximately **76 pixels at screenshot y=207–208**; only two side strokes remain through **y=255**, with no purple bottom at **y=256–259**. `WorkloadDetail.svelte:33–45` expands only the inner scrolling `.filters`, preserving the outer shell footprint with negative margins. This is an outer paint-composition issue, not absence of the CSS outline declaration.
- **Change / suggested implementer:** **GLM**, TERRA visual verification. Finish the outer paint/clearance composition while preserving full-height detail, scrolling, 32px content inset and section semantics. Verify all four ring sides in raw screenshots, not only computed styles. No source fix made by this review.

### R05 (residual) — Low — Refresh catalog retains a square action/focus geometry

- **What / violated:** **AC06 / S8** exact-equivalent action geometry remains incomplete. Cards/List now meet **28px / 6px**; Refresh catalog fixes its height but still computes **`border-radius: 0px`**, not 6px. This is not a functional outage.
- **Evidence pair:** [Registry List light](captures-review-2/registry-list-light-app.png) / [dark](captures-review-2/registry-list-dark-app.png); same measured result in independent supplemental light/dark probes. Refresh **h=27.999px, min-height=28px, radius=0px**; Cards/List **h=27.999px, radius=6px**.
- **Source confirmation:** `app.css:506–514` adds shared min-height/display/alignment to `.registry-refresh` but no action radius; `.thv-link` does not supply it. Native snapshot `sources/packages/ui/src/lib/button/Button.svelte:143–164` includes the link variant and adds **`rounded-[6px]` to every non-tab button**. The specification already permits geometry-equivalent markup, so a component swap is not required; an explicit approved link-equivalence exception would also need to be recorded rather than silently calling this 6px.
- **Change / suggested implementer:** **GLM**. Finish the requested equivalent geometry or obtain the named exception. Keep the independent view/filter state and do not invoke a live catalog refresh merely to verify styling.

### R07 (newly identified, pre-existing location) — Medium — Servers status-filter focus still clips both horizontal edges

- **What / violated:** **AC09 / S8**. The keyboard-focused Running filter shows two vertical strokes, not a complete focus boundary. This was visible but not separately called out in review-1's filter capture; it is **not asserted to be a regression introduced by GLM-R**. A second independent sweep must not perpetuate that earlier oversight.
- **Evidence pair:** [filter light](captures-review-2/focus-filter-light-app.png) / [dark](captures-review-2/focus-filter-dark-app.png); repeated [light](captures-review-2/focus-filter-repeat-light-app.png) / [dark](captures-review-2/focus-filter-repeat-dark-app.png). Reproduce: MCP Servers → All, click All, Tab to Running without activating it. The All selected underline remains separate from the Running focus strokes.
- **Metrics / source confirmation:** focused Running **y=141.538, h=27.999** exactly fills `.filters`' **y=141.538, h=27.999** clipping box. Container has **`overflow:auto; padding:0 8px`** and no vertical clearance. The **1.826px outline + 1.826px offset** lies above/below the clipping box, so neither horizontal edge can paint. `Workloads.svelte:60–67` retains this composition; R06 changes the gap only. Both themes have the same geometry and native focus color.
- **Change / suggested implementer:** **GLM/TERRA**. Provide a non-clipped equivalent without breaking the native selected underline, status filtering or horizontal overflow behavior. Source remains untouched here.

## Functional test and changed-test audit

Dependencies are absent in this review worktree. Tests ran in sibling **`glm-r-residuals`**, whose independently checked HEAD is the **same full revision** above and whose working tree remained clean before/after testing. Coverage and Vitest result caching were disabled; no dependencies installed and no tests/source edited.

```sh
node node_modules/vitest/vitest.mjs run -c packages/frontend/vite.config.js \
  --coverage=false --cache=false --reporter=verbose \
  Workloads.spec Settings.spec WorkloadDetail.spec serverTable.spec \
  serverTableNameCell.spec serverTableActionsCell.spec StatusTile.spec \
  RowMenu.spec BulkStartDialog.spec Registry.spec RegistryCard.spec \
  RegistryConfigureDialog.spec RegistryDetailsDialog.spec RegistryFilterBar.spec \
  DetailOverview.spec DetailConfiguration.spec DetailTools.spec LogViewer.spec \
  EditConfigurationDialog.spec RunForm.spec appStyles.spec detailRecovery.spec
# 22 files / 528 tests PASS, exit 0; duration 6.28s

node node_modules/vitest/vitest.mjs run -c packages/frontend/vite.config.js \
  --coverage=false --cache=false
# 37 files / 694 tests PASS, exit 0; duration 5.70s
```

The **five new Settings tests**, all observed passing in the verbose run:

1. Unchecking connect-only persists **false** through the boolean callback.
2. Rejected connect-only change rolls back to persisted state and exposes the error.
3. Private-IP unchecked → checked → Review (no write) → Apply sends **`allow_private_ip: true`**, then resets only after reported confirmation.
4. Checkbox plus review/back actions are disabled during unresolved Apply.
5. Checked private-IP cannot leak into default source requests: wrapper disappears and request is **`{}`**, not a stale true flag.

Existing untouched-false request and review/apply assertions remain. `git diff HEAD^ HEAD -- Settings.spec.ts` is additive for these five tests; no prior behavior removed. `Workloads.spec.ts:259–278` now asserts **error has `error` and NOT `warning`**, advisory unhealthy/unknown/unauthenticated/policy statuses have **`warning` and NOT `error`**, and auth_retrying has neither. That is the required **SPLIT**, not the previous conflation. StatusTile/name-cell/detail/recovery suites similarly distinguish hard failure and advisory; transitions still never claim confirmed running.

The focused suites also retain search/token/type/group synchronization, keyboard sorting/aria-sort, stable-row polling focus, selection/bulk preview, menu keyboard/focus return, capability gates, Registry review/apply and blank-auth semantics, secret names-only/write/delete/cancel/refresh, detail recovery/configuration/log/copy and Run/Edit form behavior. Expected toolchain notices (experimental Vite 8 support, tinro Svelte exports and legacy Svelte syntax) did not fail either run. No new functional blocker observed; this is not a backend/e2e write certification.

## Complete fresh matrix / comparison map

Each application stem expands to `STEM-light-app.png` and `STEM-dark-app.png`. Native stems expand to `STEM-light-native.png` / `STEM-dark-native.png`.

- **Servers, 8 pairs:** `servers-all`, `servers-running`, `servers-transitioning`, `servers-stopped`, `servers-attention`, `servers-type-local`, `servers-type-remote`, `servers-group-default`. Native: `containers`; empty: `pods`.
- **Registry, 4 pairs:** `registry-cards`, `registry-list`, `registry-type-local`, `registry-type-remote`. Native: `images`, `volumes`.
- **Settings, 4 pairs:** `settings-connection`, `settings-registry`, `settings-secrets`, `settings-diagnostics`. Native: `preferences-appearance`, `volumes`.
- **Detail, 4 pairs:** `detail-overview`, `detail-tools`, `detail-configuration`, `detail-logs`. Native: `container-detail` with Summary selected.
- **Interaction pairs:** `focus-route`, `focus-filter`, `focus-selection`, `keyboard-selection-checked`, `focus-sort`, `keyboard-sort-descending`, `focus-rowaction`, `hover-rowaction`, `row-menu-keyboard`, `focus-dialog`, `focus-oauth-input`, `hover-oauth-field`, `focus-detail-tab`, `edit-dialog-native-selects`; extra `focus-settings-tab`, `private-ip-wrapper`, `focus-detail-tab-repeat`, `focus-filter-repeat`.
- **Supplemental pairs:** `servers-cleared`, `registry-details-dialog`, `registry-list-400`, `detail-configuration-short-scroll`, `detail-logs-short`.
- **Restoration:** `appearance-restored-system-native.png`, `appearance-restored-system-final-native.png`, `appearance-restored-system-final-verified-native.png`. Final independent post-disconnect state is reported above, rather than mistaking the emulated pre-detach viewport for physical restoration.

Effective token pairs: page **#f6f6f6 / #222222**; card **#fefefe / #18181b**; detail **#f9fafb / #0f0f11**; error **#b1380b / #f0561d**; degraded **#b45309 / #f59e0b**; focus **#7000ed / #9f78ff**; detail selected text **#464649 / #fff**, underline **#8e51ff / #e7e7e7**; resource-filter underline **#7000ed / #9f78ff**; resting input stroke **#aaabac / #4a4b4f**, hover stroke **#8e51ff / #fff**.

## Stop decision

**ITERATE. Blocking list:** **R02 residual** (detail-tab bottom focus edge, AC09); **R07** (Servers status-filter top/bottom focus edges, AC09); **R05 residual** (Refresh catalog 0px versus required 6px action radius, AC06 — low severity, fix or explicit named equivalence approval).

**Closed:** R01 status semantics, R03 required behavior/test-ID evidence, R04 inline glyph composition, R06 named spacing residuals. R02's header sort/selection and native focus-role portions pass; Settings' divider-shell restructure passes. R05's Cards/List and Refresh hit-height portions pass. Previously passing **AC01/02/05/08/10/11/13 remain passing**, and **AC03/07/12 now pass**. The accepted transition-spinner honesty adaptation and **400px List 80.618px content-growth exception** remain intact.

No source or git mutations were made. The only review-worktree additions are this document and its PNG evidence. **Focus visibility is not a plateau waiver**, and no coordinator exception was invented to turn this into ACCEPTED.

### Completed review checklist

- [x] Read stop contract and review-1 findings/exceptions; verify current bundle/markers after reload.
- [x] Capture full paired matrix and targeted six-fix/scrutiny evidence; measure effective roles/geometry.
- [x] Independently repeat unresolved focus and geometry observations; distinguish source changes from actual paint.
- [x] Run focused and full frontend suites at exact revision; audit new Settings tests and Workloads split assertion.
- [x] Retain approved boundaries/exceptions; identify remaining findings without editing source.
- [x] Restore original appearance mode, route and physical viewport; verify artifact dimensions and source cleanliness.
