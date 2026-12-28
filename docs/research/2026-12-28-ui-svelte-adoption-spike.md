# Spike: `@podman-desktop/ui-svelte` adoption research

Status: **research complete — read-only spike** (this document is the only
artifact). It gates the owner's 2026-12-28 decision to adopt
`@podman-desktop/ui-svelte` fully (recorded in
[`docs/implementation/mcp-server-management/breakdown/strategy-s1.md`](../implementation/mcp-server-management/breakdown/strategy-s1.md),
"Decisions ratified by the owner"). The locked mockup remains the behavioral
authority; this spike covers package reality, the version-floor consequence,
component inventory, token mapping, and a staged migration plan.

Date: 2026-12-28. Branch: `Lucifergene/spike-ui-svelte` (from
`feature/mcp-server-management`). Nothing outside this file was modified; no
packages were installed into the repo (the published npm tarball was inspected
in a scratch directory); no ToolHive server was contacted; no git mutations.

## Method and evidence boundaries

- npm registry metadata (`npm view @podman-desktop/ui-svelte …`) and the
  published `1.31.0` tarball (`npm pack` into a temp dir), inspected 2026-12-28.
- The podman-desktop GitHub repo at tags **v1.9.0, v1.10.0, v1.12.0, v1.17.0,
  v1.22.0, v1.29.0, v1.30.0, v1.30.7, v1.31.0** and **main** via
  raw.githubusercontent.com / the GitHub contents API. Release dates from the
  GitHub releases API. Tag-scoped files are immutable; `main` was only used for
  `MIGRATION.md` and repo shape.
- Upstream extension consumers: `containers/podman-desktop-extension-ai-lab`
  and `podman-desktop/extension-kubernetes-dashboard` (main).
