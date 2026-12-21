# ToolHive Podman Desktop Extension — Design Brief

Date: 2026-12-21  
Status: Approved for implementation  
Supersedes: The UI and local custom-server scope in `2026-12-16-toolhive-podman-desktop-extension-design.md`; all unrelated architecture and lifecycle decisions in that document remain in force.

## Intent

Make the independent ToolHive Podman Desktop extension feel like a native part of Podman Desktop and let users discover, configure, and manage local MCP servers without switching to a terminal or embedding ToolHive Studio. The approved visual direction keeps Podman Desktop's host typography and light/dark surfaces, uses restrained ToolHive teal and semantic status colors, gives the workload list clearer spacing, and replaces the template artwork with the official ToolHive mark.

The custom-server experience is intended to match ToolHive Studio's local-server setup, including package-manager launches, environment values and secrets, arguments, volumes, proxy settings, and network isolation. This is UI and behavior parity within the extension's own Svelte application—not a React Studio embed.

## Goals

- Use **MCP Servers**, **Registry**, and **Settings** as the primary navigation labels.
- Preserve current workload discovery, status, start/stop, delete confirmation, logs, errors, create progress, and server recovery behavior while improving presentation.
- Support both registry discovery and manually configured local servers.
- Show live registry information, response-derived counts, truthful catalog provenance, and an explicit refresh action.
- Provide the approved Studio-derived custom local-server flow, with validation and backend support rather than a static/mock-only form.
- Keep all ToolHive I/O and secret storage in the extension backend; the Svelte webview communicates through typed shared RPC.
- Preserve the project's existing build, accessibility, and test conventions.

## Non-goals and anti-goals

- Do not embed ToolHive Studio or make it a runtime dependency.
- Do not add remote MCP proxy creation, client registration, or a general-purpose secrets-management screen.
- Do not change ToolHive's lifecycle ownership or bypass the existing stop-then-delete behavior.
- Do not treat preview/mock data, a guessed count, or a refresh-button click as a real registry result.
- Do not persist or log raw secret values in extension state, browser storage, logs, or error text.
- Do not install images, create test workloads, restart Podman Desktop, or mutate live workloads as part of design or read-only verification.

## Approaches considered

1. **Recreate Studio's local-server behavior in this extension's existing Svelte/RPC/backend structure — chosen.** This keeps the extension independent, follows the approved visual direction, and reuses the existing typed API and background-create pattern. It takes more implementation than the current form but is the only approach that delivers the selected parity without coupling to a separate UI.
2. **Embed or import ToolHive Studio's React UI — rejected.** It conflicts with the requirement to improve the standalone extension and would add a second UI/runtime integration boundary.
3. **Keep the current compact image/env form and defer advanced setup — rejected.** It would not meet the user's explicit Full Studio parity choice.

The user approved the visual direction and the Studio-derived form flow. This brief records the remaining implementation boundaries; approval of this brief is still required before production code changes.

## Approved visual and navigation direction

- Match Podman Desktop's native system typography and host-provided light/dark appearance rather than imposing a separate branded shell.
- Use ToolHive teal as a restrained accent, semantic colors for workload status and errors, and clearer spacing/hierarchy in the MCP Servers table.
- Replace the purple “Hello World!” extension icon with the official ToolHive mark. Select an official asset/variant that remains legible against Podman Desktop's supported icon backgrounds; do not redraw or distort the mark.
- Rename the user-facing Workloads navigation and page heading to **MCP Servers**, while retaining existing route and internal workload/API terminology where it avoids unnecessary compatibility changes.
- Keep **Registry** and **Settings** as peer navigation destinations. Preserve existing Settings behavior and restyle it consistently rather than broadening its purpose.

## MCP Servers view

Retain the existing lifecycle table and its behavior, including workload polling, start/stop, confirmed deletion, recovery, create progress/failure, and empty/error states. Improve table spacing and scanning hierarchy without removing supported details or weakening accessible action names.

The primary add action offers two paths:

1. **Browse Registry** navigates to the live registry.
2. **Enter image manually** opens the custom local-server dialog.

Registry “Run” actions open the same form with available name/image information prefilled. An entry without a compatible local image must not be presented as directly runnable through the local create flow.

## Registry view and refresh

- Continue reading from ToolHive's live registry endpoint through the backend; search remains debounced and race-safe.
- Display counts from the returned result set, not hard-coded preview values. Search-result counts should be distinguished from total loaded entries.
- Display only provenance that the ToolHive API/configuration actually provides. If source metadata is unavailable, use neutral wording such as “ToolHive registry”; do not claim the list is the entire upstream catalog.
- Add an explicit refresh action backed by `POST /api/v1beta/registry/default/refresh`. On completion, reload the registry and update the count/list. Show loading and actionable errors; prevent overlapping refresh requests.
- Map only response fields whose meaning is supported by the API. Account for registry response shapes such as `servers` and `remote_servers` only where their entries can be represented safely; do not fabricate image fields or enable local Run for non-image entries.

