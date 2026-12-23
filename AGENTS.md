# AGENTS.md

## Project Overview

ToolHive Podman Desktop extension: manage
[ToolHive](https://github.com/stacklok/toolhive) MCP servers from Podman
Desktop — browse the registry, run servers, and start, stop, restart, delete,
and inspect logs of workloads.

- **Tech stack**: TypeScript, Svelte 5, Tailwind CSS, npm workspaces
- **Packages**: `packages/backend`, `packages/frontend`, `packages/shared`
- **Extension API**: `@podman-desktop/api`
- **Distribution**: OCI image on ghcr.io (see ADR 0005)

## Quick Start

```sh
npm ci
npm run build
```

## Essential Commands

```sh
npm run build          # build frontend + backend
npm run watch          # watch frontend + backend
npm run lint:check
npm run lint:fix
npm run format:check
npm run format:fix
npm run typecheck
npm run svelte:check
npm test               # backend, shared, frontend unit tests
```

## Single-Package Verification

```sh
npx eslint path/to/file.ts
npx tsc --noEmit -p packages/backend/tsconfig.json
npx tsc --noEmit -p packages/frontend/tsconfig.json
npx tsc --noEmit -p packages/shared/tsconfig.json
npm run test:backend
npm run test:frontend
npm run test:shared
```

## Skills

Task-specific guidance lives in `.agents/skills/`:

- `extension-development` - backend/frontend/shared change flow
- `svelte-ui-design` - Svelte 5 component and state guidance
- `unit-testing` - backend/frontend/shared test strategy

## Architecture

Webview (frontend) <-> shared contract <-> backend extension

- `packages/backend`: extension activation, ToolHive server lifecycle
  (discover/adopt/spawn, see ADR 0002), REST client, workload operations.
  Its `package.json` is the extension manifest Podman Desktop reads.
- `packages/frontend`: Svelte 5 webview UI (Tailwind, tinro router).
- `packages/shared`: the typed RPC contract both sides speak.

Architectural decisions and their rationale live in `docs/adr/` — read the
relevant ADR before changing a documented decision, and add a new one for
significant new decisions.

## Pattern References

- New backend API method: update `packages/shared/src/toolhive-api.ts` and
  `packages/backend/src/api-impl.ts`
- New frontend integration: update `packages/frontend/src/api/client.ts` and
  the consuming Svelte component
- New shared model/message: place in `packages/shared/src`
