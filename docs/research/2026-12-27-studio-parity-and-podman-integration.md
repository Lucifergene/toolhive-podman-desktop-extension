# ToolHive Studio parity and Podman Desktop integration research

Status: initial source research complete; proposed information architecture and
runtime-version policy pending approval. No new feature implementation approved.

## Agreed context

- Preserve the Podman-native Svelte direction (approach B).
- Podman Desktop minimum version: 1.31.0, approved by the user.
- Container integration is limited to linking an MCP server to its matching native
  container/details and logs. Follow the native Images row pattern: compact
  start/stop, restart and ellipsis icons; put container links in the ellipsis dropdown.
  Per the user's subsequent refinement, Delete server… is last in the dropdown,
  separated by a divider and requiring confirmation. Restart is disabled when stopped.
  No Runtime tab, sidecar inventory, image/mount panels, or reverse-navigation work.
- New goal: inventory Studio MCP-management capabilities, plan management feature parity, and identify
  useful host integrations such as MCP workload → native container details.
- Revisit the earlier polish-only feature exclusions: they are not exclusions
  from this new parity investigation.
- User explicitly excluded Client management, Skills management, Chat Playground,
  and Custom agents, including client discovery/registration, connection shortcuts,
  client configuration/group-access workflows, provider/model settings and assistant persistence.
  Do not reintroduce them as future parity requirements.

## Research checklist

- [x] Identify Studio repository, latest release, and pinned research baseline.
- [x] Inspect shipped routes, feature implementations, and backend/API contracts.
- [x] Compare each feature family with the extension's current contract.
- [x] Verify public Podman Desktop navigation/contribution/resource APIs.
- [x] Investigate workload/container identity and lifecycle boundaries.
- [x] Recommend UI placement, dependencies, risks, and incremental delivery options.
- [x] Clarify parity scope with the user (Clients, Skills, Playground, Custom agents explicitly excluded).

## Baseline

Studio latest release reported by GitHub on 2026-12-27: `v0.44.1`, published
2026-12-16, commit `2ced66be610960fbf89748a516550b8affd20efe`.
Current main was also identified (`55268da2cd0252eab37801af768e0a3cee97a427`),
but shipped feature claims will use the release rather than assume main is shipped.

Research checkout (read-only source inspection; no dependencies installed):
`/private/var/folders/bb/fmz9wg5s6xg2k8fnl0d9fy100000gn/T/opencode/toolhive-studio-v0.44.1-research`.

References:
- https://github.com/stacklok/toolhive-studio/releases/tag/v0.44.1
- https://github.com/stacklok/toolhive-studio/tree/v0.44.1

## Evidence boundaries

This is static source/API research, not a live Studio acceptance test. Inspected
released routes, components, form schemas, orchestration, and the generated API
snapshot, then checked representative endpoints against ToolHive v0.80.0's own
Swagger and container labels/runtime source. Podman APIs were checked against
the installed @podman-desktop/api 1.31.0 declarations and released host source.
No dependencies were installed in the research checkout and no running workloads,
client config files, secrets, or registry settings were changed.

Slack searches found general ToolHive discussions, but no useful evidence for
the proposed container navigation/mapping. Those claims are grounded in source,
not implied maintainer endorsement. Public web documentation was used for context;
the pinned release is the parity baseline, rather than a moving docs/main target.

## Main conclusion

Management parity is feasible as a native Svelte extension, but it is not only
UI work. The current shared contract omits group management, full workload
configuration, remote creation/authentication, tools discovery/filtering, registry
metadata/configuration, secret CRUD, and workload upgrades. Most management
operations have ToolHive REST support. MCP tool discovery additionally requires
an MCP client in the backend; Studio implements that through Electron IPC, not
a convenient ToolHive REST tools-list endpoint.

Keep the current backend/shared/frontend boundary. Recreate workflow outcomes
using ui-svelte, not Studio's React/shadcn/Lucide/TanStack UI stack or its private
Electron bridge. The host integration should connect management to native
resource inspection, not create a competing container management implementation.

## Management feature inventory and proposed placement

The following covers the inspected management feature families. Final parity
acceptance still needs field-level and failure-case tests, not just matching
menu labels. Paths below are relative to the Studio repository at v0.44.1.

### 1. Clients and per-group access — explicitly excluded by user

Studio has discovery/registration and group-scoped connection management, but
none of it is part of this extension's target. Do not add a Clients page, Connect
Clients shortcuts, access-review dialogs, client discovery/registration RPC, or
client configuration-file editing. This is a scope exclusion, not a deferred phase.

