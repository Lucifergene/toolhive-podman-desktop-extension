# H1 · Review & hardening

> **GH issue:** [#18](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/18) · **Wave:** 3 Hardening · **Journey steps:** all
> **Depends on:** I1 · **Unblocks:** —

## Outcome

The integrated redesign is independently reviewed and hardened before it
ships.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: all findings are either fixed or written up as accepted
risks with reasons.

## Scope

- Independent reviewer agents (fresh context) on each merged diff,
  reviewing against acceptance criteria — not the diff's self-description.
- Accessibility pass over the new UI (keyboard, labels, contrast, focus).
- Verify Podman Desktop >= 1.12 compatibility claims; document residual
  risk where no runtime test exists.
- Compare the result against the locked mockup and approved specs;
  reconcile deviations as fixes or recorded decisions.

## Invariants

- Reviewers must not share context with implementers; a different model
  is preferred where available.
- Fixes route back to the owning epic's stories; H1 does not absorb
  reimplementation.

## Negative constraints

- Does NOT add new features during hardening.
- Does NOT waive the success criteria; changes to them need the human's
  approval in the strategy file.

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| H1-01 | story | Independent review of every merged diff | I1-03 |
| H1-02 | story | Accessibility pass | I1-03 |
| H1-03 | story | 1.12 verification + residual risk write-up | I1-01 |
| H1-04 | story | Mockup-vs-result reconciliation | I1-03 |

## References

- Strategy success criteria: [`../strategy-s1.md`](../strategy-s1.md)
- Locked mockup: [`../../../../design/toolhive-ui/index.html`](../../../../design/toolhive-ui/index.html)
