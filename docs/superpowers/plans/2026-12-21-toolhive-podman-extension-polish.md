# ToolHive Podman Desktop Extension Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the approved native-feeling MCP Servers, Registry, Settings, and full Studio-parity custom local-server experience in the independent Podman Desktop extension.

**Architecture:** Keep the Svelte 5 webview, shared typed RPC, and backend-owned ToolHive REST calls. Separate the transient webview create input (which may contain newly typed secret values) from the ToolHive REST request (which contains only secret references); orchestrate secret storage and workload creation in the backend. Keep long native file selection outside the 10-second RPC call using a short-start/async-result operation.

**Tech Stack:** TypeScript, Svelte 5, Tailwind CSS, `@podman-desktop/api`, Vitest, npm workspaces.

**Spec:** `docs/superpowers/specs/2026-12-21-toolhive-podman-extension-design.md`

## Global Constraints

- Preserve the ToolHive **v0.79.0** minimum; verify version-specific support for create, secrets, volumes, and network settings, and visibly gate only unsupported controls.
- Keep all ToolHive HTTP and secret-store calls in `packages/backend`; the webview uses shared RPC only.
- The webview RPC timeout is **10 seconds**. Image pulls and user-waiting native pickers must use kick-off plus polling, never a long RPC.
- Raw secret values may cross the webview/backend RPC transiently for storage, but must never enter ToolHive workload-create JSON, retained create status, logs, or displayed errors.
- Reuse the existing create-progress/failure path and preserve lifecycle, error, and accessibility regression behavior.
- Do not embed ToolHive Studio, add a UI runtime dependency, or mutate/restart the live Podman Desktop instance/workloads during verification.
- Match Podman Desktop's native system typography and host light/dark surfaces; use restrained ToolHive teal and semantic status colors.

## Review Focus

1. **ToolHive echoes a submitted secret in an HTTP error body:** ensure backend redaction occurs before create-status storage or RPC serialization. Test secret-store and workload-create failures whose response bodies contain the exact submitted value.
2. **Native volume selection takes longer than 10 seconds or completes after its form closes:** test pending polling, user cancellation, abandonment, and late-result discard without timing out the initial RPC or populating a later form.
3. **A selected create option is unsupported by the connected ToolHive version:** test the v0.79.0 floor and each version-gated capability; never silently omit the selection.
4. **Network mode/allowlist combinations:** test proxy + anywhere, proxy + selected hosts/ports (including empty), no isolation, and host networking against exact wire payloads.
5. **Secret-key and form-row collisions:** test existing-key suffix selection, explicit existing-secret reuse, duplicate env/secret targets, and validation that leaves the user's form intact.

---

## File Map

- `packages/shared/src/types.ts` — RPC create input, ToolHive wire request, secret/volume/network models, create status, capability and picker result types.
- `packages/shared/src/toolhive-api.ts` — create, registry-refresh, secret-list, and async volume-picker RPC signatures.
- `packages/backend/src/toolhive-rest-client.ts` — ToolHive v0.79+ version, secret, registry-refresh, and workload wire calls.
- `packages/backend/src/api-impl.ts` — background secret/create orchestration, safe error recording, capability reporting, and picker-operation lifecycle.
- `packages/backend/src/extension.ts` — inject the Podman Desktop native open-dialog function and selected host path.
- `packages/backend/src/toolhive-rest-client.spec.ts`, `api-impl.spec.ts`, `extension.spec.ts` — request contracts and backend lifecycle/security tests.
- `packages/frontend/src/lib/RunForm.svelte` — accessible Configuration/Network access create dialog and validation.
- `packages/frontend/src/App.svelte` — dialog ownership, route-compatible opening, and shared form props.
- `packages/frontend/src/routes/Workloads.svelte`, `Registry.svelte`, `Settings.svelte`, `packages/frontend/src/lib/Nav.svelte`, `packages/frontend/src/app.css` — native styling, labels, add paths, registry refresh/provenance, and consistent surfaces.
- `packages/frontend/src/lib/RunForm.spec.ts`, `packages/frontend/src/routes/Registry.spec.ts`, `Workloads.spec.ts`, existing `packages/frontend/src/lib/Nav.spec.ts`, and new `packages/frontend/src/App.spec.ts` — UI behavior and regressions.
- `packages/backend/icon.png` — official ToolHive mark asset.