MCP protocol discovery used internally for the Tools tab is not client-application
management and remains in scope. External consumers may still use server endpoints;
the extension simply does not manage those applications or their configuration.

### 2. Groups — partial; current extension only accepts/displays a group string

Studio lists/creates groups, filters their workloads, deletes groups with workloads
after explicit confirmation, and **copies** a server to a group under a unique
name. Copy is not move and may start another workload using secret references.

Proposed placement: group selector on MCP Servers; **Manage groups** command beside
it; **Copy to group…** in the server menu. Groups organize workloads, with no
client-access management controls.
Avoid a permanent second global sidebar just to reproduce Studio's group sidebar.
Make selected/all-groups scope visible. Protect default group deletion and show
the exact affected workloads for destructive actions. Explain any ToolHive-side
configuration consequences that remain inherent in a group operation without
adding client-management workflows.

Backend: group CRUD, full workload configuration read, create/copy orchestration,
name collision handling. Preserve configuration fields, not Studio bugs or partial
copy projections. Do not add a Move command until its semantics/API are designed.

Evidence: `renderer/src/features/mcp-servers/components/groups-manager/`,
`components/group-actions-dropdown.tsx`, `hooks/use-copy-server-to-group.ts`.

### 3. Local creation and configuration editing — partial

Existing image/package, transport, env/secrets/args/volumes/network controls are
already substantial. Studio also fetches an existing run configuration and edits
it. Current extension has create input but no full configuration read/update RPC.

Proposed placement: one Add Server workflow with Registry/Local/Remote entry
choices; detail **Configuration** tab for read/review and explicit Edit action.
Preserve secret references and unknown/unmodified fields; show restart/disruption
implications. Keep simple creation approachable while advanced controls remain
available in disclosed sections. Validate round-trip correctness field by field.

Backend: `GET /workloads/{name}` and `POST /workloads/{name}/edit`, secret
orchestration, capability-aware conversion. The current 10s RPC constraint means
long edits/redeploys need operation IDs and polled status, not awaited UI requests.

Evidence: `renderer/src/features/mcp-servers/hooks/use-update-server.tsx`,
`lib/orchestrate-run-local-server.tsx`, `lib/form-schema-local-mcp.ts`,
`renderer/src/common/lib/form-schema-mcp.ts`.

### 4. Remote MCP servers and authentication — absent for create/edit

Studio supports remote URL setup, automatic auth discovery, OAuth2/OIDC, bearer
token references, scopes/resource/callback settings, and header forwarding using
plaintext values or secret references. These are not just an extra URL field.

Proposed placement: Remote branch of Add Server; remote indicator in the list;
authentication status and relevant recovery in Overview; auth/header configuration
under Configuration. The exact auth recovery action must follow supported API
behavior, not a fabricated Reauthenticate endpoint. Remote workloads have no local
MCP server container, so do not render broken native container links for them.

Backend: remote create/edit models, secret reference handling, asynchronous auth
lifecycle/status, safe system-browser launch of validated authorization URLs,
cancellation/timeouts/redaction. Reuse ToolHive's auth implementation; do not build
a new OAuth stack in the Svelte page or expose tokens to ordinary view state.

Evidence: `renderer/src/features/mcp-servers/components/remote-mcp/`,
`lib/orchestrate-run-remote-server.tsx`,
`renderer/src/common/lib/workloads/remote/form-schema-remote-mcp.ts`.

### 5. Registry metadata and guided installation — partial, important gap

Studio merges local/remote registry entries and curated server groups, offers
detail pages and list/card views, and generates install fields from metadata
(required env vars/secrets, transport/proxy/volume defaults and group selection).
Curated multi-server groups have a guided installation workflow.

Current extension projects most metadata away and prefills only image/name.
That can omit configuration needed to make registry installations work.

Proposed placement: Registry catalog → detail page → guided installation using
the same local/remote forms. Present curated multi-server collections separately
from an installed workload's membership group; these are different concepts.
Retain provenance/version/repository only when supplied. Include view preference,
search that does not match every namespaced entry unintentionally, and restore
search/scroll position when returning from a detail page.

Backend/shared: richer typed registry metadata, remote entries, collection
definitions, detail retrieval, validated default merging, per-server install
progress and honest partial completion. No automatic group/workload creation
merely because a preview/detail page opened.

Evidence: `renderer/src/routes/(registry)/-registry.route.tsx`,
`features/registry-servers/components/form-run-from-registry/`,
`components/multi-server-install-wizard.tsx`.

