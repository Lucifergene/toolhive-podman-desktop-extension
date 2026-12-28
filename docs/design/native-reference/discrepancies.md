# Discrepancies and acceptance criteria

**Bar:** visually first-party Podman Desktop v1.31.0.  
**Result:** **12 source-corroborated visual findings: 1 high, 8 medium, 3 low.**  
**Primary allocation:** **TERRA 7**, **GLM 5**. All findings are recommendations, not source changes made in this task.

## G0 — baseline/build provenance gate (not counted as a design defect)

The [specification's provenance evidence](spec.md#baseline-provenance-gate--do-not-mistake-an-old-bundle-for-current-source) proves the live Nav predates current source. The captured full-width route divider / 8px Nav inset is consequently **not** a request to redo the already-recorded visual-pass-3 fix. The same caution applies to inherited Modal fixes: no old defect should be reopened merely because an older installed bundle still renders it.

Before implementation triage, load a known-current build and repeat the affected captures. If a finding no longer reproduces, close it with fresh evidence; do not make speculative changes. **Compilation is not the visual acceptance test.** The source references below make these findings stronger than screenshot-only guesses, but they do not remove the build gate.

Severity definitions: **high** = a major visual affordance or hierarchy failure on a core screen; **medium** = persistent, immediately noticeable departure from native structure, density or semantic surfaces; **low** = localized typography, token or glyph refinement. These are visual severities, not claims of functional outages.

## Prioritized findings

### D01 — High — editable Settings fields visually disappear into static content

- **Owner: GLM.** Criterion: **S4 search/input composition; S5 input roles; S8 input affordance**. Acceptance: AC06, AC09.
- **Evidence pair:** [Settings Registry light](captures/settings-registry-light-app.png) ↔ [native Preferences light](captures/preferences-appearance-light-native.png); [Settings Registry dark](captures/settings-registry-dark-app.png) ↔ [native Preferences dark](captures/preferences-appearance-dark-native.png). Native controls retain visible strokes; Client ID / Audience and the source selector in the extension read as unbounded blank space or plain text.
- **Source confirmation:** `packages/frontend/src/routes/Settings.svelte:755–814` uses bare input/select elements without native field styling. Native `ui/inputs/Input.svelte:89–114` supplies the missing resting stroke, focus/hover background and text roles. The unstyled browser checkbox at Settings `719–726` also differs from the host Checkbox family.
- **Change:** use library Input / appropriate dropdown or token-equivalent shells for the public OAuth/source fields; use the library Checkbox or exact equivalent for connect-only. Keep visible labels. This is not a request to change the deliberately native RunForm/EditConfigurationDialog selects.
- **Functional risk — extra tests required:** preserve bindings, blank-field clearing semantics, scopes parsing, field labels, capability gates, review-before-apply, connect-only persistence and all asynchronous apply/sign-in states. Do **not** submit any changes merely to verify appearance against the live server.

### D02 — Medium — Servers toolbar and table carry a second page gutter

- **Owner: TERRA.** Criterion: **S1 single 20px gutter; S3 aligned header/body**. Acceptance: AC02, AC03.
- **Evidence pair:** [Servers All light](captures/servers-all-light-app.png) ↔ [Containers light](captures/containers-light-native.png), and the corresponding [dark app](captures/servers-all-dark-app.png) / [dark native](captures/containers-dark-native.png). Native row edges align with the title's page gutter; extension rows/search start another approximately 20 CSS px inward. The extension's row right edge also stops short of the header actions.
- **Source confirmation:** `Workloads.svelte:11–17,74–81` adds `.table-controls` padding and `.page-content` padding around the library's own `mx-5` Table (`serverTableAdapter.svelte:15–21`). Native `NavPage.svelte:30–60` and `Table.svelte:481–484` each have distinct ownership rather than two page-padded wrappers.
- **Change:** remove the duplicate wrapper inset and compose the search/filter row through the native search/bottom-actions pattern or a geometry-equivalent arrangement. Keep the actual resource columns aligned with their custom header. This does not require removing the type/group controls.
- **Functional risk:** preserve search-token synchronization, type/group filtering, accessible sorting, responsive hidden columns, selection and polling focus stability. Do not replace the table adapter wholesale.

### D03 — Medium — an empty status result is presented as a notification strip

- **Owner: TERRA.** Criterion: **S7 centered empty-result hierarchy**. Acceptance: AC08.
- **Evidence pair:** [Starting / stopping light](captures/servers-transitioning-light-app.png) ↔ [native empty Pods light](captures/pods-light-native.png); [dark app](captures/servers-transitioning-dark-app.png) ↔ [dark native](captures/pods-dark-native.png). The extension shows a small accent-bordered callout at the top of a largely empty page, rather than the native centered resource icon/title/action pattern.
- **Source confirmation:** `Workloads.svelte`'s empty filtered branch renders `.callout` using `STATUS_FILTER_EMPTY_LABELS`; native `EmptyScreen.svelte:63–102` and `FilteredEmptyScreen.svelte:35–41` separate emptiness from feedback.
- **Change:** retain the truthful state-specific message, add the native empty-state composition and an appropriate Clear filter action. Keep API failure/recovery and real bulk-result feedback as feedback, not empty states.
- **Functional risk:** Clear filter must reset status/search/type/group consistently; never show “no servers” while initial loading or an API failure is unresolved. The Tools configuration/discovery explanation is not affected.

### D04 — Medium — detail background ends at content height

- **Owner: TERRA.** Criterion: **S4 flexible DetailsPage; S6 full-height detail surface**. Acceptance: AC10.
- **Evidence pair:** [Overview dark](captures/detail-overview-dark-app.png) ↔ [native Detail dark](captures/container-detail-dark-native.png); [Tools light](captures/detail-tools-light-app.png) ↔ [native Detail light](captures/container-detail-light-native.png). Overview and especially Tools paint a short detail-background rectangle, then abruptly expose the page background below it. Native Summary fills the entire remaining pane.
- **Source confirmation:** `App.svelte:55–57` nests flexible, scrolling content without a guaranteed full-height detail chain; `WorkloadDetail.svelte:139–144,512,569` supplies content-sized sections inside library `DetailsPage`, whose inner surface relies on `h-full` (`ui/layouts/DetailsPage.svelte:47–50`).
- **Change:** make the page/detail flex-height chain explicit (`min-height:0` where necessary), and let the detail surface fill remaining space while keeping a deliberate scrolling region. No artificial fixed 900px page height.
- **Functional risk:** keyboard reachability and scrolling with long config values/logs; small-window and overflow behavior; dialog positioning and header visibility. Both short Tools and long Configuration must work.

### D05 — Medium — detail body starts against the tabs, while metadata rows are too loose

- **Owner: TERRA.** Criterion: **S1 detail top inset; S2/S3 native metadata density**. Acceptance: AC03, AC10.
- **Evidence pair:** [Overview light](captures/detail-overview-light-app.png) ↔ [native Detail light](captures/container-detail-light-native.png), [Configuration dark](captures/detail-configuration-dark-app.png) ↔ [native Detail dark](captures/container-detail-dark-native.png). The extension's heading almost touches the tab divider, but ordinary definition-list rows then have about 30px pitch rather than native Summary's approximately 22px single-line pitch.
- **Source confirmation:** `WorkloadDetail.svelte:139–144` explicitly sets zero top padding. `DetailOverview.svelte:6–10` and `DetailConfiguration.svelte:6–10` use 12px grid gaps. Native `ContainerDetailsSummary.svelte:35` + `DetailsTable.svelte:12` provide a 32px content-block top inset; `DetailsCell.svelte:23` supplies 4px top padding on 18px body lines.
- **Change:** use 32px top inset for metadata sections, 20px page gutters, and approximately 22px single-line metadata pitch; permit row growth for endpoints, environment-key lists and wrapped values. Align label/value columns consistently; do not shrink multiline content into fixed rows.
- **Functional risk:** copy-endpoint controls, long URLs/keys/references, keyboard focus and responsive label stacking. No values, secret references or recovery actions may disappear.

### D06 — Medium — status glyph hierarchy is much weaker than native resource status

- **Owner: GLM**, with TERRA verifying the result. Criterion: **S4 StatusIcon composition; S5 status pairings**. Acceptance: AC07.
- **Evidence pair:** [Servers All dark](captures/servers-all-dark-app.png) ↔ [Containers dark](captures/containers-dark-native.png), [attention light](captures/servers-attention-light-app.png) ↔ [Containers light](captures/containers-light-native.png). Native running resources have a contrast glyph on a roughly 28px filled state tile; the extension uses a tiny thin green/gray glyph on the name line. Error/unhealthy rows share the same neutral glyph as stopped rows, with error text folded into the advisory warning tone.
- **Source confirmation:** `serverTableNameCell.svelte:15–25,45–53,102–119` and `WorkloadDetail.svelte:118–127`; native `StatusIcon.svelte:18–39`, `ContainerColumnStatus.svelte:18–21` and color-registry status/state roles.
- **Change:** retain the MCP glyph and exact reported status text, but put it in native StatusIcon/token-equivalent geometry with appropriate running/inactive/degraded/error visual roles. The label/status text should align as a block alongside the status tile, rather than placing the secondary line under the icon. A new functional status filter/column is not required.
- **Functional risk:** **visual mapping only**—do not change backend statuses, recovery logic or start/stop eligibility. Cover running, stopped, transitions, unhealthy, error and unauthenticated states; never present a transition as confirmed running.

### D07 — Medium — Registry cards use the page surface and off-rhythm geometry

- **Owner: TERRA.** Criterion: **S1 rhythm; S5/S6 card surface family**. Acceptance: AC03, AC05.
- **Evidence pair:** [Registry cards light](captures/registry-cards-light-app.png) ↔ [Images light](captures/images-light-native.png); [Registry cards dark](captures/registry-cards-dark-app.png) ↔ [Images dark](captures/images-dark-native.png). Catalog cards look like outlined regions cut into the page rather than native resource surfaces, especially in dark mode.
- **Source confirmation:** `app.css:364–385` uses 14px grid gap/padding, 7px radius and `--pd-content-bg`. Native Table uses `--pd-content-card-bg`, 8px radius and the resource border role (`Table.svelte:558`).
- **Change:** preserve the 3→2→1 responsive catalog grid and both views; use card fill/border roles, 8px radius, 16px internal padding and 16px grid gap. These are explicit catalog adaptations, not a claim that Images contains these exact catalog cards.
- **Functional risk:** description clamping, deprecated labels, accessible names, download/configure buttons and More details hit targets; ensure controls do not overlap at the two-column breakpoint.

### D08 — Medium — Registry List remains a tall card stack instead of a compact resource list

- **Owner: TERRA.** Criterion: **S3 list density**. Acceptance: AC04.
- **Evidence pair:** [Registry list light](captures/registry-list-light-app.png) ↔ [Volumes light](captures/volumes-light-native.png), [dark app](captures/registry-list-dark-app.png) ↔ [dark native](captures/volumes-dark-native.png). The current 104px-minimum tiles place metadata and More details on a mostly empty second tier; only about five entries fit where native resource rows fit roughly twice as many.
- **Source confirmation:** `app.css:370–390,431–437` changes the grid to one column but retains card composition and a 104px minimum. Native `Table.svelte:558–608` uses a 48px minimum and 6px vertical cell padding.
- **Change:** make List a real compact row arrangement, 48px minimum / up to 64px for genuine two-line metadata, 8px row separation. Keep the richer layout in Cards. Preserve both existing per-entry actions rather than deleting one to meet density.
- **Functional risk:** keyboard navigation and action naming, long remote endpoints/descriptions, local/remote filtering, deprecated entries and breakpoint behavior. Content-driven row growth is allowed.

### D09 — Medium — Secrets resource rows use a different table/surface grammar

- **Owner: TERRA.** Criterion: **S3/S6 resource collection rows**. Acceptance: AC04, AC05.
- **Evidence pair:** [Secrets light](captures/settings-secrets-light-app.png) ↔ [Volumes light](captures/volumes-light-native.png), [dark app](captures/settings-secrets-dark-app.png) ↔ [dark native](captures/volumes-dark-native.png). Secrets has unfilled top/bottom ruled rows, doubled separators across gaps and actions positioned far from the right edge; native simple collections use bounded rounded rows and a right action rail.
- **Source confirmation:** `Settings.svelte:26–55,945–975` uses a separate plain HTML table and page fill. Native `VolumesList.svelte:252` delegates resource row composition to Table.
- **Change:** use native Table or token-equivalent card rows, 11px/600 headings, 48px minimum row height and 8px separation; right-align the action rail. Keep names monospaced if useful, and retain explicit Replace/Delete labels rather than adding unrequested behavior.
- **Functional risk — extra tests required:** secrets must remain **names-only**; no stored value read/display; confirmations, cancellation, focus return, post-write/delete refresh and in-progress gating must remain intact. A visual component change must not issue writes.

### D10 — Low — custom typography diverges from native weight/line-height roles

- **Owner: GLM.** Criterion: **S2 typography**. Acceptance: AC03.
- **Evidence pair:** [Settings Connection light](captures/settings-connection-light-app.png) ↔ [Containers light](captures/containers-light-native.png); [Overview dark](captures/detail-overview-dark-app.png) ↔ [native Detail dark](captures/container-detail-dark-native.png).
- **Source/measurement confirmation:** Settings h1 is 16px/600 (`Settings.svelte:613`) versus native 16px/700; captured NavPage extension titles compute to 22.4px line-height versus native 24px; `serverTableNameCell.svelte:27–30` uses custom 550 weight versus native normal-weight resource names. Overview/Configuration headings use default foreground rather than native detail section-title accent.
- **Change:** align computed weights/line-heights and detail section-title roles with S2, without changing text sizes already correct or making all Settings headings purple. Reuse a shared role rather than adding isolated per-page overrides.
- **Functional risk:** low; retain heading levels, programmatic route-heading focus and readable wrapping. Do not suppress visible keyboard focus to remove a screenshot artifact.

### D11 — Low — detail tabs use custom accent-selected text rather than native detail-tab roles

- **Owner: GLM.** Criterion: **S4 distinct filter/detail tab patterns; S8 selected state**. Acceptance: AC06, AC09.
- **Evidence pair:** [Configuration dark](captures/detail-configuration-dark-app.png) ↔ [native Detail dark](captures/container-detail-dark-native.png). Native Summary's selected text/underline is bright neutral in dark mode; the extension's selected Configuration text/underline remains resource-filter purple.
- **Source confirmation:** `WorkloadDetail.svelte:33–46` hardcodes its local state to `--thv-accent`; native `ContainerDetails.svelte:91–107` uses `Tab`, with `Tab.svelte:10–22` consuming `--pd-tab-*`.
- **Change:** preserve button-driven local tabs if that avoids routing changes; use detail-tab text/highlight/hover roles and the native 16px horizontal tab inset. Do **not** “fix” accent-colored inactive **resource filter** buttons: those are correctly native.
- **Functional risk:** selected-state announcements, keyboard focus, deep-linked Logs and section-switch state. No URL-model redesign is necessary.

### D12 — Low — row-action and sort glyphs use a visibly different icon language

- **Owner: GLM.** Criterion: **S3 heading alignment; S8 consistent compact actions**. Acceptance: AC06, AC09.
- **Evidence pair:** [Servers All light](captures/servers-all-light-app.png) ↔ [Containers light](captures/containers-light-native.png), [dark app](captures/servers-all-dark-app.png) ↔ [dark native](captures/containers-dark-native.png). The extension's outline play/stop/restart glyphs and tiny Unicode sort marks differ from the solid native compact actions and aligned sort indicators.
- **Source confirmation:** `serverTableActionsCell.svelte:35–42,73–94` uses hand-drawn stroke-only SVGs; `serverTableAdapter.svelte:78–81,248–251` uses 9px text arrows. Native `Table.svelte:520–526` uses the host sort icon family.
- **Change:** use the host icon family or exact shape/weight equivalents while retaining 28px action hit areas and existing hover/disabled tokens. Replace sort glyphs only, **not** the accessible custom sorting mechanism.
- **Functional risk:** preserve `aria-label`, `aria-sort`, Start/Stop mutual exclusion, Restart disabling, overflow-menu keyboard handling and `stopPropagation` behavior. Do not wire a new handler as part of the glyph swap.

## Acceptance criteria

These criteria are the implementation loop's stop contract. They are **not marked passed by this read-only review**.

1. **AC01 — Current-build evidence.** Record tested source revision and loaded bundle identity; verify a known-current Nav class/other build marker before accepting screenshots. Repeat all affected views after a webview reload. An old installed bundle cannot close or reopen findings.
2. **AC02 — One page gutter.** Titles, table/card outer edges and action groups use the native **20 CSS px** page gutter, with no duplicated 20px inset. Compare CSS bounding boxes within **1px** after subtracting the host/sidebar and necessary extension-nav origin; header/body columns stay aligned within **1px**.
3. **AC03 — Measured rhythm and type.** Non-library layout gaps/padding use the S1/S6 4px rhythm; documented library 2px/5px internals are exempt. Verify h1 **16px/700** (NavPage 24px line-height, detail title 20px), table headers **11px/600 uppercase**, body **12px**, secondary labels **10–11px**, and detail section headings **14px/600** with the correct role. Record exceptions rather than declaring every existing pixel value native.
4. **AC04 — Resource-list density.** Servers/Secrets rows use **48px minimum**, **8px separation**, **6px vertical content-cell padding** and **28px header rows**, with no forced clipping. Registry List uses **48px minimum**, normally no more than **64px** for two-line content; larger rows require actual wrapping/content evidence, not empty fixed space.
5. **AC05 — Native surfaces.** Resource rows/cards resolve to `--pd-content-card-*`, 1px resource border, 8px radius; page and detail surfaces resolve to their distinct native roles. Catalog cards use 16px padding/gaps. No opaque control or populated row unintentionally inherits the page fill, and no doubled row dividers remain.
6. **AC06 — Component or exact equivalent.** Every visible interactive pattern uses the appropriate ui-svelte component **or documented token/geometry-equivalent markup** where event/prop compatibility requires it. Verify native 28px action minima, 6px button radius, input resting/focus affordances and the correct **filter-tab versus detail-tab** token family. Library adoption is not a license to lose submit semantics, test IDs or accessible names.
7. **AC07 — Status hierarchy and honesty.** Native-size status tiles and contrast pairings are visible for running/inactive/degraded/error states. Running is green; inactive is neutral; advisory/degraded/error roles remain distinguishable. The exact backend label, transition truthfulness, action eligibility and contextual recovery information are unchanged.
8. **AC08 — Distinct empty/loading/error states.** Empty status/type/group/search results use a centered native icon/title/body/action composition, approximately 55px resource icon and 16px title. Clear filter exits the empty result correctly. Loading/API failure is never reported as no resources; real recovery/bulk feedback remains feedback. Tools continues to say configuration, not discovery.
9. **AC09 — Hover, focus and disabled verification.** In each theme, keyboard-walk representative route tabs, filters, table sort/selection, row actions, one input and one dialog. Visible **2px focus outline / 2px offset** or native input focus treatment, correct hover roles and visible disabled/in-progress states must be retained. Do not rely solely on neutral-state screenshots; attach focus/hover evidence during implementation verification. Cancel dialogs without live writes.
10. **AC10 — Full-height, padded detail pane.** All four Detail tabs retain the native detail background to the bottom of the available pane, including short Tools. Metadata sections start **32px below** the tab content boundary, maintain approximately **22px single-line metadata pitch**, and grow for multiline values. No artificial fixed page height, clipped logs, lost copy controls or inaccessible scroll areas.
11. **AC11 — Theme-paired coverage.** Deliver 1440×900 native/app comparisons in explicit light **and** dark for all eight captured Servers filter states, Registry Cards/List and type filters, all four Settings sections and all four Detail tabs. Reload the guest after theme changes; verify effective host token values and identical layout geometry, allowing **1 CSS px rounding** and content-driven wrapping. Freeze stable data or document dynamic Registry/log differences. Restore the user's original appearance **mode**, zoom and route.
12. **AC12 — Function preserved.** Run focused existing tests for any affected search/filter, keyboard-sort, stable-row polling, selection/bulk preview, menu focus, capability gating, registry review/apply, secret-name/write/delete and detail/config/log interactions. Do not remove or weaken tests to make a library swap pass. Live visual QA must not start/stop workloads, change registry sources, sign in/out or mutate secrets without separate authorization.
13. **AC13 — Approved boundaries retained.** No invented Collections data or tool inventory; retain the configured-filter explanation, “Image / endpoint”, approved 620px RegistryDetailsDialog shell and native Run/Edit selects. Ui-svelte/native styling outranks the old custom mockup, while useful extension navigation/actions remain available.

### Plateau policy

The loop stops when all criteria are evidenced, **or** when improvement has plateaued and the coordinator explicitly accepts the remaining named differences. Plateau is not equivalent to “all passed.”

- **Plateau-risk: AC03** only for secondary spacing/typographic perception after exact sizes/weights are correct; platform font rasterization and non-integer host zoom limit pixel-perfect comparison.
- **Plateau-risk: AC04/AC05** only for catalog-specific composition: no native Containers/Images catalog grid exists, so 3-column card interpretation is a documented adaptation. Row hit areas, token correctness and absence of wasted fixed list space remain measurable.
- **Plateau-risk: AC11** for live item/log identity and content-driven wrapping, not for theme geometry or missing captures. Current Registry reorders after reload; do not mislabel that as visual theme drift.
- **Not plateau waivers:** AC01 provenance, visible form affordances, focus visibility, full-height detail structure, truthful state semantics, secrets boundaries or functionality preservation. A remaining failure here must be explicitly unresolved, not called converged.

## Suggested work split and order

1. **Coordinator / build owner:** satisfy G0/AC01 first. Existing Nav fix may already close the runtime-only discrepancy without code work.
2. **GLM — 5 primary findings:** D01 form affordances first; D06 status component/token mapping; D10 typography; D11 detail-tab roles; D12 glyph substitutions. These are bounded changes with exact library/token targets. TERRA should visually approve D01/D06 after wiring.
3. **TERRA — 7 primary findings:** D02 gutter/toolbar composition; D03 empty state; D04 full-height details; D05 detail padding/density; D07 Registry card surface/rhythm; D08 compact Registry List; D09 Secrets row layout. Tackle D02–D05 before smaller polish: they dominate the first-party impression.
4. **Avoid overlapping files:** TERRA and GLM both touch Settings, WorkloadDetail and shared CSS. Assign separate serial slices or agree explicit style/component boundaries; do not independently rewrite the same file. GLM can wire a TERRA-approved layout afterward, but the primary ownership above counts each discrepancy once.
5. Re-capture theme pairs after each visual batch. Extra functional attention is mandatory for **D01, D02, D06 and D09**, because those fixes touch configuration bindings, polling/selection semantics, status interpretation or secret actions.

**Top five:** D01 invisible Settings controls; D02 double gutters; D03 notification-like empty result; D04 truncated detail surface; D05 detail spacing/density inversion. None requires backend behavior changes.

## Explicit non-findings

- Collections' absence; Tools' configured-filter copy; “Image / endpoint”; ui-svelte styling instead of legacy mockup styling; approved custom 620px RegistryDetailsDialog and native Run/Edit selects.
- The necessary extra extension section-selector row; different domain columns; legitimate light-purple secondary buttons; accent-colored inactive resource-filter text when only one underline is selected; real empty data; genuinely short Diagnostics content; catalog names differing after reload.
- No functional test, contrast audit or dialog interaction pass is claimed here. Those are acceptance work for implementers, not conclusions inferred from screenshots.