## Task 1: Define Shared Create Contracts and ToolHive REST Mapping

**Files:**

- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/toolhive-api.ts`
- Modify: `packages/backend/src/toolhive-rest-client.ts`
- Test: `packages/backend/src/toolhive-rest-client.spec.ts`
- Test: `packages/shared/src/types.spec.ts`

**Interfaces:**

- Produces `CreateWorkloadRequest` as the webview-to-backend input: existing identity/env/group/port fields plus `transport`, `target_port`, `cmd_arguments`, `proxy_mode`, `secrets` (existing `{name,target}` references), `newSecrets` (`{name,target,value}` transient values), `volumes` (`{host,container,accessMode:'ro'|'rw'}`), and `networkAccess` (`{mode:'proxy'|'none'|'host', destinations:'anywhere'|'selected', hosts:string[], ports:number[], allowHostAccess:boolean}`). Optional fields remain omitted when unused.
- Produces `ToolHiveCreateWorkloadRequest` as the REST body: API snake_case fields only; it contains no `newSecrets` or raw secret values. Includes `name`, `image`, `group`, `env_vars`, `transport`, `target_port`, `cmd_arguments`, `proxy_port`, `proxy_mode`, `secrets`, `volumes`, `network_isolation`, `permission_profile`, and `allow_docker_gateway` as appropriate.
- `ToolHiveRestClient.createWorkload(request: ToolHiveCreateWorkloadRequest): Promise<{name:string; port:number}>`.
- `ToolHiveRestClient.listSecretKeys(): Promise<string[]>`, `createSecretKey(key:string,value:string): Promise<string>`, and `refreshRegistry(): Promise<void>`.

- [ ] **Step 1: Add failing REST contract tests**

In `toolhive-rest-client.spec.ts`, add tests asserting:

- `GET /api/v1beta/secrets/default/keys` maps returned `keys[].key` to string names.
- `POST /api/v1beta/secrets/default/keys` sends `{key,value}` and returns the created `key`.
- `POST /api/v1beta/registry/default/refresh` is issued and accepts an empty success body.
- `POST /api/v1beta/workloads` sends the exact snake_case create body for Docker and package-manager images, including `target_port`.
- Proxy/none/host network mappings match Studio's source contract: proxy sets `network_isolation:true` plus `permission_profile.network.outbound`; anywhere sets `insecure_allow_all:true`; selected destinations map host/port arrays and `insecure_allow_all:false`; host sets `permission_profile.network.mode:'host'`; none disables isolation; `allowHostAccess` maps only to `allow_docker_gateway` for proxy mode.
- Volumes serialize as ToolHive's `host:container` string, adding `:ro` only for read-only. `rw` is omitted as Studio does.
- stdio includes `proxy_mode`; SSE/Streamable HTTP do not send a contradictory proxy mode.

- [ ] **Step 2: Run the focused tests and confirm they fail**

Run: `npx vitest run -r packages/backend packages/backend/src/toolhive-rest-client.spec.ts`  
Expected: new method and request-shape assertions fail; existing tests remain collected.

- [ ] **Step 3: Define shared request/wire types and REST methods**

Add the named interfaces above to `types.ts`; extend `ToolHiveApi` with registry refresh, secret listing, and create input signatures. Keep UI-friendly camelCase isolated from REST snake_case by adding a pure `toToolHiveCreateWorkloadRequest(request: Omit<CreateWorkloadRequest, 'newSecrets'>): ToolHiveCreateWorkloadRequest` serializer in `toolhive-rest-client.ts`. Add explicit `target_port` serialization. Keep optional empty arrays/undefined properties consistent with ToolHive's accepted create request and pin the expected JSON in tests. Confirm API fields against both v0.79.0 and v0.80 source before setting the capability matrix in Task 2.

- [ ] **Step 4: Implement the secret and registry endpoints**

Use the API paths above. Parse only known response fields; do not log request bodies. Propagate typed status errors, leaving value redaction to the backend orchestration task that knows the submitted values.

- [ ] **Step 5: Run the REST/shared test suites**

Run: `npx vitest run -r packages/backend packages/backend/src/toolhive-rest-client.spec.ts` and `npm run test:shared`  
Expected: both pass; payload assertions prove raw form-only secret fields are absent from the wire request.

- [ ] **Step 6: Commit the contract boundary**

```bash
git add -- docs/superpowers/specs/2026-12-21-toolhive-podman-extension-design.md docs/superpowers/plans/2026-12-21-toolhive-podman-extension-polish.md packages/shared/src/types.ts packages/shared/src/toolhive-api.ts packages/shared/src/types.spec.ts packages/backend/src/toolhive-rest-client.ts packages/backend/src/toolhive-rest-client.spec.ts
git commit -m "define custom server API contracts"
```

## Task 2: Implement Secret-Safe Asynchronous Create Orchestration

**Files:**

- Modify: `packages/backend/src/api-impl.ts`
- Modify: `packages/shared/src/types.ts`
- Create: `packages/backend/src/create-workload.ts`
- Test: `packages/backend/src/api-impl.spec.ts`
- Test: `packages/shared/src/types.spec.ts`

**Interfaces:**

- Consumes the `CreateWorkloadRequest`, `ToolHiveCreateWorkloadRequest`, and REST methods from Task 1.
- `ToolHiveApiImpl.createWorkload(request: CreateWorkloadRequest): Promise<{name:string}>` remains kick-off-only.
- Backend create status remains keyed by workload name with `creating|failed`; errors stored in `CreateStatus.error` are safe display strings only.
- Add an explicit `ToolHiveCapabilities` shape for package launches, secrets, volumes, and network profiles to `ServerInfo`; compute it from `thvVersion` already provided by `ServerManager.getInfo()` using a source-verified version matrix that preserves v0.79.0 where supported and gates only unsupported options.
- `getToolHiveCapabilities(version?:string): ToolHiveCapabilities` returns the source-verified capability set; a missing/unparseable version returns all advanced capability flags as false.

- [ ] **Step 1: Add failing orchestration/security tests**

In `api-impl.spec.ts`, add tests asserting:

- For a new requested key already present, backend picks the next free `_2`, `_3`, etc. key before saving, then sends the returned stored key and target as a workload secret reference.
- Existing secret references are passed through without creating a duplicate secret.
- Workload create runs only after all new secret writes succeed; failed secret storage prevents workload creation.
- The ToolHive workload request contains secret references but never raw values or `newSecrets`.
- A mocked secret endpoint and a mocked workload endpoint that echo `super-secret-value` in their error bodies do not expose that value in `getServerInfo().creates`, API error envelopes, or later serialized status.
- If storing the second of multiple secrets fails, no workload is started; already-stored secrets remain and the error does not contain any submitted value.
- The selected version capability map preserves v0.79.0-supported controls and reports false for any feature whose first supported version is later; below-floor versions keep lifecycle APIs available but do not present unsupported create controls as usable.

- [ ] **Step 2: Run focused tests and confirm they fail**

Run: `npx vitest run -r packages/backend packages/backend/src/api-impl.spec.ts`  
Expected: missing secret orchestration/capabilities/redaction assertions fail.

- [ ] **Step 3: Add secret preparation and safe error helpers**

Add `packages/backend/src/create-workload.ts` with secret preparation. It lists current secret keys, selects collision-free keys using Studio's `_2` suffix rule, stores new values sequentially, and returns `{name,target}` refs. Add `safeCreateError(err, submittedValues): string` that redacts every submitted raw value before any error becomes a retained create status or RPC envelope. Never log the original request or caught body. Convert the sanitized form request with Task 1's `toToolHiveCreateWorkloadRequest` serializer only after secret references replace `newSecrets`.

- [ ] **Step 4: Convert UI input to ToolHive wire payload**

In `api-impl.ts`, accept the form request, mark the workload `creating`, and launch a backend-owned async task. The task stores new secrets, strips `newSecrets`, maps network settings and volumes into the Task 1 wire type, then calls `createWorkload`. On success remove progress; on failure store only `safeCreateError`. Do not add same-submission retry or delete created secrets after failure.

- [ ] **Step 5: Add the version capability matrix**

Pin feature thresholds to the v0.79.0 and v0.80.0 API sources before coding. For each feature, encode the earliest verified version; expose that result through `ServerInfo.capabilities`. If all requested features are available at v0.79.0, mark all true at the existing floor. Do not infer support from error-message text.

- [ ] **Step 6: Run backend/shared tests and verify redaction paths**

Run: `npm run test:backend` and `npm run test:shared`  
Expected: pass; secret canary text is absent at all retained/RPC boundaries while references reach the ToolHive request.

- [ ] **Step 7: Commit the backend create orchestration**

```bash
git add -- packages/backend/src/api-impl.ts packages/backend/src/api-impl.spec.ts packages/backend/src/create-workload.ts packages/shared/src/types.ts packages/shared/src/types.spec.ts
git commit -m "orchestrate secure custom server creation"
```

## Task 3: Add the Asynchronous Native Volume Picker

**Files:**

- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/toolhive-api.ts`
- Modify: `packages/backend/src/api-impl.ts`
- Modify: `packages/backend/src/extension.ts`
- Test: `packages/backend/src/api-impl.spec.ts`
- Test: `packages/backend/src/extension.spec.ts`