- Official docs: [Adding UI components](https://podman-desktop.io/docs/extensions/developing/adding-ui-components),
  its [Storybook](https://podman-desktop.io/storybook) link, and the
  extension templates.
- Our code: `packages/frontend/src/app.css`, the 24 Svelte components under
  `packages/frontend/src/{lib,routes}`, `packages/frontend/package.json`,
  `packages/backend/package.json`.
- The prior research doc
  ([`2026-12-27-podman-native-ui-research.md`](2026-12-27-podman-native-ui-research.md))
  recorded **1.31.0** as the assumed minimum host — this spike verifies that
  claim with primary sources (it is **confirmed**, with precision added below).

## Executive summary

`@podman-desktop/ui-svelte` is a real, publicly published npm package that
ships **raw Svelte sources the extension compiles and bundles into its
webview**. The host side it depends on — injection of `--pd-*` semantic color
tokens into extension webviews — has existed since at least **v1.9.0** and is
fully present in **v1.12.0**, our current engines floor. The catch is **which**
tokens: the library's *current* (1.31.0) components consume a token vocabulary
that was only completed in host **v1.31.0** (released 2026-11-18; verified
absent in v1.30.7, released five days earlier). Bundling 1.31.0 on a 1.12 host
therefore *runs* but renders degraded: invisible focus rings, unstyled
secondary/danger buttons, missing table borders, flat tooltips, plus 1.12-only
theme bugs (System appearance forced to dark in webviews; no high-contrast
themes).

**GO** — adoption is viable and recommended, conditional on one owner
decision: **raise `engines.podman-desktop` from `>=1.12.0` to `>=1.31.0`** (or
explicitly accept degraded rendering on older hosts, as upstream extensions
do). Cost: roughly **2–3 focused weeks** of frontend work in four staged
waves. The single biggest risk is the **Table component**: it keys rows by
object identity (our workload poll replaces objects every two seconds) and its
sort headers are mouse-only — the centerpiece screen collides with both our
polling model and our accessibility bar.

---

## AC1 — Package reality

### It is publicly published on npm

`@podman-desktop/ui-svelte` exists on the public registry:

- **Created** 2024-02-29; **latest** `1.31.0` (published 2026-11-24); **next**
  `1.32.0-next.202612280431-fabc4fa` (a date-stamped prerelease, rebuilt
  daily from `main` via the `publish:next` script in
  [`packages/ui/package.json`](https://github.com/podman-desktop/podman-desktop/blob/main/packages/ui/package.json)).
- ~7,015 published version strings, overwhelmingly date-based `next`
  prereleases; **stable versions track podman-desktop releases** — e.g.
  `1.9.0` (2024-04-03), `1.10.0` (2024-04-25), `1.11.0` (2024-06-19),
  **`1.12.0` (2024-08-07)**, `1.29.0` (2026-07-30), `1.31.0` (2026-11-24).
  Some host releases have no stable publish (`1.13.0`, `1.19.0`, `1.23.0`–
  `1.28.0`, `1.30.0` are absent; patches like `1.13.2`, `1.19.1`, `1.30.5`
  exist instead).
- **Peer dependencies** (identical at 1.12.0 and 1.31.0): `svelte ^4.0.0 ||
  ^5.0.0`, `svelte-fa ^4.0.0`. Runtime dependencies at 1.31.0 add
  `@floating-ui/dom ^1.8.0` and Font Awesome `^7.3.1` (1.12.0 used FA
  `^6.6.0` and had no floating-ui), plus `moment`, `humanize-duration`,
  `svelte-fa`. **No `engines` field** — the library itself declares no host
  constraint; the host coupling is entirely the `--pd-*` token vocabulary.
- The package ships **uncompiled `.svelte` sources** under `dist/` (the export
  map points `"svelte"` conditions at `.svelte` files), so the consuming
  extension's own Vite/Svelte build compiles it — which is why upstream
  consumers sometimes put it in `devDependencies`. 1.31.0 has **33 export
  entries** (root + subpaths). `Modal` is root-only (no `./Modal` subpath) at
  both 1.12.0 and 1.31.0.

### How upstream consumes it

- **Official docs** instruct extensions to add the package and copy usage from
  the [Storybook](https://podman-desktop.io/docs/extensions/developing/adding-ui-components).
- **In-repo (podman-desktop repo)**: the renderer consumes it as a workspace
  dependency (`^0.0.1` at
  [v1.12.0](https://github.com/podman-desktop/podman-desktop/blob/v1.12.0/packages/renderer/package.json),
  `workspace:*` at main). The `extensions/` directory at **both v1.12.0 and
  main** contains only provider/command extensions (compose, docker, kind,
  kube-context, kubectl-cli, lima, podman, registries) — **none has a webview
  frontend or consumes ui-svelte**. There is no "bundled runtime
  registration": the extension bundles the compiled library into its own
  webview assets; the *host* contributes only theme tokens (AC2).
- **External extension precedents** (the real consumption model):
  - **AI Lab** ([frontend package.json](https://github.com/containers/podman-desktop-extension-ai-lab/blob/main/packages/frontend/package.json)):
    dependency `^1.30.5` (resolves to 1.31.0), Svelte 5, Tailwind 4,
    `engines.podman-desktop: >=1.8.0` — a floor far below the library pin.
  - **Kubernetes Dashboard** ([webview package.json](https://github.com/podman-desktop/extension-kubernetes-dashboard/blob/main/packages/webview/package.json)):
    ui-svelte pinned **exactly `1.31.0`** (devDependencies), plus
    `@podman-desktop/webview-api 1.31.0` (the typed
    `acquirePodmanDesktopApi` bridge, also on npm),
    `engines.podman-desktop: >=1.26.0`.
  - Both wire Tailwind to scan the library sources explicitly (the critical
    packaging detail): a `tailwind.config.cjs` `content` entry
    `'../../node_modules/@podman-desktop/ui-svelte/dist/**/*.{svelte,ts,css}'`
    loaded from Tailwind-4 CSS via `@config '../tailwind.config.cjs'`
    ([AI Lab config](https://github.com/containers/podman-desktop-extension-ai-lab/blob/main/packages/frontend/tailwind.config.cjs),
    [K8s Dashboard config](https://github.com/podman-desktop/extension-kubernetes-dashboard/blob/main/packages/webview/tailwind.config.cjs)).
    Tailwind does not scan `node_modules` by default; without this the
    library's utility classes are missing from production CSS.

---

## AC2 — Version floor consequence (CRITICAL)

### The webview runtime existed already at v1.12.0 — and earlier

The mechanism ui-svelte relies on is **not** a component registry in the
host: it is (a) the extension bundling the library, and (b) the host's
**webview preloader injecting `--pd-*` color tokens** into every extension
webview.

- [`packages/preload-webview/src/webview-preload.ts`](https://github.com/podman-desktop/podman-desktop/blob/v1.12.0/packages/preload-webview/src/webview-preload.ts)
  at **v1.12.0** contains `createOrUpdateCssForColors()`: it fetches the
  active theme's colors from the main process (`colorRegistry:listColors`),
  and writes a `<style id="podman-desktop-colors-styles">` with
  `color-scheme` plus every `--pd-<color-id>` variable onto `:root`. The same
  function exists at **v1.9.0 and v1.10.0** (verified), so this predates our
  floor by a wide margin.
- [`packages/main/src/plugin/color-registry.ts`](https://github.com/podman-desktop/podman-desktop/blob/v1.12.0/packages/main/src/plugin/color-registry.ts)
  at v1.12.0 registers 232 color ids and derives the cssVar names with the
  `--pd-` prefix scheme (`listColors()`).
- [`packages/ui`](https://github.com/podman-desktop/podman-desktop/blob/v1.12.0/packages/ui/package.json)
  at v1.12.0 **is** `@podman-desktop/ui-svelte` (in-repo version `0.0.1`,
  published as npm `1.12.0` on 2024-08-07) with 27 root exports — a
  substantial, usable component library (see AC3).

So: **yes, the ui-svelte webview runtime exists in v1.12.0** — the library,
the token injection, and the webview API bridge (`acquirePodmanDesktopApi`)
are all there. The version-floor problem is about the **token vocabulary and
component APIs**, not runtime capability.

### What breaks when bundling ui-svelte 1.31.0 on a 1.12 host

The 1.31.0 components are bundled JS — they execute fine on any host. But
cross-referencing every `--pd-*` variable actually referenced in the
published 1.31.0 sources against the v1.12.0 registry shows **~15 tokens that
a 1.12 host never defines** (CSS `var()` without fallback resolves to
inherited/initial → degraded, not crash):

| Component (1.31.0) | Tokens missing on a v1.12.0 host | Visible symptom |
|---|---|---|
| `Button` | `button-primary-text`, `button-primary-border`, `button-secondary-bg/-border/-text`, `button-secondary-hover-bg`, `button-disabled-bg`, `button-link-bg`, `button-focus-ring(-danger)`, `shadow-color` | Secondary/danger/link buttons unstyled (transparent bg, inherited text); primary button text inherits surrounding color → poor contrast; **no visible focus ring anywhere** |
| `CloseButton` | `button-close-hover-bg`, `button-focus-ring` | no hover feedback, no focus ring |
| `DropdownMenu` (overflow menu) | `button-icon-text`, `button-icon-hover-text`, `button-detailed-bg` | unstyled trigger icon |
| `Table` | `content-table-border`, `button-focus-ring` | row borders vanish; focus ring missing |
| `Tooltip` (TooltipPopup) | `tooltip-inner-border`, `tooltip-outer-border`, `shadow-color` | flat tooltip (bg/text still work) |

Everything else we would use — `NavPage`, `Page`, `DetailsPage`, `Modal`,
`Checkbox`, `Input`, `SearchInput`, `StatusIcon`, `Tab`, `Link`,
`EmptyScreen`, `FilteredEmptyScreen`, `ErrorMessage`, `SettingsNavItem`,
`Dropdown`, `Spinner`, `LinearProgress` — references only tokens that already
exist at v1.12.0 and renders correctly there.

Two further **1.12-only host defects**:

1. **System-appearance bug**: the v1.12.0 preloader resolves `System` to
   `dark` unconditionally (`userTheme = 'dark'; // for now it's dark for
   system`), so light-OS users with the default appearance get dark tokens
   in the webview. Fixed by v1.31.0 (uses `getThemeInfo()`/matchMedia
   properly).
2. **No high-contrast themes**: v1.12.0's registry defines only `light` and
   `dark`; `hc-light`/`hc-dark` (with parent-theme fallback) exist by
   v1.31.0. On 1.12 there is simply no HC mode.

Both preloader versions share one limitation worth knowing: they only re-run
token injection on **OS** `prefers-color-scheme` changes — an in-app
appearance switch does not refresh webview tokens until the webview content
updates, at 1.12 and 1.31 alike.

### When the modern token set was completed — bisection evidence

Probing the registry across tags for the tokens the 1.31 components need:

| Token (representative) | v1.12.0 | v1.17.0 | v1.22.0 | v1.29.0 | v1.30.0 | v1.30.7 | v1.31.0 |
|---|---|---|---|---|---|---|---|
| `accent1` palette (theme-swappable accent) | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ | ✓ |
| `button-secondary-bg`, `shadow-color` | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ | ✓ |
| `button-primary-text`, `button-focus-ring`, `button-icon-*` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| `content-table-border`, `tooltip-inner/outer-border` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| `status-*-bg` (status chip backgrounds), `state-info` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| `progressBar-*`, `badge-*`, `toast-*` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |

The button/table/tooltip/status overhaul (cf. the deprecation notes in the
[v1.31.0 registry](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/main/src/plugin/color-registry.ts)
referencing issues #19058/#19415, dated 2026-09-25) landed in the v1.31
development cycle: **v1.30.7 (2026-11-13) lacks it; v1.31.0 (2026-11-18) has
it.**

### Verdict on the prior doc's 1.31.0 claim

**Confirmed and sharpened.** The prior doc's assumption of 1.31.0 as the
minimum host is correct *for bundling ui-svelte 1.31.0 at full visual
fidelity*, and it is not merely conservative: the exact token vocabulary the
1.31.0 components consume is first complete in host v1.31.0. Component APIs
agree: per
[`packages/ui/MIGRATION.md`](https://github.com/podman-desktop/podman-desktop/blob/main/packages/ui/MIGRATION.md),
`NavPage`/`Page` moved to Svelte 5 snippets in 1.19 and `Tooltip` in 1.22 —
so even the *library* APIs we would code against (snippets) don't exist
before those versions. The older alternative — pin ui-svelte **1.12.0** to
keep the 1.12 floor — buys a consistent but dated library: no `Dropdown`,
`NumberInput`, `ProgressBar`, slot-based (Svelte-4-style) `NavPage`/`Tooltip`,
pre-rewrite Table, Font Awesome 6, and it forfeits the Svelte-5 Table rewrite
(PR #19498) the owner's parity goal effectively assumes. Not recommended.

**One-line answer:** the webview token runtime exists since ≥ v1.9.0
(present in v1.12.0), but full-fidelity use of the current library requires
**host ≥ v1.31.0** — the floor must move, or degradation on 1.12–1.30 must be
explicitly accepted (see AC5, open decisions).

---

## AC3 — Component inventory and needs mapping

### What 1.31.0 exports (and what 1.12.0 lacked)

Published 1.31.0 root exports (33 export entries; tarball-verified):
`Button`, `ButtonRow`, `Carousel`, `Checkbox`, `CloseButton`, `ChevronExpander`
(via `/icons`), `DetailsPage`, `Dropdown`, `DropdownMenu`, `EmptyScreen`,
`ErrorMessage`, `Expandable`, `FilteredEmptyScreen`, `FormPage`, `Input`,
`LinearProgress`, `Link`, `ListOrganizer`, `Modal`, `NavPage`, `NumberInput`,
`Page`, `ProgressBar`, `SearchInput`, `SettingsNavItem`, `Spinner`,
`StatusIcon`, `Tab`, `Table`, `TableColumn`, `TableRow`,
`TableSimpleColumn`, `TableDurationColumn`, `Tooltip` (+ `tooltip` attachment
util, `tablePersistence`, `Icon`/`isFontAwesomeIcon` via `/icons`).

Added between 1.12.0 and 1.31.0 (absent at 1.12): `Dropdown`, `NumberInput`,
`ProgressBar`, `ButtonRow`, `Carousel`, `ChevronExpander`, `Expandable`,
`ListOrganizer`, the `tooltip` attachment util, `tablePersistence` (column
persistence), and the snippet-based `NavPage`/`Page`/`Tooltip` APIs.

### Mapping our needs onto the library

Our surface: 24 Svelte components (20 in `lib/`, 4 routes, plus
`App.svelte`), ~6,600 lines, 30 unit spec files.

| Our need (current implementation) | ui-svelte 1.31.0 | Verdict |
|---|---|---|
| **Servers table** — sortable headers, selection checkboxes + select-all/indeterminate, row actions (`Workloads.svelte` custom HTML table, `<button>` sort controls, 2s polling) | `Table` + `TableColumn`/`TableRow` (grid-based, ARIA `table` roles, comparator sorting, `Checkbox` selection incl. indeterminate, child rows, custom renderers, 48px card rows; `tablePersistence` optional) | **Adopt, with two mitigations** (see risks below) |
| **Dialogs / modal shell** — 7 dialogs (`AddServerDialog`, `BulkStartDialog`, `GroupsDialog`, `ReauthDialog`, `RegistryConfigureDialog`, `RegistryDetailsDialog`, `EditConfigurationDialog`) + `RunForm`, all custom shells w/ `dialogFocus.ts` focus-restore, 620px–max-w-3xl bodies | `Modal` — `role="dialog"`, `aria-modal`, Escape close, focus restore on destroy, **no Tab focus trap**, `max-w-[32rem]` (512px) | **Split**: `Modal` for small confirmations (e.g. delete-confirm); keep the custom wide shells for `RunForm`/`EditConfigurationDialog` (3xl) — they exceed Modal's 32rem cap |
| **Overflow menu** — `RowMenu.svelte` (full keyboard: arrows/Home/End/Escape/Tab, focus-first-item, viewport clamping, close on scroll) | `DropdownMenu` + `DropDownMenuItem` (floating-ui positioned) | **Candidate** — adopt only after verifying keyboard parity with our RowMenu behaviors; trigger styling needs 1.31 tokens |
| **Tabs** — status filter tabs (`Workloads.svelte`, `aria-pressed` buttons w/ underline) and route nav (`Nav.svelte`, tinro links) | `Tab` (styling; tab-look tokens), `Button` tab variant | **Styling only** — `Tab` provides no tablist keyboard pattern; route nav stays links with `aria-current`; status tabs keep buttons |
| **Buttons** — `.thv-button` family (primary/danger/tab/link variants) | `Button` — primary/secondary/danger/link/tab variants, icons, busy/disabled states | **Adopt directly** |
| **Badges / status chips** — `StatusBadge.svelte` (running/pending/grey chips), registry badges | **No Badge component** (host has `badge-*` tokens, no export). `StatusIcon` covers running/starting/degraded/not-running only | **Keep custom chip**, restyled with `--pd-status-*` (+ `status-*-bg` on 1.31); keep explicit text per the prior doc's status-taxonomy guidance |
| **Form inputs** — text, select, checkbox (`RunForm.svelte`, `EditConfigurationDialog.svelte`, dialogs) | `Input` (error + description support), `NumberInput`, `Checkbox`, `Dropdown` (select-like) | **Adopt** (`Input`/`Checkbox` everywhere; `Dropdown` for selects — 1.31 only) |
| **Search input** — `Workloads` toolbar + `RegistryFilterBar` (borderless underline style) | `SearchInput` (wraps `Input`; clearable) | **Adopt** |
| **Empty states** — `.registry-empty`, workload empty views | `EmptyScreen`, `FilteredEmptyScreen` | **Adopt** |
| **Callouts / banners** — `ErrorBanner`, `RegistryAuthBanner`, `.registry-callout`, `.thv-alert-*` | `ErrorMessage` (uses `state-error`); no general callout/banner component | **Keep custom**, restyled with `--pd-state-*`/status tokens |
| **Progress / loading** — implicit (polling) | `Spinner`, `LinearProgress`, `ProgressBar` (1.31) | Adopt where present |
| **List/detail layouts** — `.thv-page`, `WorkloadDetail` | `NavPage` (title + ~288px search region + filter strip + scrolling content), `DetailsPage`, `FormPage`, `Page` | **Adopt** — `NavPage` is the flagship parity play (Svelte 5 snippets, 1.19+) |
| **Toasts** — `BulkStartFeedback` inline feedback | none in ui-svelte (`toast-*` tokens are host-internal) | **Keep custom** |
| **Registry cards grid** — `.registry-grid`/`registry-card` | none (no card-grid primitive) | **Keep custom**, token-restyle |

### Table adoption — the two known constraints (both verified in source)

1. **Keyboard sorting regression**: at 1.31.0 (as at 1.12.0) sort headers are
   `<div role="columnheader" onclick=…>` with `svelte-ignore
   a11y_click_events_have_key_events` /
   `a11y_interactive_supports_focus` — **mouse-only**, no tabindex
   ([Table.svelte at v1.31.0](https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/ui/src/lib/table/Table.svelte),
   lines ~504-516 of the published source). Our current table sorts via real
   `<button class="sort-button">` controls. Adopting `Table` as-is regresses
   keyboard sort. Mitigation: keep our sort buttons as an external control row,
   or wrap headers — needs a design decision (prior doc flagged the same gap).
2. **Object-identity row keying**: `{#each rows as object (object)}` keys rows
   by reference; the `key` prop does not change that. Our 2-second poll
   replaces workload objects wholesale — reconcile stable UI row objects
   (keyed by workload name) or focus/menu/sort state will churn. Also note
   1.12's `Table` **mutates** `data` in place when sorting.

---

## AC4 — Token system

### What the host provides

The preloader injects **only** the active theme's registered colors plus
`color-scheme` — no fonts, no spacing, no radii (identical mechanism at
v1.12.0 and v1.31.0). Consequences: (a) styling beyond color is our CSS /
Tailwind / the library's utility classes; (b) any `--pd-*` name the registry
doesn't define is simply absent — there is no error, just fallback.

Token families relevant to us (present at **both** 1.12 and 1.31 unless
noted): `default-text`, `content-*` (bg, header, text, divider, card-*),
`table-*` (header-text, header-unsorted, body-text, body-text-highlight,
body-text-sub-secondary), `input-field-*`, `input-checkbox-*`, `button-*`,
`tab-*`, `modal-*`, `tooltip-*`, `dropdown-*`, `details-*`,
`secondary-nav-*`, `link`/`link-hover-bg`, `state-success/warning/error`,
`status-running/starting/stopped/degraded/not-running/unknown/…/contrast`.
New in **1.31 only**: `accent1`-based accent roles (`default-text-link`,
`default-item-hover`), `state-info`, `status-*-bg` chip backgrounds,
`content-table-border`, `button-primary-text`/`secondary-bg`/`focus-ring`/
`icon-*`, `tooltip-inner/outer-border`, `badge-*`, `progressBar-*`,
`toast-*`, plus `hc-light`/`hc-dark` theme definitions.

### Mapping our tokens

`packages/frontend/src/app.css` defines `--thv-*` (teal accent `#087f78`,
status colors, derived borders). Adoption mapping:

| Ours | Today | Host token (1.31 floor) |
|---|---|---|
| `--thv-accent` `#087f78` | hard-coded teal | drop; use host accent roles: `button-primary-bg`, `default-text-link`, `content-sub-header` |
| `--thv-accent-strong` | darker teal | `button-primary-hover-bg` |
| `--thv-accent-soft` | 12% teal wash | `default-item-hover` / `content-card-selected-bg` |
| `--thv-border` | self-shim over `--pd-default-text` | `content-table-border` (tables), `content-card-border` (cards/dialogs) |
| `--thv-muted` | derived | `table-body-text` (secondary text) / `content-card-text` |
| `--thv-success` `#18794e` | hard-coded | `status-running` (icon/dot) or `state-success` |
| `--thv-warning` `#f2c14e` | hard-coded | `state-warning` / `status-degraded` |
| `--thv-info` `#176b87` | hard-coded | `state-info` (1.31; = accent) |
| `--thv-danger` `#b42318` / `--thv-danger-text` | hard-coded | `state-error` / `button-danger-text` |
| `.status-running/.status-pending/.status-grey` chips | white-on-color | `status-running` + `status-running-bg` etc. (bg chips are 1.31-only) |

Theme adaptivity implications: adopting these tokens gives dark/light for
free on any host (values come from the injected theme), high-contrast on
1.31+ only, and — per the preloader behavior above — token values refresh on
OS theme change but not on in-app appearance switches until the webview
reloads; plan verification accordingly (and expect a brief unstyled first
paint while the async injection lands).

### Bogus `--pd-*` references in our current code (to fix during migration)

Grep across `packages/frontend/src`:

- `--pd-default-text` (58×) and `--pd-content-bg` (32×) — real, fine.
- `--pd-border` (38×), `--pd-input-bg`/`--pd-input-text` (2× each),
  `--pd-content-fg` (3×) — **not registry tokens in any host version**. They
  work today only because `RunForm`, `EditConfigurationDialog`, and
  `ReauthDialog` define them as inline `style` shims over real tokens.
  Migration should replace the shims with the real names above.
- `--pd-font-family` (1×, `app.css`) — **never injected by any host** (colors
  only); it always falls back to our system stack. Keep the local font stack
  and stop pretending it's a host token (the prior doc's "verify computed
  font" caution stands).

---

## AC5 — Migration plan

### Stage 0 — owner decisions first (blocks everything)

1. **Version floor** (the AC2 verdict). Options, with costs:
   a. **Raise floor to `>=1.31.0`** (recommended): full fidelity, simplest
      code. Cost: users on ≤1.30.x (1.31.0 is ~6 weeks old) cannot install.
      Requires amending strategy-s1 success criteria 5 & 6 (which currently
      pin `>=1.12.0`).
   b. **Keep `>=1.12.0`, pin library 1.31.0, accept degradation** on older
      hosts (the upstream K8s Dashboard model: floor 1.26 < pin 1.31). Cost:
      broken-looking buttons/focus rings on 1.12–1.30, the 1.12 System→dark
      bug, no HC; needs honest documentation.
   c. **Keep `>=1.12.0` + polyfill missing tokens** with local light/dark
      definitions (~15 vars, ~1–2 days). Technically workable (host injection
      only overrides tokens it defines) but forks the theme on old hosts and
      still can't fix HC absence or the 1.12 System bug. Not recommended.
2. Note the pre-existing tension independent of ui-svelte: the backend
   already builds against `@podman-desktop/api 1.31.0` while the manifest
   advertises `>=1.12.0`; H1-C verified only specific APIs against 1.12
   declarations. If the floor moves to 1.31.0 that risk closes; if it stays
   at 1.12, an API-surface audit remains outstanding either way.

### Stage 1 — token layer (est. 2–3 days)

- Add `@podman-desktop/ui-svelte` pinned **`1.31.0`** (exact pin, like K8s
  Dashboard) and `svelte-fa`; add `@podman-desktop/webview-api` for typed
  bridge access if desired.
- Wire Tailwind 4 to scan the library: add
  `@source '../../node_modules/@podman-desktop/ui-svelte/dist';` to
  `app.css` (Tailwind-4 native equivalent of the upstream
  `tailwind.config.cjs` content entry). Verify library utility classes in the
  **production** build, not just dev.
- Replace `--thv-*` with `--pd-*` roles per the AC4 table (keep `--thv-*` as
  temporary aliases); delete the inline `--pd-border`/`--pd-input-*` shims in
  `RunForm`/`EditConfigurationDialog`/`ReauthDialog`; fix
  `--pd-font-family`; update `appStyles.spec.ts`.
- Deliverable check: every current view renders correctly themed with **zero
  library components yet** — this stage alone already buys theme adaptivity
  and kills the teal.

### Stage 2 — primitives (est. 3–5 days, lowest risk)

- `Button` everywhere `.thv-button*` is used (Workloads actions, toolbar,
  dialogs footers); `SearchInput` for the Workloads/Registry search;
  `Checkbox` for selection + form checkboxes; `Input` in dialogs;
  `Dropdown` for selects; `Tab` styling for status filter tabs (keep button
  semantics); `Spinner`/`LinearProgress` where loading shows.
- Status chips: keep `StatusBadge`/`StatusInfo` components, restyle onto
  `--pd-status-*` + `status-*-bg`; keep explicit status text (taxonomy is
  ours; `StatusIcon` alone can't express error/unhealthy/unauthenticated).
- Keep `RowMenu` for now (swap to `DropdownMenu` only after a keyboard-parity
  spike; it's on the 1.31-only token list anyway).

### Stage 3 — layouts + table (est. 5–8 days, highest risk)

- `NavPage` on Workloads and Registry (title, search region, filter strip,
  scrolling content); `DetailsPage`/`Page` skeletons for `WorkloadDetail`.
- `Table` adoption for the Servers table **behind the two mitigations**:
  stable row-object reconciliation for the 2s poll (key by workload name),
  and a keyboard-sort strategy (external sort controls, or a thin header
  wrapper). If either proves worse than the win, fall back to the custom
  table with 1.31 tokens (`table-*`, `content-table-border`) — an acceptable
  landing given our table's unique polling/a11y requirements.
- Registry card grid stays custom, token-restyled.

### Stage 4 — dialogs + forms (est. 3–5 days)

- `Modal` for small confirmations (delete-confirm — already on the polish
  list); keep the wide custom shells for `RunForm`/`EditConfigurationDialog`
  (32rem cap makes Modal unusable there) but restyle with `modal-*` tokens.
- `Input`/`Checkbox`/`Dropdown` throughout `RunForm` and
  `EditConfigurationDialog`, preserving every existing behavior (capability
  gating, secret redaction, path picker, rollback).

### Verification (no existing screenshot harness)

1. **Baseline before Stage 1**: capture the four primary views with the
   existing CDP E2E harness ([ADR 0006](../adr/0006-cdp-e2e-testing.md),
   `e2e/cdp.mjs`) against the mock client fixtures
   (`packages/frontend/src/api/mock`) in dark/light; store as reference.
2. **Per-stage diffs**: re-capture after each stage; compare against
   reference and against the native Containers page at matched viewport/zoom.
3. **Themes**: dark, light, hc-dark, hc-light (1.31 host) + appearance
   switching caveat (expect reload-needed behavior; verify no flash of
   unstyled content on load).
4. **Keyboard/a11y pass**: sort, menus, dialogs (focus restore/trap), tab
   navigation, 200% zoom, long-content truncation — the library's known gaps
   (mouse-only sort headers, no Modal focus trap) must not regress us.
5. **Units**: all 30 existing spec files stay green; component swaps update
   selectors where needed. Existing `npm run build`, `lint:check`,
   `typecheck`, `svelte:check`, `npm test` gates per AGENTS.md.

### What stays custom (summary)

Status taxonomy rendering (chips + `StatusInfo`), registry card grid,
`RunForm`/`EditConfigurationDialog` wide dialog shells, `BulkStartFeedback`
(no toast primitive), RowMenu until DropdownMenu parity is proven, and any
table fallback. Icons: use the library's `Icon`/svelte-fa rather than our
inline SVGs where it fits (svelte-fa becomes a real dependency).

### Effort summary

| Stage | Estimate |
|---|---|
| 0 decisions | 0.5 d |
| 1 token layer | 2–3 d |
| 2 primitives | 3–5 d |
| 3 layouts + table | 5–8 d |
| 4 dialogs + forms | 3–5 d |
| verification (woven through) | 2–3 d |
| **Total** | **~16–25 dev-days (~2–3 focused weeks)** |

### Open decision points for the owner

1. Floor: raise to `>=1.31.0` (recommended), accept degradation, or polyfill.
   This amends strategy-s1 success criteria 5/6 — needs explicit sign-off.
2. Table: adopt `Table` with mitigations vs. keep custom table on 1.31
   tokens. (Spike says both are viable; adoption is more work but more
   native.)
3. Keyboard sort strategy if adopting `Table` (external controls vs.
   wrapper vs. upstream fix to chase).
4. `RowMenu` → `DropdownMenu` timing (parity spike gate).
5. Whether the delete-confirm modal (polish list) uses library `Modal` —
   small, low-risk first adoption.

---

## GO/NO-GO

**GO** — `@podman-desktop/ui-svelte` is a real, published, officially
recommended package with a component inventory covering most of our needs,
and the host runtime it depends on is stable and well-understood across
versions.

- **What it costs:** ~2–3 focused weeks of staged frontend work; new direct
  deps (`ui-svelte` pinned 1.31.0, `svelte-fa`, Font Awesome); a Tailwind
  source-listing packaging step; losing the hand-rolled teal identity; and —
  the real price — **either** an engines-floor raise to `>=1.31.0` (excluding
  hosts older than ~6 weeks) **or** knowingly degraded visuals on them.
- **What it needs:** the Stage-0 floor decision (amending the `>=1.12.0`
  success criterion), the Tailwind `@source` wiring, and the token-layer
  rewrite before any component lands.
- **The single biggest risk:** the **Table component on the polling workload
  list** — object-identity row keying that fights our 2-second poll
  (focus/menu/sort state churn) and mouse-only sort headers that regress our
  keyboard-accessible sorting, on the screen that is the product's
  centerpiece. It is mitigable (stable row reconciliation + external sort
  controls + a fallback path) but it is where the adoption can silently
  break behavior that currently works.
