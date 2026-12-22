# Publish ToolHive extension with CI and OCI releases — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Take the finished `toolhive-extension-polish` work from a local-only worktree to a public GitHub repo with green CI on every push, a tag-triggered multi-arch OCI release to GHCR, and a tagged `v0.1.0` release that anyone can `podman desktop extension install`.

**Architecture:** Two worktrees of the same repo are involved: the polish work lives in `/Users/akundu/.local/share/opencode/worktree/7f7ab5/toolhive-extension-polish` (branch `toolhive-extension-polish`), the primary checkout is `/Users/akundu/Desktop/AIOpenShift/toolhive-podman-desktop-extension` (branch `main`, currently a strict ancestor of the polish branch). Work happens in the polish worktree until the branch is ready, then a fast-forward merge in the main worktree brings it into `main`, which is pushed to a brand-new public GitHub repo. Two GitHub Actions workflows are added directly on `main` (no PR, per the chosen branch flow): `ci.yml` (push/PR gate) and `release.yml` (tag-triggered Buildah multi-arch build + GHCR push + attestation + GitHub Release).

**Tech Stack:** npm workspaces, ESLint flat config (`eslint.config.mjs`), Vitest, `gh` CLI, GitHub Actions, Buildah via `redhat-actions/buildah-build`/`redhat-actions/push-to-registry`, Podman, GHCR.

**Spec:** `docs/superpowers/specs/2026-12-22-publish-ci-release-design.md`

## Global Constraints

- Registry: **ghcr.io**, authenticated only with the workflow's built-in `GITHUB_TOKEN` — no new secrets.
- Repo visibility: **public**. GHCR *package* visibility is a separate setting that lands private on first push and needs one manual toggle to public — not automatable with the currently-scoped `gh` token (see Task 8).
- Branch flow: merge `toolhive-extension-polish` into `main` **locally via fast-forward**, then push. No PR for this integration, and no PR for the CI/release/README commits added afterward either (same solo workflow).
- Repo name: **`toolhive-podman-desktop-extension`** under the `Lucifergene` GitHub account (verified available) — matches the image name already baked into `Containerfile`/`README.md`.
- Release trigger: git tag matching **`v*.*.*`**.
- Build tool: **Buildah** (`redhat-actions/buildah-build` + `redhat-actions/push-to-registry`) for **`linux/amd64,linux/arm64`**, not `docker buildx`.
- CI runs exactly: `lint:check`, `typecheck`, `svelte:check`, `test`, `build` — no new lint/test logic beyond fixing the current 26 lint errors.
- Every third-party GitHub Action is pinned to a **commit SHA**, never a floating tag.
- Permissions scoped per job: `contents: read` for CI; `contents: write`, `packages: write`, `attestations: write`, `id-token: write` for release.
- No force-push, history rewrite, or branch/tag deletion without explicit user confirmation first.
- `toolhive-extension-polish` stays on GitHub after the merge — never deleted.
- First tagged release is **`v0.1.0`**; bump `version` in the root `package.json` and `packages/backend/package.json` only (frontend `1.4.0-next` and shared `0.0.1` are independent internal package versions, untouched).

## Review Focus

- A tag is pushed where `packages/backend/package.json`'s `version` doesn't match the tag (human forgot to bump) — the release workflow must fail before publishing a mislabeled image, not after. Covered by the pre-build version-match step in Task 6.
- The release workflow is re-run for a tag that already produced a GitHub Release (retry after a transient failure) — `gh release create` must not crash with "already exists". Covered by the idempotent release step in Task 6.
- The GHCR package lands private on the very first push, so `podman pull`/`extension install` fails with an opaque auth error for anyone who tries before the manual visibility toggle — covered by the explicit manual step and README wording in Tasks 7 and 8.
- Lint fixes that disable a rule (`sonarjs/void-use`, `@typescript-eslint/no-explicit-any` for spec files) must be scoped only as broadly as the actual evidence supports and re-verified with a clean `lint:check`, not just silenced — covered by running `lint:check` after each sub-fix in Task 2, not only once at the end.
- CI's first real run happens on a clean GitHub-hosted runner, different from this dev machine where a known live `/tmp/toolhive-ext-*.sock` previously caused a `ServerManager` test to behave differently; confirmed here that the full suite is currently green locally (121 passed, 1 skipped), but Task 3's full-suite run on `main` and Task 5's first CI run are what actually confirm it on a clean environment.