### 6. Tool discovery, filtering, overrides, drift — absent

Studio discovers live MCP tools through an MCP client, shows names/descriptions,
enables a persistent tool allowlist, supports renamed/described overrides, and
compares tools with registry metadata. Its inspected Customize Tools page is
registry-gated and requires a running server. Supporting arbitrary custom servers
would be an intentional extension enhancement, not existing Studio parity.

Proposed placement: server detail **Tools** tab. Include search, enabled count,
explicit Apply/Cancel, override editing and stopped/auth-required guidance.
Distinguish runtime-wide filtering (affects clients) from hypothetical per-chat
selection; no playground is in scope. Discovery does not authorize running tools.
Manual tool execution/Inspector is an optional separate enhancement, not needed
to reproduce the inspected management workflow.

Backend: MCP client transport/session lifecycle, bounded tools/list discovery,
schema normalization, configuration read/update, revision/conflict checks and
restart feedback. Disconnect on completion/cancellation; no secret-valued URL
or arbitrary client-supplied endpoint should be trusted through RPC.

Evidence: `main/src/utils/mcp-tools.ts`,
`renderer/src/features/mcp-servers/sub-pages/customize-tools/page.tsx`,
`components/customize-tools-table.tsx`, `components/dialog-override-tool.tsx`.

### 7. Version updates and configuration drift — absent

Studio compares installed registry images/tags with registry metadata and offers
version update review. It detects required env/secret changes and opens Edit and
Review rather than blindly substituting an image. The inspected UI uses the
edit path for this, even though newer upgrade API endpoints also exist.

Proposed placement: restrained update indicator on applicable rows; review in
Overview/Configuration. Show installed versus target reference, changed inputs,
and expected disruption. Do not claim digest/security freshness from tag comparison.

Backend: version/registry matching, full config preservation, asynchronous edit/
upgrade operations, error recovery. Select a tested implementation path; do not
replace the image via Podman Engine APIs behind ToolHive's back.

Evidence: `renderer/src/features/mcp-servers/hooks/use-update-version.tsx`,
`hooks/use-is-server-from-registry.tsx`, `components/drift-details.tsx`.

### 8. Secrets management — partial

Current extension lists keys and creates secrets as part of workload creation.
Studio additionally has searchable key listing plus standalone create, replace,
and delete actions. It does not need to reveal stored values for this workflow.

Proposed placement: **Settings → Secrets**, with inline Create Secret available
from configuration. Label it ToolHive Secrets, not Podman container-engine Secrets:
they are separate stores and must not silently synchronize. Replace is write-only;
delete requires confirmation and known usage warnings. Do not claim a complete
usage graph unless configuration inspection can actually establish one.

Backend: keys create/update/delete, dependency checks where possible, transient
input redaction. Preserve ADR 0003's safe stored-but-unused secret behavior on
failed creates; never globally delete secrets during workload cleanup.

Evidence: `renderer/src/common/components/settings/tabs/secrets-tab.tsx`,
`renderer/src/features/secrets/components/secrets-table.tsx`, `secret-dropdown.tsx`.

### 9. Registry source configuration/authentication — absent

Studio supports default catalog, local JSON, remote JSON URL, and registry server
API sources, including registry authentication/login/logout and configuration
permissions. That is separate from container image registry credentials.

Proposed placement: **Settings → Registry**, with source/last-refresh/auth state
visible in Registry. Use a native file picker for local source selection. Respect
effective server settings/permissions instead of making every form freely editable.

Backend: registry info/source settings, source validation, refresh, browser auth
operations, typed permission/unavailable states. Never overwrite a shared registry
configuration without showing that it affects other ToolHive clients/apps.

Evidence: `renderer/src/common/components/settings/registry/registry-tab.tsx`,
`registry-form.tsx`, `use-registry-form.ts`, `registry-api-oauth-fields.tsx`.

### 10. Logs, status context, and diagnostics — partial

Studio logs include search/highlight, copy filtered logs, refresh, and virtualization
for longer output; remote workloads use proxy logs. Existing extension exposes both
log endpoints but has a much simpler viewer. Studio also exposes CLI alignment,
application diagnostics and versions.

Proposed placement: detail **Logs** tab for MCP/proxy output; row **⋮** menu for
native container/logs links; **Settings → Diagnostics** for ToolHive socket/mode/version/
binary selection and extension diagnostics. Do not report container Running as
proof the MCP server is healthy/authenticated. Add status_context to safe models.