**Interfaces:**

- `beginVolumePathSelection(): Promise<{operationId:string}>` opens the host dialog in the background and returns immediately.
- `getVolumePathSelection(operationId:string): Promise<{state:'pending'}|{state:'selected';path:string}|{state:'cancelled'}|{state:'expired'}>` is a short poll; a selected result is returned once and removed.
- `abandonVolumePathSelection(operationId:string): Promise<void>` marks the result unwanted; it cannot force-close Podman Desktop's already-open native dialog, and any later result is discarded.
- Inject `pickHostPath: () => Promise<string|undefined>` into `ToolHiveApiImpl`; production implementation uses `extensionApi.window.showOpenDialog({selectors:['openFile','openDirectory']})` and returns `Uri.fsPath`.

- [ ] **Step 1: Add failing picker lifecycle tests**

In `api-impl.spec.ts`, use a deferred `pickHostPath` promise and fake timers to assert:

- `beginVolumePathSelection()` resolves with an operation ID without waiting for the picker promise.
- The operation remains `pending` after advancing beyond 10 seconds.
- Resolving the picker returns `selected(path)` exactly once; a `undefined` native result becomes `cancelled`.
- Abandoning before resolution discards the late path and never makes it available to a later operation.
- Expired operation IDs return a stable cancelled/expired result without leaking a stale path.

