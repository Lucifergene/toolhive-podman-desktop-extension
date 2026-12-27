# ToolHive v0.80.0 bulk restart endpoint spike (B2-01)

Status: complete. Source and live evidence agree on every point; the decision
below feeds E0-03 (contract method shape) and B2-02 (bulk start implementation).

Story: `docs/implementation/mcp-server-management/breakdown/stories/B2-01-bulk-endpoint-probe.md`
(GH issue #23). This file records verified facts, not an approved implementation.

## Evidence boundaries

- Upstream source: github.com/stacklok/toolhive at tag **v0.80.0**, fetched via
  the GitHub API on 2026-12-27. All Go file/line references below are that tag.
- Live server: the running `thv serve` instance on Unix socket
  `/tmp/toolhive-ext-501.sock` (from
  `~/Library/Application Support/toolhive/server/server.json`, pid 1565),
  confirmed **v0.80.0** via `GET /api/v1beta/version` →
  `{"version":"v0.80.0"}` (200, `application/json`).
- Probes: GETs (version, health, workload list) plus six POSTs to
  `POST /api/v1beta/workloads/restart`, every one using only a
  clearly-nonexistent identifier (`nonexistent-spike-probe-xyz` and variants).
  No real workload name was ever sent in a write request; a post-probe
  `GET /api/v1beta/workloads?all=true` confirmed all live workloads unchanged
  (atlassian, google-workspace, github, slack, exa still `running`).
- The nonce header `X-Toolhive-Nonce` was sent on every request. Source note:
  the nonce is *instance verification*, not per-request auth — it is only
  emitted by `GET /health` (`pkg/api/v1/healthcheck.go:42-45`); no middleware
  validates it on inbound requests. Sending it is harmless and matches the
  extension's discovery convention.

## AC1 — Request shape (source + live)

**Route.** `POST /api/v1beta/workloads/restart` — registered in
`pkg/api/v1/workloads.go:122`
(`r.With(stdTimeout).Post("/restart", apierrors.ErrorHandler(routes.restartWorkloadsBulk))`),
mounted under the workloads base path by `pkg/api/server.go:491`
(`r.Mount("/api/v1beta/workloads", v1.WorkloadRouter(...))`). The handler is
`restartWorkloadsBulk` (`pkg/api/v1/workloads.go:519-549`).

**Body struct** (`pkg/api/v1/workload_types.go:257-263`):

```go
// bulkOperationRequest represents a request for bulk operations on workloads
type bulkOperationRequest struct {
	// Names of the workloads to operate on
	Names []string `json:"names"`
	// Group name to operate on (mutually exclusive with names)
	Group string `json:"group,omitempty"`
}
```

So the wire payload is exactly:

```json
{ "names": ["workload-a", "workload-b"] }
```

or, alternatively, `{"group": "<group>"}`. There are no other fields.

**Validation** (`validateBulkOperationRequest`, `pkg/api/v1/workload_types.go:266-274`):

- `names` AND `group` both set → 400 `cannot specify both names and group`
  (verified live, see probe table).
- neither set → 400 `must specify either names or group` (verified live).
- malformed JSON → 400 `failed to decode request: <json error>` (verified live:
  body `{"names":` → `failed to decode request: unexpected EOF`).

**Name resolution** (`GetWorkloadNamesFromRequest`,
`pkg/api/v1/workload_service.go:712-737`): when `names` is set it is passed
through **verbatim — no existence check of any kind**. Only the `group` branch
validates anything (group must exist, else 400).

**Per-name syntax validation** happens inside the manager
(`RestartWorkloads`, `pkg/workloads/manager.go:1190-1196`): every name must
match `^[a-zA-Z0-9._-]+$`, be ≤100 chars, contain no null bytes, no path
traversal, no absolute path, no command-injection characters
(`pkg/workloads/naming/naming.go:24-30, 94-107`; the wrapped error carries
HTTP 400 via `ErrInvalidWorkloadName`, `naming.go:18-22`). Any single invalid
name fails the **whole batch** before anything is started.

## AC2 — Response shape and status codes

**There is no per-item outcome. The response is a single aggregate.**

Success path (`pkg/api/v1/workloads.go:543-548`): the handler calls
`_, err = s.workloadManager.RestartWorkloads(context.Background(), workloadNames, false)`
— **discarding** the returned `CompletionFunc` — then
`w.WriteHeader(http.StatusAccepted)` and returns. The body is empty.

- **Full success:** `202 Accepted`, `Content-Length: 0`, empty body. (Live probe
  1 below: even a *nonexistent* name gets this, because existence is never
  checked.)
- **Partial failure:** **also `202 Accepted`, empty body** — indistinguishable
  from full success at the HTTP layer. Per-item restarts run concurrently in an
  errgroup (`pkg/workloads/manager.go:1198-1206`); their errors surface only
  through the `CompletionFunc` (`group.Wait`), which the API handler throws
  away. The handler comment even says the background context "handles partial
  failures gracefully" — gracefully for the server, invisibly for the client.
- **Total failure:** `400 Bad Request` — the only failure mode the endpoint can
  express: undecodable JSON, names/group rule violation, or any
  syntactically-invalid name in the batch (whole batch rejected upfront,
  nothing issued). Error bodies are **plain text**
  (`Content-Type: text/plain; charset=utf-8`), rendered by
  `http.Error(w, err.Error(), code)` in `pkg/api/errors/handler.go:71-72`
  with the status taken from `httperr.Code(err)`. There is **no 404 path** on
  the bulk route — nonexistent names are accepted.

This re-verified the existing `CONTRACTS` constants in
`packages/shared/src/types.ts` (202 + empty body, plain-text error bodies) on
v0.80.0; **no deviation was found, so CONTRACTS needs no change**. The new
facts (no existence check, no per-item outcomes on the bulk route) are
recorded here for E0-03/B2-02 rather than as CONTRACTS changes.

## AC3 — Mixed valid/invalid behavior

Two different "invalid" cases behave very differently:

1. **One syntactically invalid name in the batch** → the whole batch fails with
   400 and **nothing is restarted**. The manager validates all names in a
   loop *before* spawning any goroutine (`pkg/workloads/manager.go:1191-1196`)
   and returns the error synchronously. Verified live: batch
   `{"names":["nonexistent-spike-probe-xyz","nonexistent-spike-probe-xyz!!"]}`
   → 400 naming the invalid entry only; the syntactically valid companion was
   not restarted (it does not exist, and nothing else was touched).
2. **One nonexistent-but-syntactically-valid name among real ones** → `202
   Accepted`, empty body. The real workloads restart; the nonexistent one
   fails asynchronously and **silently** — no error body, no status
   difference, no log the API client can read. The client cannot even tell
   which items were accepted.

Contrast — the per-workload route `POST /api/v1beta/workloads/{name}/restart`
(`pkg/api/v1/workloads.go:273-292`) checks existence first
(`GetWorkload`, line 278) and returns **404** for a nonexistent workload
*before* issuing anything, plus 400 for an invalid name. This is the endpoint
the extension already uses (`packages/backend/src/toolhive-rest-client.ts:120-122`).

## Live probe log (2026-12-27, thv v0.80.0 on /tmp/toolhive-ext-501.sock)

| # | Body sent to `POST /api/v1beta/workloads/restart` | Status | Content-Type | Response body |
|---|---|---|---|---|
| 1 | `{"names":["nonexistent-spike-probe-xyz"]}` | **202** | application/json | *(empty, Content-Length: 0)* |
| 2 | `{"names":["nonexistent-spike-probe-xyz!!"]}` | **400** | text/plain; charset=utf-8 | `invalid workload name 'nonexistent-spike-probe-xyz!!': invalid workload name: workload name can only contain alphanumeric characters, dots, hyphens, and underscores` |
| 3 | `{}` | **400** | text/plain; charset=utf-8 | `must specify either names or group` |
| 4 | `{"names":` *(malformed)* | **400** | text/plain; charset=utf-8 | `failed to decode request: unexpected EOF` |
| 5 | `{"names":["nonexistent-spike-probe-xyz","nonexistent-spike-probe-xyz!!"]}` | **400** | text/plain; charset=utf-8 | same invalid-name message as #2 (whole batch rejected) |
| 6 | `{"names":["nonexistent-spike-probe-xyz"],"group":"nonexistent-spike-group"}` | **400** | text/plain; charset=utf-8 | `cannot specify both names and group` |

Supporting reads: `GET /api/v1beta/version` → `{"version":"v0.80.0"}`;
`GET /health` → 204 with `X-Toolhive-Nonce` echo;
`GET /api/v1beta/workloads?all=true` before and after all probes → identical
statuses (atlassian/google-workspace/github/slack/exa `running`;
playwright/context7 `stopped`; kubernetes-server `error`; plotting `unhealthy`).

## AC4 — Decision

**Issue per-item calls and compose outcomes in `api-impl`. Do NOT use the bulk
endpoint for bulk start.**

The bulk-start feature (per the design spec,
`docs/superpowers/specs/2026-12-27-toolhive-bulk-start-design.md`) must "show
progress and a partial-success summary" and "one failure must not cancel other
selected start requests". The bulk endpoint cannot serve that contract:

1. **A per-item outcome mapping is impossible** — the endpoint always answers
   `202` with an empty body; its only visible failure is a whole-batch 400
   that cancels everything. There is nothing per-item to map.
2. **No existence check** — a stale or typo'd selection silently no-ops with
   `202`, so the UI would report success for workloads that never started.
   The per-name endpoint returns `404` upfront (`pkg/api/v1/workloads.go:277-281`),
   a real typed per-item error.
3. **Async per-item failures are invisible** — the handler discards the
   `CompletionFunc` (`pkg/api/v1/workloads.go:543`), so even genuine restart
   failures after acceptance cannot be distinguished from success.
4. **The per-name path already exists end-to-end** — the extension's
   `restartWorkload(name)` (`packages/backend/src/toolhive-rest-client.ts:120-122`)
   plus the existing "202 = issued, not done — poll status" invariant cover
   the need; fan-out in `api-impl` adds no new wire contract.
5. **Scale is irrelevant here** — bulk start operates on a UI selection
   (a handful of names); the bulk endpoint's only unique capability,
   group-based restart, is not needed because selection is explicit names.
6. It matches the design spec's chosen approach (option 2: independent
   requests, partial-success summary) and the story's existing
   `startWorkload` → `restartWorkload` delegation
   (`packages/backend/src/api-impl.ts:135-139`).

**Consequence for E0-03 (contract shape):** the bulk-start RPC should take an
array of names and return per-item outcomes composed in `api-impl`
(for example `{ name, accepted: boolean, error?: { status, message } }[]`),
where per-item outcomes derive from the per-name endpoint's status codes:
`202` → issued (poll status), `404` → not found, `400` → invalid name,
connection/timeout errors → per-item transport failure. A syntactically
invalid name in a *future* bulk path would fail only that item, not the batch —
the opposite of the upstream bulk endpoint's all-or-nothing 400.

**Consequence for B2-02 (implementation):** fan out the existing
`restartWorkload` per selected name in `api-impl` (Promise.allSettled-style),
never `POST /workloads/restart`. `CONTRACTS` in
`packages/shared/src/types.ts` needs no update: this spike re-verified its
202-empty-body and plain-text-error provenance on v0.80.0 and found no
deviation.