---

## Task 1: Commit the pending alphabetical row-order fix

**Files:**
- Modify (already modified, uncommitted): `packages/frontend/src/routes/Workloads.svelte`
- Modify (already modified, uncommitted): `packages/frontend/src/routes/Workloads.spec.ts`

**Interfaces:** None — this is a self-contained UI fix with its own test, already written.

Work in: `/Users/akundu/.local/share/opencode/worktree/7f7ab5/toolhive-extension-polish` (branch `toolhive-extension-polish`).

- [ ] **Step 1: Confirm the existing uncommitted diff is exactly this fix**

Run: `git diff -- packages/frontend/src/routes/Workloads.svelte packages/frontend/src/routes/Workloads.spec.ts`
Expected: `Workloads.svelte` adds `.sort((a, b) => a.name.localeCompare(b.name))` to the `refresh()` filter chain; `Workloads.spec.ts` adds the `'keeps workload rows alphabetically ordered across refreshes'` test. No other files differ.

- [ ] **Step 2: Run the frontend test suite**

Run: `npm run test:frontend`
Expected: all suites pass, including the new sort-order test.

- [ ] **Step 3: Commit only these two files**

```bash
git add packages/frontend/src/routes/Workloads.svelte packages/frontend/src/routes/Workloads.spec.ts
git commit -m "fix: keep workload rows alphabetically ordered across refreshes"
```

- [ ] **Step 4: Commit the design doc and this plan**

Matching the repo's existing convention of tracking `docs/superpowers/` spec and plan files in history:

```bash
git add docs/superpowers/specs/2026-12-22-publish-ci-release-design.md \
  docs/superpowers/plans/2026-12-22-publish-ci-release.md
git commit -m "docs: add publish/CI/release design and plan"
```

---

## Task 2: Fix the 26-error lint baseline

**Files:**
- Modify: `eslint.config.mjs`
- Modify: `packages/shared/package.json`
- Modify: `package-lock.json` (via `npm install`)
- Modify: `packages/backend/src/api-impl.spec.ts`
- Modify: `packages/backend/src/extension.ts`
- Modify: `packages/backend/src/server-manager.ts`
- Modify: `packages/backend/src/thv-installer.spec.ts`
- Modify: `packages/frontend/src/lib/LogViewer.svelte` (no direct edit needed — fixed by the config change in Step 1)
- Modify: `packages/frontend/src/routes/WorkloadDetail.spec.ts`
- Modify: `packages/frontend/src/routes/WorkloadDetail.svelte`
- Modify: `packages/shared/src/messages/MessageProxy.spec.ts`
- Modify: `packages/shared/src/types.spec.ts`
- Modify: `packages/shared/src/types.ts`

**Interfaces:** None — these are rule-config and comment-level fixes; no function signatures change except `WorkloadDetail.svelte`'s local `ok` variable, which stays `boolean`-typed and locally scoped.

Work in the same polish worktree, continuing on `toolhive-extension-polish`. Current baseline: `npm run lint:check` reports exactly 26 errors across these categories: 7× `@typescript-eslint/no-explicit-any`, 5× `no-null/no-null`, 3× `sonarjs/void-use`, 2× `import/no-extraneous-dependencies`, 1× `sonarjs/no-os-command-from-path`, 2× `sonarjs/no-clear-text-protocols`, 5× `sonarjs/publicly-writable-directories`, 1× `no-useless-assignment`.

