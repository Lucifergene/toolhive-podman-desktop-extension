# F5 · Workload edit & groups UI

> **GH issue:** [#20](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/20) · **Wave:** 1 Build · **Journey step:** Maintain
> **Depends on:** B3, F1 · **Unblocks:** —

## Outcome

Users can edit a workload's configuration and manage groups from the UI,
with every control matched to what the backend reported as supported —
unsupported surfaces simply do not appear.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: when B3 gates a surface off, this epic has a test proving
the control is absent (not disabled-and-confusing).

## Scope

- Edit entry points: `⋮` menu in the table and the detail page.
- Edit form (env vars, secrets, volumes, network, ports, cmd args — as
  supported) reusing RunForm patterns.
- Groups: create/assign within the supported surface; group column/filter
  in the table already exists via F1.

## Invariants

- Edit must operate on a stopped-safe model: no silently hot-reloading a
  running workload unless B3-01 confirms thv semantics.
- Existing create flow untouched.
- Secrets remain store references in the UI; raw values only in the
  transient new-secret path.

## Negative constraints

- Does NOT implement upgrade (deferred).
- Does NOT render controls for capabilities the backend has gated off.

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| F5-01 | story | Edit dialog wired to supported fields | B3-03, F1-04 |
| F5-02 | story | Groups create/assign UI (as supported) | B3-04 |
| F5-03 | story | Gating tests: absent controls when unsupported | B3-02, F5-01, F5-02 |

## References

- B3-01 spike findings: [`2026-12-27-thv-edit-groups-remote-auth-spike.md`](../../../../research/2026-12-27-thv-edit-groups-remote-auth-spike.md) — edit = full-replace recreate (downtime); group assignment via edit's `group` field; keep `network_isolation` explicit; no rename
- Locked mockup `⋮` and detail actions