Delegate PD runtime resources, image/container inspection and extension management
to native pages. Studio window controls, app auto-update/tray/autostart/theme and
newsletter/telemetry are not duplicated; map applicable outcomes to host behavior.
ToolHive binary management remains extension-owned, respecting an adopted server
and externally managed CLI instead of replacing them automatically.

Evidence: `renderer/src/features/mcp-servers/sub-pages/logs-page/index.tsx`,
`renderer/src/common/components/settings/tabs/{cli,logs,version}-tab.tsx`.

### Not established as shipped Studio management UI

- Workload export exists in the API snapshot, but no corresponding UI invocation
  was found in the inspected renderer. Config import/export can be useful later,
  but is not silently promoted to a shipped parity requirement.
- Batch stop/restart/delete endpoints exist, but a user-facing selectable bulk
  management workflow was not established. If added, classify it as a separate
  extension feature with partial-failure and ownership semantics.
- Virtual MCP/optimizer/plugin endpoints or code references are not proof of an
  enabled Studio UI. The inspected META_OPTIMIZER flag is disabled with a sunset
  comment. Do not resurrect it as a parity requirement.
- Kubernetes/Operator administration is not equivalent to local Studio management
  and is not introduced by the container-link integration.

## Podman-native integrations

### Confirmed public API building blocks

Installed `node_modules/@podman-desktop/api/src/extension-api.d.ts` exposes:

- `containerEngine.listContainers()` across engines, including stopped containers.
- `containerEngine.inspectContainer(engineId, id)` and `onEvent` for safe discovery
  and invalidation. Project only non-sensitive fields; inspect data can contain env.
- `navigation.navigateToContainer(id)`, `navigateToContainerLogs(id)`,
  `navigateToContainerInspect(id)`, `navigateToContainerTerminal(id)`.
- `navigateToImage(id, engineId, tag)`, named-volume navigation, runtime Resources,
  CLI Tools, extension navigation and global back/forward history integration.
- `commands.registerCommand` plus manifest `dashboard/container` menus, and
  conditional icon contributions via `containerLabelKeys`.

Container navigation takes only an ID, unlike inspection's engine+ID tuple.
Preserve the tuple in our own mapping and revalidate uniqueness before invoking
navigation. Do not pass a made-up composite ID or hard-code internal renderer URLs.
Host navigation rejects nonexistent containers, so catch disappearance races and
refresh/show a useful message instead of leaving a dead link.

No public `navigateToNetwork` was found in the installed navigation surface.
Do not promise one-click native network-detail navigation. Network metadata can
still be discovered, and a documented command or future API can be evaluated.

References:
- https://podman-desktop.io/docs/extensions/developing/menu
- https://podman-desktop.io/docs/extensions/developing/when-clause-context
- https://github.com/podman-desktop/podman-desktop/blob/v1.31.0/packages/main/src/plugin/navigation/navigation-manager.ts

### Recommended integrations and placement

The user rejected the expanded runtime-management proposal. Keep only:

1. **Compact row actions:** start/stop, restart and **⋮**, adapting native Images
   density to MCP workflows. Restart uses a circular arrow with a Restart server
   tooltip, disabled for stopped servers. Delete server… is last in the dropdown,
   after a divider, with confirmation. No repeated Open container/Auth details text in the table. Secondary
   server-management operations remain in a dropdown, not a modal full of buttons.
2. **Open container / Container logs:** two dropdown entries that open the matched
   primary container in Podman Desktop. The server name continues opening ToolHive
   details. Remote workloads have no local MCP container and omit these entries.
   Missing/ambiguous local matches must not navigate to a guessed container.
3. **Read-only association:** resolve the appropriate container safely behind these
   links. Lifecycle changes continue through ToolHive; native views are not rebuilt.

Explicitly remove Runtime tabs, sidecar/resource inventories, image/storage panels,
reverse Open in ToolHive contributions, inspect/terminal shortcuts and broader
recovery/history projects from this integration scope. Public APIs listed above
are research findings, not commitments to add their UI.

Native reference: `packages/renderer/src/lib/image/ImageActions.svelte` at Podman
Desktop v1.31.0 uses inline run/delete `ListItemButtonIcon` controls and a dropdown
for secondary actions. That icon wrapper is renderer-internal, so an extension
will need public ui-svelte primitives with a small local equivalent, not imports
from Podman Desktop internals. The HTML study only approximates those components.

### Identity model: not a container-name substring search