- [ ] **Step 2: Run focused tests and confirm they fail**

Run: `npx vitest run -r packages/backend packages/backend/src/api-impl.spec.ts`  
Expected: picker API and lifecycle assertions fail.

- [ ] **Step 3: Implement the operation registry**

Keep a bounded in-memory map of picker operation IDs and states in `ToolHiveApiImpl`; start `pickHostPath()` without awaiting it in the RPC method. Consume selected paths once, mark abandoned operations, and expire abandoned/completed records after a bounded lifetime. Catch native dialog errors and convert them to non-sensitive terminal errors/cancelled state without retaining paths for a later form.

- [ ] **Step 4: Wire Podman Desktop's native picker**

In `extension.ts`, inject a function that calls `window.showOpenDialog` with both file and directory selectors and converts the first returned `Uri` to `fsPath`. Return `undefined` on user cancellation. Do not expose direct browser filesystem access.

- [ ] **Step 5: Run backend tests**

Run: `npm run test:backend`  
Expected: all tests pass, including >10-second picker completion, cancellation, abandon, and late-result cases.

- [ ] **Step 6: Commit the picker RPC**

```bash
git add -- packages/shared/src/types.ts packages/shared/src/toolhive-api.ts packages/backend/src/api-impl.ts packages/backend/src/extension.ts packages/backend/src/api-impl.spec.ts packages/backend/src/extension.spec.ts
git commit -m "add asynchronous native volume path picker"
```

## Task 4: Build the Custom Local-Server Dialog

**Files:**

- Modify: `packages/frontend/src/lib/RunForm.svelte`
- Modify: `packages/frontend/src/lib/RunForm.spec.ts`
- Modify: `packages/frontend/src/App.svelte`
- Modify: `packages/frontend/src/routes/Workloads.svelte`
- Modify: `packages/frontend/src/routes/Registry.svelte`
- Test: `packages/frontend/src/App.spec.ts` (create if absent)

**Interfaces:**

