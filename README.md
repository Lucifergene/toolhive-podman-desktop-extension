# ToolHive Podman Desktop Extension

[![CI](https://github.com/Lucifergene/toolhive-podman-desktop-extension/actions/workflows/ci.yml/badge.svg)](https://github.com/Lucifergene/toolhive-podman-desktop-extension/actions/workflows/ci.yml)

Manage [ToolHive](https://github.com/stacklok/toolhive) MCP servers from Podman Desktop: browse the registry, run servers, and start, stop, restart, delete and inspect logs of workloads.

## Prerequisites

- Podman Desktop >= 1.12.0
- A running container runtime (Podman machine started)
- ToolHive `thv` >= v0.79.0 on your machine, **or** let the extension download it for you (built-in downloader)

## Install

Install the latest published release from GitHub Container Registry:

```sh
podman desktop extension install ghcr.io/lucifergene/toolhive-podman-desktop-extension:latest
```

Or pin to a specific version, e.g. `ghcr.io/lucifergene/toolhive-podman-desktop-extension:v0.1.1`.

### Building from source

```sh
podman build -t localhost/toolhive-podman-desktop-extension:dev .
podman desktop extension install localhost/toolhive-podman-desktop-extension:dev
```

## Updating

There is no in-app auto-update for this extension — that requires being listed in the
[Podman Desktop extension catalog](https://podman-desktop.io/docs/extensions/publish),
which is a separate follow-up, not part of this release. To update, re-run the
install command above against the new version tag (or `:latest`) once a new
release is published.

## What you should see

Open **MCP Servers** in Podman Desktop. The first screen is either the workloads panel (your MCP servers and their status) or, if no server is running yet, an empty state with a **Start server** button and, if `thv` is missing, a link to **Settings**, where the built-in downloader installs it.

The extension first looks for an already-running ToolHive server (for example from ToolHive.app) and adopts it. If none is found it spawns `thv serve` itself and stops it when the extension deactivates. A spawned server listens on `/tmp/toolhive-ext-<uid>.sock` (kept short for the macOS socket-path limit).

Running a server from the registry returns immediately: the dashboard shows "Creating …" while `thv` pulls the image (this can take minutes on first run), then the workload appears. A failed create shows a dismissible error on the dashboard.

## Configuration

| Key                    | Default | Description                                                                                                                              |
| ---------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `toolhive.connectOnly` | `false` | Only connect to an existing server; never spawn one. Changing it takes effect after reloading the extension / restarting Podman Desktop. |

## Troubleshooting

If `thv` cannot auto-detect your Podman socket, set `TOOLHIVE_PODMAN_SOCKET` to the socket path before launching Podman Desktop; it is passed through to `thv`.

## Tests

```sh
npm test            # backend, shared, frontend
npm run typecheck
```

Live integration check (spawns a real `thv serve`, verifies health, `server.json` and discovery):

```sh
THV_INTEGRATION=1 npm run test:backend
```

Quit ToolHive.app first (it holds the single-instance lock). Skipped unless the flag is set and a `thv` binary is found.

Remote-extension creation E2E (creates and deletes one custom-image server and one Registry server):

```sh
bash e2e/start-remote.sh
# In Podman Desktop: Extensions → Install custom... → install the published OCI image
PD_EXPECTED_TOOLHIVE_VERSION=0.1.1 npm run test:e2e:create   # match your installed version
```

This requires the remote OCI extension to be installed and Podman Desktop to be
running with CDP enabled. It refuses source/dev-mode installs and removes only
the unique workload names created by that test run. See `docs/DEVELOPMENT.md`
for the full remote-testing flow.

## Architecture

Three packages in one npm-workspaces monorepo: `packages/backend` (extension
backend and manifest), `packages/frontend` (Svelte 5 webview UI), and
`packages/shared` (the typed RPC contract both sides speak). The
architectural decisions and their rationale are recorded in
[`docs/adr/`](docs/adr/README.md).

## Attribution

Powered by [ToolHive](https://github.com/stacklok/toolhive).

This extension is an independent, community-run project. It is not endorsed
by the ToolHive project.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, commands, code style, and
pull-request expectations.

## Security

See [SECURITY.md](SECURITY.md) for supported versions and how to report a
vulnerability.