ToolHive v0.80 source defines `toolhive=true`, `toolhive-name`,
`toolhive-basename`, `toolhive-group`, and the runtime auxiliary flag
`toolhive-auxiliary-workload=true`. The latter is different from
`toolhive-auxiliary`, which is also defined for auxiliary workload semantics.
Do not conflate them.

Suggested read-only resolver:

1. Resolve the current ToolHive connection identity and its runtime when known.
2. List host-visible containers once, index by engine, full ID and standard labels.
3. Require the managed label plus exact base/name association for a primary;
   exclude auxiliary sidecars. Confirm group/runtime evidence where available.
4. Exclude auxiliary containers; do not enumerate or link sidecars in this UI.
5. If matching remains ambiguous, withhold navigation and explain that no unique
   container was resolved. Never pick the first name match. Without engine identity,
   even one plausible candidate is not proof of the ToolHive target runtime.
6. Cache with bounded invalidation on container/provider events, coalesce changes,
   and refresh before navigation. Never run per-row engine scans every two seconds.
7. Remote workload, engine not registered in PD, deleted container,
   and unsupported runtime are distinct empty/unavailable states, not generic errors.

ToolHive remains the lifecycle authority: start/stop/restart/edit/delete through
ToolHive, not `containerEngine.stopContainer/deleteContainer`. Native PD pages
retain their own raw controls; explain that direct sidecar/container mutations
can desynchronize a managed workload. We cannot disable those host controls from
the extension or prevent changes made by other clients.

References:
- https://github.com/stacklok/toolhive/blob/v0.80.0/pkg/labels/labels.go
- https://github.com/stacklok/toolhive/blob/v0.80.0/pkg/container/docker/client.go
- https://github.com/stacklok/toolhive/blob/v0.80.0/pkg/container/docker/squid.go
- https://github.com/stacklok/toolhive/blob/v0.80.0/pkg/container/docker/envoy.go

## Useful upstream data currently omitted from our type model

ToolHive v0.80 `core.Workload` includes `remote`, `transport_type`, `proxy_mode`,
`status_context`, `tools`, `labels`, and `started_at`, beyond our minimal shared
interface. The current REST list method returns the response without explicit
projection, so fields may exist at runtime, but UI code lacks a typed/validated
contract for them. Registry handling does explicitly discard much metadata.

Correction to the earlier polish-only research: the current extension does not
expose uptime, but upstream does provide `started_at`. A truthful elapsed-running
indicator could be added after mapping and validating it; creation age is not
uptime, and remote/zero timestamps must not display misleading durations.
Engine identity is still not present in that ToolHive workload model.

Reference: https://github.com/stacklok/toolhive/blob/v0.80.0/pkg/core/workload.go

## Proposed information architecture

Keep three primary destinations rather than one new top-level tab per feature:

```text
ToolHive
  MCP Servers     Registry     Settings

MCP Servers
  Search · status filter · group selector · Manage groups · Add server
  Server details
    Overview | Tools | Configuration | Logs
  Row actions: start/stop · restart · ⋮
    ⋮ → Open container / Container logs (matched local workloads only)
    ⋮ → Delete server… (last, separated; requires confirmation)

Registry
  Catalog → server/collection details → guided installation

Settings
  Connection & startup | Registry | ToolHive Secrets | Diagnostics
```

This is a proposal, not an approved navigation spec. Secrets/registry source
settings are infrequent configuration tasks; tools/configuration/logs belong to the
server they describe. Group filtering belongs in the workload list. Keep native
inspection in PD rather than building an Inspect JSON/terminal duplicate.

## Podman Svelte design constraints

- Reuse `NavPage`, `DetailsPage`, `FormPage`, `Table`/columns, `Input`, `Dropdown`,
  `Checkbox`, `Button`, `DropdownMenu`, `Tab`, feedback/progress components.
- Four-theme semantic tokens; host density/typography; no imported Studio branding,
  pill-heavy controls, secondary global app shell or React stack.
- Apply explicit accessible sorting fallback if the pinned Table keyboard gap is
  confirmed; proper route-link versus in-page-tab semantics; visible focus.
- Long async operations use operation state rather than blocking RPC; per-operation
  progress/cancellation and persistent inline errors supplement transient feedback.
- Form unsaved-change protection, contextual required fields, redacted review,
  explicit restarts and impact, no client-configuration management or automatic
  host permission changes.
- Native menu/command/history integration must preserve list/group state and remain
  usable from keyboard, at narrow widths/zoom, and while resources change externally.

## API and compatibility findings