- `RunForm` receives `{image?:string,name?:string,onClose:()=>void,onSubmitted:(name:string)=>void}` and loads `ToolHiveCapabilities` through `toolhiveClient.getServerInfo()` while open; keep capability decisions out of App routing.
- `App.svelte` owns dialog visibility and prefill. `Workloads` and `Registry` receive `onAddServer(prefill?:{image?:string;name?:string}):void`; Registry additionally sends its image-backed row through that callback.
- Existing `#/run?image=...&name=...` links bootstrap the modal and canonicalize back to the parent route; they no longer create a separate non-modal product flow.
- `RunForm` submits a complete `CreateWorkloadRequest`, including transient `newSecrets`, to the Task 2 RPC. It does not store form secrets durably; after a successful kick-off, it clears the secret input state and returns to MCP Servers.

- [ ] **Step 1: Add failing component tests for the form contract**

In `RunForm.spec.ts`, assert:

- Docker image mode and `npx`/`uvx`/`go` package mode build correct image references.
- Required name/image/package, group, transport, conditional `target_port`, proxy mode/port, ordered command arguments, env rows, new secret inputs, existing-secret reuse, and volumes map to the shared request model.
- Network settings cover proxy/anywhere, proxy/selected hosts+ports, no isolation, host network, and host-access permission.
- Duplicate env keys/secret targets, malformed ports, and incompatible fields are blocked with field-level errors and preserve user input.
- Unsupported capability controls are disabled with a version explanation; no selected value is silently dropped.
- Secret inputs are cleared after successful kick-off; if the workload later fails, the form is not rehydrated with the raw values.
- Closing/cancelling picker leaves a manually typed host path unchanged; closing the form abandons its operation and ignores late results.

- [ ] **Step 2: Run the focused frontend tests and confirm they fail**

Run: `npx vitest -c packages/frontend/vite.config.js run packages/frontend/src/lib/RunForm.spec.ts`  
Expected: new control/request/validation assertions fail against the current compact form.

- [ ] **Step 3: Implement the modal and Configuration tab**

Refactor `RunForm.svelte` into the approved accessible dialog with a scrollable body and fixed header/tabs/footer. Add Docker/package switch, identity, transport-dependent fields, command arguments, env rows, secret rows (new vs existing), volume rows, and local field validation. Use native dialog operation polling for host-path Browse. Keep keyboard semantics, focus return, and form submission accessible.

- [ ] **Step 4: Implement Network access tab and capability messaging**

Implement the three network modes and conditional destination fields from the spec. Serialize UI state in the shared request format; do not perform ToolHive mapping in Svelte. Add warnings for host mode and empty selected destinations. Disable only capabilities reported unavailable.

- [ ] **Step 5: Wire App-owned dialog and route compatibility**

Move modal state/prefill into `App.svelte`; add callbacks from MCP Servers and Registry. Preserve direct `#/run` query links by opening the dialog from its decoded parameters and returning to `/` without changing existing workload-detail or Registry routes. Ensure close returns focus to the invoking control where it still exists.

- [ ] **Step 6: Run frontend tests and Svelte/type checks**

Run: `npx vitest -c packages/frontend/vite.config.js run packages/frontend/src/lib/RunForm.spec.ts packages/frontend/src/App.spec.ts` and `npm run typecheck:frontend`  
Expected: all new form/route tests pass and Svelte/TypeScript reports no errors.

- [ ] **Step 7: Commit the custom-server dialog**

```bash
git add -- packages/frontend/src/lib/RunForm.svelte packages/frontend/src/lib/RunForm.spec.ts packages/frontend/src/App.svelte packages/frontend/src/App.spec.ts packages/frontend/src/routes/Workloads.svelte packages/frontend/src/routes/Registry.svelte
git commit -m "build full custom server configuration dialog"
```

## Task 5: Complete the Live Registry Experience

**Files:**

- Modify: `packages/shared/src/types.ts`
- Modify: `packages/shared/src/toolhive-api.ts`
- Modify: `packages/backend/src/toolhive-rest-client.ts`
- Modify: `packages/backend/src/api-impl.ts`
- Modify: `packages/frontend/src/routes/Registry.svelte`
- Modify: `packages/frontend/src/routes/Registry.spec.ts`
- Test: `packages/backend/src/toolhive-rest-client.spec.ts`
- Test: `packages/backend/src/api-impl.spec.ts`

