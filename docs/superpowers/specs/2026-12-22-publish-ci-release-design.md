# Design: publish ToolHive extension to GitHub with CI and OCI releases

## Intent and why

The extension's polish work is complete on `toolhive-extension-polish` but lives
only in a local worktree. The user wants it on their GitHub account with CI in
place, and a way to install a published build instead of loading it from a dev
folder.

**Correction from the first draft**: "pull the latest" will not be a silent
background auto-update. Podman Desktop only auto-updates extensions that are
listed in an *extension catalog* it's configured to poll (the official one by
default). An image pushed to ghcr.io and installed directly via `podman
desktop extension install ghcr.io/...` is not tracked by that mechanism —
getting a new version means re-running the install command against the new
tag. Catalog submission is explicitly out of scope for this pass (see
Non-goals), so this is the expected update flow and will be documented as
such in the README.

## Goals

- Fix the existing lint baseline (26 pre-existing errors across backend,
  frontend, and shared — unrelated to the polish work) so CI starts green.
- Merge `toolhive-extension-polish` into `main` locally (including the
  uncommitted alphabetical row-order fix) and push `main` to a new **public**
  GitHub repo under the user's account.
- Add a GitHub Actions CI workflow (`pr-check`-style) that runs `lint:check`,
  `typecheck`, `svelte:check`, `test`, and `build` on every push and pull
  request against `main`, with least-privilege permissions and SHA-pinned
  actions.
- Add a release workflow that triggers on `v*.*.*` tag pushes: builds the
  existing `Containerfile` with **Buildah** for `linux/amd64` and
  `linux/arm64`, pushes a multi-arch manifest to **GitHub Container Registry
  (ghcr.io)** tagged both with the version and `latest`, generates a build
  provenance attestation, and creates a GitHub Release. It does not re-run
  the test suite — it trusts the commit it's tagging already passed CI on
  `main`.
- Add a minimal packaging smoke check to the release workflow: extract the
  built image's `/extension` and assert `package.json`'s version matches the
  git tag, so a version-sync mistake fails the release instead of shipping
  silently.
- One-time manual step (documented, not automated): after the first image
  push, set the ghcr.io package visibility to **public** in GitHub package
  settings — `GITHUB_TOKEN` pushes typically land as private even from a
  public repo's workflow, and this can't be done retroactively once set the
  other way.
- Update `README.md`'s install section to reference the published ghcr.io
  image, document the manual-update flow, and add a CI status badge.
- Cut an initial tagged release once CI is green on `main`.

## Non-goals

- Submitting to the official Podman Desktop extension catalog
  (`podman-desktop/podman-desktop-catalog`) — the only way to get discoverable,
  automatic in-app updates for all users. Every current entry in that catalog
  is published by `redhat` or `podman-desktop` themselves; this is a bigger,
  separate undertaking (fork, PR, review) left for later once the extension
  has matured.
- Self-hosting a custom extension catalog (`extensions.registryUrl` override)
  — only benefits the one machine that sets it, and replaces the official
  catalog view unless the official entries are manually merged in and kept in
  sync. Not worth the maintenance for a personal-use extension right now.
- Automated version bumping / semantic-release tooling. Version bumps stay a
  manual `package.json` edit + `git tag`.
- Dependabot/Renovate, issue templates, CONTRIBUTING.md, branch protection
  rules, cross-platform (Windows/macOS/Linux) CI test matrix, E2E
  install-and-launch tests — out of scope unless the user asks.

## Anti-goals

- No force-push, history rewrite, or branch deletion without the user's
  explicit confirmation.
- No new secrets: ghcr.io auth uses the workflow's built-in `GITHUB_TOKEN`.
- No interaction with the live-loaded Podman Desktop instance or its
  workloads as part of this work.

## Constraints

- Registry: **ghcr.io** (decided).
- Repo visibility: **public** (decided) — required for anonymous `podman
  pull`/`extension install` without a registry login. The ghcr.io *package*
  visibility is a separate setting from repo visibility and needs its own
  one-time manual change (see Goals).
- Branch flow: **merge locally into `main` first**, then push `main`
  (decided) — no GitHub PR for this integration.
- Release trigger: **git tag matching `v*.*.*`** (decided) — a deliberate
  simplification versus the official repos' manual `workflow_dispatch`
  version-input pattern; both are valid, tag-push is simpler to operate
  solo.
