# S1 · MCP Server Management Redesign

> **GH issue:** [#8](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/8) · **Board:** [ToolHive for Podman Desktop](https://github.com/users/Lucifergene/projects/5)
> **Type:** strategy · **Status:** Backlog

## Outcome

Podman Desktop users manage local and remote MCP servers through ToolHive
with the approved, Podman-native redesign shipped in production: one
Servers table with exact statuses, bulk start with per-item outcomes, a
responsive registry, detail views with recovery guidance, and the ability
to edit workloads, manage groups and clear remote authentication blockers.

## User journey (the backbone)

The epics hang off this narrative. A story that serves no step below does
not belong in S1.

1. **Discover** — browse, search and filter the registry; inspect a
   server's details before committing to it. *(F3)*
2. **Run** — configure a server (required fields, review) and launch it.
   *(F3, E0)*
3. **Monitor** — see every server with its exact backend status; sort,
   filter by status/type/search, select rows. *(F1, B1)*
4. **Understand** — drill into a server: context, transport, logs, and why
   it needs attention. *(F4, B1)*
5. **Act** — start/stop/restart/delete one server; start many with a
   preview and per-item outcomes. *(F1, F2, B2)*
6. **Maintain** — edit a workload's configuration, manage groups, clear
   remote authentication blockers. *(F5, F6, B3)*
7. **Trust** — naming, attribution, settings and the icon make the
   extension look native and stay honest about being community-run.
   *(P1)*

## Scope

- **Servers table** — selection with select-all/indeterminate/count,
  sortable columns, status tabs synchronized with the search box, Local /
  Remote type filter, clickable status details, compact
  `Start/Stop · Restart · ⋮` actions with container/details links inside `⋮`.
- **Status taxonomy** — All · Running · Starting/stopping · Stopped ·
  Needs attention. Transitioning covers Starting/Stopping/Removing;
  Needs attention covers Error/Unhealthy/Unknown/Unauthenticated/
  Auth retrying/Policy stopped; ordinary Stopped excludes Policy stopped.
  The UI shows exact backend status, never inferred auth/health.
- **Bulk start only** — preview of per-item outcomes; no bulk stop/delete,
  no extra confirmation dialog. Bulk-start eligibility: every selected
  workload except Running/Starting, including Unhealthy and
  Unauthenticated; an accepted request does not prove authentication or
  health.
- **Registry** — responsive three-column cards, search, Local/Remote
  type filter (All/Local/Remote), Cards/List toggle, Configure shortcut,
  More details, refresh, Add custom server.
- **Server detail & recovery** — Overview with full context and per-class
  recovery guidance (remote Unhealthy may self-recover; local Unhealthy
  generally needs a restart).
- **Workload edit** — edit a workload's configuration within what the
  ToolHive API supports, feature-gated when it does not.
- **Groups** — create/assign groups; group visibility in the table.
- **Remote auth** — surface remote authentication blockers as attention
  states and clear them where the API allows.
- **Branding** — **MCP Servers** in the sidebar, **ToolHive MCP Servers**
  in the catalog, scope description "Manage local and remote MCP servers
  through ToolHive", subtle "Powered by ToolHive" attribution,
  community/not-endorsed statement, approved transparent outlined icon.

## Out of scope

- Clients, Skills management, Chat Playground, custom agents.
- Workload **upgrade** surface (deferred; see *Deferred* below).

## Deferred

Decisions to keep something out of v1, with reasons, so they are not
re-litigated during implementation:

- **Workload upgrade flows** — the locked mockup has no upgrade surface;
  re-open as a future strategy if the API grows one.
- **Registry badges/logos/version metadata** in the mockup are
  illustrative; unsupported metadata is not invented for v1.
- **Registry Collections filter** — ToolHive v0.80.0 has no registry
  collections/group data (spike
  [`2026-12-27-thv-registry-collections-spike.md`](../../../research/2026-12-27-thv-registry-collections-spike.md));
  the filter is dropped from v1. Re-open only if a future ToolHive release
  populates `Registry.Groups` or adds a collections API.
- **Remote registry installs — implemented by the RI follow-up story (2026-12-28).**
  Historical note: v1 shipped with an image-only RPC create contract
  (`CreateWorkloadRequest`), so remote (URL-backed) registry entries
  reviewed honestly without sending an install (F3's `installable` switch
  was the single flip point). RI closed the extension-side gap: the create
  contract now carries `url` (exactly-one-of `image`/`url`, validated —
  never a silent fallback), the backend create path maps it onto the
  upstream `createRequest` "Remote server specific fields" (B3-01 §1.2),
  and both the registry configure flow and the add-server Remote URL
  option submit url-based creates. Upstream always accepted `url` +
  `oauth_config` for remotes (B3-01 findings §3.2); OAuth resolution
  remains upstream's server-side flow.
- **Native container links in `⋮`** — the locked mockup renders these as
  preview-only notices. **H1-C verified `navigation.navigateToContainer*`
  (container/logs/inspect/terminal) all exist in the Podman Desktop
  v1.12.0 declarations**, so only the container-id resolution path is
  missing (the thv list payload carries no container id; a small backend
  story using `containerEngine.listContainers()` name→id resolution plus
  an RPC completes this). Requires a small backend story when picked up.
- **Async edit status (H1-A SHOULD-FIX)** — `updateWorkload` awaits the
  long-running edit route (image pulls can take minutes) on the 10s RPC
  path; a slow edit surfaces as an RPC timeout while the edit proceeds.
  The F5 dialog handles this honestly ("edit continues; refresh to
  observe"). Follow-up: adopt the `createWorkload` background-status
  pattern (creates[] in getServerInfo) for edits.
- **Three `⋮` menu entries from the mockup** — "Authenticate…" (re-auth
  lives on the detail recovery callout per F6 scope), "Customize tools…"
  (upstream `tools` is a filter, not a discovered inventory — B3-01/E0)
  and "Copy to group…" (no upstream copy/move endpoint — B3-01). Each is
  spike-justified; recorded here so success criterion 1 stays satisfied.
- **Mockup Settings tab "ToolHive Secrets"** — still deferred: Secrets
  management already ships via the existing create/edit
  secret-reference flows. The sibling **"Registry" tab is now shipped**
  (RG story, 2026-12-28), closing the H1-A known limitation:
  `PUT /registry/default` joined the contract as `updateRegistryConfig`
  (registry source + OAuth configuration; sparse pointer semantics — no
  source field resets to the built-in default, no `auth` clears the
  OAuth configuration; kick-off + poll like `registryLogin` because
  upstream validates remote sources server-side), the GET /registry
  envelope's source fields (`registry_type`, `registry_source`,
  `auth_config` — public OAuth fields only, no secrets) surface through
  `getRegistryAuthStatus`, and the Settings page grew the mockup's tab
  navigation with the capability-gated Registry tab (source select,
  OAuth form, review → apply flow, sign in/out with the F6 semantics).
- **Mockup detail "Tools" tab** — impossible at thv v0.80.0 (`tools` is a
  filter, never a discovered inventory — payload spike §5; the mockup's
  own Tools callout says so). Same bound as "Customize tools…".
- **Mockup Settings "Diagnostics" extras** (beyond the shipped community
  statement) — the mockup's additional diagnostics rows were illustrative;
  only the community statement carried real meaning for v1.

## Success criteria

1. Every behavior in the locked mockup is either implemented against the
   real ToolHive API or explicitly listed in *Deferred* above.
2. Every acceptance criterion in every story maps to at least one
   automated test — the full chain AC → test → story → epic → journey step
   is recorded in [`traceability.md`](traceability.md).
3. `npm run build`, `lint:check`, `typecheck`, `svelte:check`
   (0 new errors) and `npm test` are green on the integration branch.
4. Every merged diff passed an independent fresh-context review against
   its acceptance criteria.
5. The extension installs and its core flows run on Podman
   Desktop >= **1.31.0** (floor raised 2026-12-28 with the ui-svelte
   adoption decision; see the spike); any residual runtime risk is
   documented in the H1 findings.
6. No breaking changes: extension ID `toolhive`, `toolhive.*`
   configuration keys, command IDs, view type, and stored user data all
   remain unchanged. The engines floor is `>=1.31.0` per the adoption
   decision (was `>=1.12.0`).

## Delivery waves

| Wave | Contents | Parallelism |
|---|---|---|
| **0 · Foundation** | E0 contract & fixtures, plus all **spikes** (B2-01, B3-01, F3-01) that gate Wave 1 design | Serial; human approves the contract |
| **1 · Build** | B1, B2, B3, F1, F2, F3, F4, F5, F6, P1 | Parallel agents, one worktree per agent, contracts-first via E0 |
| **2 · Integration** | I1 — ordered merges, real-client swap, live ToolHive end-to-end | One integration owner |
| **3 · Hardening** | H1 — independent review, accessibility, 1.12 verification | Review agents |

## Epic index

| Epic | Title | Journey step | Wave | GH | Depends on |
|---|---|---|---|---|---|
| E0 | Shared contract & fixtures | underpins all | 0 | [#9](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/9) | spikes B2-01/B3-01/F3-01 |
| B1 | Backend workload metadata projection | Monitor, Understand | 1 | [#10](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/10) | E0 |
| B2 | Backend bulk start | Act | 1 | [#11](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/11) | B2-01, E0 |
| B3 | Backend edit, groups & remote auth | Maintain | 1 | [#19](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/19) | B3-01, E0 |
| F1 | Servers table | Monitor, Act | 1 | [#12](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/12) | E0 |
| F2 | Bulk start UI | Act | 1 | [#13](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/13) | F1, B2 |
| F3 | Registry | Discover, Run | 1 | [#14](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/14) | F3-01, E0 |
| F4 | Server detail & recovery | Understand | 1 | [#15](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/15) | F1, B1 |
| F5 | Workload edit & groups UI | Maintain | 1 | [#20](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/20) | B3, F1 |
| F6 | Remote auth UI | Maintain | 1 | [#21](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/21) | B3, F1 |
| P1 | Branding & packaging | Trust | 1 | [#16](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/16) | — |
| I1 | Integration | all | 2 | [#17](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/17) | all Wave 1 |
| H1 | Review & hardening | all | 3 | [#18](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/18) | I1 |

## References

- Locked interactive mockup: [`../../../design/toolhive-ui/index.html`](../../../design/toolhive-ui/index.html)
- Design notes: [`../../../design/toolhive-ui/README.md`](../../../design/toolhive-ui/README.md)
- Status/search spec: [`../../../superpowers/specs/2026-12-27-toolhive-server-status-search-design.md`](../../../superpowers/specs/2026-12-27-toolhive-server-status-search-design.md)
- Bulk-start spec: [`../../../superpowers/specs/2026-12-27-toolhive-bulk-start-design.md`](../../../superpowers/specs/2026-12-27-toolhive-bulk-start-design.md)
- Studio parity research: [`../../../research/2026-12-27-studio-parity-and-podman-integration.md`](../../../research/2026-12-27-studio-parity-and-podman-integration.md)
- Podman-native UI research: [`../../../research/2026-12-27-podman-native-ui-research.md`](../../../research/2026-12-27-podman-native-ui-research.md)

## Decisions ratified by the owner (2026-12-28 morning)

- **Design direction: full `@podman-desktop/ui-svelte` adoption** — supersedes
  the locked mockup's hand-rolled styling as the shipped look. Spike verdict
  ([`2026-12-28-ui-svelte-adoption-spike.md`](../../../research/2026-12-28-ui-svelte-adoption-spike.md)):
  GO in four staged waves. Owner decisions (2026-12-28): **version floor
  raised to `>=1.31.0`** (closes the API-typings tension); **Table adopts the
  ui-svelte Table** — the Servers table must look and behave like Podman
  Desktop's native tabs (Containers et al.) — with the two mitigations the
  spike names: stable workload-name row keys against the 2s poll, and a
  keyboard-sort strategy. The mockup remains the behavioral authority.
- **Ship path: polish first, then PR.**
- **Polish in scope for the PR:** delete-confirm modal + keyboard focus,
  View-logs deep link, a11y micro-items (RowMenu aria-controls, StatusInfo
  announcement, Settings ErrorBanner unification).
- **Follow-up feature order:** container links (started immediately —
  independent of styling), remote registry installs, async edit status,
  registry OAuth configure.

## Visual polish cycle (2026-12-28 afternoon, owner-directed)

- **Authority: ui-svelte/Podman-native look wins visual conflicts.** The
  locked mockup remains the authority for STRUCTURE, content, states and
  copy; the native design language renders it.
- **Addition beyond the mockup:** the approved three-server MCP glyph
  before every server-row name, green when running, muted otherwise.
- **Model split for this cycle:** gpt-6-luna performs visual
  verification (screenshots + delta reports only); GLM 5.3 writes all
  code. No other models.
