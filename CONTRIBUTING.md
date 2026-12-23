# Contributing to ToolHive for Podman Desktop

Thanks for contributing! This extension lets you manage
[ToolHive](https://github.com/stacklok/toolhive) MCP servers from
Podman Desktop.

## Prerequisites

- **Node 24+** (the pinned version is in `.nvmrc` — `nvm use` if you use nvm)
- **npm 11+** (the lockfile and workspace scripts assume it)
- **Podman Desktop >= 1.12.0** with a running container runtime, for manual
  testing of the extension UI

## Setup

```sh
git clone https://github.com/Lucifergene/toolhive-podman-desktop-extension.git
cd toolhive-podman-desktop-extension
npm ci
npm run build
```

## Everyday commands

```sh
npm run build          # build frontend + backend
npm run watch          # watch mode
npm run lint:check     # eslint
npm run lint:fix
npm run format:check   # prettier
npm run format:fix
npm run typecheck      # tsc for all three packages
npm run svelte:check   # svelte-check
npm test               # backend, shared, frontend unit tests
```

CI runs all of these on every push and pull request — your change must keep
them green.

## Project structure

- `packages/backend` — extension backend: activation, ToolHive server
  lifecycle, REST client, workload operations. This package's `package.json`
  is the extension manifest Podman Desktop reads.
- `packages/frontend` — Svelte 5 webview UI (Tailwind CSS, tinro router).
- `packages/shared` — the typed RPC contract both sides speak.
- `e2e` — standalone Node scripts that drive Podman Desktop over CDP for
  end-to-end testing; not part of the unit test suite.
- `docs/adr` — architecture decision records. Read these before changing a
  documented decision, and add a new ADR when you make a significant one.

The webview and backend communicate only through the shared contract: to add
a backend capability, extend `packages/shared`, implement in
`packages/backend`, and consume from `packages/frontend`.

## Code style

Formatting and linting are automated — run `npm run lint:fix` and
`npm run format:fix` before committing. TypeScript strictness rules (no
`any`, no floating promises, etc.) are enforced by eslint; see
`eslint.config.mjs` for the full set.

## Testing expectations

- New backend/frontend/shared behavior needs unit tests alongside it
  (Vitest; spec files live next to their sources).
- Bug fixes should come with a regression test that fails without the fix.
- Live integration checks against a real `thv serve` exist but are
  opt-in (`THV_INTEGRATION=1 npm run test:backend`); see
  `docs/DEVELOPMENT.md` for the full E2E flow.

## Commit messages

Use conventional-commit style prefixes, e.g. `fix:`, `feat:`, `docs:`,
`test:`, `chore:`, `ci:` — see `git log` for examples.

## Pull requests

Keep PRs focused. CI must pass: lint, format, typecheck, svelte check,
tests, build. For user-facing changes, update `README.md`; for
architectural ones, add an ADR under `docs/adr/`.
