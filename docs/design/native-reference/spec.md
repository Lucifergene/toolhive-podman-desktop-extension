# Native Podman Desktop reference specification

**Reference:** Podman Desktop **v1.31.0**, observed live on 2026-12-28.  
**Purpose:** make ToolHive look like a first-party resource-management page, not reproduce the earlier custom mockup. This is a design reference and review, not an implementation change.

## 0. Authority, evidence and limitations

The order of authority is: native v1.31.0 page composition → the shipped `@podman-desktop/ui-svelte@1.31.0` components and host color roles → the extension's necessary domain-specific content. Native does **not** mean replacing useful extension capabilities with a literal Containers clone.

- Upstream source was fetched from [`containers/podman-desktop`, tag `v1.31.0`](https://github.com/containers/podman-desktop/tree/v1.31.0). Cited paths below are relative to that repository and snapshots are under [`sources/`](sources/). At this tag these resource pages are **not** under `packages/renderer/src/pages/*.svelte`; their actual implementations are the `lib/*/*List.svelte` files cited below.
- This isolated worktree has no `node_modules`. I read the installed library in the sibling `luna-pass-3/node_modules/@podman-desktop/ui-svelte`, confirmed its package version is **1.31.0**, and byte-compared twelve relevant published `.svelte` files with the tag. **All twelve match**; see [`local-library-verification.json`](local-library-verification.json). No dependencies or application sources were changed.
- Captures are genuine live-host screenshots, not a mock API preview. The main matrix has **48 PNGs**, plus four supplemental native references and one theme-restoration PNG. Every PNG is **1440×900**. See [capture index and comparison map](captures.md), [capture log](capture-log.json), and [computed geometry](metrics/).
- Original physical window: **1920×1050**; original renderer inner viewport: **1753×958**; existing zoom setting **0.5**, measured device-pixel ratio **1.0954451561**; sidebar **187 CSS px**. Neither zoom, sidebar width nor physical window size was changed. At the fixed screenshot size the host lays out at approximately **1315×822 CSS px**, with an extension guest approximately **1127×763 CSS px**. Numbers in this specification are **unzoomed CSS px**, not screenshot-pixel measurements.
- Appearance was originally **system**, initially rendering light. Both explicit light and dark modes were captured. **The original persisted `system` mode was restored**, not merely set to light; see [restoration evidence](captures/appearance-restored-system-native.png) and [`theme-restoration.txt`](theme-restoration.txt). Final host route was restored to Volumes. No workloads, secrets, registry sources or extension preferences were mutated.

### Baseline provenance gate — do not mistake an old bundle for current source

The loaded extension is demonstrably older than at least the current `Nav.svelte` change:

- Runtime assets: `media/index-WQa1UDMT.js`, `media/index-BI-mWNTU.css`.
- Observed live Nav child classes: `flex flex-row items-end border-b border-[var(--pd-content-divider)] px-2 pt-4`.
- Checked-out `packages/frontend/src/lib/Nav.svelte:54`: `flex flex-row items-end px-5 pt-4 pb-2`, already borderless and using the page gutter.
- Reviewed worktree HEAD: `901a2ccf642a2e2bac4491843ea7c20e58045f6f`, Orca branch `Lucifergene/sol-spec` derived for this task. No checkout or git mutation was performed.

Therefore these screenshots establish the **currently loaded baseline**, not proof that every visible issue survives a rebuild of HEAD. In particular the old full-width Nav divider and 8px inset are **not assigned as a new source-code discrepancy**. First reload a build proven to correspond to the implementers' revision; close findings already fixed there without reimplementing them. Remaining findings are corroborated against checked-out source where indicated in [discrepancies](discrepancies.md).

## S1. Spacing and alignment rhythm

**Native evidence:** `packages/ui/src/lib/layouts/NavPage.svelte:27–65`; `Page.svelte:84–152`; native [Containers light](captures/containers-light-native.png), [Containers dark](captures/containers-dark-native.png), [Images](captures/images-light-native.png), [Volumes](captures/volumes-light-native.png).

- Base layout rhythm is **4px**, with **8 / 12 / 16 / 20 / 24 / 32px** combinations. The library explicitly uses **2px** table grid gaps and **5px** button vertical padding: these are legitimate component internals, not grid violations. Do not round library geometry to enforce an imaginary universal 8px grid.
- Resource page begins with **16px top padding**. Page title and right action group each use a **20px horizontal gutter**. Header row ends with **8px bottom padding**.
- Native search region follows the header. Its left wrapper is **288px wide including 20px left padding**, so the actual search field is approximately **268px** wide. The region has **16px bottom padding**. The remainder is a flexible, vertically centered filter/action row with **20px horizontal padding** and **8px between adjacent items**.
- Resource status tabs use **20px external horizontal margins**, **8px internal horizontal padding**, a **1px divider**, and **8px space below**. The first tab's *underline* begins 8px inside the title gutter; text has the button's own further 16px inset.
- Table/card outer edges should align at the **20px page gutter**, not acquire another 20px because both parent and table own margins. At this zoom the native title and row edge are about screenshot x=227; the current Servers row edge is x=249. That **20 CSS px extra inset** is a real compositional difference, not the necessary status/icon-column indentation.
- Compare positions relative to the extension's content origin and its own section selector. The existence of the extension-only MCP Servers / Registry / Settings selector is necessary navigation; its additional height is **not** itself a defect.
- Detail content intentionally has a different vertical rhythm: native Summary has **16px outer top padding + 16px DetailsTable top padding**, then title-cell padding. Use a **32px content-block inset below detail tabs**, not text touching the tab divider. DetailsTable uses **20px horizontal gutters**. Evidence: `ContainerDetailsSummary.svelte:35–54`, `lib/details/DetailsTable.svelte:12`, [native detail](captures/container-detail-light-native.png).

**Extension rule:** exactly one owner for each page gutter; use component spacing for internal geometry. New non-library card padding/gaps should resolve to 8/12/16/20px, with any deliberate exception documented.

## S2. Typography and casing

**Native evidence:** `tailwind.config.cjs:31–43`; `NavPage.svelte:31`; `Page.svelte:89–123`; `Table.svelte:491–526`; `ContainerColumnNameContainer.svelte:24–36`; `lib/details/DetailsTitle.svelte:12`; screenshots [Containers](captures/containers-light-native.png), [Volumes](captures/volumes-dark-native.png), [native detail](captures/container-detail-dark-native.png). The same measurements are retained in `metrics/*-native.json`.

- Size vocabulary: **xs 10**, **sm 11**, **base 12**, **lg 14**, **xl 16**, **2xl 18**, **3xl 20**, **4xl 24px**. Do not use Tailwind's unmodified browser-centric 14/16px body scale.
- Standard page title: **16px / 700**, native NavPage line-height **24px**, capitalized display title. Detail title: **16px / 700**, **20px** tight line-height. Do not impose one line-height on both native title patterns.
- Detail section titles: **14px / 600**, using `--pd-table-body-text-sub-secondary`; native dark Summary headings are purple while body labels/values are gray. Other section headers may use the page's content/header role rather than this details-specific accent.
- Table headings: **11px / 600**, **uppercase**, approximately **16.5px line-height**, 28px heading row. No extra tracking is required by native Table.
- Primary resource name: **12px / 400** in `--pd-table-body-text-highlight`; body metadata: **12px / 400**, about **18px line-height**, in `--pd-table-body-text`.
- Secondary container state line: **10px**, approximately **15px line-height**. Other secondary metadata may be **11px** (for example image IDs/tags in native `ImageColumnName.svelte:35–37`). Native states are uppercase; do not uppercase normal descriptions or button labels.
- Captions, labels and breadcrumbs: **10–11px** where the component chooses that class; normal body prose stays **12px**, not 10px everywhere.
- Buttons and short action labels use sentence case. Product names and the deliberately honest **“Image / endpoint”** label remain intact.

**Extension rule:** preserve this hierarchy across Servers, Registry, Settings and Detail. Existing size aliases are directionally correct; check actual computed line-height and weight, especially Settings' 600-weight page title and custom name cells. Do not compensate for weak hierarchy with arbitrary large titles.

## S3. Table/list density and column alignment

**Native evidence:** `packages/ui/src/lib/table/Table.svelte:481–526,554–615`; `ContainerList.svelte:544–554`; `ImagesList.svelte:461` onward; `PodsList.svelte:265` onward; `VolumesList.svelte:252` onward; [Containers](captures/containers-light-native.png), [Images](captures/images-dark-native.png), [Volumes](captures/volumes-light-native.png).

- Native resource tables are **separate rounded card rows**, not spreadsheet rules. Body row container and row have **48px minimum height**, **8px bottom separation**, **1px border**, **8px corner radius**.
- Each rendered content cell uses **6px vertical padding** (`py-1.5`); internal column grid gaps are **2px**. Header height is **28px**.
- The expander/selection/status/name columns are intentional separate grid tracks; checkbox, icon and text do not share a generic 12px cell pad. Maintain a single column definition for header and body.
- Long ordinary resource names/IDs use native ellipsis treatment. Free-form detail values use `overflow-wrap:anywhere`, not `break-all`; see `lib/details/DetailsCell.svelte:14–25`.
- Native rows expand when content actually requires more room. **48px is a minimum, not a clipping height**. Errors, wrapping resource names, localized actions and assistive controls must remain accessible.
- For an extension Registry **List** adaptation, use a compact resource row: **48px minimum**, allow **64px** for a genuine second metadata line, **8px between rows**, actions aligned to the right. A 104px empty tile should not be the default single-line list presentation. This 64px allowance is an extension adaptation, not a claimed upstream constant.

**Constraint:** retain the existing accessible sortable-header adapter and stable-object cache. Native Table's mouse-only sorting is not permission to regress keyboard sorting or polling focus stability.

## S4. Component hierarchy and composition

**Native evidence:** `ContainerList.svelte:459–558`; `ImagesList.svelte:396–473`; `PodsList.svelte:181–278`; `VolumesList.svelte:202–265`; [four native page captures](captures.md#native-pages). These show a consistent shell rather than four bespoke page layouts.

- **Resource pages:** `NavPage` → title + `additionalActions` → SearchInput + `bottomAdditionalActions` → optional status-filter `Button type="tab"` → Table **or** EmptyScreen. Use those slots rather than embedding another page-padded toolbar inside the tabs region.
- **Search:** `SearchInput` composes `Input`, the 16px magnifier, `Search...`, clear action and contextual accessible name (`inputs/SearchInput.svelte:18–41`). An `Input` composition preserving an existing accessible label or event contract is equivalent.
- **Filters:** native `EnvironmentDropdown` is slotted alongside search (`ContainerList.svelte:467–509`). Domain-specific type/group controls are legitimate, but should share the native control height, gap and input roles. Do not invent Collections data.
- **Status filters:** native list pages use `Button type="tab"` with explicit `selected`; unselected text can legitimately remain accent-colored. **Purple text on every resource filter is not a defect** when the underline correctly identifies one selected filter.
- **Details:** renderer `lib/ui/DetailsPage.svelte:38–52` wraps library `DetailsPage`, which wraps `Page`. Header contains breadcrumb, status icon, title/subtitle, right action group, then tabs; a flexible detail surface occupies the remainder. See [native detail](captures/container-detail-light-native.png).
- **Detail section tabs:** native `ContainerDetails.svelte:91–107` uses **`Tab`** (route link), not the resource-filter button styling. `Tab.svelte:10–22` uses `--pd-tab-*`; an existing button-driven local section switch may keep its event model and use those exact roles instead of changing routes just for visual parity.
- **Buttons:** `Button` for primary, secondary, danger, link, tab variants; compact row actions use the host icon-button vocabulary. Library equivalents may be styled raw buttons where library prop limitations would break `type="submit"`, test IDs or accessible event behavior.
- **Dialogs:** native renderer `lib/dialogs/Dialog.svelte:24–45` composes `Modal`, CloseButton, and ButtonRow. Modal owns focus containment, Escape and focus restoration (`Modal.svelte:33–55,71–88`). The native shell has an opaque modal surface, 1px border, 12px radius, default **512px maximum width**, with outer viewport clearance. **Do not replace the explicitly approved 620px RegistryDetailsDialog shell**, or native Run/Edit selects, to chase an unrelated default. Dialog anatomy is source-verified here; dialogs were not opened in this read-only capture matrix.

## S5. Colors, tokens and state semantics

**Native evidence:** `packages/main/src/plugin/color-registry.ts:297–303` emits `--pd-${id}`; renderer `lib/style/ColorsStyle.svelte:6–25` applies host values. Native [light](captures/containers-light-native.png) / [dark](captures/containers-dark-native.png) pairs prove the actual surface families. Do not infer active theme from `html.dark` alone: live token values and rendered pixels are authoritative.

Use the role that belongs to the component, not merely any nearby gray:

- **Page:** `--pd-content-bg`, `--pd-content-header`, `--pd-content-text`, `--pd-content-divider` (`color-registry.ts:720–738,811–829`). Captured content background is **#f6f6f6 light / #222222 dark**.
- **Resource row/card:** `--pd-content-card-bg`, `--pd-content-card-hover-bg`, `--pd-content-card-selected-bg`, `--pd-content-table-border` (`755–774,908–914`). Resource row tokens are **#fefefe light / #18181b dark**, visually distinct from the page.
- **Table:** `--pd-table-header-text`, `--pd-table-header-unsorted`, `--pd-table-body-text`, `--pd-table-body-text-highlight`, `--pd-table-body-text-sub-secondary` (`1154–1201`). Main and secondary text are different roles even when both are gray in one theme.
- **Detail:** `--pd-details-bg`, `--pd-details-body-text`, `--pd-details-card-*` (`1204–1275`). Detail background is **#f9fafb light / #0f0f11 dark** in the reference. The different surface is intentional; an abrupt content-height-only rectangle is not.
- **Input:** `--pd-input-field-bg`, `-stroke`, `-hover-stroke`, `-focused-bg`, `-focused-text`, `-placeholder-text`, `-icon`, and readonly/error roles (`916–1021`). The native resting input can be transparent **but still has a visible bottom stroke**. “Transparent” does not mean indistinguishable from static text.
- **Buttons:** `--pd-button-{primary,secondary,danger}-{bg,text,border,hover-bg}`, disabled roles, focus-ring roles (`1404–1642`). Light-theme secondary buttons are legitimately pale purple; dark secondary buttons are legitimately gray-brown. Neither should be restyled to a generic neutral web button.
- **Tabs:** resource filter `--pd-button-tab-*` (`1570–1601`); detail-section `--pd-tab-{text,text-highlight,highlight,hover}` (`1278–1307`). These are different native patterns.
- **Status:** `--pd-status-running`, `-starting`, `-not-running`, `-stopped`, `-degraded`, `-contrast` (`2031–2099,2186` onward). `StatusIcon.svelte:18–39` pairs a solid state background with contrast foreground for RUNNING/USED/STARTING/DEGRADED; inactive states have a neutral outline. The renderer's container icon uses a **20px glyph** (`ContainerColumnStatus.svelte`), yielding an approximately **28px** filled status tile.
- **General feedback:** `--pd-state-{success,warning,error,info}` (`2304–2327`). An actual error should not be made indistinguishable from a stopped resource or an advisory warning. Apply visual tones to the **reported** status without rewriting backend state labels or changing action eligibility.
- **Modal:** `--pd-modal-{bg,border,fade,text,header-text,header-bg,shadow}` (`1310–1375`). The fade layer is translucent; the panel is not.

Aliases such as `--thv-*` are acceptable while they resolve to the correct host role. Custom mixing is acceptable for an extension-only advisory surface when no native semantic equivalent exists; it is not a substitute for the library's existing table/input/status roles.

## S6. Borders and surfaces

**Native evidence:** `Table.svelte:558–566`, `NavPage.svelte:59`, `DetailsPage.svelte:47–50`, `Modal.svelte:73–84`; [Volumes light](captures/volumes-light-native.png), [Volumes dark](captures/volumes-dark-native.png), [detail dark](captures/container-detail-dark-native.png).

- A table/card gets **one 1px outline**, an **8px radius**, and its own card fill. Avoid the current Secrets pattern of disjoint top and bottom rules without row surfaces when representing a resource collection.
- Page and tab dividers use **content-divider**, not table-border interchangeably. No double border between stacked shell elements.
- Registry card and compact-list adaptations should use the native **card fill/border family**, **8px radius** and **16px padding** for multi-line cards; grid gap **16px**. These dimensions are an extension-specific adaptation of the observed 4px rhythm, not a claim that Containers contains a three-column catalog.
- A DetailsPage body must fill the remaining viewport with its detail background even when Tools/Overview content is short. Scroll the content region without losing the header or creating a page-background rectangle below a short detail section.
- Do not add shadows to native table rows. Use the library's button/modal shadows only where that component already uses them.

## S7. Empty states and honest wording

**Native evidence:** `screen/EmptyScreen.svelte:63–102`; `FilteredEmptyScreen.svelte:32–41`; `lib/pod/PodEmptyScreen.svelte:59–71`; [native Pods light](captures/pods-light-native.png), [native Pods dark](captures/pods-dark-native.png).

- Empty results are a **centered content-area state**, with a resource icon approximately **55px** or 4em, a **16px normal-weight title**, explanatory body and, where useful, one action. Internal stack spacing is **12px** (`space-y-3`).
- No resources: short “No pods”-style noun phrase, then a meaningful create/start action if the available API permits it. Do not synthesize a CLI command or invent discovery.
- No filter matches: explain the filter and offer **Clear filter**, following FilteredEmptyScreen. The user must be able to leave an empty status/type/group filter without editing a hidden query token manually.
- “No starting or stopping MCP servers” is a valid honest result, but an accent-bordered full-width notification is not the native empty-result presentation. Preserve the wording while adopting the native empty-state hierarchy.
- Actual warnings, operational errors and recovery instructions remain feedback/callout surfaces, not EmptyScreen. The Tools tab's **configuration, not discovery** explanation remains intact and is **not** an empty-inventory defect.

## S8. Interaction and selected/focus treatment

**Native evidence:** `Button.svelte:120–185`; `Input.svelte:89–145`; `Table.svelte:560–572`; `Tab.svelte:10–22`; [Containers filters and buttons](captures/containers-dark-native.png), [native detail tabs](captures/container-detail-dark-native.png), [Preferences input affordances](captures/preferences-appearance-light-native.png). Hover/focus implementations are source-verified; screenshots show neutral resting states, not a claim that every hover state was exercised.

- Standard action button: **28px minimum height/width**, **16px horizontal / 5px vertical padding**, **15px line-height**, **6px radius**. Its border and foreground change by variant, not by arbitrary per-page CSS.
- Resource tab: **3px selected underline**, transparent inactive border, native accent text permitted for both selected and unselected. One selected tab per group; expose selected/toggle state accessibly.
- Detail section tab: **3px underline**, `--pd-tab-highlight`; selected text uses `--pd-tab-text-highlight` (white in reference dark mode), inactive text uses `--pd-tab-text`. Preserve the section's existing button semantics if it is not route navigation.
- Keyboard-focusable buttons/rows: **2px focus-visible outline with 2px offset**, native focus-ring role; danger action uses the danger focus role. A custom Checkbox needs its visible surface to receive the indicator, not only an invisible input.
- Input focus: native bottom stroke at rest, full highlighted border/rounded focus container and the native focused background; hover uses the host hover-stroke role. Retain visible labels and error association.
- Sort direction uses a consistent icon family and sizing; do not drop accessible sort names/`aria-sort` while replacing text arrows.
- Disabled and in-progress states must remain visibly distinct and must not become clickable through a cosmetic component swap.

## S9. Capture and review contract

Use [captures.md](captures.md) to select the corresponding native analogue **in the same theme**. Compare shell geometry in CSS coordinates, and compare native and extension panes at the same output dimensions and unchanged host zoom. Do not compare whole screenshots as if the extension's necessary section navigation were part of Containers.

`capture_run.py` performs only navigation, client-side filtering, theme selection and webview reload. It explicitly overrides the guest's *embedded* dimensions while keeping that CDP connection open: Electron otherwise propagates the whole host's emulated viewport to the guest, yielding falsely clipped right-side actions. Raw host `Page.captureScreenshot` avoids Playwright reapplying the host emulation mid-capture. No images are resized or composited into the evidence PNGs.

Live Registry order changes across webview reloads; light/dark catalog names therefore differ. Structure, column count and controls are comparable, but **a whole-image pixel diff is not a valid content-identity test**. Freeze a fixture or use a stable existing search query in later implementation verification; do not mutate server data to manufacture a match. Logs are live and similarly nondeterministic. All approved constraints remain listed in [acceptance criteria](discrepancies.md#acceptance-criteria).