- [ ] **Step 1: Disable `sonarjs/void-use` (conflicts with the project's `void`-for-ignored-promise pattern)**

In `eslint.config.mjs`, in the shared rules block (the one with `eqeqeq`, `'sonarjs/cognitive-complexity': 'off'`, etc.), add `'sonarjs/void-use': 'off'` next to the other disabled `sonarjs/*` rules:

```js
      'sonarjs/cognitive-complexity': 'off',
      'sonarjs/no-duplicate-string': 'off',
      'sonarjs/no-empty-collection': 'off',
      'sonarjs/no-small-switch': 'off',
      'sonarjs/deprecation': 'off',
      // Conflicts with @typescript-eslint/no-floating-promises' own recommended
      // fix: prefixing an intentionally-unawaited promise with `void`.
      'sonarjs/void-use': 'off',
```

Run: `npm run lint:check`
Expected: the 3 `sonarjs/void-use` errors (`extension.ts:97`, `extension.ts:105`, `LogViewer.svelte:7`) are gone; 23 errors remain.

- [ ] **Step 2: Disable `@typescript-eslint/no-explicit-any` for spec files**

In `eslint.config.mjs`, add a new config object immediately after the shared rules block and before the `files: ['packages/frontend/**']` block:

```js
  {
    files: ['**/*.spec.ts'],
    rules: {
      // Test doubles/mocks legitimately need loose typing; the frontend
      // block below already disables this rule for all frontend code.
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
```

Run: `npm run lint:check`
Expected: the 7 `no-explicit-any` errors (`api-impl.spec.ts` ×6, `thv-installer.spec.ts:57`) are gone; 16 errors remain.

- [ ] **Step 3: Add `vitest` as a `packages/shared` devDependency**

In `packages/shared/package.json`, add a `devDependencies` block matching the root's pinned version:

```json
  "devDependencies": {
    "vitest": "^5.1.2"
  },
```

Run: `npm install` (updates `package-lock.json`), then `npm run lint:check`
Expected: the 2 `import/no-extraneous-dependencies` errors (`MessageProxy.spec.ts:1`, `types.spec.ts:1`) are gone; 14 errors remain.

- [ ] **Step 4: Fix the real `no-useless-assignment` bug in `WorkloadDetail.svelte`**

Change the initializer-then-always-overwritten pattern around line 101:

```diff
-  let ok = false;
+  let ok: boolean;
   try {
     ok = document.execCommand('copy');
   } catch {
     ok = false;
   }
```

Run: `npm run lint:check`
Expected: the 1 `no-useless-assignment` error is gone; 13 errors remain. (TypeScript's definite-assignment analysis accepts this because both the `try` and `catch` branches assign `ok` before the subsequent `if (ok)` read — confirm with `npm run typecheck:frontend` after this step.)

- [ ] **Step 5: Suppress the 5 unavoidable `no-null/no-null` findings with justified inline comments**

In `packages/backend/src/api-impl.spec.ts`, using `replaceAll`, add the same disable comment above both identical `const { api } = setup(null);` call sites (line 190 and line 532 — both use the literal `null` as the test helper's sentinel for "no client available", distinct from the helper's own `{}` default):

```diff
+    // eslint-disable-next-line no-null/no-null -- setup()'s null sentinel means "no client/manager available", distinct from its {} default.
     const { api } = setup(null);
```

In `packages/backend/src/server-manager.ts`, above line 282:

```diff
     const gone = child
       ? new Promise<void>(resolve =>
+          // eslint-disable-next-line no-null/no-null -- Node's ChildProcess#exitCode is typed number | null; this is Node's own API contract.
           child.exitCode !== null || child.signalCode ? resolve() : child.once('exit', () => resolve()),
         )
```

In `packages/shared/src/types.ts`, above line 141:

```diff
 export function isWorkload(v: unknown): v is Workload {
+  // eslint-disable-next-line no-null/no-null -- typeof null === 'object' is a JS quirk; this is the only way to exclude it here.
   if (typeof v !== 'object' || v === null) return false;
```

In `packages/shared/src/types.spec.ts`, above line 24:

```diff
   test('rejects {} and non-objects', () => {
     expect(isWorkload({})).toBe(false);
+    // eslint-disable-next-line no-null/no-null -- exercising isWorkload's own null branch requires passing a literal null.
     expect(isWorkload(null)).toBe(false);
```

Run: `npm run lint:check`
Expected: all 5 `no-null/no-null` errors are gone; 8 errors remain.

- [ ] **Step 6: Suppress the `sonarjs/no-os-command-from-path` finding in the test helper**

In `packages/backend/src/thv-installer.spec.ts`, above line 14:

```diff
   const out = join(mkdtempSync(join(tmpdir(), 'thv-tar-')), 'a.tar.gz');
+  // eslint-disable-next-line sonarjs/no-os-command-from-path -- test helper invokes the fixed system `tar` binary, not attacker-controlled PATH input.
   execFileSync('tar', ['-czf', out, '-C', dir, 'thv']);
```

Run: `npm run lint:check`
Expected: 7 errors remain.

- [ ] **Step 7: Suppress the 2 `sonarjs/no-clear-text-protocols` findings (test fixture URLs, no real network calls)**

In `packages/frontend/src/routes/WorkloadDetail.spec.ts`, above line 24:

```diff
   api.getWorkloads.mockResolvedValue([
+    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- mocked test fixture URL, never dispatched over the network.
     { name: 'slack', package: 'img/slack', status: 'running', url: 'http://x/slack' },
   ]);
```

And above line 67:

```diff
+  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- asserting against the mocked fixture URL above, not a real request.
   expect(writeText).toHaveBeenCalledWith('http://x/slack');
```

Run: `npm run lint:check`
Expected: 5 errors remain.

- [ ] **Step 8: Suppress the 5 `sonarjs/publicly-writable-directories` findings (literal `/tmp/...` strings used only as test fixtures, never written to)**

In `packages/shared/src/messages/MessageProxy.spec.ts`, above line 101 and above line 107 (two separate lines inside the same test):

```diff
   rpcExtension.register('conn', () =>
+    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value for round-tripping an error message, never written to disk.
     Promise.reject(new ToolHiveConnectionError('/tmp/s.sock', 'GET', '/x', 'ECONNREFUSED').toJSON()),
   );
```

```diff
   await expect(rpcBrowser.invoke('conn')).rejects.toMatchObject({
     name: 'ToolHiveConnectionError',
     message: expect.stringContaining('ECONNREFUSED'),
+    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value asserted on, never written to disk.
     socketPath: '/tmp/s.sock',
   });
```

In `packages/shared/src/types.spec.ts`, add the same disable comment individually above each of lines 92, 94, and 96 (three separate insertions — line 95, `e.message`, is not flagged by ESLint and stays untouched):

```diff
   test('ToolHiveConnectionError', () => {
+    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value, never written to disk.
     const e = new ToolHiveConnectionError('/tmp/s.sock', 'GET', '/workloads', 'ECONNREFUSED');
     expect(e.name).toBe('ToolHiveConnectionError');
+    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value, never written to disk.
     expect(e.socketPath).toBe('/tmp/s.sock');
     expect(e.message).toBe('GET /workloads on unix:/tmp/s.sock failed: ECONNREFUSED');
+    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value, never written to disk.
     expect(e.toJSON()).toMatchObject({ name: 'ToolHiveConnectionError', socketPath: '/tmp/s.sock' });
```

Run: `npm run lint:check`
Expected: `0 problems`.

- [ ] **Step 9: Run the full verification suite on the polish branch**

Run: `npm run format:check && npm run typecheck && npm run svelte:check && npm test && npm run build`
Expected: all green (format: "All matched files use Prettier code style!"; typecheck: no output/no errors; svelte:check: "0 errors and 0 warnings"; test: all suites passed, 1 skipped `THV_INTEGRATION` test; build: both `vite build` runs exit 0).

- [ ] **Step 10: Commit the lint fixes**

```bash
git add eslint.config.mjs packages/shared/package.json package-lock.json \
  packages/backend/src/api-impl.spec.ts packages/backend/src/extension.ts \
  packages/backend/src/server-manager.ts packages/backend/src/thv-installer.spec.ts \
  packages/frontend/src/routes/WorkloadDetail.spec.ts packages/frontend/src/routes/WorkloadDetail.svelte \
  packages/shared/src/messages/MessageProxy.spec.ts packages/shared/src/types.spec.ts packages/shared/src/types.ts
git commit -m "fix: resolve lint baseline (26 pre-existing errors)"
```

---

## Task 3: Fast-forward `main` and verify

**Files:** None created or modified directly — this is a merge.

**Interfaces:**
- Consumes: the three commits from Tasks 1 and 2 (row fix, design/plan docs, lint fixes), now at the tip of `toolhive-extension-polish`.
- Produces: `main` now contains the full 16-commit polish history (13 prior + three task commits), ready to push.

Work in: `/Users/akundu/Desktop/AIOpenShift/toolhive-podman-desktop-extension` (branch `main`).

- [ ] **Step 1: Confirm `main` is still a strict ancestor of the polish branch**

Run: `git log --oneline main..toolhive-extension-polish | wc -l` and `git log --oneline toolhive-extension-polish..main`
Expected: the first prints 16 (13 original + three task commits); the second prints nothing (no commits exist on `main` that aren't on the polish branch, so the merge below can be a clean fast-forward).

- [ ] **Step 2: Fast-forward merge**

```bash
git merge --ff-only toolhive-extension-polish
```

Expected: fast-forward, no merge commit created, `main` now points at the same commit as `toolhive-extension-polish`.

- [ ] **Step 3: Full verification suite on `main`**

Run: `npm ci && npm run lint:check && npm run format:check && npm run typecheck && npm run svelte:check && npm test && npm run build`
Expected: all green, same results as Task 2 Step 9 (this confirms the merge didn't silently drop anything and that a clean `npm ci` — not `npm install` — still resolves correctly).

---

## Task 4: Create and push the public GitHub repo

**Files:** None.

**Interfaces:**
- Consumes: `main` and `toolhive-extension-polish`, both verified green.
- Produces: `https://github.com/Lucifergene/toolhive-podman-desktop-extension`, remote `origin`, both branches pushed.

Work in: `/Users/akundu/Desktop/AIOpenShift/toolhive-podman-desktop-extension`.

- [ ] **Step 1: Create the repo**

```bash
gh repo create Lucifergene/toolhive-podman-desktop-extension \
  --public \
  --source=. \
  --remote=origin \
  --description "Manage ToolHive MCP servers from Podman Desktop"
```

Expected: repo created, `origin` remote added pointing at it (confirm with `git remote -v`).

- [ ] **Step 2: Push both branches**

```bash
git push -u origin main
git push origin toolhive-extension-polish
```

Expected: both pushes succeed; `main` becomes the repo's default branch (first branch pushed).

- [ ] **Step 3: Verify**

Run: `gh repo view Lucifergene/toolhive-podman-desktop-extension` and `git ls-remote origin`
Expected: repo visibility `public`; `ls-remote` lists both `refs/heads/main` and `refs/heads/toolhive-extension-polish` at the expected commit SHAs.

---

## Task 5: Add the CI workflow

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: the npm scripts already defined in the root `package.json` (`lint:check`, `typecheck`, `svelte:check`, `test`, `build`) and `.nvmrc` (pins Node `24`).
- Produces: a required-checks-ready workflow named `CI` with a single job `verify` that later tasks (and any future PRs) can rely on as the merge gate.

Work in: `/Users/akundu/Desktop/AIOpenShift/toolhive-podman-desktop-extension`, branch `main`.

- [ ] **Step 1: Create `.github/workflows/ci.yml` with exactly this content**

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read

jobs:
  verify:
    name: Lint, typecheck, test, build
    runs-on: ubuntu-24.04
    steps:
      - name: Checkout
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - name: Setup Node
        uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version-file: .nvmrc
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Lint
        run: npm run lint:check

      - name: Typecheck
        run: npm run typecheck

      - name: Svelte check
        run: npm run svelte:check

      - name: Test
        run: npm test

      - name: Build
        run: npm run build
```

- [ ] **Step 2: Commit and push**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: add lint/typecheck/test/build workflow"
git push origin main
```

- [ ] **Step 3: Watch the run**

Run: `gh run watch $(gh run list --workflow=ci.yml --limit=1 --json databaseId --jq '.[0].databaseId')`
Expected: the `verify` job completes with conclusion `success`.

---

## Task 6: Add the release workflow

**Files:**
- Create: `.github/workflows/release.yml`

**Interfaces:**
- Consumes: `Containerfile` (unmodified — already assembles `/extension` with `packages/backend/package.json`, `dist`, `media`, `icon.png`, `LICENSE`, `README.md`), `packages/backend/package.json`'s `version` field as the source of truth for the published version.
- Produces: `ghcr.io/lucifergene/toolhive-podman-desktop-extension:<tag>` and `:latest` (multi-arch manifest), a build provenance attestation, and a GitHub Release.

Work in: `/Users/akundu/Desktop/AIOpenShift/toolhive-podman-desktop-extension`, branch `main`.

- [ ] **Step 1: Create `.github/workflows/release.yml` with exactly this content**

```yaml
name: Release

on:
  push:
    tags:
      - 'v*.*.*'
  workflow_dispatch:
    inputs:
      tag:
        description: 'Existing tag to (re)publish, e.g. v0.1.0'
        required: true

env:
  REGISTRY: ghcr.io
  IMAGE_OWNER: lucifergene
  IMAGE_NAME: toolhive-podman-desktop-extension

permissions:
  contents: write
  packages: write
  attestations: write
  id-token: write

jobs:
  release:
    name: Build, push, attest, release
    runs-on: ubuntu-24.04
    steps:
      - name: Resolve and validate tag
        id: tag
        env:
          REQUESTED_TAG: ${{ github.event.inputs.tag || github.ref_name }}
        run: |
          TAG="$REQUESTED_TAG"
          if [[ ! "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
            echo "::error::'$TAG' is not a valid vX.Y.Z tag"
            exit 1
          fi
          echo "tag=$TAG" >> "$GITHUB_OUTPUT"

      - name: Checkout
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ steps.tag.outputs.tag }}

      - name: Verify tag matches packages/backend/package.json version
        run: |
          EXPECTED="${{ steps.tag.outputs.tag }}"
          EXPECTED="${EXPECTED#v}"
          ACTUAL="$(node -p "require('./packages/backend/package.json').version")"
          if [ "$ACTUAL" != "$EXPECTED" ]; then
            echo "::error::Tag ${{ steps.tag.outputs.tag }} does not match packages/backend/package.json version $ACTUAL"
            exit 1
          fi

      - name: Set up QEMU
        uses: docker/setup-qemu-action@99012661954931238ded8c8b007157a8430204e1 # v4.4.0
        with:
          platforms: arm64

      - name: Build multi-arch image
        id: build
        uses: redhat-actions/buildah-build@fe349219661724c38ee6c7c550cf888f5516b32e # v3
        with:
          image: ${{ env.IMAGE_NAME }}
          tags: ${{ steps.tag.outputs.tag }} latest
          platforms: linux/amd64,linux/arm64
          containerfiles: |
            ./Containerfile

      - name: Push to GHCR
        id: push
        uses: redhat-actions/push-to-registry@8574edeb4472e7345a0730cd12948183718000d3 # v3
        with:
          image: ${{ steps.build.outputs.image }}
          tags: ${{ steps.build.outputs.tags }}
          registry: ${{ env.REGISTRY }}/${{ env.IMAGE_OWNER }}
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Login to GHCR for attestation publication
        uses: docker/login-action@8aa5831fb8d48d8f76594c7ddde61ae58019f550 # v4.8.0
        with:
          registry: ${{ env.REGISTRY }}
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Generate build provenance attestation
        uses: actions/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8 # v4.2.2
        with:
          subject-name: ${{ env.REGISTRY }}/${{ env.IMAGE_OWNER }}/${{ env.IMAGE_NAME }}
          subject-digest: ${{ steps.push.outputs.digest }}
          push-to-registry: true
          create-storage-record: false

      - name: Smoke check published image version
        run: |
          IMAGE="${{ steps.push.outputs.registry-path }}"
          podman pull "$IMAGE"
          # This scratch image has no default command; the container is never started.
          CID="$(podman create "$IMAGE" /bin/true)"
          podman cp "$CID:/extension/package.json" ./published-package.json
          podman rm "$CID" >/dev/null
          PUBLISHED="$(node -p "require('./published-package.json').version")"
          EXPECTED="${{ steps.tag.outputs.tag }}"
          EXPECTED="${EXPECTED#v}"
          if [ "$PUBLISHED" != "$EXPECTED" ]; then
            echo "::error::Published image version $PUBLISHED does not match tag ${{ steps.tag.outputs.tag }}"
            exit 1
          fi

      - name: Create GitHub Release if missing
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          TAG="${{ steps.tag.outputs.tag }}"
          if ! gh release view "$TAG" >/dev/null 2>&1; then
            gh release create "$TAG" --title "$TAG" --generate-notes
          fi
```

- [ ] **Step 2: Commit and push**

```bash
git add .github/workflows/release.yml docs/superpowers/plans/2026-12-22-publish-ci-release.md
git commit -m "ci: add tag-triggered multi-arch GHCR release workflow"
git push origin main
```

Expected: `ci.yml` runs again on this push and passes (`release.yml` does not run — it only triggers on tag push or manual dispatch).

---

## Task 7: Update README

**Files:**
- Modify: `README.md`

**Interfaces:** None.

Work in: `/Users/akundu/Desktop/AIOpenShift/toolhive-podman-desktop-extension`, branch `main`.

- [ ] **Step 1: Add a CI badge under the title**

```diff
 # ToolHive Podman Desktop Extension

+[![CI](https://github.com/Lucifergene/toolhive-podman-desktop-extension/actions/workflows/ci.yml/badge.svg)](https://github.com/Lucifergene/toolhive-podman-desktop-extension/actions/workflows/ci.yml)
+
 Manage [ToolHive](https://github.com/stacklok/toolhive) MCP servers from Podman Desktop: browse the registry, run servers, and start, stop, restart, delete and inspect logs of workloads.
```

- [ ] **Step 2: Replace the Install section with the published-image instructions, keeping a build-from-source subsection**

```diff
 ## Install

+Install the latest published release from GitHub Container Registry:
+
+```sh
+podman desktop extension install ghcr.io/lucifergene/toolhive-podman-desktop-extension:latest
+```
+
+Or pin to a specific version, e.g. `ghcr.io/lucifergene/toolhive-podman-desktop-extension:v0.1.0`.
+
+### Building from source
+
 ```sh
 podman build -t localhost/toolhive-podman-desktop-extension:dev .
 podman desktop extension install localhost/toolhive-podman-desktop-extension:dev
 ```

+## Updating
+
+There is no in-app auto-update for this extension — that requires being listed in the
+[Podman Desktop extension catalog](https://podman-desktop.io/docs/extensions/publish),
+which is a separate follow-up, not part of this release. To update, re-run the
+install command above against the new version tag (or `:latest`) once a new
+release is published.
+
 ## What you should see
```

- [ ] **Step 3: Commit and push**

```bash
git add README.md
git commit -m "docs: point install instructions at the published ghcr.io image"
git push origin main
```

---

## Task 8: Cut the `v0.1.0` release

**Files:**
- Modify: `package.json` (root)
- Modify: `packages/backend/package.json`
- Modify: `package-lock.json` (via `npm install`)

**Interfaces:**
- Consumes: Task 6's `release.yml` (triggered by the tag pushed in Step 5 below).
- Produces: the first public, pullable `v0.1.0` image and GitHub Release.

Work in: `/Users/akundu/Desktop/AIOpenShift/toolhive-podman-desktop-extension`, branch `main`.

- [x] **Step 1: Bump versions**

In `package.json`, change `"version": "0.0.1"` to `"version": "0.1.0"`.
In `packages/backend/package.json`, change `"version": "0.0.1"` to `"version": "0.1.0"`.

- [x] **Step 2: Sync the lockfile and re-verify**

Run: `npm install && npm run lint:check && npm run typecheck && npm run svelte:check && npm test && npm run build`
Expected: all green; `git diff package-lock.json` shows only version-field changes for the `toolhive` root package entries.

- [x] **Step 3: Commit and push**

```bash
git add package.json packages/backend/package.json package-lock.json
git commit -m "chore: bump version to 0.1.0"
git push origin main
```

Run: `gh run watch $(gh run list --workflow=ci.yml --limit=1 --json databaseId --jq '.[0].databaseId')`
Expected: `success`.

- [x] **Step 4: Tag and push the tag**

```bash
git tag -a v0.1.0 -m "ToolHive extension v0.1.0"
git push origin v0.1.0
```

- [x] **Step 5: Watch the release workflow**

Run: `gh run watch $(gh run list --workflow=release.yml --limit=1 --json databaseId --jq '.[0].databaseId')`
Expected: `success`, including the version-match checks and the GitHub Release creation.

If it fails: diagnose and fix forward on `main` first. Only delete the tag/release to retry (`git tag -d v0.1.0 && git push origin :refs/tags/v0.1.0` and `gh release delete v0.1.0`) after explicit user confirmation — this is a destructive action against published history, not a plain code change.

- [x] **Step 6: Verify GHCR package visibility is public**

The package was already public; no visibility change was needed. Anonymous registry inspection in Step 7 confirms this. If a future release is private, use the package settings page:

`https://github.com/users/Lucifergene/packages/container/package/toolhive-podman-desktop-extension` → package settings → **Danger Zone** → **Change visibility** → **Public**.

- [x] **Step 7: Verify anonymous pull**

Verified without changing local Podman credentials: `skopeo inspect --raw --authfile <empty-auth-file> docker://ghcr.io/lucifergene/toolhive-podman-desktop-extension:v0.1.0` succeeded anonymously and the OCI index contains both `linux/amd64` and `linux/arm64`. The release workflow also pulled the image and confirmed the packaged version.

- [ ] **Step 8: Optional live Podman Desktop install check (not run)**

Not run: installing into the live Podman Desktop instance is explicitly excluded by the design's non-goal of changing the live-loaded extension. The CI release smoke check, anonymous OCI-index inspection, and provenance verification are complete. A live desktop install remains a separate manual check in a disposable/test environment.

Release verification evidence: CI run `51004153240` passed on `main`; release run `51004163934` passed all steps; `gh attestation verify` succeeded for the release workflow; anonymous GHCR access returned both target architectures; GitHub Release `v0.1.0` exists at https://github.com/Lucifergene/toolhive-podman-desktop-extension/releases/tag/v0.1.0.

---

## Self-Review Notes

- **Spec coverage**: every Goal in the design doc maps to a task — lint baseline (Task 2), merge + push (Tasks 3-4), CI workflow (Task 5), release workflow + smoke check (Task 6), README + manual visibility step (Tasks 7-8), initial tagged release (Task 8). Both Non-goals (catalog submission, self-hosted catalog, automated version bumping, Dependabot/branch protection/etc.) are correctly left undone.
- **Type consistency**: `IMAGE_NAME`/`IMAGE_OWNER`/`REGISTRY` env vars in `release.yml` are used consistently across build, push, and attest; `REQUESTED_TAG` enters through the environment (not shell interpolation) and `steps.tag.outputs.tag` is the validated source of truth after Step 1. The registry push action's Podman auth is supplemented with Docker's registry login for the attestation action; storage-record creation is disabled because this repo is user-owned, not organization-owned.
- **Proportion**: the plan is longer than the spec because it pins exact action SHAs and spells out all 26 individual lint fixes by file/line — both are information the implementer cannot derive from the spec alone and would otherwise have to re-research (SHA resolution) or re-diagnose (26 separate ESLint findings) themselves.
