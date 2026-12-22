# Smoke Ownership and Startup Version Refresh Implementation Plan

> **For agentic workers:** Execute inline in this session. Each task uses test-first verification.

**Goal:** Prevent optional smoke cleanup from deleting workloads it did not create, and retain custom-workload capabilities when a healthy server's version response arrives after the startup deadline.

**Architecture:** Give the optional smoke create flow a generated name, exact collision check, and tested ownership gate before cleanup. When startup health succeeds but the bounded version lookup cannot finish, make one independently bounded metadata refresh and update the cached server state only if it still belongs to the same client.

**Tech Stack:** Node.js ESM, TypeScript, Vitest, Podman Desktop extension API, GHCR release workflow.

**Spec:** `docs/superpowers/specs/2026-12-22-remote-extension-e2e-design.md`; release contract in `docs/superpowers/specs/2026-12-22-publish-ci-release-design.md`.

## Global Constraints

- E2E creation uses the remote OCI-installed extension, not `--extension-folder`.
- Exercise custom-image and Registry flows independently; preserve all workloads that were not created by the run.
- Do not replace or retag `v0.1.0`; publish a new semver version matched by root/backend package manifests.
- Integrate directly into `main` and push; do not create or depend on a pull request.
- Run project verification and the live two-case E2E on the newly published OCI image before reporting it ready for the user's retest.

## Review Focus

- A pre-existing exact-name collision must prevent submit and cleanup; covered by the smoke ownership test.
- A failed or ambiguous create must never authorize deletion; covered by the smoke ownership test.
- A delayed metadata result from a replaced client must not alter the current server's version; covered by the manager test.
- A stalled version endpoint must not block health-success adoption beyond the startup budget; retain the bounded-version regression.
- Release tag and packaged extension versions must match; enforced by the existing release workflow and verified against GHCR.

---

### Task 1: Make optional smoke creation ownership-safe

**Files:** `e2e/smoke-utils.mjs`, `e2e/smoke.spec.mjs`, `e2e/smoke.mjs`.

- [x] Add tests for collision refusal, submit failure, unobserved create, and exact-name cleanup only after the submitted workload is observed.
- [x] Run `node --test e2e/smoke.spec.mjs`; confirm the new ownership tests fail against current behavior.
- [x] Implement generated run-unique names, exact-name collision checking, submit-result checking, and cleanup gated on observed ownership.
- [x] Run `node --test e2e/smoke.spec.mjs` and confirm all tests pass.

### Task 2: Refresh version metadata after late healthy startup

**Files:** `packages/backend/src/server-manager.ts`, `packages/backend/src/server-manager.spec.ts`.

- [x] Add a regression test where health succeeds at the startup deadline and the separately bounded version refresh later populates cached version metadata.
- [x] Run the focused server-manager test and confirm the new test fails against current behavior.
- [x] Implement a bounded background metadata refresh with a current-client guard; preserve startup-budget and shutdown ownership behavior.
- [x] Run focused server-manager tests and confirm both delayed-version and stalled-version cases pass.

### Task 3: Verify, integrate, and publish

**Files:** root/backend package manifests and lockfile only for the new release version; no PR workflow.

- [x] Run E2E helper tests, lint, format, Svelte check, typecheck, full tests, and build.
- [x] Fast-forward the tested commits onto local `main`; the exact `main` commit passed CI.
- [x] Push `main` directly and wait for the exact-HEAD CI run to pass (`713b345`; CI run `51136941702`).
- [x] Bump root/backend package versions together, sync lockfile, commit and push to `main`; publish the matching `v0.1.1` tag.
- [x] Verify release workflow success (run `51128764369`), anonymous GHCR pull, packaged version `0.1.1`, and OCI index digest `sha256:82e53537e55a21ee6791810dc7a980b8d77e6dbebdb7d12fe03d87cecaa94efc`.
- [x] Install the new OCI image in Podman Desktop and run both custom-image and Registry scenarios; both reached Running and were cleaned, with the eight-workload baseline unchanged.
- [x] Run the optional smoke create on the OCI-installed extension; it reached Running, was deleted, and preserved the same baseline. Fix the smoke submit race in `713b345` and rerun successfully.

**Final evidence:** The live source-free verification log and screenshots are in the ignored `.webwright/runs/run_1/` workspace. GHCR also serves linux/amd64 (`sha256:d001737df23ae79f8959b04e6dad9229bb7af5478342312e736d409b3815db8f`) and linux/arm64 (`sha256:3e30b837aebfb7715acf7e4d476d9ed830fada4a33cd233b039c96a90cfea768`).
