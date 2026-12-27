# B3-01 Spike: ToolHive v0.80.0 — Workload Edit, Groups, Remote-Auth API Probe

- **Date:** 2026-12-27 · **Story:** [B3-01](../implementation/mcp-server-management/breakdown/stories/B3-01-edit-groups-remote-auth-api-probe.md) · **GH issue:** [#24](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/24)
- **Upstream source of truth:** github.com/stacklok/toolhive @ tag `v0.80.0` (raw.githubusercontent.com + GitHub git-trees API)
- **Live server probed:** `thv` serve-mode v0.80.0 over unix socket `~/Library/Application Support/toolhive/server/server.json` → `unix:///tmp/toolhive-ext-501.sock`, header `X-Toolhive-Nonce` on every request, base `/api/v1beta`. **GET-only probes** (hard safety rule); no workload state was changed.
- **Secrets note:** no credential-like values appeared in any probe output. Workload `secrets` and `oauth_config.client_secret`/`bearer_token` are returned as secret-store *references* (`{name, target}`), never raw values; one local socket path appeared in a `status_context` error string and is left as-is (not a credential).

---

## 0. Method and route inventory (source first)

The complete route table is published in the repo's generated OpenAPI spec:
`docs/server/swagger.json` @ v0.80.0 (`/api/openapi.json` serves the same at runtime).
Route registration is in `pkg/api/server.go:487-524` (`setupDefaultRoutes`) — every route below is mounted under `/api/v1beta` with `RegistryRouter(true)` (serve mode = registry auth endpoints enabled).

Relevant registered routes (chi patterns from `pkg/api/v1/workloads.go:119-140`, `groups.go:40-46`, `registry.go:356-384`, `clients.go:45-50`):

| Route | Methods | Handler (source) |
|---|---|---|
| `/api/v1beta/workloads` | GET (list, `?all=true&group=`), POST (create) | `workloads.go:155,341` |
| `/api/v1beta/workloads/{name}` | GET (config echo), DELETE | `workloads.go:205,305` |
| `/api/v1beta/workloads/{name}/edit` | **POST** (update) | `workloads.go:422` |
| `/api/v1beta/workloads/{name}/restart` · `/stop` | POST | `workloads.go:273,243` |
| `/api/v1beta/workloads/{name}/status` | GET | `workloads.go:671` |
| `/api/v1beta/workloads/{name}/logs` · `/proxy-logs` | GET | `workloads.go:604,636` |
| `/api/v1beta/workloads/{name}/export` | GET | `workloads.go:701` |
| `/api/v1beta/workloads/{name}/upgrade-check` · `/upgrade` | GET · POST | `workloads.go` (upgrade routes) |
| `/api/v1beta/workloads/stop` · `/restart` · `/delete` | POST (bulk: names or group) | `workloads.go:478,519,562` |
| `/api/v1beta/groups` | GET, POST | `groups.go:64,91` |
| `/api/v1beta/groups/{name}` | GET, DELETE (`?with-workloads=true`) | `groups.go:135,171` |
| `/api/v1beta/registry` | GET, POST (**501 stub**) | `registry.go:399,449` |
| `/api/v1beta/registry/{name}` | GET, **PUT** (update config/auth) | `registry.go:465,574` |
| `/api/v1beta/registry/{name}/refresh` | POST | `registry.go:525` |
| `/api/v1beta/registry/{name}/servers` · `/{serverName}` | GET | `registry.go` |
| `/api/v1beta/registry/auth/login` · `/logout` | POST | `registry.go:167,205` |
| `/api/v1beta/clients` · `/register` · `/unregister` | GET, POST | `clients.go:45-50` |
| `/api/v1beta/clients/{name}/groups/{group}` | DELETE | `clients.go:48` |

**Confirmed absences** (checked against swagger `paths` and every router file above):

- **No `PUT` or `PATCH` on `/api/v1beta/workloads/{name}`.** Editing is `POST /{name}/edit` with full-replace (PUT-style) semantics.
- **No group rename** (`PUT /groups/{name}` does not exist).
- **No dedicated "move workload to group" endpoint.** Assignment is a `group` field on create/edit; server-internal `MoveToGroup` (`pkg/workloads/manager.go`) runs only during group deletion (`groups.go:261`). `docs/arch/07-groups.md:55` states it explicitly: *"Moving workloads between groups is currently only supported internally (e.g., when removing a group) and is not exposed as a user-facing CLI command."*
- **No per-workload re-authentication endpoint** (nothing like `POST /workloads/{name}/auth`). Remediation is restart or edit (see §3.4).
- `POST /api/v1beta/registry` always returns **501 Not Implemented** (custom registries unsupported; `registry.go:449-453`).

---

## 1. Workload edit (AC1)

### 1.1 Endpoints

- **`POST /api/v1beta/workloads/{name}/edit`** — handler `updateWorkload` (`pkg/api/v1/workloads.go:422-466`). Request body = `updateRequest`; response `200` = `createWorkloadResponse` `{name, port}`; `400` bad request / invalid config; `404` workload not found. Route timeout class is `longRunningRouteTimeout` (~11 min, because validation may pull the image) — `workloads.go:117,133`.
- **`GET /api/v1beta/workloads/{name}`** — returns the persisted config re-serialized as a `createRequest` (`workloads.go:205-231` → `runConfigToCreateRequest`, `workload_types.go:286-410`). This is the canonical **edit round-trip source**: GET, mutate, POST back.
- **`GET /api/v1beta/workloads/{name}/export`** — full `runner.RunConfig` with OIDC client secrets and auth-middleware secrets redacted (`workloads.go:701-746`). Useful for "view full config" UI; not required for edit.

### 1.2 Editable fields (`updateRequest`, `pkg/api/v1/workload_types.go:39-124`)

Same field set as `createRequest` **minus `name`, `registry`, `server`** — the name comes from the URL path and cannot be changed (schema doc: *"Request to update an existing workload (name cannot be changed)"*).

| Field | Type | Notes |
|---|---|---|
| `image` | string | Container image; protocol schemes `uvx:// npx:// go://` allowed with `runtime_config` |
| `url` | string | Remote server URL ("Remote server specific fields") — makes the workload remote |
| `oauth_config` | `remoteOAuthConfig` | Remote-server OAuth (see §3.3) |
| `headers` | `registry.Header[]` | Extra headers for remote servers |
| `runtime_config` | `templates.RuntimeConfig` | Build config for protocol-scheme images; on non-protocol images accepted **only as an inert echo** of the persisted config, else 400 |
| `env_vars` | map | Plain env vars (values in clear — do not put secrets here) |
| `secrets` | `SecretParameter[]` | **References** into the secrets store (`{name, target}`); raw values never cross the API |
| `cmd_arguments`, `volumes`, `transport`, `proxy_mode`, `host`, `target_port`, `proxy_port`, `max_request_body_size`, `proxy_read_timeout` | misc | Standard run settings |
| `tools`, `tools_override` | list/map | Tool filter / tool overrides |
| `permission_profile` | `permissions.Profile` | Network/egress profile |
| `network_isolation` | **bool pointer** | Omitted (nil) ⇒ **isolation ON** — clients building requests from scratch must send it explicitly to preserve `false` (documented in schema + `workload_types.go:276-283`) |
| `trust_proxy_headers`, `allow_docker_gateway` (v0.80.0+), `read_only_rootfs` | bool | Platform toggles |
| `oidc` | `oidcOptions` | Local proxy OIDC validator; `client_secret` is **write-only on update**: if omitted and issuer/introspection/client_id match persisted values, the stored secret is preserved (`workload_service.go:367-387`); GET returns it as `""` |
| `authz_config` | string | Authorization config path |
| `header_forward` | `headerForwardConfig` | Plain + secret-derived header forwarding |
| `group` | string | **Workload→group assignment happens here** (create and edit); must exist, defaults to `default`; unknown group ⇒ `400 "group '%s' does not exist"` (`workload_service.go:235-248`) |

### 1.3 Post-edit semantics — restart required, running allowed

`UpdateWorkload` **stops, deletes, recreates and starts** the workload: `pkg/workloads/manager.go:1209-1258` (`updateSingleWorkload`: `stopSingleWorkload` → `deleteWorkload` → `SaveState` → `RunWorkloadDetached`); the interface doc at `manager.go:73-76` says it verbatim: *"UpdateWorkload updates a workload by stopping, deleting, and recreating it."*

Consequences the UI must honor:

1. **Editing a running workload is allowed** but always causes downtime (full container recreation). There is no in-place / hot-reload edit.
2. **The lifecycle swap is asynchronous.** The API handler builds + validates + pulls the image synchronously, then fires `UpdateWorkload` on a background context and immediately returns `200 {name, port}` (`workload_service.go:173-179`). Poll `GET /workloads` / `GET /{name}/status` to observe `starting` → `running`.
3. **Port is preserved by default**: `proxy_port: 0` (or omitted) reuses the existing port (`workload_service.go:111-115`).
4. **Full-replace, not merge**: the request becomes the entire new RunConfig. The supported client pattern is GET → mutate → POST (the "inert echo" logic exists precisely so an unchanged `runtime_config` echo doesn't 400).
5. Group membership, secrets references, permission profile etc. all ride along in the one request; a missing `group` resets to `default`.

### 1.4 Live probes (GET-only)

- `GET /api/v1beta/workloads/exa` (remote workload) returns the exact `createRequest` echo the edit flow should POST back, e.g.:

```json
{
  "image": "https://mcp.exa.ai/mcp",      // mirrors url for remote workloads (echo quirk)
  "url": "https://mcp.exa.ai/mcp",
  "transport": "streamable-http",
  "proxy_port": 12544,
  "env_vars": { "FASTMCP_PORT": "44838", "MCP_PORT": "44838", "MCP_TRANSPORT": "streamable-http" },
  "secrets": [],
  "network_isolation": true,
  "permission_profile": { "name": "network", "network": { "outbound": { "insecure_allow_all": true }, "inbound": {} } },
  "group": "default",
  "oauth_config": { "callback_port": 8666 },
  "oidc": { "issuer": "", "audience": "", "jwks_url": "", "introspection_url": "", "client_id": "", "client_secret": "" },
  "name": "exa"
}
```

- `GET /api/v1beta/workloads/github` (container workload) returns `secrets: [{ "name": "github", "target": "GITHUB_PERSONAL_ACCESS_TOKEN" }]` — **reference only**, no raw token; `env_vars` keys only shown with values in clear (the secret target env var is omitted from `env_vars` in stored state).
- `GET /api/v1beta/workloads/exa/status` → `{ "status": "running" }` (note: the single-workload status endpoint returns only `status`; `status_context` is only present in the list response).
- Workload list (`?all=true`) shows 9 workloads with observed statuses `running`, `stopped`, `error` (with a `status_context` reason string), `unhealthy`, and `remote: true` for two entries.

### 1.5 Adjacent capability: upgrade

`GET /{name}/upgrade-check` returns drift info (`pkg_workloads_upgrade.CheckResult`: image/env/config drift), `POST /{name}/upgrade` applies the newer registry version. Not required by B3 but it reuses the edit/recreate path (`upgrade/applier.go`) — worth a follow-up read in the B3 upgrade story.

---

## 2. Groups (AC2)

### 2.1 Endpoints (all verified in source + live)

| Operation | Endpoint | Payload / semantics |
|---|---|---|
| List | `GET /api/v1beta/groups` | `200 {groups: Group[]}`; `Group = {name, registered_clients[], plugins[], skills[]}` (`pkg/groups.Group`). **No workload list on the group object** — membership is derived from each workload's `group` field. |
| Create | `POST /api/v1beta/groups` | `{name}`; `201 {name}`; `409` conflict if exists; name validated by `groupval.ValidateName` |
| Get | `GET /api/v1beta/groups/{name}` | `200 Group`; `404` |
| Delete | `DELETE /api/v1beta/groups/{name}?with-workloads=true\|false` | `204`; default **moves member workloads to `default`** (and updates client configs); `with-workloads=true` **deletes all workloads in the group**; `400` when deleting `default` (`groups.go:183-189`) |

Live probe (2026-12-27):

```json
GET /api/v1beta/groups
{ "groups": [ { "name": "default", "registered_clients": ["claude-code", "codex", "vscode", "opencode"] } ] }
```

`GET /api/v1beta/groups/default` → same shape. `plugins`/`skills` are omitted when empty.

### 2.2 Workload ↔ group assignment

- **At create/edit time** via the `group` field (`createRequest`/`updateRequest`); group must already exist or the request fails 400. This is the *only* API path that assigns a workload to a group.
- **Reading membership**: `GET /api/v1beta/workloads?group=<name>` (404 if group unknown — `workloads.go:166-186`); each `core.Workload` also carries `group`.
- **Bulk operations by group**: `POST /api/v1beta/workloads/stop|restart|delete` accept `{group}` instead of `{names}` (`bulkOperationRequest`, `workload_types.go:260-274`).
- **Moving between groups**: no endpoint. UI options are (a) edit the workload with a new `group` (full recreate + restart), or (b) delete the group, which moves members to `default` internally.
- **Registered-client membership** is a separate axis (`/clients/{name}/groups/{group}` DELETE, `clients.go:48`); it configures which MCP *client apps* get group servers, not workload membership.

### 2.3 Findings for the UI

- Group create/list/delete is fully supported at v0.80.0; the extension's current "free-text group string" can be replaced by a picker backed by `GET /groups` + create-on-demand.
- "Move to group…" is **partially supported**: it must be implemented as an edit (recreate) with the caveat of workload downtime, or gated off if that trade-off is unacceptable for the Maintain journey.
- Protect `default` from deletion in the UI (API also rejects it with 400).

---

## 3. Remote authentication (AC3)

There are **two distinct remote-auth surfaces**. They must not be conflated in the UI:

1. **Registry auth** — authenticating the thv *server* to the upstream MCP registry (browse private registries).
2. **Remote-workload auth** — authenticating a *workload* (created from `url` / registry `remote_servers`) to the remote MCP server via OAuth/OIDC/bearer.

### 3.1 Registry auth endpoints

| Operation | Endpoint | Semantics |
|---|---|---|
| Status probe | `GET /api/v1beta/registry` and `GET /api/v1beta/registry/{name}` | Response includes `auth_status`, `auth_type`, `auth_config` (`OAuthPublicConfig`: client_id/issuer/scopes/audience — **no secrets**). `auth_status ∈ {none, configured, authenticated}` (`pkg/registry/auth_manager.go:16-21`); `auth_type = "oauth"` or `""` (`"bearer"` listed as future). |
| Configure | `PUT /api/v1beta/registry/default` | `UpdateRegistryRequest {url?, api_url?, local_path?, allow_private_ip?, auth?{client_id, issuer, scopes, audience}}` → `UpdateRegistryResponse {type}`. Only `default` registry exists. |
| Login (re-auth trigger) | `POST /api/v1beta/registry/auth/login` | Interactive OAuth flow, opens browser; serve-mode only. `200 {"status":"authenticated"}`; `400` when OAuth not configured (message points at `PUT /registry/default`). Resets the provider singleton so subsequent calls pick up the token. |
| Logout | `POST /api/v1beta/registry/auth/logout` | Clears cached tokens; `200 {"status":"logged_out"}`. |
| Refresh | `POST /api/v1beta/registry/{name}/refresh` | Force cache refresh; can return auth/unavailable errors. |
| Auth-required signal | any registry data endpoint | **Structured `503` + JSON `{code: "registry_auth_required", message: "… POST to /api/v1beta/registry/auth/login …"}`** (`registry.go:27-53`, constant `RegistryAuthRequiredCode`). Also `registry_unavailable` (503) and `registry_legacy_format` (502). Desktop clients are expected to branch on `code` — the source comment names Studio explicitly. |

Live probe: `GET /api/v1beta/registry` → `auth_status: "none"`, `auth_type: ""` on this machine (no registry OAuth configured); `GET /api/v1beta/registry/default/servers` → `servers: [60 container]`, `remote_servers: [49 remote]` with `oauth_config` metadata on entries (example, Slack):

```json
{
  "name": "io.github.stacklok/slack-remote",
  "url": "https://mcp.slack.com/mcp",
  "transport": "streamable-http",
  "oauth_config": {
    "authorize_url": "https://slack.com/oauth/v2_user/authorize",
    "token_url": "https://slack.com/api/oauth.v2.user.access",
    "scopes": ["search:read.public", "chat:write", "channels:read", "users:read", "canvases:write", "canvases:read"],
    "use_pkce": true
  }
}
```

### 3.2 Remote-workload auth at create/edit

`createRequest`/`updateRequest` carry `url` + `oauth_config` (`remoteOAuthConfig`, `workload_types.go:112-176`):

| Field | Notes |
|---|---|
| `issuer`, `authorize_url`, `token_url` | OIDC issuer or explicit endpoints; registry entries' values are treated as operator-pinned |
| `client_id`, `client_secret`, `bearer_token` | `client_secret`/`bearer_token` are `SecretParameter` **references** — raw values never cross the API (matches the story's secrets invariant) |
| `scopes`, `use_pkce`, `oauth_params`, `callback_port`, `skip_browser`, `resource` | RFC 8707 resource indicator supported; `callback_port` is the only field persisted from user input when discovery is used (observed on `exa`) |

When the workload is created from a registry `remote_servers` entry, `buildRemoteAuthConfigFromMetadata` (`workload_service.go:524-555`) layers user secrets over the registry `oauth_config`; a direct `url` uses `createRequestToRemoteAuthConfig` (`workload_service.go:558-589`).

The server-side flow (`docs/remote-mcp-authentication.md`, `pkg/auth/remote/`, `pkg/auth/discovery/`, `pkg/auth/oauth/`) is automatic: 401 probe → WWW-Authenticate (RFC 9728) → well-known URI fallback → AS discovery (RFC 8414) → DCR (RFC 7591) when no client_id → PKCE OAuth flow → tokens persisted via the secret manager (`persisting_token_source.go`) so restarts refresh silently.

### 3.3 Auth states → workload `status` / `status_context`

`core.Workload.status` enum (`pkg/container/runtime/types.go:26-56`, mirrored in swagger `core.Workload` and `workload_types.go:36`):

```
running · stopped · error · starting · stopping · unhealthy · removing · unknown
unauthenticated · auth_retrying · policy_stopped
```

State machine for remote-workload auth (`pkg/auth/monitored_token_source.go:241-269`, `pkg/runner/runner.go:602-664, 1420-1500`):

| Workload status | Meaning | `status_context` | UI mapping |
|---|---|---|---|
| `running` | Token valid; monitoring active | — | normal |
| `auth_retrying` | Transient refresh failures outlasted the ~5 min short-retry window; background monitor retries every 10 min; **hot MCP requests fail fast with 503 + Retry-After**; recovers to `running` on success | reason string | **Auth retrying** — show as transient; no user action |
| `unauthenticated` | Permanent 4xx from the token endpoint, **or** 24 h auth-retry ceiling exceeded, **or** upstream returned 401 with a bearer token configured (`status_context: "Bearer token authentication failed. Please restart the server with a new token"`) | remediation-oriented message | **Unauthenticated** — offer re-auth action |
| `policy_stopped` | Restart/create blocked by policy gate (`runner.EagerCheckCreateServer`, `manager.go:1273-1278`) | policy error | show policy error |
| `unhealthy` | Remote health checks failing (`remoteUnhealthyStatusContext = "Remote server failed health checks"`) | fixed context string | degraded |

There is **no polling endpoint for auth state beyond the ordinary status endpoints** — the UI just watches `status`/`status_context` in `GET /workloads` (list) or `GET /workloads/{name}/status` (status only, no context).

### 3.4 Re-authentication trigger (workload surface) — **absent by design**

No `POST /workloads/{name}/auth`-style endpoint exists. The remediation loop is:

1. `POST /api/v1beta/workloads/{name}/restart` — reloads persisted config and **re-runs `handleRemoteAuthentication`** (`runner.go:606-610`; `manager.go:1289-1307` → `loadRunnerFromState`). Cached refresh tokens (secret store) make this seamless when they are still valid; otherwise the OAuth browser flow runs again server-side.
2. `POST /api/v1beta/workloads/{name}/edit` with updated `oauth_config` (new secret references) — full recreate + fresh auth.

So the UI's "Re-authenticate" button should map to **restart**, with edit reserved for credential changes.

---

## 4. Capability decision matrix (AC4)

Version floor: everything below was **verified at v0.80.0** (source tag + live server). Treat **v0.80.0 as the version floor** for all "supported" rows — no lower bound was established in this spike, and the extension already has a v0.80.0-floor precedent (`podmanHostAccess` in `packages/shared/src/types.ts:129`).

### 4.1 Workload edit

| Capability | Verdict | Evidence |
|---|---|---|
| Full-config edit of any workload | **Supported** (v0.80.0) | `POST /workloads/{name}/edit`; `workloads.go:422`; live round-trip via `GET /{name}` |
| Edit while running | **Supported** — always stop→delete→recreate (downtime, async) | `manager.go:1209-1258` |
| Port preservation across edit | **Supported** | `workload_service.go:111-115` |
| Write-only OIDC secret on edit | **Supported** (omit ⇒ preserved when binding matches) | `workload_service.go:367-387` |
| Partial / PATCH-style update | **Unsupported — gate off merge semantics** | no PATCH route; full-replace request handling; `network_isolation` nil ⇒ ON |
| Rename workload | **Unsupported** | name comes from URL path only |
| Export full config (redacted) | **Supported** | `GET /{name}/export`, `workloads.go:701-746` |
| Upgrade-check / upgrade | **Supported** (adjacent, feeds edit UX) | `GET /{name}/upgrade-check`, `POST /{name}/upgrade` |

### 4.2 Groups

| Capability | Verdict | Evidence |
|---|---|---|
| List / create / get / delete groups | **Supported** (v0.80.0) | `groups.go:40-46`; live probes |
| Delete with `with-workloads` semantics | **Supported** | `groups.go:171-230` |
| `default` group protection | **Supported** (400) | `groups.go:183-189` |
| Assign workload to group at create/edit | **Supported** via `group` field | `workload_types.go:109`; `workload_service.go:235-248` |
| Filter workloads by group / bulk ops by group | **Supported** | `GET /workloads?group=`, `bulkOperationRequest` |
| Move workload between groups without recreate | **Unsupported** — only via edit (recreate) or group deletion side-effect | `07-groups.md:55`; no route |
| Rename group | **Unsupported** | no PUT/PATCH on `/groups/{name}` |
| Group object lists its workloads | **Unsupported** — derive via `GET /workloads?group=` | `groups.Group` fields |

### 4.3 Remote auth

| Capability | Verdict | Evidence |
|---|---|---|
| Registry auth status probe (`none/configured/authenticated`) | **Supported** | `registryInfo` schema; `auth_manager.go:16-21`; live `auth_status: none` |
| Registry OAuth config via API | **Supported** | `PUT /registry/default` (`UpdateRegistryAuthRequest`) |
| Registry interactive login/logout | **Supported** (serve mode — extension's spawn mode qualifies) | `registry.go:167-229`; mounted with `RegistryRouter(true)` |
| Machine-readable auth-required error | **Supported** | 503 `{code: "registry_auth_required"}`; `registry.go:27-53` |
| Create/edit remote workloads with `url` + `oauth_config` | **Supported** | `remoteOAuthConfig`; `workload_service.go:289-332, 520-589`; live `exa`/`context7` |
| Secret references for OAuth credentials (no raw values) | **Supported** | `SecretParameter` refs; live probe returns refs only |
| Registry remote-server catalog with OAuth metadata | **Supported** | `GET /registry/{name}/servers` → `remote_servers[49]`, live |
| Auto discovery / DCR / PKCE (server-side) | **Supported** | `docs/remote-mcp-authentication.md` |
| Auth states surfaced in workload status | **Supported** | `unauthenticated`, `auth_retrying` in enum; `monitored_token_source.go` |
| Per-workload explicit re-auth endpoint | **Unsupported** — use restart or edit | no route; `runner.go:606` re-runs auth on start |

---

## 5. Implications for downstream stories (AC5)

- **E0-03 (contract methods):** add `updateWorkload` (edit), `getWorkloadConfig`, `exportWorkload`, `listGroups/createGroup/deleteGroup`, `getRegistryAuthStatus`, `registryLogin/Logout`, and reuse of `restart` as the re-auth trigger. All payloads can be modeled directly on `updateRequest`/`Group`/`registryInfo`. Capability gating should extend `ToolHiveCapabilities` (`packages/shared/src/types.ts:123-130`) with e.g. `workloadEdit`, `groups`, `remoteAuth`, `registryAuth` booleans (all true at ≥ v0.80.0).
- **B3-02 (gates):** gate "Move to group…" behind an explicit recreate-acknowledgement (downtime), gate PATCH-style partial saves out of the UI, keep `network_isolation` explicit in every edit request the frontend builds.
- **B3-03/B3-04 (edit + groups backends):** implement edit as GET → mutate → POST `/edit`, then poll status; group picker backed by real endpoints with create-on-demand; protect `default`.
- **B3-05 (remote auth):** registry auth surface = status + login/logout; workload auth = create/edit with `oauth_config` + secret references, monitor `status` for `unauthenticated`/`auth_retrying`, offer restart as re-auth.
- **F5/F6 (frontend):** "Unauthenticated" ⇒ show `status_context` + Re-authenticate (= restart); "Auth retrying" ⇒ transient badge, no action, requests to that server will fail with 503+Retry-While retrying; registry browse errors should branch on the 503 `code` field (`registry_auth_required`) and surface the registry login flow.

## 6. Probe log (all GET-only, 2026-12-27)

| Probe | Result |
|---|---|
| `GET /api/v1beta/version` | `{"version":"v0.80.0"}` |
| `GET /api/v1beta/groups` | 1 group `default`, 4 registered clients |
| `GET /api/v1beta/groups/default` | same, detail shape confirmed |
| `GET /api/v1beta/workloads?all=true` | 9 workloads; statuses running/stopped/error/unhealthy; 2 remote (`exa`, `context7`); `group`, `status_context` present |
| `GET /api/v1beta/workloads/exa` | full `createRequest` echo incl. `oauth_config.callback_port`, no secrets |
| `GET /api/v1beta/workloads/github` | secrets as references `{name, target}` only |
| `GET /api/v1beta/workloads/exa/status` | `{"status":"running"}` (no `status_context` on this endpoint) |
| `GET /api/v1beta/registry` | 1 registry; `auth_status: "none"`, `auth_type: ""` |
| `GET /api/v1beta/registry/default/servers` | 60 container + 49 remote servers; OAuth metadata sample captured (Slack) |

No POST/PUT/PATCH/DELETE was issued against the live server. No git commands were run. This document is the only file written by this spike.
