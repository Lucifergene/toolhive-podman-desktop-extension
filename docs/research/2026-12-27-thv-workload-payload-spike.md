# Spike findings: ToolHive v0.80.0 workload payload shape (E0-01)

Status: evidence gathering complete 2026-12-27. Live probes were read-only
(GET only); no workload was created, stopped, restarted, or deleted, and no
git commands were run. Findings below feed E0-02 (shared contract) and the
fixture design in E0-03.

- **Story:** E0-01 · **GH issue:** [#22](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/22)
- **Upstream baseline:** [github.com/stacklok/toolhive](https://github.com/stacklok/toolhive) at tag `v0.80.0`, commit `66e87580bdb6f09567284c303f450b1ac643016f` (matches the story's baseline commit)
- **Live server:** verified `v0.80.0` twice — `GET /api/v1beta/version` → `{"version":"v0.80.0"}` and the local CLI `thv version` reporting the same commit.

## Redaction note

The server discovery file (`server.json`) contains two bearer-style
capability tokens. Where quoted below, both are replaced with `<redacted>`.
No value in any workload payload looked like a secret or credential; the
upstream remote URL of the `exa` workload (`https://mcp.exa.ai/mcp`) is a
public endpoint address, not a credential, and is quoted as-is.

## 1. Probe environment and method

- Server discovery file: `~/Library/Application Support/toolhive/server/server.json`:

```json
{
  "url": "unix:///tmp/toolhive-ext-501.sock",
  "pid": 1565,
  "nonce": "<redacted>",
  "key_signing_capability": "<redacted>",
  "started_at": "2026-12-27T04:20:48.643487Z"
}
```

- Reachability: `curl -s -i --unix-socket /tmp/toolhive-ext-501.sock -H
  "X-Toolhive-Nonce: <redacted>" http://localhost/health` → `HTTP/1.1 204 No
  Content` with the nonce echoed back in the `X-Toolhive-Nonce` response
  header. (`GET /health` has no body; a 204 is the healthy result.)
- Every subsequent probe was a GET on `http://localhost` over the same unix
  socket with the same nonce header. API base path: `/api/v1beta` (re-confirmed).
- The container runtime behind this server is Podman via its Docker-compatible
  socket (`unix:///Users/akundu/.local/share/containers/podman/machine/podman.sock`,
  as surfaced in one workload's `status_context`).

## 2. AC1 — Captured `GET /api/v1beta/workloads?all=true` response

Probed 2026-12-27 ~17:20 UTC. HTTP 200, 9,275 bytes, 9 workloads. States
observed live:

| Workload | Status | Kind | `status_context` present |
|---|---|---|---|
| slack | running | container | no |
| atlassian | running | container | no |
| google-workspace | running | container | no |
| github | running | container | no |
| playwright | stopped | container | no |
| plotting | unhealthy | container | yes |
| kubernetes-server | error | container | yes |
| context7 | stopped | **remote** | no |
| exa | running | **remote** | no |

The full response, quoted verbatim (pretty-printed only; key order preserved
exactly as the server emits it):

```json
{
    "workloads": [
        {
            "name": "plotting",
            "package": "ghcr.io/stackloklabs/plotting-mcp:v0.0.2",
            "url": "http://127.0.0.1:47730/mcp",
            "port": 47730,
            "transport_type": "stdio",
            "proxy_mode": "streamable-http",
            "status": "unhealthy",
            "status_context": "workload status mismatch: file indicates running, but runtime shows stopped",
            "created_at": "2026-12-23T00:59:12.361299+05:30",
            "labels": {
                "org.opencontainers.image.created": "2025-08-04T15:12:46.469Z",
                "org.opencontainers.image.description": "MCP for creating plots from CSV data and returning them as images",
                "org.opencontainers.image.licenses": "Apache-2.0",
                "org.opencontainers.image.revision": "f7f68905d53ff28956508a18d129ac7e5a37899a",
                "org.opencontainers.image.source": "https://github.com/StacklokLabs/plotting-mcp",
                "org.opencontainers.image.title": "plotting-mcp",
                "org.opencontainers.image.url": "https://github.com/StacklokLabs/plotting-mcp",
                "org.opencontainers.image.version": "v0.0.2"
            },
            "group": "default",
            "started_at": "0001-01-01T00:00:00Z"
        },
        {
            "name": "slack",
            "package": "quay.io/redhat-ai-tools/slack-mcp:latest",
            "url": "http://127.0.0.1:61863/mcp",
            "port": 61863,
            "transport_type": "stdio",
            "proxy_mode": "streamable-http",
            "status": "running",
            "created_at": "2026-12-01T14:37:41.399785+05:30",
            "labels": {
                "architecture": "x86_64",
                "build-date": "2026-11-13T18:28:57",
                "com.redhat.component": "python-311-container",
                "com.redhat.license_terms": "https://www.redhat.com/en/about/red-hat-end-user-license-agreements#UBI",
                "cpe": "cpe:/a:redhat:enterprise_linux:9::appstream",
                "description": "Python 3.11 available as container is a base platform for building and running various Python 3.11 applications and frameworks. Python is an easy to learn, powerful programming language. It has efficient high-level data structures and a simple but effective approach to object-oriented programming. Python's elegant syntax and dynamic typing, together with its interpreted nature, make it an ideal language for scripting and rapid application development in many areas on most platforms.",
                "distribution-scope": "public",
                "io.buildah.version": "1.39.0-dev",
                "io.buildpacks.stack.id": "com.redhat.stacks.ubi9-python-311",
                "io.k8s.description": "Python 3.11 available as container is a base platform for building and running various Python 3.11 applications and frameworks. Python is an easy to learn, powerful programming language. It has efficient high-level data structures and a simple but effective approach to object-oriented programming. Python's elegant syntax and dynamic typing, together with its interpreted nature, make it an ideal language for scripting and rapid application development in many areas on most platforms.",
                "io.k8s.display-name": "Python 3.11",
                "io.openshift.expose-services": "8080:http",
                "io.openshift.s2i.scripts-url": "image:///usr/libexec/s2i",
                "io.openshift.tags": "builder,python,python311,python-311,rh-python311",
                "io.s2i.scripts-url": "image:///usr/libexec/s2i",
                "maintainer": "SoftwareCollections.org <sclorg@redhat.com>",
                "name": "ubi9/python-311",
                "org.opencontainers.image.created": "2026-05-13T08:46:44Z",
                "org.opencontainers.image.revision": "0ebcd3987eb51d7dc6a87c90c31d10ada5fe8e4f",
                "release": "1778661941",
                "summary": "Platform for building and running Python 3.11 applications",
                "url": "https://catalog.redhat.com/en/search?searchType=containers",
                "usage": "s2i build https://github.com/sclorg/s2i-python-container.git --context-dir=3.11/test/setup-test-app/ ubi9/python-311 python-sample-app",
                "vcs-ref": "7d0d26357ba973b131914922f7cf1defb5e39a9f",
                "vcs-type": "git",
                "vendor": "Red Hat, Inc.",
                "version": "1"
            },
            "group": "default",
            "started_at": "0001-01-01T00:00:00Z"
        },
        {
            "name": "atlassian",
            "package": "ghcr.io/sooperset/mcp-atlassian:0.24.8",
            "url": "http://127.0.0.1:18907/mcp",
            "port": 18907,
            "transport_type": "stdio",
            "proxy_mode": "streamable-http",
            "status": "running",
            "created_at": "2026-12-01T13:47:12.645811+05:30",
            "labels": {
                "org.opencontainers.image.created": "2026-11-23T01:41:30.445Z",
                "org.opencontainers.image.description": "MCP server for Atlassian tools (Confluence, Jira)",
                "org.opencontainers.image.licenses": "MIT",
                "org.opencontainers.image.revision": "29518e3a438c1f92ad71bd78e7f02bdd0d3ee06c",
                "org.opencontainers.image.source": "https://github.com/sooperset/mcp-atlassian",
                "org.opencontainers.image.title": "mcp-atlassian",
                "org.opencontainers.image.url": "https://github.com/sooperset/mcp-atlassian",
                "org.opencontainers.image.version": "0.24.8"
            },
            "group": "default",
            "started_at": "0001-01-01T00:00:00Z"
        },
        {
            "name": "google-workspace",
            "package": "localhost/toolhive-google-workspace:4c7c87df0f1b",
            "url": "http://127.0.0.1:25494/mcp",
            "port": 25494,
            "transport_type": "stdio",
            "proxy_mode": "streamable-http",
            "status": "running",
            "created_at": "2026-12-01T16:48:20.037966+05:30",
            "labels": {
                "io.buildah.version": "1.44.0",
                "org.opencontainers.image.revision": "4c7c87df0f1b733b6b10e09b3c7286cef59d88f9",
                "org.opencontainers.image.source": "https://github.com/conorbronsdon/gws-mcp-server"
            },
            "group": "default",
            "started_at": "0001-01-01T00:00:00Z"
        },
        {
            "name": "github",
            "package": "ghcr.io/github/github-mcp-server:v2.2.0",
            "url": "http://127.0.0.1:13700/mcp",
            "port": 13700,
            "transport_type": "stdio",
            "proxy_mode": "streamable-http",
            "status": "running",
            "created_at": "2026-12-27T22:20:12.52202+05:30",
            "labels": {
                "io.modelcontextprotocol.server.name": "io.github.github/github-mcp-server",
                "org.opencontainers.image.created": "2026-11-16T23:14:17.343Z",
                "org.opencontainers.image.description": "GitHub's official MCP Server",
                "org.opencontainers.image.licenses": "MIT",
                "org.opencontainers.image.revision": "67d4dc489700ec955ad255d098396dd86c729523",
                "org.opencontainers.image.source": "https://github.com/github/github-mcp-server",
                "org.opencontainers.image.title": "github-mcp-server",
                "org.opencontainers.image.url": "https://github.com/github/github-mcp-server",
                "org.opencontainers.image.version": "2.2.0"
            },
            "group": "default",
            "started_at": "0001-01-01T00:00:00Z"
        },
        {
            "name": "playwright",
            "package": "mcr.microsoft.com/playwright/mcp:latest",
            "url": "http://127.0.0.1:60045/mcp",
            "port": 60045,
            "transport_type": "stdio",
            "proxy_mode": "streamable-http",
            "status": "stopped",
            "created_at": "2026-12-01T14:48:56.230607+05:30",
            "labels": {
                "org.opencontainers.image.version": "24.04"
            },
            "group": "default",
            "started_at": "0001-01-01T00:00:00Z"
        },
        {
            "name": "kubernetes-server",
            "package": "ghcr.io/containers/kubernetes-mcp-server:latest",
            "url": "http://127.0.0.1:64397/mcp",
            "port": 64397,
            "transport_type": "streamable-http",
            "proxy_mode": "streamable-http",
            "status": "error",
            "status_context": "failed to set up workload: failed to create container: failed to create external networks: failed to list networks: Cannot connect to the Docker daemon at unix:///Users/akundu/.local/share/containers/podman/machine/podman.sock. Is the docker daemon running?",
            "created_at": "2026-12-01T16:47:49.260058+05:30",
            "labels": {
                "architecture": "aarch64",
                "build-date": "2026-11-20T18:12:15Z",
                "com.redhat.component": "ubi9-minimal-container",
                "com.redhat.license_terms": "https://www.redhat.com/en/about/red-hat-end-user-license-agreements#UBI",
                "cpe": "cpe:/a:redhat:enterprise_linux:9::appstream",
                "description": "The Universal Base Image Minimal is a stripped down image that uses microdnf as a package manager. This base image is freely redistributable, but Red Hat only supports Red Hat technologies through subscriptions for Red Hat products. This image is maintained by Red Hat and updated regularly.",
                "distribution-scope": "public",
                "io.buildah.version": "1.33.7",
                "io.k8s.description": "The Universal Base Image Minimal is a stripped down image that uses microdnf as a package manager. This base image is freely redistributable, but Red Hat only supports Red Hat technologies through subscriptions for Red Hat products. This image is maintained by Red Hat and updated regularly.",
                "io.k8s.display-name": "Red Hat Universal Base Image 9 Minimal",
                "io.modelcontextprotocol.server.name": "io.github.containers/kubernetes-mcp-server",
                "io.openshift.expose-services": "",
                "io.openshift.tags": "minimal rhel9",
                "maintainer": "Red Hat, Inc.",
                "name": "ubi9/ubi-minimal",
                "org.opencontainers.image.created": "2026-11-20T18:12:15Z",
                "org.opencontainers.image.revision": "8a43e4168bacb15fdb64420d59822ce86c32934d",
                "release": "1795198179",
                "summary": "Provides the latest release of the minimal Red Hat Universal Base Image 9.",
                "url": "https://catalog.redhat.com/en/search?searchType=containers",
                "vcs-ref": "8a43e4168bacb15fdb64420d59822ce86c32934d",
                "vcs-type": "git",
                "vendor": "Red Hat, Inc.",
                "version": "9.9"
            },
            "group": "default",
            "started_at": "0001-01-01T00:00:00Z"
        },
        {
            "name": "context7",
            "package": "remote",
            "url": "http://127.0.0.1:46460/mcp",
            "port": 46460,
            "transport_type": "streamable-http",
            "proxy_mode": "streamable-http",
            "status": "stopped",
            "created_at": "2026-12-01T14:54:23.636479+05:30",
            "labels": {
                "toolhive": "true",
                "toolhive-basename": "context7",
                "toolhive-name": "context7",
                "toolhive-port": "46460",
                "toolhive-transport": "streamable-http"
            },
            "group": "default",
            "remote": true,
            "started_at": "0001-01-01T00:00:00Z"
        },
        {
            "name": "exa",
            "package": "remote",
            "url": "http://127.0.0.1:12544/mcp",
            "port": 12544,
            "transport_type": "streamable-http",
            "proxy_mode": "streamable-http",
            "status": "running",
            "created_at": "2026-12-16T21:53:02.539647+05:30",
            "labels": {
                "toolhive": "true",
                "toolhive-basename": "exa",
                "toolhive-name": "exa",
                "toolhive-port": "12544",
                "toolhive-transport": "streamable-http"
            },
            "group": "default",
            "remote": true,
            "started_at": "0001-01-01T00:00:00Z"
        }
    ]
}
```

### State coverage and the `starting` limitation

- **Covered live:** running (4 container + 1 remote), stopped (1 container +
  1 remote), unhealthy (container), error (container). Also captured live via
  the default (no `all=true`) list: the filtering behavior described in §6.
- **Not covered live:** `starting`. Producing it requires transitioning a
  workload, which the read-only safety rule forbids on this server (it runs
  the user's live MCP sessions). Valid finding, not a probe failure:
  - `starting` is part of the shipped status enum (`pkg/container/runtime/types.go`,
    `WorkloadStatusStarting = "starting"`), serialized by
    `pkg/api/v1/workload_types.go`'s `enums:"running,stopped,error,starting,stopping,unhealthy,removing,unknown,unauthenticated,auth_retrying,policy_stopped"`.
  - The Docker/Podman runtime maps container states `created` and
    `restarting` to `starting` (`dockerToDomainStatus` in
    `pkg/container/docker/client.go`), and the file status manager preserves
    `starting`/`stopping` statuses written during operations
    (`pkg/workloads/statuses/file_status.go`, `handleRuntimeMissing`).
  - The same applies to the other unobserved states (`stopping`, `removing`,
    `unknown`, `unauthenticated`, `auth_retrying`, `policy_stopped`): enum
    values confirmed in source; no live instance existed to probe.

## 3. AC2 — Field-by-field record

JSON paths are relative to the list response root. "Conditional" means the
field is serialized only when non-empty (`omitempty` in `core.Workload`,
`pkg/core/workload.go` at v0.80.0).

| Field | JSON path | Presence | Live example | Provenance |
|---|---|---|---|---|
| `remote` | `workloads[].remote` | Conditional — present **only** on remote workloads (`true`); `omitempty` bool, so container workloads simply omit it | `"remote": true` (context7, exa) | Live probe; `pkg/core/workload.go` `Remote bool json:"remote,omitempty"` |
| `status` | `workloads[].status` | Always | `"running"`, `"stopped"`, `"unhealthy"`, `"error"` | Live probe; enum from `pkg/container/runtime/types.go` |
| `status_context` | `workloads[].status_context` | Conditional (omitempty) | plotting: `"workload status mismatch: file indicates running, but runtime shows stopped"` | Live probe; `core.Workload.StatusContext` |
| `transport_type` | `workloads[].transport_type` | Always | `"stdio"` (containers), `"streamable-http"` (remotes) | Live probe; enum `stdio, sse, streamable-http, inspector` (`pkg/transport/types/transport.go`) |
| `proxy_mode` | `workloads[].proxy_mode` | Conditional (omitempty); present on all 9 live workloads | `"streamable-http"` — the *effective* mode: for stdio it is the proxy mode, for direct transports it equals `transport_type` | Live probe; `GetEffectiveProxyMode` in `pkg/workloads/types/types.go` |
| `labels` | `workloads[].labels` | Conditional (omitempty) | Containers: OCI/image labels only (standard ToolHive labels filtered out). Remotes: raw `container_labels` from the run config **including** `toolhive`, `toolhive-basename`, `toolhive-name`, `toolhive-port`, `toolhive-transport` | Live probe; filtering via `labels.IsStandardToolHiveLabel` (`pkg/labels/labels.go`) applies only to the container path (`WorkloadFromContainerInfo`); the remote path (`remoteWorkload()` in `pkg/workloads/lister/lister.go`, `populateRemoteWorkloadData` in `file_status.go`) copies labels unfiltered |
| `tools` | `workloads[].tools` | Conditional (omitempty) — **absent on all 9 live workloads**; it is the configured tools *filter* (`ToolsFilter`), not a discovered tool inventory | — | Live probe (absent); `core.Workload.ToolsFilter []string json:"tools,omitempty"` |
| `started_at` | `workloads[].started_at` | Always present but **always the Go zero time `"0001-01-01T00:00:00Z"` in list responses on this runtime** — on all 9 workloads including running ones | `"0001-01-01T00:00:00Z"` | Live probe; root cause in §4 |
| `url` | `workloads[].url` | Always | Container: `http://127.0.0.1:18907/mcp`; remote: `http://127.0.0.1:12544/mcp` — note this is the **local proxy URL even for remotes**, never the upstream remote URL | Live probe; `GenerateMCPServerURL` in `WorkloadFromContainerInfo` / `remoteWorkload()` |
| `port` | `workloads[].port` | Always | `18907`, `12544` | Live probe |
| `group` | `workloads[].group` | Conditional (omitempty) | `"default"` on all 9 | Live probe |
| `created_at` | `workloads[].created_at` | Always | `"2026-12-01T13:47:12.645811+05:30"` — RFC 3339 **with local timezone offset** (IST here); value is the workload status file's creation time | Live probe; `workloadStatusFile.CreatedAt` in `file_status.go`; see §4 |
| `package` | `workloads[].package` | Always | Container: image reference `ghcr.io/github/github-mcp-server:v2.2.0`; **remote: the literal string `"remote"`** | Live probe; `remoteWorkload()` sets `Package: "remote"` |

Also always present: `name` (`workloads[].name`), the workload's unique
identifier (container base name label, or the state-store name for remotes).

## 4. Timestamp semantics (deep dive)

Two findings here matter for the contract:

**`started_at` is a zero-time placeholder in list responses.** The chain,
all at v0.80.0:

1. The list route (`pkg/api/v1/workloads.go` `listWorkloads`) →
   `workloads.DefaultManager.ListWorkloads` (`pkg/workloads/manager.go`) →
   `lister.ListWorkloads` (`pkg/workloads/lister/lister.go`).
2. Container workloads are built from `runtime.ContainerInfo` produced by
   `Client.ListWorkloads` (`pkg/container/docker/client.go`) — which fills
   `Name, Image, Status, State, Created, Labels, Ports` and **never sets
   `StartedAt`**. Only the single-inspect path `Client.GetWorkloadInfo`
   parses `info.State.StartedAt`. Nothing in the list path calls
   `GetWorkloadInfo` per workload, so `WorkloadFromContainerInfo`'s
   `StartedAt: container.StartedAt` copies a zero `time.Time`.
3. Remote workloads never get it at all: `remoteWorkload()` in the lister
   constructs `core.Workload` without a `StartedAt` field assignment.

Net: `GET /workloads?all=true` serializes `"started_at":
"0001-01-01T00:00:00Z"` for every workload on Docker/Podman runtimes in
v0.80.0, regardless of state. **The contract must type it (`string`,
RFC 3339) but the UI must not display or rely on it.** It is not an absent
field — it is a present-but-empty one, and `0001-01-01T00:00:00Z` is the
sentinel to treat as null.

**`created_at` is the status-file creation time, with a local offset.** On
the file-based status manager (the non-Kubernetes path used here), the value
comes from `workloadStatusFile.CreatedAt` — when ToolHive first wrote the
workload's status file — and is marshaled with the server process's local
zone (`+05:30` in the live capture). Contract implications: parse as RFC
3339 (with offset); never assume UTC; never naively `new Date(iso).toISOString()`
comparisons without parsing. Semantics: "when this workload was first
registered on this host", not "image build time" and not "container created
time" for the merged file/runtime view (the file value wins in
`mergeHealthyWorkloadData`/`validateWorkloadInList`).

## 5. AC4 — `GET /api/v1beta/workloads/{name}/status` is status-only

Live, quoted verbatim:

```
GET /api/v1beta/workloads/exa/status       → {"status":"running"}
GET /api/v1beta/workloads/slack/status     → {"status":"running"}
GET /api/v1beta/workloads/context7/status  → {"status":"stopped"}
GET /api/v1beta/workloads/plotting/status  → {"status":"unhealthy"}
```

Single field, no envelope, no `status_context`, no name. Re-confirmed in
source: `workloadStatusResponse` (`pkg/api/v1/workload_types.go`) contains
exactly one JSON field, `status`, with the full 11-value enum. The handler
(`getWorkloadStatus` in `pkg/api/v1/workloads.go`) fetches the full workload
internally and serializes only `workload.Status`.

## 6. Extra contract facts worth encoding in E0-02

- **Envelope:** the list response is `{"workloads": [...]}` — an object with
  one array key, not a bare array.
- **Default list filtering:** `GET /workloads` (no `all=true`) returned
  exactly the 5 running workloads (4 containers + `exa`). Source: containers
  are listed only when `running` or `auth_retrying`; remotes additionally
  surface when `unhealthy` (they self-recover). The mockup's All tab and any
  stopped/error/unhealthy visibility requires `all=true`.
- **Remote workloads carry internal labels.** Because the remote label path
  is unfiltered, `labels` on remotes contains `toolhive*` bookkeeping keys.
  Frontend must not render remote labels as user metadata, and must not
  assume the filtered-set invariant that holds for containers.
- **`package` is lossy for remotes.** The upstream remote URL is *not* in the
  list payload. It is available per workload from `GET /workloads/{name}`
  (the run-config echo), where the `url` field carries the upstream URL —
  verified live for `GET /api/v1beta/workloads/exa`:

```json
{
    "image": "https://mcp.exa.ai/mcp",
    "host": "127.0.0.1",
    "cmd_arguments": [],
    "target_port": 44838,
    "proxy_port": 12544,
    "env_vars": {
        "FASTMCP_PORT": "44838",
        "MCP_PORT": "44838",
        "MCP_TRANSPORT": "streamable-http"
    },
    "secrets": [],
    "volumes": [],
    "transport": "streamable-http",
    "authz_config": "",
    "oidc": {
        "issuer": "",
        "audience": "",
        "jwks_url": "",
        "introspection_url": "",
        "client_id": "",
        "client_secret": ""
    },
    "permission_profile": {
        "name": "network",
        "network": {
            "outbound": {
                "insecure_allow_all": true
            },
            "inbound": {}
        }
    },
    "proxy_mode": "streamable-http",
    "network_isolation": true,
    "trust_proxy_headers": false,
    "tools": null,
    "tools_override": null,
    "group": "default",
    "url": "https://mcp.exa.ai/mcp",
    "oauth_config": {
        "callback_port": 8666
    },
    "name": "exa"
}
```

  (No secret values appear in this payload — `secrets` is a list of
  *references*, `client_secret` is empty, and `oauth_config` carries only a
  callback port.) The details endpoint is a GET and read-only, so it is safe
  for the extension to use; note its shape is the *update request* echo
  (`createRequest` in `pkg/api/v1/workload_types.go`), a completely different
  schema from the list item.
- **Version endpoint exists:** `GET /api/v1beta/version` →
  `{"version":"v0.80.0"}`. Useful for the extension to verify the running
  server matches the version the contract was written against.
- **Health:** `GET /health` → `204 No Content` (empty body; nonce echoed in
  a response header). Do not try to parse a body.
- Previously verified contract facts hold on v0.80.0: nonce header
  `X-Toolhive-Nonce` required on every request; 202-with-empty-body semantics
  for stop/restart/delete; error bodies are plain text. (Already recorded in
  `packages/shared/src/types.ts` `CONTRACTS`.)

## 7. AC3 — Locked-mockup deviations and proposed fallbacks

The locked mockup (`docs/design/toolhive-ui/index.html`) models each server
row as `{name, state, statusContext?, source, group, image}`. Against the
real v0.80.0 list payload:

| # | Mockup assumption | Upstream reality | Proposed fallback (for E0-02) |
|---|---|---|---|
| D1 | The `image` column shows the upstream URL for remote servers (e.g. `https://mcp.example.test/github`) | The list payload has no upstream URL for remotes: `package` is the literal `"remote"` and `url` is the local proxy URL (`http://127.0.0.1:<port>/mcp`) | List column renders `package`; for remotes display the proxy `url` (and/or the word "Remote" via the type filter). The upstream URL is detail-view data fetched from `GET /workloads/{name}` (`url` field) — only load on demand |
| D2 | `source` is a display string: `'Local container' \| 'Remote'` | There is no `source` field; upstream is the `remote` boolean, and it is **omitted** when false | Derive: `remote === true → "Remote"`, else `"Local container"`; treat absence as false |
| D3 | Detail "Tools" tab lists the server's available tools as an inventory | `tools` in the list payload is the configured tools *filter* (`ToolsFilter`), absent on all 9 live workloads; upstream has no tool inventory in this API at all | Type `tools?: string[]` as an optional filter; the inventory requires live MCP tool discovery, which the mockup already annotates as illustrative and out of scope for the list contract |
| D4 | 11 lifecycle/attention states (`Running, Stopped, Unhealthy, Unauthenticated, Auth retrying, Starting, Stopping, Removing, Error, Policy stopped, Unknown`) | All 11 enum values exist 1:1 (`running, stopped, error, starting, stopping, unhealthy, removing, unknown, unauthenticated, auth_retrying, policy_stopped` — plus nothing extra) | No fallback needed; map directly. But note the default list hides non-running containers (see §6), so the extension must always use `all=true` |
| D5 | (Not used by the mockup, so no visual assumption) | `started_at` is always the zero time in list responses | Encode the field but treat `0001-01-01T00:00:00Z` as null; never surface it as "last started" — the mockup never displayed it, so nothing is lost |
| D6 | Rows can show an `engineering` group badge | `group` exists (`omitempty`); live server only has `default` (mockup's `engineering` is illustrative data, and groups are real upstream data) | No deviation — field exists; fixture data should use realistic group values |

Additional mockup-vs-reality notes that are *not* field deviations:
`statusContext` maps directly to `status_context` (✓ present); the detail
"Endpoint" maps to `url` (✓); "Transport" is even better upstream
(`transport_type` + `proxy_mode` rather than a hardcoded string); the
"Reason" field maps to `status_context` with the documented fallback text
when absent (mockup already renders "No additional status context
available.").

## 8. Source reference index (upstream v0.80.0, commit 66e87580)

| File | Why it matters |
|---|---|
| `pkg/core/workload.go` | `core.Workload` — the exact JSON shape of every list item; source of all `omitempty` behaviors |
| `pkg/api/v1/workload_types.go` | `workloadListResponse` envelope; `workloadStatusResponse` (status-only); the 11-value status enum; `createRequest` (details/edit echo shape) |
| `pkg/api/v1/workloads.go` | Routes; `listWorkloads` (`?all=true` semantics), `getWorkloadStatus`, `getWorkload` (details = run-config echo), `exportWorkload` |
| `pkg/api/server.go` | Route mounting (`/api/v1beta/...`), version/health endpoints, nonce + unix-socket server setup |
| `pkg/workloads/lister/lister.go` | `remoteWorkload()` — remotes get `package: "remote"`, no `StartedAt`, unfiltered labels |
| `pkg/workloads/types/types.go` | `WorkloadFromContainerInfo` — container→domain mapping, standard-label filtering, `started_at` propagation |
| `pkg/workloads/statuses/file_status.go` | File-based status manager (macOS/localhost path): status-file `CreatedAt`, running-workload validation, unhealthy-on-mismatch behavior |
| `pkg/container/docker/client.go` | `ListWorkloads` (no `StartedAt`!) vs `GetWorkloadInfo` (parses it); `dockerToDomainStatus` mapping (`created`/`restarting` → `starting`) |
| `pkg/container/runtime/types.go` | `WorkloadStatus` enum; `ContainerInfo` |
| `pkg/transport/types/transport.go` | `TransportType` (`stdio, sse, streamable-http, inspector`) and `ProxyMode` (`sse` deprecated, `streamable-http`) enums |
| `pkg/labels/labels.go` | `IsStandardToolHiveLabel` — the six filtered label keys |

## 9. What was not verified

- `starting`, `stopping`, `removing`, `unknown`, `unauthenticated`,
  `auth_retrying`, `policy_stopped` states were not observed live (no
  instance existed and the read-only rule forbids creating one). They are
  source-confirmed enum values; E0-03 fixtures should synthesize them from
  the enum, not from live captures.
- The Kubernetes runtime path (`runtimeStatusManager`) was not exercised —
  this server runs Podman via the Docker-compatible client. The
  `started_at`-always-zero claim is proven for the Docker/Podman path only,
  which is the path Podman Desktop targets.
- `tools` was never observed non-empty live; its presence contract is from
  source only.
- GET /workloads/{name}/logs, /proxy-logs, /export, /upgrade-check were not
  probed (outside this story's scope).
