# Definition of Ready & Story Template

Adapted from the Agentic-Agile story template (Microsoft, 2026) plus
INVEST-as-diagnostic guidance (Mountain Goat Software, 2026). The exit
condition for an implementation agent is **contract satisfied**, not
"good enough".

## A story is Ready when all of these hold

- [ ] **User value**: one sentence — who benefits, what they get, why now.
- [ ] **Acceptance criteria**: 3–12 pass/fail conditions. Use
  Given/When/Then whenever behavior is temporal. No subjective wording.
- [ ] **File ownership**: the exact files it may create or modify. Nothing
  else. Overlap with another story in the same wave is a defect in this
  breakdown, not something the agent resolves.
- [ ] **Negative constraints**: what it explicitly does NOT do.
- [ ] **Invariants**: existing behaviors, contracts and stored data it must
  not break.
- [ ] **Dependencies**: exact story IDs it waits on; anything uncertain was
  resolved by a spike whose findings are recorded under `docs/research/`.
- [ ] **Design reference**: the mockup state, spec section, or research
  document that defines the expected behavior.
- [ ] **Verification**: the exact commands to run and the tests that prove
  each acceptance criterion.
- [ ] **Metadata**: wave, estimate, and owning agent assigned.

## Story file template

```markdown
# <ID> · <Title>

> **GH issue:** pending sync | #<n> · **Wave:** <n> · **Epic:** <code> · **Type:** story | spike
> **Depends on:** <IDs> · **Unblocks:** <IDs>

## User value
As a <role>, I want <capability>, so that <outcome>.

## Acceptance criteria
- [ ] AC1: Given … When … Then …
- [ ] AC2: …
(test each criterion — see Verification)

## File ownership
- Modify: `exact/path`
- Create: `exact/path`

## Negative constraints
- Does NOT …

## Invariants
- Must not break …

## Dependencies & unblocks
- Depends on: …
- Unblocks: …

## Design reference
- `docs/design/toolhive-ui/index.html` — <state/section>
- <spec or research doc>

## Verification
- Commands: `npm run build`, `lint:check`, `typecheck`, `svelte:check`, `npm test`
- Tests: <file(s) proving each AC>

## Handoff
Filled by the implementing agent: branch, commits, files, checks run,
open issues.
```

## Definition of Done — story level

- [ ] Every acceptance criterion passes and maps to at least one automated
  test (recorded in [`traceability.md`](traceability.md)).
- [ ] `npm run build`, `lint:check`, `typecheck`, `svelte:check`
  (no new errors), `npm test` — all green.
- [ ] No unrelated files touched; file ownership respected.
- [ ] Handoff comment posted on the GitHub story issue: branch, commits,
  files changed, checks run with outcomes, open issues.
- [ ] Independent fresh-context review approved against the acceptance
  criteria (not against the diff's self-description).

## Definition of Done — epic level

- [ ] All stories Done; the epic outcome is demonstrably true against
  fixture-backed or live ToolHive.
- [ ] Every story's tests land in the suite (no skipped tests left behind).
- [ ] Docs updated where the epic changed a decision (README / ADR).
- [ ] Board reflects reality: stories closed with `state_reason: completed`,
  epic closed only after review.

## Spike rules

- Spikes are stories: estimated, time-boxed, and their acceptance criteria
  are the **questions answered**, not code delivered.
- Findings are written to `docs/research/YYYY-MM-DD-<topic>.md` and linked
  from the spike story and the stories they gate.
- A spike never unblocks by opinion — findings must quote upstream sources
  (ToolHive REST, Podman Desktop API) or live probes.
- If a spike disproves an assumption, the affected stories are re-written
  here before any agent starts them.
