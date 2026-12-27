# S1 Breakdown — local source of truth

This folder is the canonical content of the MCP Server Management Redesign
(S1). GitHub is the mirror used for tracking; this folder is where content is
finalized.

## Sync protocol

| Concern | Source of truth | Where agents interact |
|---|---|---|
| Strategy, epic and story **content** (outcomes, scope, acceptance criteria, ownership, dependencies) | This folder | Read locally; never fetch from GitHub to build |
| **Status** (Backlog / Todo / In Progress / In Review / Blocked / Done), review flow | GitHub Project board | Update board + comment handoff evidence on the story issue |

Rules:

1. Content changes are finalized here first, then applied to GitHub
   (issue bodies created/updated, sub-issues wired, board fields set).
2. Every local file carries its GitHub issue number in the header once synced.
   `pending sync` means the GitHub side does not have it yet.
3. Implementation agents receive the local story file (plus the shared
   contract) and never need GitHub to understand the work. They report
   status to the board and post the handoff comment on the story issue.
4. If implementation discovers a contract problem, the story is Blocked on
   the board and the fix lands back here first.

## Layout

- [`strategy-s1.md`](strategy-s1.md) — the strategy: outcome, user journey,
  scope, success criteria, waves, epic index, GitHub mapping.
- [`definition-of-ready.md`](definition-of-ready.md) — story template,
  Definition of Ready checklist, Definition of Done (story + epic).
- [`epics/`](epics/) — one file per epic.
- [`stories/`](stories/) — one file per story (spikes included).
- [`traceability.md`](traceability.md) — acceptance criterion → test →
  story → epic → journey step index, maintained as stories land.

## Relation to other documents

- Locked design and behavior specs: [`../../../design/toolhive-ui/`](../../../design/toolhive-ui/)
  and [`../../../superpowers/specs/`](../../../superpowers/specs/).
- Spike findings are written to [`../../../research/`](../../../research/)
  and referenced from the stories they gate.
- Per-task implementation detail (exact signatures, step-by-step TDD)
  lives in the implementation plan at
  [`../implementation-plan.md`](../implementation-plan.md) once written;
  story files stay at the what/why/acceptance level.