## Custom local-server flow

Use one accessible modal/dialog with **Configuration** and **Network access** tabs. Keep the form scrollable with stable header, tabs, and footer. The Install action submits real validated data in production; only the standalone design preview remains a no-op.

### Configuration tab

- **Server type:** Docker image or package manager. Supported package protocols are `npx`, `uvx`, and `go`; package mode maps to ToolHive's protocol-qualified image reference (for example, `npx://package-name`).
- **Identity:** required server name and optional ToolHive group.
- **Transport:** `stdio`, `sse`, or `streamable-http`. Show target port when required for non-stdio transport. Show configurable proxy mode for stdio, consistent with Studio's rules; transport-bound proxy modes are derived rather than independently contradicted.
- **Proxy port:** optional validated port; empty means ToolHive chooses automatically.
- **Command arguments:** ordered individual arguments, with add/remove controls.
- **Environment variables:** repeatable key/value pairs; validate nonempty/unique keys and preserve values exactly where allowed.
- **Secrets:** allow entry of new secret values and reuse of existing ToolHive secrets, with an explicit mapping from the secret key to the environment target. Mask secret inputs. Keep raw values only in form memory until submit, and never include them in errors or logs.
- **Storage volumes:** repeatable host-path/container-path/access-mode rows, with read-only/read-write selection. Use Podman Desktop's native open dialog (`showOpenDialog`, file and directory selection) for the host path; retain a text path field for accessibility and correction. The extension must not copy host files or grant broader host access.
- Validate required fields, names, ports, duplicate env/secret targets, paths, and incompatible settings before dispatch. Keep field-level feedback actionable and do not silently drop unsupported values.
- Preserve the existing ToolHive v0.79.0 minimum. Before implementation, verify each advanced request/secret/network capability against v0.79.0 and v0.80.0 contracts. If an optional capability is not supported by the connected version, disable only the affected control and explain the required version; do not silently omit user-selected settings or block existing workload management.

### Network access tab

- Default to **Isolate behind an HTTP proxy**, matching Studio's local form.
- Offer **No isolation** and **Host networking** with plain-language security explanations; clearly warn that host networking bypasses outbound filtering.
- In proxy isolation mode, allow **Anywhere** or **Selected destinations**. Selected destinations support repeatable host/domain and port allowlists; show a warning when an empty selected allowlist blocks outbound traffic.
- Include the **Allow host machine access** option and explain its effect.
- Reflect these options in ToolHive's v0.80-supported create request `network_isolation` shape. Validate the exact request against source/contract tests rather than inferring semantics from UI labels.

### API mapping and orchestration

- Extend the webview-to-backend `CreateWorkloadRequest` in `packages/shared/src/types.ts` to model local-create options and transient new-secret inputs (secret name, environment target, and raw value). The backend consumes those raw values only to store them through ToolHive; define a separate ToolHive REST create-request type containing secret references only, never raw values. Include transport, `cmd_arguments`, `target_port`, `proxy_port`, proxy mode, volumes, and network-isolation settings in the relevant type.
- Package-manager mode uses the protocol-qualified image reference expected by ToolHive. Docker-image mode sends the image unchanged after trimming/validation.
- Include `target_port` when supplied. ToolHive v0.80's create request supports it; do not repeat the omission observed in Studio's create helper when its update helper includes it.
- Save newly entered secret values through ToolHive's secrets API before submitting the workload, then send only secret references in the create request (the Studio pattern maps `{ name: storeKey, target: envName }`). Existing-secret reuse must follow ToolHive's list/get contract and collision behavior; never overwrite an existing secret silently.
- Perform secret creation and the potentially long image-pulling workload create as a backend-owned asynchronous create operation. The RPC kick-off must stay inside the existing 10-second message boundary; report creating/failed state through `getServerInfo().creates`, as the current workload-create flow does.
- If secret storage succeeds but workload creation fails, retain the ToolHive-managed secret and report a sanitized failure. Do not automatically delete secret keys because they may predate this request or be referenced elsewhere. Do not offer automatic retry of the same submission or retain its raw values; the user starts a new create and may select the already-stored secret. Dismissing the create error does not delete that secret.
- Confirm exact secret-list/create payloads, collision behavior, and any cleanup/retry details with the v0.80 API contract and focused tests before implementation; do not rely on UI behavior alone.

### Native volume-path picker and RPC lifetime

`showOpenDialog()` waits for user interaction and therefore must not be awaited inside a normal ToolHive RPC call, whose message channel times out after 10 seconds. Start the native picker as a backend-owned operation that immediately returns an operation ID; expose a short-poll status RPC for `pending`, `selected(path)`, and `cancelled` outcomes. The frontend polls while the dialog is relevant, consumes a selected result once, and marks the operation abandoned when its form closes. Podman Desktop's native dialog is dismissed by the user with its Cancel control; if the form closes first, discard any late selection and expire the operation record after a bounded lifetime. A late completion must never populate a different form. Test a selection that completes after the RPC timeout window, user cancellation, form abandonment, and late-result discard.

