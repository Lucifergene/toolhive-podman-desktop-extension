# Podman-native ToolHive UI research

Status: initial research complete; user selected approach B and approved Podman Desktop 1.31.0 as the minimum supported host version. Detailed design approval and implementation authorization remain pending.

## Checklist

- [x] Inspect the current extension's UI, dependencies, and shared data model.
- [x] Search the internet and Slack for official UI guidance and maintainer discussions.
- [x] Verify components, styling integration, and extension precedents against GitHub source.
- [x] Summarize evidence, compatibility risks, and realistic redesign approaches.
- [x] Ask the user to select an approach before writing the proposed design (B selected).
- [ ] Write the design, run a builder check, and obtain user approval.
- [ ] After design approval, prepare the implementation plan.

This file records research, not an approved specification or implementation plan.

## Intent and evidence boundaries

The user wants the ToolHive extension to feel as professional and integrated as
the native Containers tab, using the four supplied screenshots as the baseline.
The screenshots show Podman Desktop v1.31.0. Research therefore uses its release
tag for core implementation claims, not unpinned `main`. Extension examples on
`main`, Slack discussions, and the published npm metadata were inspected on
2026-12-27 and can change independently.

Sources consulted: current project files; official documentation and Storybook
entry point; upstream GitHub source and PR metadata; read-only Slack MCP
searches and two discussion threads; npm registry metadata. No Slack messages
were sent. No running UI, Figma canvas, or Storybook interaction was tested;
their links are references, not evidence of visual verification.

## Main finding

Use `@podman-desktop/ui-svelte`, the library already used by the native Containers
page. This is an adoption of the host's existing design system, not a new brand
or an opportunity to introduce a generic dashboard framework.