**Interfaces:**

- Uses `refreshRegistry(): Promise<void>` and `listRegistry(): Promise<RegistryServer[]>` from Task 1.
- Registry metadata remains optional; `RegistryServer` may represent remote entries only where supported fields exist. A row without local image cannot open an install action.
- Registry UI owns `servers`, `totalCount`, `refreshing`, and current query state; total count is derived from the unfiltered response, not fixed data.

- [ ] **Step 1: Add failing backend and frontend refresh tests**

Test backend refresh endpoint mapping and `api.refreshRegistry()` error propagation. In `Registry.spec.ts`, assert the refresh action calls refresh once, reloads the list after success, prevents overlapping clicks, retains the last good list on failure, and shows a clear error. Assert counts use live response values and search count is not mislabeled as total catalog size. Assert remote/no-image entries do not expose Run.

- [ ] **Step 2: Run focused tests and confirm they fail**

Run: `npx vitest run -r packages/backend packages/backend/src/toolhive-rest-client.spec.ts packages/backend/src/api-impl.spec.ts` and `npx vitest -c packages/frontend/vite.config.js run packages/frontend/src/routes/Registry.spec.ts`  
Expected: refresh, count, and no-image assertions fail until implemented.

- [ ] **Step 3: Implement response mapping and refresh RPC**

Map `servers` plus only contract-verified `remote_servers` fields. Preserve entries without images for discovery but do not enable local install. Add API implementation forwarding for refresh; use `withClient` typed error behavior.

- [ ] **Step 4: Implement Registry count, provenance, and refresh UI**

Use live loaded entries for the total count and label filtered counts as results. Render provenance only when returned by a verified ToolHive response/config source; otherwise show neutral “ToolHive registry” copy. On refresh, disable/relabel the button, invoke refresh, reload the unfiltered list to update `totalCount`, then reload the active query; retain the last successful list if either request fails.

- [ ] **Step 5: Run backend/frontend tests**

Run: `npm run test:backend` and `npx vitest -c packages/frontend/vite.config.js run packages/frontend/src/routes/Registry.spec.ts`  
Expected: refresh success/failure, counts, race-safe search, and no-image behavior pass.

- [ ] **Step 6: Commit the Registry flow**

```bash
git add -- packages/shared/src/types.ts packages/shared/src/toolhive-api.ts packages/backend/src/toolhive-rest-client.ts packages/backend/src/toolhive-rest-client.spec.ts packages/backend/src/api-impl.ts packages/backend/src/api-impl.spec.ts packages/frontend/src/routes/Registry.svelte packages/frontend/src/routes/Registry.spec.ts
git commit -m "add live registry refresh and result counts"
```

## Task 6: Apply Native Navigation, MCP Servers Presentation, and Official Icon

**Files:**

- Modify: `packages/frontend/src/lib/Nav.svelte`
- Modify: `packages/frontend/src/routes/Workloads.svelte`
- Modify: `packages/frontend/src/routes/Settings.svelte`
- Modify: `packages/frontend/src/routes/WorkloadDetail.svelte`
- Modify: `packages/frontend/src/lib/StatusBadge.svelte`
- Modify: `packages/frontend/src/lib/ErrorBanner.svelte`
- Modify: `packages/frontend/src/app.css`
- Modify: `packages/frontend/src/App.svelte`
- Modify: `packages/backend/icon.png`
- Test: `packages/frontend/src/routes/Workloads.spec.ts`
- Test: `packages/frontend/src/lib/Nav.spec.ts`

**Interfaces:**

- User-visible navigation labels: `MCP Servers`, `Registry`, `Settings`.
- Workloads view keeps current route `/` and all existing action contracts; heading, empty-state copy, and table labels use MCP Server language without changing backend workload terminology.
- Use host CSS variables already present in Podman Desktop (including `--pd-content-bg`) and define a small shared token set in `app.css` for accent/surface/border/focus. Do not hard-code a light-only or dark-only canvas.

- [ ] **Step 1: Add failing navigation/lifecycle presentation assertions**

In Nav/Workloads tests, assert the three labels, active route states for `/`, `/workloads/:name`, `/registry`, and `/settings`, MCP Servers heading, and unchanged accessible names/handlers for stop/start/delete confirmation and create dismiss. Retain regression assertions for stopped-workload visibility and duplicate confirmation names.

