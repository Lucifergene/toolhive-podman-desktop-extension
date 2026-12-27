# B3 · Backend edit, groups & remote auth

> **GH issue:** [#19](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/19) · **Wave:** 1 Build · **Journey step:** Maintain
> **Depends on:** B3-01 spike, E0 · **Unblocks:** F5, F6

## Outcome

The backend exposes workload editing, group management and remote
authentication surfaces that the ToolHive API actually supports — and
feature-gates the ones it does not, via `ToolHiveCapabilities`, so the UI
never shows dead controls.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: every capability flag is decided by the B3-01 spike findings
with upstream evidence, and unsupported features return a typed
"unsupported" result rather than throwing.

## Scope

**B3-01 spike findings (verified)** — [`docs/research/2026-12-27-thv-edit-groups-remote-auth-spike.md`](../../../../research/2026-12-27-thv-edit-groups-remote-auth-spike.md), all at version floor v0.80.0:

- **Workload edit: SUPPORTED** — `POST /workloads/{name}/edit`, full-replace semantics (no PATCH), stop→delete→recreate with downtime, async `200 {name, port}`, port preserved, OIDC secret write-only. Edit round-trip source is `GET /workloads/{name}`. No rename. `network_isolation` omitted ⇒ ON, so every edit request must send it explicitly.
- **Groups: SUPPORTED (CRUD)** — list/create/get/delete; assignment only via the `group` field on create/edit (group must exist); **no move endpoint and no rename** — moving = edit (recreate); membership derived via `GET /workloads?group=`; `default` is delete-protected (400).
- **Remote auth: two surfaces, both SUPPORTED** — registry auth (`auth_status none/configured/authenticated`, `PUT /registry/default`, `POST /registry/auth/login|logout`, structured 503 `{code: "registry_auth_required"}`) and workload auth (`url` + `oauth_config` with secret references; states `unauthenticated`/`auth_retrying` in `status` + `status_context`). **No per-workload re-auth endpoint** — re-auth maps to restart; edit is for credential changes.

- Shared-contract methods for each (E0-03), typed capability gates extending
  `ToolHiveCapabilities` (`workloadEdit`, `groups`, `remoteAuth`, `registryAuth`
  — all true at ≥ v0.80.0), REST client extensions, and tests against fixtures.

## Invariants

- Existing create/stop/restart/delete behavior unchanged.
- Capability gating follows the existing `ToolHiveCapabilities` pattern
  (version-gated controls exposed to the webview).
- Secrets remain store references; raw values never cross RPC except
  through the existing transient new-secret path.

## Negative constraints

- Does NOT implement workload upgrade (deferred).
- Does NOT invent endpoints thv v0.80 lacks; unsupported means gated off.

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| [B3-01](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/24) | spike | Probe thv v0.80 for edit, groups and remote-auth endpoints | — |
| B3-02 | story | Capability gates + contract wiring for supported surfaces | B3-01, E0-03 |
| B3-03 | story | Workload edit implementation (as supported) | B3-02 |
| B3-04 | story | Groups implementation (as supported) | B3-02 |
| B3-05 | story | Remote auth implementation (as supported) | B3-02 |

## References

- B3-01 spike findings
- [`../../../../research/2026-12-27-studio-parity-and-podman-integration.md`](../../../../research/2026-12-27-studio-parity-and-podman-integration.md)
