# ToolHive v0.80.0 registry "Collections" spike (F3-01)

Status: complete. Verdict: **ToolHive v0.80.0 has no registry collections
concept with live data. Decision: omit the Collections filter from v1 and
defer it** (see [Decision](#decision-ac3)).

- **Story:** F3-01 — `docs/implementation/mcp-server-management/breakdown/stories/F3-01-registry-collections-probe.md`
- **GH issue:** [#25](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/25)
- **Date:** 2026-12-27

## Question

Does the "Collections" filter in the locked Registry mockup map to real
registry data in ToolHive v0.80.0? If not, record the decision to defer it —
the filter must never be faked with client-side guessing.

## TL;DR

No. The registry schema in `toolhive-core` defines a `Group` type
("a collection of related MCP servers that can be deployed together"), but in
v0.80.0 it is unreachable dead surface:

1. The only registry format v0.80.0 accepts (the upstream MCP registry
   format) has no groups field; the parser hardcodes an empty `Groups`
   slice. The legacy format that could define groups is **rejected** with a
   structured `registry_legacy_format` error.
2. The default embedded catalog (`toolhive-catalog` v0.20261123.0) contains
   **zero groups** — proven by live probe (`groups` key absent from the full
   registry payload).
3. The endpoint the extension uses —
   `GET /api/v1beta/registry/default/servers` — structurally returns only
   `servers` + `remote_servers`; it can never carry grouping data.
4. No registry API endpoint, CLI command, or UI surface in v0.80.0 lists
   groups, fetches group members, or deploys a group as a unit.

The only real classification data on each server is `tier`
(`Official`|`Community`), `status` (`Active`|`Deprecated`) and free-form
`tags[]` — none of which is a collection.

## Method

- **Upstream source of truth:** `github.com/stacklok/toolhive` at tag
  `v0.80.0` (commit `66e87580bdb6f09567284c303f450b1ac643016f`, "Release
  v0.80.0"), inspected via the GitHub API and a read-only tarball extract.
  Registry types come from `github.com/stacklok/toolhive-core`
  **v0.0.65** and the embedded catalog data from
  `github.com/stacklok/toolhive-catalog` **v0.20261123.0** (both pinned in
  toolhive `go.mod:72-73`).
- **Live probe:** the user's running `thv serve` instance, confirmed as
  `v0.80.0` via `GET /api/v1beta/version`. **GET requests only**, over the
  Unix domain socket with the `X-Toolhive-Nonce` header (value omitted here;
  never print credentials). No refresh POST, no writes, no git commands.
- The registry refresh endpoint was deliberately **not** called, so the
  probe reflects the server's current cache (embedded catalog,
  `last_updated 2026-11-23T18:12:42Z`, matching toolhive-catalog
  v0.20261123.0).

## AC1 — Registry response structure (live + source)

### Endpoints probed live (all HTTP 200)

| Endpoint | Result |
|---|---|
| `GET /api/v1beta/version` | `{"version":"v0.80.0"}` |
| `GET /api/v1beta/registry` | One registry config, see below |
| `GET /api/v1beta/registry/default` | Registry detail; `.registry` has keys `version`, `last_updated`, `servers`, `remote_servers` — **no `groups` key** |
| `GET /api/v1beta/registry/default/servers` | `{"servers":[…60], "remote_servers":[…49]}` (~1.4 MB) |
| `GET /registry/default/v0.1/servers?limit=2` | Upstream MCP `ServerJSON` list, `.metadata` = `{"total":109,"page":1,"limit":2}` (60+49=109, consistent) |

`GET /api/v1beta/registry` (registry *configuration*, not server data):

```json
{"registries":[{"name":"default","version":"1.0.0",
  "last_updated":"2026-11-23T18:12:42Z","server_count":60,
  "type":"default","source":"","auth_status":"none","auth_type":""}]}
```

Note `server_count` counts only container servers (`len(reg.Servers)`),
excluding the 49 remote servers.

### `GET /api/v1beta/registry/default/servers` payload

Top-level keys: `servers` (60 container entries) and `remote_servers`
(49 remote entries). Union of fields across all entries:

- `servers[i]`: `name`, `title`, `description`, `tier`, `status`,
  `transport`, `tools[]`, `metadata`, `repository_url`, `tags[]`,
  `overview`, `image`, `permissions`, `args[]`, `env_vars[]`,
  `provenance`, `target_port`, `custom_metadata`, `tool_definitions[]`
- `remote_servers[i]`: `name`, `title`, `description`, `tier`, `status`,
  `transport`, `tools[]`, `metadata`, `repository_url`, `tags[]`,
  `overview`, `custom_metadata`, `url`, `headers[]`, `oauth_config`,
  `tool_definitions[]`

Example container entry (abridged):

```json
{
  "name": "io.github.stacklok/filesystem",
  "title": "Filesystem",
  "description": "Allows you to do filesystem operations. …",
  "tier": "Community",
  "status": "Active",
  "transport": "stdio",
  "metadata": { "stars": 89916, "last_updated": "2026-08-28T04:52:41Z" },
  "repository_url": "https://github.com/modelcontextprotocol/servers",
  "tags": ["create_directory", "edit_file", "filesystem", "…"],
  "overview": "## Filesystem MCP Server\n…",
  "image": "ghcr.io/stacklok/dockyard/npx/server-filesystem:2.4.0"
}
```

Example remote entry (abridged): `remote_servers[0].name` =
`io.github.stacklok/buildkite-remote`, `…url` = `https://mcp.buildkite.com/mcp`,
`…tier` = `Official`.

Observed value domains: `tier` ∈ {`Official` (95), `Community` (14)};
`status` ∈ {`Active` (108), `Deprecated` (1)}; `tags` are flat free-form
strings (hundreds of distinct values, largely auto-derived from tool names,
e.g. `create_directory`, `edit_file`, `filesystem`).

### Collection/category/grouping fields: none

- Server-level keys matching `collection|categor|group|curat`: **zero** in
  both arrays (checked across the union of all keys).
- A raw case-insensitive scan of the full 1.4 MB payload finds strings like
  `"collection_name"`, `"list_collections"`, `"categories"`, `"group"` —
  every occurrence is nested inside MCP tool definitions, e.g.
  `servers[36].tool_definitions[4].inputSchema.properties.collection_name`
  (the Chroma server's tool parameters). These are **tool input schemas,
  not registry groupings**.
- The full registry payload (`GET /api/v1beta/registry/default`) contains
  zero occurrences of a `"groups"` key. In the schema,
  `Registry.Groups` is `omitempty`, so an absent key proves the data has
  zero groups.

### Source corroboration (toolhive v0.80.0)

- `pkg/api/v1/registry.go:365-385` — the complete v1beta route table:
  registry CRUD, `{name}/refresh` (POST), `{name}/servers`,
  `{name}/servers/{serverName}`, `auth/login|logout`. **No group or
  collection endpoints exist.**
- `pkg/api/v1/registry.go:789-836` — `listServers` builds
  `listServersResponse{Servers, RemoteServers}` from `reg.Servers` and
  `reg.RemoteServers` only. Groups are never emitted.
- `pkg/api/v1/registry.go:465-511` — `getRegistry` returns the raw
  `types.Registry` at `.registry`; a non-empty `Groups` would appear at
  `.registry.groups` (see AC2 for why it cannot be non-empty).
- `pkg/api/server.go:508-517` — mounts `/api/v1beta/registry` (v1beta
  router) and `/registry` (v0.1 router:
  `/registry/{name}/v0.1/servers`, `…/servers/{serverName}/versions/latest`,
  plus ToolHive extension routes for skills/plugins). The v0.1 API serves
  upstream MCP `ServerJSON` (fields: `$schema`, `name`, `description`,
  `title`, `repository`, `version`, `packages`, `_meta`) — also no grouping
  concept.
- `grep -ri collection` across `pkg/registry`, `pkg/api`, `docs/registry`
  and `cmd/thv` at v0.80.0: zero relevant hits (one unrelated Go comment in
  `pkg/api/v1/workload_service.go:619` about comparing Go collections).

## AC2 — The `Group` concept that does exist (and why it is dead)

The registry **schema** (toolhive-core v0.0.65,
`registry/types/registry_types.go`) defines:

```go
// Group represents a collection of related MCP servers that can be deployed together
type Group struct {
    Name        string                             `json:"name"`
    Description string                             `json:"description"`
    Servers         map[string]*ImageMetadata       `json:"servers,omitempty"`
    RemoteServers   map[string]*RemoteServerMetadata `json:"remote_servers,omitempty"`
}

type Registry struct {
    Version       string  `json:"version"`
    LastUpdated   string  `json:"last_updated"`
    Servers         map[string]*ImageMetadata        `json:"servers"`
    RemoteServers   map[string]*RemoteServerMetadata `json:"remote_servers,omitempty"`
    Groups          []*Group                          `json:"groups,omitempty"`
}
```

**Semantics if it were live:** a named, described bundle of member servers
(container and/or remote), with members carried inline as full definitions.
This maps conceptually onto the mockup's "Curated server collection" (a
bundle whose members you configure individually, per the mockup's own copy:
"Illustrative collection, not a single workload or group").

**How a client would fetch members:** the only path is
`GET /api/v1beta/registry/{name}` → `.registry.groups[i].servers` /
`.remote_servers`. There is no dedicated endpoint; `listServers` excludes
group members entirely (`Registry.GetAllServers()` reads only the two
top-level maps), so a group-only server would be invisible in every server
list.

**Why it is unreachable in v0.80.0 (source evidence):**

- `pkg/registry/upstream_parser.go:34-77` — every provider (embedded
  default, custom URL, local file) parses through `parseRegistryData`,
  which unmarshals `types.UpstreamRegistry` and **hardcodes
  `Groups: []*types.Group{}`** (line 61).
- toolhive-core `registry/types/upstream_registry.go` — the upstream MCP
  registry format (`$schema`/`version`/`meta`/`data`) carries only
  `data.servers`, `data.skills`, `data.plugins`. **No groups field
  exists in the format**, so groups cannot be represented upstream or
  survive `thv registry convert`.
- `pkg/registry/legacyhint/legacyhint.go:36` + `upstream_parser.go:35-37` —
  data that looks like the legacy ToolHive format (the only format that
  ever had `groups`) is **rejected** with a structured
  `registry_legacy_format` error; users are told to run
  `thv registry convert` (to the groupless upstream format).
- The group name-setting loops in `pkg/registry/provider_local.go:73-83`
  and `provider_remote.go:150-160` are therefore vestigial — they can only
  ever iterate the empty slice. `Registry.GetGroupByName` /
  `GetAllGroupServers` (toolhive-core) have **no callers** in toolhive
  v0.80.0 outside tests; no CLI command or API handler consumes groups.
- Live confirmation: `.registry` in the `getRegistry` response has no
  `groups` key, and the embedded catalog (toolhive-catalog v0.20261123.0)
  contains none.

**Do not confuse** registry groups with the unrelated
`/api/v1beta/groups` endpoint (`pkg/api/server.go:515`,
`v1.GroupsRouter`), which manages **workload/client permission groups**
(the strategy's B3/F5 "Groups" epic). That concept has nothing to do with
registry collections.

## Decision (AC3)

**ToolHive v0.80.0 provides no collections data. Therefore:**

1. **Omit the Collections filter from v1.** The Registry type filter ships
   as All / Local / Remote only (dropping the mockup's `Collections`
   option in `design`'s `registry-type-filter` select).
2. **Add the deferral to the strategy's *Deferred* list.** This document
   records the decision; the strategy owner should append the following to
   `docs/implementation/mcp-server-management/breakdown/strategy-s1.md`
   (*Deferred* section), per this spike's file-ownership constraint (this
   document is the only file it writes):
   > **Registry Collections filter** — ToolHive v0.80.0 has no registry
   > collections/group data (spike
   > `docs/research/2026-12-27-thv-registry-collections-spike.md`); the
   > filter is dropped from v1. Re-open only if a future ToolHive release
   > populates `Registry.Groups` or adds a collections API.
3. **Never fake it.** No client-side grouping heuristics (name patterns,
   tag clustering, publisher prefixes) may synthesize collections
   (story negative constraint; consistent with the strategy's honesty
   principle behind "no publisher, version, installed, or featured badges
   are inferred").

**Re-open trigger:** a ToolHive release that (a) populates
`registry.groups` from real data in a format it accepts, (b) adds a
collections/group API endpoint, or (c) the upstream MCP registry schema
gaining a grouping concept. Re-verify with the probe commands below; the
mockup's collection semantics (per-server configure with per-item outcomes,
including partial failures) would then need a real install flow to match.

## AC4 — What E0-03 and F3-05 should take from this

- **E0-03 (registry types):** model the registry payload on the live v1beta
  shape documented above. Available per-server fields for the shared
  `RegistryServer` contract: `name`, `title`, `description`, `tier`,
  `status`, `transport`, `tools`, `metadata{stars,last_updated}`,
  `repository_url`, `tags`, `overview`, plus `image` (container) or `url`
  (remote). The existing `listRegistry` projection
  (`packages/backend/src/toolhive-rest-client.ts:139-155`) already merges
  `servers` + `remote_servers`; extend it rather than inventing a new
  shape. Include `tier`/`status`/`tags` in the contract if F3-05 wants
  real filter dimensions later — they are real, live, and cheap to carry.
- **F3-05 (registry UI):** implement the Type filter as All / Local /
  Remote; do **not** render a Collections option. The mockup's collection
  card ("Curated server collection") is illustrative and has no data
  backing. Reference this document in the story when making that change.
- Both stories should link this document as the decision record.

## Probe commands (reproducible)

```sh
SOCK=$(jq -r .url "$HOME/Library/Application Support/toolhive/server/server.json" | sed 's|unix://||')
NONCE=$(jq -r .nonce "$HOME/Library/Application Support/toolhive/server/server.json")
curl -sS --unix-socket "$SOCK" -H "X-Toolhive-Nonce: $NONCE" \
  http://localhost/api/v1beta/version
curl -sS --unix-socket "$SOCK" -H "X-Toolhive-Nonce: $NONCE" \
  http://localhost/api/v1beta/registry/default/servers | jq 'keys'
curl -sS --unix-socket "$SOCK" -H "X-Toolhive-Nonce: $NONCE" \
  http://localhost/api/v1beta/registry/default | jq '.registry | keys'
```

The `groups`-absence check: `curl … /api/v1beta/registry/default | grep -c '"groups"'`
→ `0`.

## References

- toolhive v0.80.0: `pkg/api/v1/registry.go`, `pkg/api/v1/registry_v01.go`,
  `pkg/api/v1/registry_v01_servers.go`, `pkg/registry/upstream_parser.go`,
  `pkg/registry/provider_local.go`, `pkg/registry/provider_remote.go`,
  `pkg/registry/catalog_names.go`, `pkg/registry/legacyhint/legacyhint.go`,
  `pkg/api/server.go`, `go.mod`
  (https://github.com/stacklok/toolhive/tree/v0.80.0)
- toolhive-core v0.0.65: `registry/types/registry_types.go`,
  `registry/types/upstream_registry.go`
  (https://github.com/stacklok/toolhive-core/tree/v0.0.65/registry/types)
- toolhive-catalog v0.20261123.0
  (https://github.com/stacklok/toolhive-catalog/tree/v0.20261123.0)
- Locked mockup: `docs/design/toolhive-ui/index.html` (Collection entries
  marked illustrative), `docs/design/toolhive-ui/README.md`
- Strategy: `docs/implementation/mcp-server-management/breakdown/strategy-s1.md`
  (*Deferred* section is the deferral target)