- [ ] **Step 2: Run focused tests and confirm failures**

Run: `npx vitest -c packages/frontend/vite.config.js run packages/frontend/src/routes/Workloads.spec.ts packages/frontend/src/lib/Nav.spec.ts`  
Expected: renamed navigation/heading assertions fail while lifecycle baseline assertions continue to pass.

- [ ] **Step 3: Restyle navigation and MCP Servers table**

Update visible labels and replace purple-only emphasis with native surfaces, restrained ToolHive teal active/accent treatment, semantic status/error colors, clearer spacing, and responsive table behavior. Preserve the current lifecycle state machine and button labels used by tests/accessibility.

- [ ] **Step 4: Restyle Registry, Settings, details, and shared feedback**

Apply the same tokens and spacing to Settings, WorkloadDetail, StatusBadge, and ErrorBanner so navigation between views remains coherent. Do not alter Settings semantics or detail/lifecycle operations.

- [ ] **Step 5: Replace the placeholder icon**

Use the official ToolHive mark from the verified official asset source, inspect its transparency/contrast at the extension's rendered size against light and dark host backgrounds, and replace `packages/backend/icon.png` with a legible official variant without modifying the mark geometry.

- [ ] **Step 6: Run frontend tests and style checks**

Run: `npm run test:frontend` and `npm run typecheck:frontend`  
Expected: the full frontend suite passes; all pre-existing route/query/lifecycle tests remain green.

- [ ] **Step 7: Commit the native visual polish**

```bash
git add -- packages/frontend/src/lib/Nav.svelte packages/frontend/src/routes/Workloads.svelte packages/frontend/src/routes/Settings.svelte packages/frontend/src/routes/WorkloadDetail.svelte packages/frontend/src/lib/StatusBadge.svelte packages/frontend/src/lib/ErrorBanner.svelte packages/frontend/src/app.css packages/frontend/src/App.svelte packages/backend/icon.png packages/frontend/src/routes/Workloads.spec.ts packages/frontend/src/lib/Nav.spec.ts
git commit -m "polish native MCP server extension interface"
```

## Task 7: Full Verification and Safe Handoff

**Files:**

- Verify: all files changed in Tasks 1–6.
- Modify documentation only if shipped command/behavior changes require it: `README.md`, `docs/DEVELOPMENT.md`.

**Interfaces:**

- Uses all completed APIs and UI callbacks from prior tasks.
- No new product interfaces are introduced in this task.

- [ ] **Step 1: Run all automated suites**

Run: `npm run test`  
Expected: backend, shared, and frontend suites pass, including all pre-existing regression tests.

- [ ] **Step 2: Run static checks and build**

Run: `npm run typecheck`, `npm run lint:check`, `npm run format:check`, `npm run build`  
Expected: all commands pass. Record pre-existing lint failures separately if the baseline still contains any; do not claim a clean lint result without output evidence.

- [ ] **Step 3: Check review-focus conditions together**

Run targeted tests for secret redaction, version capability gating, secret-key collision, network request mapping, and native picker late completion. Expected: canary secret is absent from all captured backend/client outputs; no unsupported or stale picker value is submitted.

- [ ] **Step 4: Verify UI without mutating the live extension**

Use component tests and a standalone local frontend/dev preview for light/dark appearance and modal layout. Do not relaunch Podman Desktop, install the OCI extension, or create/stop/delete workloads. Clearly note that picking up rebuilt extension code in the live host requires separate user authorization because the current webview bridge is sensitive to reloads.

- [ ] **Step 5: Review final diff and document outcomes**

Run: `git diff --check` and `git status --short`; inspect the full diff against the approved design. Report tests and any limitations precisely. Do not push, create a PR, or modify live workloads in this plan.

---

## Dependency Order

1. Task 1 establishes shared and REST contracts.
2. Tasks 2 and 3 consume those contracts independently (secure create orchestration; async host-path selection).
3. Task 4 integrates the form against both backend contracts.
4. Task 5 completes live Registry behavior using Task 1's refresh contract and Task 4's shared add/run entry.
5. Task 6 applies consistent native styling while preserving tested behaviors.
6. Task 7 verifies the complete extension without touching live workloads.