Representative groups, registry auth, secret update/
delete, workload edit, and upgrade-check paths were present in both Studio's
snapshot and ToolHive v0.80.0's own Swagger. This is contract evidence, not a
runtime compatibility test of every field or proof of v0.79 support.

Podman minimum remains the approved 1.31.0. ToolHive currently warns below v0.79
and gates several create options at v0.79/v0.80. Recommend defining v0.80 as the
initial complete management-parity baseline and explicitly gating earlier servers;
do not silently raise the minimum without user agreement. Newer ToolHive versions
can change API behavior, so discover capabilities rather than assume compatibility.
Parity baseline is Studio v0.44.1's in-scope server management, not all
future Studio commits.

Reference: https://github.com/stacklok/toolhive/blob/v0.80.0/docs/server/swagger.json

## Delivery approaches to discuss

1. **Staged native management parity — recommended.** Design the complete scoped
   feature map now, implement tested vertical slices: native foundation/resource
   identity+navigation; richer registry+groups; remote/edit/tools/upgrade;
   secrets/registry settings/diagnostics and parity acceptance closure. All in-scope
   families remain targets; staging is not a quiet reduction to basic management.
2. **One large parity release.** Same final native scope, but all management
   workflows arrive together. More uniform initial launch, much larger validation
   surface and longer wait before useful container integration is available.

Embedding Studio or delegating missing management workflows to a Studio window is
not full native parity and conflicts with the chosen Svelte/ADR direction.
Optional native host delegation for container/image inspection is different:
those are existing PD capabilities, not missing ToolHive management features.

This expansion is a multi-stage feature project, not just a theme migration.
Final design will need an ADR updating ADR 0003's teal styling and expanded
management workflows, while preserving its three primary destinations, secret
handling and async-operation safeguards.

## Decisions and acceptance work still needed

- Confirm staged versus all-at-once rollout; do not revisit the already-excluded
  Clients/Skills/Playground/agents scope.
- Agree ToolHive version baseline and behavior for older/adopted instances.
- Approve the three-destination placement and detailed server tabs through mockups.
- Resolve runtime identity evidence and ambiguous/missing mappings in a live,
  read-only integration check before promising automatic association.
- Write per-feature user-observable outcomes and failure cases, including
  group operation side effects, collection partial failure, unknown config retention,
  tool-filter impact, secret replacement/deletion, auth cancellation, and upgrade
  drift. A feature label or endpoint alone does not establish parity.
- Test native and ToolHive concurrent changes, missing/stopped containers, remote
  workloads, multiple engines, all themes, accessibility and bounded resource use.
- Keep read-only discovery and navigation separate from mutation authorization;
  no background auto-connect/auto-update/auto-cleanup based on a heuristic match.

## Placement preview

An illustrative interactive layout study is stored at
`.superpowers/brainstorm/7644-1798357460/content/studio-management-no-clients.html`
(gitignored). It demonstrates three primary destinations, server detail tabs,
workload groups, registry-guided flows, settings sections and the proposed
native container/logs menu links. It contains no Clients management, Skills,
Playground, Agents, Runtime tab, sidecar inventory, or image/mount panels.

Earlier browser checks covered the larger, now-rejected Runtime study and the
subsequent Clients removal. Those screenshots do not represent the current scope.
The current revision removes the Runtime renderer/route and replaces the action
column with icon controls and an anchored dropdown. Native links remain preview
notices, not live host calls; sample local associations do not establish resolver
correctness. This is not production component, accessibility, theme, or
interoperability validation.

Fresh browser verification of the compact-actions revision confirmed four rows
with three icon-only controls each and no inline container/auth links; the local
dropdown contains Open container / Container logs, while the remote dropdown
omits both. Escape closes the menu and restores trigger focus; End selects the
last item. Server details expose only Overview / Tools / Configuration / Logs.
Tools, Registry and Settings still render. At 640px there was no page-width
overflow and the open dropdown stayed inside the viewport. No JavaScript page
errors were observed. Both the list and open-dropdown screenshots were visually
inspected (`compact-actions-servers.png`, `compact-actions-menu.png` in the same
brainstorm directory).

The subsequent restart refinement was browser-checked: all four rows show
start/stop, restart and ellipsis controls; no inline delete remains; stopped
Playwright has restart disabled. Delete server… is the last dropdown item after
a divider and opens a confirmation naming the selected workload. Local container
links remain available and are absent on the remote row. No JavaScript page
errors were observed; `restart-actions-menu.png` was visually inspected.
