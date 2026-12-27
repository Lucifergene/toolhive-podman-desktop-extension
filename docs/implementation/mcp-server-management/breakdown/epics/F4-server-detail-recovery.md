# F4 · Server detail & recovery

> **GH issue:** [#15](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/15) · **Wave:** 1 Build · **Journey step:** Understand
> **Depends on:** F1, B1 · **Unblocks:** —

## Outcome

A server detail page whose Overview shows exact backend status, full
context, and recovery guidance; the table's clickable status details lead
here.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: every attention class in the taxonomy has a corresponding
recovery-guidance case proven by tests.

## Scope

- Rework `packages/frontend/src/routes/WorkloadDetail.svelte`.
- Overview: exact backend status, status context (why attention),
  transport, remote vs local, started_at, logs/proxy logs.
- Recovery guidance per class: remote Unhealthy/auth retrying may recover
  automatically (wait guidance); local Unhealthy generally needs a
  restart (action guidance); Unauthenticated needs re-auth (links F6 when
  available).
- Ordinary Stopped excludes Policy stopped; show exact backend status,
  never inferred auth/health.

## Invariants

- Existing logs/proxy-logs viewers keep working.
- URL shape `/workloads/:name` unchanged.

## Negative constraints

- Does NOT implement edit (F5) or remote auth actions (F6) beyond links.
- Does NOT infer health or auth state client-side.

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| F4-01 | story | Overview with exact status + full context | B1-01, F1-05 |
| F4-02 | story | Per-class recovery guidance | F4-01 |
| F4-03 | story | Logs/proxy-logs preserved + detail tests | F4-01 |

## References

- Locked mockup detail/Overview states
- Status/search spec: [`../../../../superpowers/specs/2026-12-27-toolhive-server-status-search-design.md`](../../../../superpowers/specs/2026-12-27-toolhive-server-status-search-design.md)
