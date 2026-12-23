# ADR 0005: OCI-only distribution via GHCR with provenance

## Status

Accepted — 2026-12-22

## Context

Users need a way to install the extension without a dev checkout. Podman
Desktop only auto-updates extensions listed in a *catalog* it polls; an
image installed directly from a registry is not tracked, so updates mean
re-running the install command against a new tag. Catalog submission was
out of scope for the first releases.

## Decision

- **Distribute as an OCI image only**, pushed publicly to
  `ghcr.io/lucifergene/toolhive-podman-desktop-extension`, tagged `vX.Y.Z`
  and `latest`. No `.ddx`/manual zip distribution.
- **Scratch final image:** a builder stage (pinned-digest UBI Node image)
  runs `npm ci && npm run build` and assembles `/extension`; the final stage
  copies only that payload into `scratch` — no shell, no package manager,
  no runtime.
- **Release workflow on `v*.*.*` tag push:** Buildah multi-arch
  (`linux/amd64` + `linux/arm64`), validates the tag against
  `packages/backend/package.json`'s version *before* building, pushes with
  the workflow's `GITHUB_TOKEN` (no long-lived credentials), generates a
  build-provenance attestation, smoke-checks the published payload's
  version, and creates the GitHub Release. It does not re-run tests — the
  tagged commit already passed CI.
- **CI gates `main`** with least-privilege permissions and SHA-pinned
  actions: lint, format, typecheck, svelte check, tests, build.
- Version bumps are manual; there is no semantic-release tooling.

## Consequences

- Tiny attack surface and a verifiable supply chain (digests +
  attestations), at the cost of maintaining the workflow.
- No in-app auto-update until the extension is listed in a catalog; the
  documented update flow is re-running `podman desktop extension install`
  against the new tag.
- A tag/version mismatch fails the release loudly instead of shipping a
  mislabeled image.
