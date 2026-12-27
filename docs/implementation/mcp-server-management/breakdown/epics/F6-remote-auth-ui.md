# F6 · Remote auth UI

> **GH issue:** [#21](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/21) · **Wave:** 1 Build · **Journey step:** Maintain
> **Depends on:** B3, F1 · **Unblocks:** —

## Outcome

Remote authentication blockers are visible as attention states and can be
cleared from the UI where the ToolHive API allows — with honest guidance
where it does not.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: an Unauthenticated remote server's row and detail show the
state and offer the supported action, or documented guidance when no
re-auth API exists.

## Scope

- Surface remote auth states (Unauthenticated, Auth retrying) consistently
  in table status and detail recovery guidance (F1/F4 integration).
- Re-authenticate action where B3-01 confirmed an endpoint; guidance text
  otherwise.
- Polling/refresh behavior after a re-auth attempt.

## Invariants

- Exact backend status only; the UI never claims authentication succeeded
  until ToolHive reports it.
- An accepted re-auth request does not prove success.

## Negative constraints

- Does NOT embed OAuth flows the extension cannot complete.
- Does NOT change the attention-state taxonomy.

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| F6-01 | story | Auth-state surfacing in table + detail | B3-05, F4-02 |
| F6-02 | story | Re-auth action or guidance per spike findings | B3-05, F6-01 |

## References

- B3-01 spike findings: [`2026-12-27-thv-edit-groups-remote-auth-spike.md`](../../../../research/2026-12-27-thv-edit-groups-remote-auth-spike.md) — `unauthenticated` ⇒ show `status_context` + Re-authenticate (restart); `auth_retrying` ⇒ transient, no action; registry 503 `registry_auth_required` ⇒ registry login flow
- Status/search spec: [`../../../../superpowers/specs/2026-12-27-toolhive-server-status-search-design.md`](../../../../superpowers/specs/2026-12-27-toolhive-server-status-search-design.md)