- Build tool: **Buildah** (decided) via `redhat-actions/buildah-build`,
  matching `extension-apple-container`/`extension-bootc` and avoiding a
  separate Docker-vs-Podman toolchain question, since the Containerfile has
  no Docker-specific syntax.
- Image architectures: **linux/amd64 + linux/arm64** manifest, matching
  official repos' practice — avoids platform-mismatch pulls on arm64 hosts
  (the user's Mac) even though the `FROM scratch` payload itself is
  architecture-neutral.
- CI reuses the existing npm scripts as-is; no new lint/test logic beyond
  fixing current lint failures.
- Actions pinned to commit SHA (not floating `@vN` tags), permissions scoped
  per job (`contents: read` for CI; `packages: write` + `attestations: write`
  + `id-token: write` only for release) — matching the official repos'
  supply-chain posture.
- The known `ServerManager` test failure is caused by this dev machine's live
  `/tmp/toolhive-ext-*.sock`; a clean CI runner has no such socket, so it is
  expected to pass in CI. Confirmed from the first CI run, not special-cased
  in the workflow ahead of time.

## Approach

1. **Fix the lint baseline**: resolve the 26 existing `eslint` errors
   (`no-explicit-any`, `no-null`, `void-use`, `no-clear-text-protocols`,
   `no-useless-assignment`, `no-extraneous-dependencies`, publicly-writable-
   directories flags) across backend/frontend/shared, verified with
   `lint:check` clean, as its own reviewable step before the merge.
2. **Local integration**: commit the pending frontend fix, merge the lint
   fixes and `toolhive-extension-polish` into `main`, and re-run the full
   verification suite (lint, test, typecheck, svelte-check, format, build) on
   `main`.
3. **Create and push the GitHub repo**: `gh repo create <name> --public
   --source=. --remote=origin`, push `main`.
4. **CI workflow** (`.github/workflows/ci.yml`): on push/PR to `main` and
   `workflow_dispatch` — checkout (SHA-pinned), `actions/setup-node`
   (SHA-pinned) using the `.nvmrc` version, `npm ci`, then `lint:check`,
   `typecheck`, `svelte:check`, `test`, `build` in order. `permissions:
   contents: read`.
5. **Release workflow** (`.github/workflows/release.yml`): on tag push
   matching `v*.*.*` — checkout, verify `package.json`'s version matches the
   tag (fail fast on mismatch), log in to ghcr.io with `GITHUB_TOKEN`, build
   the `Containerfile` with Buildah for `linux/amd64,linux/arm64`, push the
   manifest tagged `ghcr.io/<owner>/<repo>:<tag>` and
   `ghcr.io/<owner>/<repo>:latest`, generate a build provenance attestation,
   extract `/extension/package.json` from the built image as a smoke check
   that it matches the tag, and create a GitHub Release with notes.
   `permissions: contents: write, packages: write, attestations: write,
   id-token: write`.
6. **One-time manual step**: after the first successful release push, open
   the package settings on github.com and set visibility to public.
7. **README update**: swap the local dev install snippet for the ghcr.io
   image reference, add a short "Updating" section explaining the manual
   re-install flow (and why — no catalog), and add a CI badge.
8. **First release**: bump `package.json` version to `0.1.0`, tag `v0.1.0`,
   push the tag, watch both workflows succeed, confirm the published image
   is pullable anonymously, and do the one-time package-visibility step.

## Calls made (flag if you want any changed)

- **Repo name**: `toolhive-podman-desktop-extension` — matches the image name
  already baked into the `Containerfile`/`README`.
- **Keep `toolhive-extension-polish` on GitHub** after the merge (safer
  default; nothing is deleted).
- **Version bump to `0.1.0`** for the first tagged release, since `0.0.1` was
  the template-scaffold placeholder.
- **Buildah** for the release build, multi-arch (`amd64` + `arm64`).
- **Lint fixes bundled into this work** rather than deferred, since CI is
  pointless if it's red from the first commit.

## What's left to the builder

- Exact wording of the first GitHub Release notes (can be auto-generated from
  commits).
- Whether `workflow_dispatch` is also added to the release workflow for
  manual re-runs of a failed publish without re-tagging (cheap to add,
  default yes, guarded to only run for tags that already exist).