Official extension guidance explicitly recommends this package and links its
[Storybook](https://podman-desktop.io/storybook). The v1.31.0
[`ContainerList.svelte`](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/renderer/src/lib/container/ContainerList.svelte)
imports `NavPage`, `Table`, `TableColumn`, `TableRow`, `Button`, and
`FilteredEmptyScreen` from the same public package.

## What Podman Desktop actually uses

### Public components suitable for ToolHive

- `NavPage`: native list-page title, top-right actions, approximately 288px-wide
  search region, filter strip, and scrolling content. Uses Svelte 5 snippets.
- `Table`, `TableColumn`, `TableRow`: CSS-grid-backed table with ARIA table/row/
  cell roles, sortable columns, custom cell renderers, optional selection,
  optional child rows, and optional column configuration.
- `Button`: primary, secondary, danger, link, and tab variants; icons, busy,
  disabled, and pressed states. Tab styling alone does not provide a complete
  ARIA tab interaction pattern.
- `Input`, `SearchInput`, `NumberInput`, `Checkbox`, `Dropdown`: consistent
  fields and controls. `Input` has error and accessible-description support.
- `DropdownMenu`, `Tooltip`, and the `Icon` wrapper from the `/icons` entry:
  menu and icon primitives rather than extension-specific ad hoc controls.
- `StatusIcon`: native resource icon with running/degraded/not-running
  treatment and limited transition states.
- `Page`, `DetailsPage`, `FormPage`, `Tab`: detail/form structure and tabs.
- `Modal`, `EmptyScreen`, `FilteredEmptyScreen`, `ErrorMessage`, `Spinner`,
  `LinearProgress`, `ProgressBar`: dialog and feedback building blocks.

All names above are exported from the v1.31.0 library root except `Icon`, which
is provided by its icons entry. Do not assume every component has an individual
subpath export: use the verified package export map. The root exports `Modal`,
for example, although `./Modal` is not in the inspected export map.

Source: [public exports](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/ui/src/lib/index.ts),
[package manifest](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/ui/package.json).

### Libraries and styling

- Svelte components and Tailwind CSS, with semantic `--pd-*` CSS variables.
- Font Awesome icon definitions, rendered through the library's `Icon` wrapper;
  `svelte-fa` is a peer dependency. `@floating-ui/dom` is also a library
  dependency. These are not reasons to add an additional icon or popover system.
- Core type scale: 10px, 11px, 12px, 14px, 16px, 18px, and larger heading sizes.
  `NavPage` uses a 16px bold title; table headers use 11px semibold uppercase.
- Core `Table` uses separate card rows with 48px minimum height, 8px vertical
  separation, rounded corners, and semantic card/background/border tokens.
  These are source dimensions, not measurements inferred from screenshot pixels.
- Host colors have normal light/dark and high-contrast light/dark definitions.
  Adopt the host accent through tokens; do not sample a purple from a screenshot.
- The host preloader injects theme variables and `color-scheme` into webviews.
  A webview is a separate document: it does not inherit the renderer's compiled
  Tailwind CSS, font setup, or renderer-only APIs automatically.

Relevant tokens include `--pd-content-bg`, `--pd-content-header`,
`--pd-content-text`, `--pd-content-divider`, `--pd-content-card-bg`,
`--pd-content-table-border`, `--pd-table-header-text`,
`--pd-table-body-text`, `--pd-table-body-text-highlight`,
`--pd-input-field-*`, `--pd-button-primary-*`, `--pd-button-secondary-*`,
`--pd-button-icon-*`, `--pd-button-focus-ring`, and `--pd-status-*`.

Sources: [Table](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/ui/src/lib/table/Table.svelte),
[NavPage](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/ui/src/lib/layouts/NavPage.svelte),
[theme registry](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/main/src/plugin/color-registry.ts),
[webview preloader](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/preload-webview/src/webview-preload.ts),
[Tailwind configuration](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/tailwind.config.cjs).

## Containers search and status-filter interaction

The native Containers page keeps the clearable search value and status selection
in sync: Running/Stopped filter actions write `is:running` / `is:stopped` into
the same query, ordinary text survives filter changes, and manual edits to a
recognized token update the selected filter. A no-results clear action removes
ordinary search text but leaves the status token. Native `is:stopped` means any
state other than Running; ToolHive deliberately narrows this to the explicit
Stopped state so Unhealthy and Unauthenticated remain in **Needs attention**.

References reviewed for the interaction and behavior coverage:

- [`NavPage.svelte`](https://github.com/podman-desktop/podman-desktop/blob/main/packages/ui/src/lib/layouts/NavPage.svelte)
- [`SearchInput.svelte`](https://github.com/podman-desktop/podman-desktop/blob/main/packages/ui/src/lib/inputs/SearchInput.svelte)
- [`ContainerList.svelte`](https://github.com/podman-desktop/podman-desktop/blob/main/packages/renderer/src/lib/container/ContainerList.svelte)
- [`container-utils.ts`](https://github.com/podman-desktop/podman-desktop/blob/main/packages/renderer/src/lib/container/container-utils.ts)
- [`ContainerEmptyScreen.svelte`](https://github.com/podman-desktop/podman-desktop/blob/main/packages/renderer/src/lib/container/ContainerEmptyScreen.svelte)
- [`FilteredEmptyScreen.svelte`](https://github.com/podman-desktop/podman-desktop/blob/main/packages/ui/src/lib/screen/FilteredEmptyScreen.svelte)
- [`ContainerList.spec.ts`](https://github.com/podman-desktop/podman-desktop/blob/main/packages/renderer/src/lib/container/ContainerList.spec.ts)

These links point to upstream `main`, inspected 2026-12-27; they are reference
behavior, not a guarantee that later upstream revisions remain identical.

### Important limits of reuse

- Native `ContainerActions`, `ListItemButtonIcon`, container-specific column
  renderers, dialogs, stores, and navigation helpers are renderer internals,
  not public extension components. Do not import `/@/` renderer files or use
  host `window.startContainer` APIs from this extension.
- Reuse public primitives and implement a small local row-action control with
  the host icon-button tokens. Route actions through the existing ToolHive RPC.
- `StatusIcon` does not natively distinguish all ToolHive states. In particular,
  `unhealthy`, `unauthenticated`, and `error` would otherwise appear as ordinary
  outlined not-running icons. Preserve explicit text and use an intentional
  local mapping with warning/error tokens, not simply `status.toUpperCase()`.
- `Modal` has a 32rem maximum width in the inspected version. It is not a
  drop-in wrapper for the large, multi-section RunForm. Assess layout, focus,
  Escape handling, file-picker interaction, and focus restoration before reuse.
- Column-configuration persistence is injectable through `tablePersistence`;
  importing `Table` alone does not connect it to host settings. Avoid a fake
  column-edit affordance unless persistence is actually supplied and tested.
- `Table` keys top-level rows by object identity internally. Our workload poll
  replaces objects every two seconds, so reconcile stable UI row objects or
  prove focus/menu/action state survives each refresh. Its `key` prop alone
  does not change that internal keyed-each behavior in v1.31.0.

Sources: [native actions](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/renderer/src/lib/container/ContainerActions.svelte),
[internal icon button](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/renderer/src/lib/ui/ListItemButtonIcon.svelte),
[StatusIcon](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/ui/src/lib/statusIcon/StatusIcon.svelte),
[Modal](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/ui/src/lib/modal/Modal.svelte),
[table contracts](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/ui/src/lib/table/table.ts).

## Extension precedents

1. **Kubernetes Dashboard** pins `@podman-desktop/ui-svelte` 1.31.0, uses Svelte 5
   and Tailwind 4, and composes domain-specific column renderers using
   `TableColumn`/`TableRow`. This is the closest current architectural precedent.
   [Dependencies](https://github.com/podman-desktop/extension-kubernetes-dashboard/blob/main/packages/webview/package.json),
   [deployment columns](https://github.com/podman-desktop/extension-kubernetes-dashboard/blob/main/packages/webview/src/component/deployments/DeploymentList.svelte).
2. **AI Lab** also consumes `ui-svelte`, Svelte 5, and Tailwind 4. Its CSS imports
   Tailwind and an explicit configuration that scans the library distribution.
   [Dependencies](https://github.com/containers/podman-desktop-extension-ai-lab/blob/main/packages/frontend/package.json),
   [CSS](https://github.com/containers/podman-desktop-extension-ai-lab/blob/main/packages/frontend/src/app.css),
   [configuration](https://github.com/containers/podman-desktop-extension-ai-lab/blob/main/packages/frontend/tailwind.config.cjs).
3. **Full extension template** demonstrates the same package, but the inspected
   manifest still references an older prerelease of ui-svelte and Tailwind 3.
   Treat it as an architecture example, not a current version/configuration recipe.
   [Manifest](https://github.com/podman-desktop/extension-template-full/blob/main/packages/frontend/package.json).

## Slack and design-system evidence

Only relevant technical conclusions are retained here; Slack is corroboration,
not a substitute for the released component source.

- `#forum-podman-desktop-ux`, 2026-02-09: the designer links the component
  modernization Figma and Tailwind 4 palette work, and explains that palette
  choices were accessibility-driven. Conclusion: use semantic host tokens,
  not a new ToolHive teal or an arbitrary Tailwind purple.
  Channel `C09S2TY35C7`, thread timestamp `1770647216.413819`.
  [Referenced Figma](https://www.figma.com/design/rZf5y3rpCTco682wNTg13q/Component-Modernization?node-id=22-294),
  [palette PR](https://github.com/podman-desktop/podman-desktop/pull/16104).
- `#forum-podman-desktop`, 2026-10-12: a maintainer asks extension authors to
  test the Svelte 5 Table migration, with behavior intended to remain 1:1.
  Channel `C032QG6EQE7`, thread timestamp `1791782008.669619`.
  [PR #19498](https://github.com/podman-desktop/podman-desktop/pull/19498)
  was separately verified merged on 2026-10-23. This is shipped in the inspected
  v1.31.0 source, not a pending migration to block on.
- `#forum-podman-desktop-ux`, 2026-10-22: guidance favors existing components
  over introducing feature-local rounded styling. This concerns a specific tab
  proposal, not a global prohibition on rounding: released Table rows and
  Buttons demonstrably have rounded corners.
  Channel `C09S2TY35C7`, message timestamp `1792670185.615329`.
- `#forum-podman-desktop`, 2026-05-20: Kubernetes Dashboard work explicitly
  builds on repeated table/view patterns. Corroborated by its current source.
  Channel `C032QG6EQE7`, message timestamp `1779301835.992659`.

Broader upstream design direction: [foundation modernization #13479](https://github.com/podman-desktop/podman-desktop/issues/13479)
and [parent epic #12537](https://github.com/podman-desktop/podman-desktop/issues/12537).
These describe token consistency, reusable components, Storybook coverage,
accessible status without hover, and modal patterns. They are directional
references; current release source wins when an old proposal differs.

## Why the current extension looks different

- `packages/frontend/package.json`: no Podman UI component dependency; `tinro`
  is its only application dependency. Existing Svelte 5/Tailwind 4 are suitable
  and do not need replacing.
- `src/app.css`: hand-written `thv-*` components and a hard-coded teal accent;
  the table is one bordered HTML table rather than separate native card rows.
  Generic border/text fallbacks replace more specific host semantic tokens.
- `src/routes/Registry.svelte`: hard-coded `text-black` on search, default
  borders, a `bg-purple-500` action, and a full-width outlined-list treatment.
  This explains the visibly low-contrast search and bright card outlines.
- `src/routes/Workloads.svelte`: no search or status filters; full-size Start/
  Stop and red outlined Delete buttons compete with every row's data.
- `src/lib/Nav.svelte`, settings, and details use independent visual treatments.
- `src/lib/RunForm.svelte`: substantial existing behavior (packages, secrets,
  volumes, networking, capability gating) must survive visual migration.
- `src/routes/Workloads.svelte`: recovery, polling, background creates, and
  two-phase deletion are already implemented. Preserve them, do not replace
  them with simplistic action handlers while restyling.

Paths in this section are relative to `packages/frontend` unless stated otherwise.

## Compatibility and integration risks

1. **Minimum host version is unresolved.** Backend manifest currently advertises
   `>=1.12.0`; the backend development API is 1.31.0. npm confirms ui-svelte
   1.31.0 exists and declares Svelte `^4.0.0 || ^5.0.0` plus svelte-fa `^4.0.0`.
   This demonstrates compiler-level compatibility, not compatibility with every
   old host's theme variables. Decide whether to target 1.31+ or retain an older
   tested support floor using deliberate fallbacks. Do not silently change it.
2. **Tailwind must scan the library distribution.** Tailwind does not ordinarily
   scan node_modules automatically. Add an explicit Tailwind 4 source for the
   actual npm workspace resolution path, or an equivalent content configuration.
   Inspect production CSS for library-only classes, not just dev rendering.
3. **Use current token names.** The local `--pd-input-bg`/`--pd-input-text` usage
   is not the same API as released `Input`'s `--pd-input-field-*` tokens.
4. **Do not promise live theme switching without testing.** The inspected
   preloader initializes tokens and reacts to OS color-scheme changes; this
   research did not verify every in-app appearance-change path.
5. **Font claims require live verification.** Slack's older Montserrat comment
   is not sufficient evidence to bundle Montserrat now. Verify computed font in
   both host and webview before changing the current system-font stack.
6. **Match semantics, not fake data.** The current shared Workload interface exposes
   name/package/status/URL/group/optional creation time, but not engine identity or
   a running-duration field. Follow-up Studio-parity research found upstream
   `started_at`, so a truthful running duration is possible after typed mapping and
   validation; do not substitute creation age for it.
   Registry entries expose name/title/description/image/repository, not verified
   badges, categories, download counts, or installation state. Do not invent
   container-style Environment/Uptime columns or marketplace metadata.
7. **Keep bulk behavior separate.** Core Tables support checkboxes, but bulk
   start/stop/delete adds partial-failure handling, confirmation, eligibility,
   polling reconciliation, and tests. No inert checkboxes just for resemblance.

## Candidate approaches for user selection

### A. CSS-only alignment

Keep current markup and replace spacing, accent, borders, and field colors.
Lowest migration effort; fixes glaring inconsistencies, but remains a local
imitation and leaves duplicated navigation/table/control behavior to maintain.

### B. Native component adoption, preserving behavior — recommended

Use released ui-svelte primitives, native list and details layouts, and thin
ToolHive-specific renderers/adapters. Keep Svelte, Tailwind, tinro, RPC, lifecycle,
and existing safeguards. Add only justified list affordances (search, explicit
status filters, sorting, compact actions). Align registry, settings, details,
and create form to the same foundation. No new general-purpose UI framework.

Greater frontend work than A, but highest fidelity and least long-term design
drift. Some small local components remain necessary because not every core
control is publicly exported.

### C. Native components plus workflow expansion

Everything in B plus selection/bulk lifecycle actions, richer registry discovery,
and new management flows. Could improve productivity, but this is product scope
beyond a visual polish and requires separate behavior decisions/API validation.

## Provisional delivery sequence if B is selected

This is a scope/ordering recommendation, not the detailed implementation plan.

1. Set the supported host-version policy; confirm package exports, compiled CSS,
   tokens, computed fonts, scrolling, and focus in a minimal integration check.
2. Establish shared host-themed navigation, page, input/button, feedback, and
   ToolHive status/action adapters. Avoid reimplementing exported controls.
3. Migrate MCP Servers first as the visual benchmark against Containers, while
   retaining truthful status labels and stable state through two-second polling.
4. Align registry and settings; use registry data that actually exists and
   preserve distinction between local-installable and unavailable entries.
5. Align details/logs and the create dialog without losing any existing form,
   security, focus, or capability-gating behavior.
6. Validate all routes and transient/error states in dark, light, hc-dark,
   hc-light, narrow windows, and zoomed layouts. Capture host/extension
   comparisons at matched viewport/zoom and check keyboard-only operation.

Do not add a second app sidebar, recreate host window chrome, introduce gradients
or dashboard metrics, or add container-only columns merely to copy the screenshot.

## Acceptance criteria to carry into the approved design

- One coherent host-derived accent and semantic theme tokens across all views.
- Native component density, title hierarchy, list spacing, and action hierarchy.
- Search readable in every theme, not just the supplied dark screenshot.
- Text plus icon/color distinguishes stopped, unhealthy, error, unauthenticated,
  and unknown states; unknown backend status remains visible.
- No fake uptime, environment, verified badges, or inactive affordances.
- Menus and row actions do not accidentally navigate the row; polling does not
  steal focus or dismiss active interaction; long names/images/URLs truncate
  with an accessible way to inspect/copy the full value.
- Existing no-server/runtime recovery, creates, two-phase deletion/timeouts,
  registry request ordering, form capability gates, secret redaction, path picker,
  URL copy fallback, and configuration rollback remain tested and working.
- Run project build, lint/type/Svelte checks, and unit tests; extend behavioral
  tests for new filters/sorting/action interaction. Use the existing CDP E2E
  harness per ADR 0006 for actual Electron-webview verification, with cleanup
  restricted to test-owned workloads. No user workloads changed for visual QA.

## Follow-up: constraints and issue handling for selected approach B

The user selected B and asked for explicit limitations and mitigations before
implementation. The following are proposed design requirements, not claims
that verification has already passed.

### Unsupported or unavailable within the current scope

- The webview cannot use private renderer components/stores as supported public
  extension APIs. Keep host chrome unchanged and reuse only published exports.
- Exact automatic parity with all future host releases is not guaranteed:
  ui-svelte is bundled into the extension, while theme values come from the host.
  Pin the library, define the supported host range, and review updates deliberately.
- True uptime, engine identity, registry verification badges, and other missing
  metadata cannot be truthfully supplied by frontend styling. Omit them; a future
  data-contract expansion would be a separate feature.
- UI affordances cannot repair ToolHive authentication or backend health by
  themselves. Display truthful states and available existing recovery/log actions.
- Bulk management is possible as a separate feature, but excluded from B. Do not
  show selection controls without working, tested selection actions.

### Issues that require explicit mitigations

1. **Older-host theme tokens:** user approved 1.31.0 as the minimum supported
   host version. Update the extension manifest and support documentation during
   implementation; do not claim support for earlier hosts.
2. **Library accessibility gaps:** source-level review found click handlers on
   Table column-header divs without an explicit keyboard handler/tabindex in the
   inspected v1.31.0 implementation. Verify in the running app. If confirmed,
   provide accessible external sorting controls using supported primitives, or
   select a verified fixed release. Do not claim library use proves WCAG compliance.
3. **Tab semantics:** route navigation should remain links with aria-current;
   actual in-page tab panels need the complete keyboard/focus/selection pattern.
   Do not apply tab roles merely to obtain the underline style.
4. **Polling identity:** reconcile stable workload UI objects and retain state
   keyed by workload name. Verify keyboard focus, menus, pending operations, and
   filters across refreshes, errors, disappearance, and recovery.
5. **ToolHive-specific statuses:** preserve raw text for unknown states; map known
   statuses deliberately to host semantic colors and icons. Never classify
   unauthenticated or unhealthy as stopped just because the icon lacks a state.
6. **Internal action control:** build one small accessible local adapter using
   public icons/tooltips/menus and host tokens. Validate hit areas, labels, busy
   states, confirmation, and separation from row navigation.
7. **Large create form:** do not force it into the library Modal's 32rem maximum.
   Choose a host-consistent wider dialog or form page in the approved design;
   verify focus trapping/restoration, scrolling, file pickers, and errors.
8. **CSS and packaging:** explicitly include library sources in Tailwind scanning;
   check production artifacts and packaged font/icon resources, not only dev mode.
   Do not require a CDN or add a font based on an old Slack comment.
9. **Layout stress:** test narrow windows, long content, 200% zoom, empty/error/
   loading states, and menu clipping. Retain accessible full-value inspection and
   copy where meaningful. Never hide required actions without an alternative.
10. **Theme lifecycle:** test dark/light/hc-dark/hc-light and appearance changes
    inside the real webview. Do not assume OS-theme observation covers all cases.

### Proposed release gates

- Visual parity review against native components at matched viewport and zoom.
- Keyboard-only navigation, sort, menus, tabs, dialogs, and recovery work.
- Contrast targets: WCAG AA 4.5:1 for normal text, 3:1 for large text, and 3:1
  for applicable non-text controls/state indicators; status never relies on color
  alone. These are acceptance targets, not a certification claim.
- Test focus visibility, labels, error association, zoom/reflow, and reduced
  motion where transitions are used. Identify untested assistive-technology and
  platform combinations explicitly rather than claiming universal accessibility.
- Existing behavior tests and ownership-scoped Electron-webview E2E remain green.
- Any unresolved user-visible defect is fixed, receives an agreed accessible
  fallback, or blocks release. No silent acceptance of known accessibility gaps.

## Next step

The user accepted the visual companion. A standalone HTML preview is stored at
`.superpowers/brainstorm/84258-1798356426/content/podman-native-layout.html`
(gitignored). It covers MCP Servers, Registry, Settings, representative details,
and a representative create dialog. It uses sample data, local interactions,
and approximate theme colors, not the actual bundled Svelte components. It is
not implementation or evidence of production accessibility/theme conformance.

Playwright checks exercised workload search/status filtering, menu Escape/focus
return, create-dialog opening, registry-to-form prefill, route navigation,
empty/error preview states, and four theme selections. Screenshots were inspected
for the three primary views and a narrow server list. No ToolHive calls were
made and no existing workload was modified. A first automated route check ran
before the hash-change render; rerunning with explicit heading/content waits
confirmed the expected views. Full production and accessibility verification
remain future release gates.

Collect layout feedback, then write the full design, perform the required
builder check, obtain design approval, and invoke the implementation-planning
workflow. The approved baseline is approach B on Podman Desktop >=1.31.0; the
current manifest has not yet been changed.
