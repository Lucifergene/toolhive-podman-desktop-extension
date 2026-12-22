# Local development

## Load the extension from source

Podman Desktop can load an extension straight from a build directory. **Do not
build an OCI image for day-to-day development** — the "Install custom..."
dialog treats the reference as a registry pull, so `localhost/<image>:dev`
fails with `Unable to find auth info for https://localhost/v2/`.

One-time setup — enable development mode:

- **Settings > Preferences > Extensions** → toggle **Development mode** on.
- Equivalent to `"extensions.developmentMode": true` in
  `~/.local/share/containers/podman-desktop/configuration/settings.json`
  (macOS/Linux). Edit it only while Podman Desktop is closed.

Then either:

**A. UI** — **Extensions > Local extensions > Add a local folder extension...**
and pick `packages/backend` (the directory holding `package.json` with
`"main": "./dist/extension.js"`, plus `dist/` and `media/`).

**B. CLI flag** — what `e2e/start-dev.sh` uses, and the only option that is
scriptable:

```sh
npm run build
open -a "Podman Desktop" --args \
  --extension-folder /abs/path/to/packages/backend
```

`--extension-folder` may be repeated, and is read from `process.argv` on
startup, so it must be set at launch.

## End-to-end testing

Podman Desktop is Electron, so it accepts `--remote-debugging-port` and can be
driven over the Chrome DevTools Protocol.

```sh
npm run build
bash e2e/start-dev.sh          # relaunch with --extension-folder + CDP on 9222
node e2e/smoke.mjs             # read-only checks
node e2e/smoke.mjs --create    # also run, verify and delete a throwaway server
```

The smoke check allows up to 45 seconds for the backend startup retry to settle.
Its optional `--create` path generates a unique name, checks for an exact-name
collision before submitting, and deletes only after the submitted workload is
observed under that name.

For tests against the published extension instead of a source-loaded build, use
`bash e2e/start-remote.sh`. It restarts Podman Desktop with CDP enabled and no
`--extension-folder`; then install the OCI extension from **Extensions → Install
custom...** (for example,
`ghcr.io/lucifergene/toolhive-podman-desktop-extension:v0.1.1`). Run
`npm run test:e2e:create` to create, verify, and remove one custom-image server
and one server launched directly from the ToolHive Registry. The runner refuses
development-mode/source extensions and deletes only its own unique test names.

`e2e/smoke.mjs` asserts the panel renders, the backend is reachable through the
REST/RPC path, stopped workloads expose a **Start** action, the registry loads,
and the Run form receives a decoded image reference. Reachability does not prove
that this extension spawned `thv serve`; the backend can adopt an already-running
server.

### Why not Playwright directly

Extension webviews render in an Electron `<webview>`, which is its own CDP
target of type `webview`. Playwright's `connectOverCDP` only exposes `page`
targets, so the extension UI is invisible to it — `e2e/cdp.mjs` talks to the
webview target directly. The host window (left nav, Extensions page) _is_ a
`page` target and can be driven with Playwright if you prefer.

Two gotchas worth knowing:

- The webview target does not exist until the panel has been opened once.
  `openPanel()` clicks the nav entry in the host window first.
- Reloading the webview in place (`location.reload()`) breaks the Podman
  Desktop API bridge and leaves a blank panel. To pick up a rebuild, relaunch
  via `e2e/start-dev.sh`.

### Selecting elements

Query `button[aria-label="..."]`, not the bare attribute selector. The delete
confirmation is a two-step flow — the first **Delete** arms it, then a separate
**Confirm delete `<name>`** button commits — and a wrapper element may share an
accessible name with the control inside it, in which case document order
resolves the wrapper and the click does nothing.