## Architecture boundaries

- **Frontend:** `packages/frontend/src/lib/RunForm.svelte` (or focused Svelte components extracted from it), `packages/frontend/src/routes/Registry.svelte`, `packages/frontend/src/routes/Workloads.svelte`, `packages/frontend/src/lib/Nav.svelte`, and `packages/frontend/src/App.svelte` for navigation, form state, accessible interaction, and presentation. The frontend performs no direct ToolHive HTTP calls and stores no durable secret values.
- **Shared contract:** `packages/shared/src/types.ts` and `packages/shared/src/toolhive-api.ts` define serializable request/response types and typed RPC signatures. Include a native host-path picker RPC if required to invoke the Podman Desktop API from the backend.
- **Backend:** `packages/backend/src/toolhive-rest-client.ts` owns ToolHive REST endpoint/payload mapping; `packages/backend/src/api-impl.ts` owns background orchestration, typed failure handling, and registry-refresh RPC. Native host path selection uses the Podman Desktop extension API from the backend, not browser filesystem access.
- **Icon:** replace `packages/backend/icon.png` with the official, correctly legible ToolHive asset/variant.
- **Tests:** extend the existing shared, backend REST/API, and frontend component tests. Keep lifecycle regression coverage intact.

## Error, security, and compatibility behavior

- Preserve typed ToolHive API/connection errors across RPC. Sanitize bounded display text and avoid showing secret values or request bodies that contain them.
- Redact raw submitted secret values in the backend before any failure is written to `getServerInfo().creates`, returned through an RPC error envelope, or otherwise retained for later display. ToolHive error bodies can be reflected in `ToolHiveApiError.message`; frontend-only sanitization is too late. Test a mock secrets endpoint and workload endpoint that each echo the submitted value, and assert it is absent from backend create status, RPC errors, and rendered errors.
- Keep create as kick-off plus polling; never wait for an image pull inside a webview RPC call.
- Handle secret-store failure before workload submission as a failed create with a useful, non-sensitive message. Handle workload-create failure after secret storage without destructive cleanup.
- A dismissed native file picker is cancellation, not an error; it must not overwrite an already-entered path.
- Surface invalid or inaccessible volume mounts as ToolHive create errors. Podman/ToolHive remains responsible for container-side mount validation; the extension must not imply that every host path is available inside a remote Podman machine.
- Preserve existing URL/routes and regression fixes, including stopped-workload visibility, query decoding, and distinct delete-confirm accessible names.
- Registry-refresh failure must retain the last successfully loaded list and clearly indicate that the refresh did not complete.

## Acceptance criteria

1. Navigation reads **MCP Servers**, **Registry**, and **Settings**; MCP Servers still supports all existing lifecycle and recovery actions.
2. The icon is the official ToolHive mark and remains legible on the host's supported icon backgrounds.
3. Registry rows/counts are based on live API results, provenance is truthful, manual browsing remains available, and refresh calls the real ToolHive refresh endpoint before reloading.
4. Registry and manual entry paths converge on the same validated custom local-server flow.
5. Docker/package mode, transport-dependent fields, arguments, env vars, secret references, volumes, proxy options, and network-isolation settings map to the supported ToolHive request contract.
6. Secrets are never persisted or logged by the extension; only ToolHive-managed references appear in the workload-create request.
7. Long image pulls remain asynchronous, with existing create progress/failure reporting and no RPC timeout regression.
8. Automated tests cover valid request mapping and validation failures; secret reuse/collision and failure paths; redaction before backend state/RPC; target-port inclusion; a volume-picker result later than 10 seconds, cancellation, abandonment, and late-result discard; registry refresh success/failure; and existing workload lifecycle regressions.
9. Build, typecheck, lint, and test suites pass. Any pre-existing baseline failures are reported separately rather than silently attributed to this change.
10. Verification against the running desktop instance is read-only unless the user separately authorizes a relaunch or workload mutation.

## Calls left to the implementation plan

- Exact component extraction boundaries while retaining the project's Svelte 5 conventions.
- Exact RPC method names and serializable result for asynchronous native file selection and registry refresh.
- Exact ToolHive secret-list/create response parsing and collision behavior, verified against v0.79.0 and v0.80 API source/tests before coding; same-submission retry is explicitly out of scope.
- Mapping of Studio's network form values to v0.80 `network_isolation` fields, pinned by request-shape tests.
- Version-specific availability for advanced fields, secrets, and network controls; preserve the v0.79.0 floor and explain any capability unavailable on the connected version.
- Final icon variant/background treatment after checking the official source asset at Podman Desktop icon sizes.

These are implementation details and API-contract checks; they must not reduce the approved local-server scope or weaken the security constraints above.
