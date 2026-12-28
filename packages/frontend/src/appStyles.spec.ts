import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

const fromWorkspace = resolve(process.cwd(), 'packages/frontend/src/app.css');
const fromFrontend = resolve(process.cwd(), 'src/app.css');
const cssPath = existsSync(fromWorkspace) ? fromWorkspace : fromFrontend;
const css = readFileSync(cssPath, 'utf8');

/**
 * Stage 1 of the `@podman-desktop/ui-svelte` adoption maps every `--thv-*` design
 * token onto a `--pd-*` role that the Podman Desktop host (>= 1.31.0) injects into
 * extension webviews. Each alias keeps a light-theme fallback (the host's own light
 * values) so the standalone webview (`?mockApi=1` in a plain browser) still renders.
 *
 * Stage 2 removes an alias as soon as no component consumes it: `--thv-accent-strong`
 * and `--thv-info` (chips now use `--pd-status-*` directly) plus the pseudo
 * `--pd-input-bg`/`--pd-input-text`/`--pd-content-fg` (RunForm, EditConfigurationDialog
 * and ReauthDialog now use real host tokens) are gone.
 */
const TOKEN_ROLES: Record<string, string> = {
  'thv-accent': '--pd-button-primary-bg',
  'thv-accent-soft': '--pd-default-item-hover',
  'thv-border': '--pd-content-table-border',
  'thv-muted': '--pd-content-card-text',
  'thv-success': '--pd-status-running',
  'thv-warning': '--pd-state-warning',
  'thv-danger': '--pd-state-error',
  'thv-danger-text': '--pd-state-error',
};

test('every --thv-* token aliases its host --pd-* role', () => {
  for (const [name, role] of Object.entries(TOKEN_ROLES)) {
    const definition = new RegExp(`--${name}:\\s*var\\(${role}\\b`).exec(css);
    expect(definition, `--${name} must resolve to ${role}`).not.toBeNull();
  }
});

test('aliases whose consumers adopted library components are removed', () => {
  for (const gone of ['--thv-accent-strong', '--thv-info', '--pd-input-bg', '--pd-input-text', '--pd-content-fg']) {
    expect(css, `${gone} must no longer be defined`).not.toMatch(new RegExp(`${gone}:\\s`));
  }
});

test('retired hard-coded identity colors are gone', () => {
  const retired = ['#087f78', '#086b65', '#18794e', '#f2c14e', '#176b87', '#b42318'];
  for (const hex of retired) expect(css.toLowerCase(), `${hex} must be replaced by host tokens`).not.toContain(hex);
});

test('warning text keeps the host-foreground mix that guards its contrast', () => {
  const match =
    /--thv-warning-text:\s*color-mix\(in srgb,\s*var\(--thv-warning\)\s+(\d+(?:\.\d+)?)%,\s*var\(--pd-default-text,\s*#[0-9a-f]{3}(?:[0-9a-f]{3})?\)\s*\)\s*;/i.exec(
      css,
    );
  if (!match) throw new Error('Expected warning text to mix the warning tone with the host foreground');
  // Mixing 40% warning into the host foreground keeps >= 4.5:1 contrast on light and
  // dark host surfaces; yellow tones alone are illegible on light surfaces.
  expect(Number(match[1])).toBe(40);
});

test('status chips follow the host wash pairing instead of white-on-color fills', () => {
  expect(css).toMatch(/\.status-running\s*\{[^}]*var\(--pd-status-running-bg/);
  expect(css).toMatch(/\.status-running\s*\{[^}]*color:\s*var\(--pd-status-running/);
  expect(css).toMatch(/\.status-grey\s*\{[^}]*var\(--pd-status-stopped-bg/);
  expect(css).toMatch(/\.status-spawned\s*\{[^}]*var\(--pd-state-info/);
  expect(css).not.toMatch(/\.status-running\s*\{[^}]*color:\s*white/);
});

/**
 * R02: the global keyboard indicator resolves to the host's native focus-ring
 * role (--pd-button-focus-ring), not the generic accent. The danger-flavored
 * buttons keep their own danger focus role. The fallback keeps the standalone
 * webview rendering.
 */
test('the global focus indicator uses the native focus-ring role', () => {
  expect(css).toMatch(
    /:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--pd-button-focus-ring,\s*var\(--thv-accent\)/,
  );
  expect(css).toMatch(
    /label:has\(input\[type='checkbox'\]:focus-visible\)\s*\{[^}]*var\(--pd-button-focus-ring,\s*var\(--thv-accent\)/,
  );
  expect(css).toMatch(
    /\.thv-button-danger:focus-visible\s*\{[^}]*var\(--pd-button-focus-ring-danger,\s*var\(--thv-danger\)/,
  );
});

/**
 * R05: the Registry view toggle reaches the native action geometry — 28px
 * minimum hit area, 6px action radius (S8) — and the Refresh catalog action
 * carries the same 28px minimum and the native non-tab button's 6px radius
 * (the plain thv-link button cannot inherit it from the library Button).
 */
test('registry controls meet the native 28px/6px action geometry', () => {
  expect(css).toMatch(/\.registry-view-toggle button\s*\{[^}]*min-height:\s*28px[^}]*\}/);
  expect(css).toMatch(/\.registry-view-toggle button\s*\{[^}]*border-radius:\s*6px[^}]*\}/);
  expect(css).toMatch(/\.registry-card-foot \.thv-link,\s*\n\.registry-refresh\s*\{[^}]*min-height:\s*28px/s);
  expect(css).toMatch(/\.registry-refresh\s*\{[^}]*border-radius:\s*6px[^}]*\}/);
});

/** R06: the toolbar's internal gap resolves to the 4px rhythm (12px). */
test('the registry toolbar gap follows the 4px rhythm', () => {
  expect(css).toMatch(/\.registry-toolbar-left\s*\{[^}]*gap:\s*12px/s);
  expect(css).not.toMatch(/\.registry-toolbar-left\s*\{[^}]*gap:\s*14px/s);
});

test('tailwind scans the ui-svelte sources for the production build', () => {
  expect(css).toMatch(/@source\s+['"][^'"]*node_modules\/@podman-desktop\/ui-svelte\/dist['"]/);
});

test('legacy .thv-table* rules are gone (Stage 3 adopted the library Table)', () => {
  // US1 flagged the custom-table rules unused; Stage 3 replaced the last
  // custom-table markup (the Servers table is the library Table adapter now).
  expect(css).not.toMatch(/\.thv-table/);
});

test('the pre-adoption .thv-nav rules are gone (the nav strip is library-styled)', () => {
  // VP-GLM-1 left the hand-rolled nav rules append-only while restyling Nav onto
  // the library Button type="tab"; nothing consumes .thv-nav/.thv-nav-link since.
  expect(css).not.toMatch(/\.thv-nav\b/);
  expect(css).not.toMatch(/\.thv-nav-link/);
});

/**
 * VP-F (LUNA pass-2, findings 1-2): the library `Button type="tab"` colors its
 * underline through the --pd-button-tab-* host tokens with no fallbacks, so in
 * the standalone webview every tab — selected or not — rendered the same dark
 * underline and the active route/filter was unidentifiable. The .nav-tab /
 * .filter-tab rules route both states back through the host tokens with the
 * locked mockup's language as the fallback: transparent underline + muted text
 * unselected, accent underline + accent text selected.
 */
test('nav and filter tabs accent only the selected tab', () => {
  for (const hook of ['nav-tab', 'filter-tab']) {
    expect(css, `${hook} must fall back to a transparent unselected underline`).toMatch(
      new RegExp(`\\.${hook}[^{]*\\{[^}]*border-color:\\s*var\\(--pd-button-tab-border,\\s*transparent\\)`),
    );
    expect(css, `${hook}-active must accent the selected tab through the host token`).toMatch(
      new RegExp(`\\.${hook}-active[^{]*\\{[^}]*var\\(--pd-button-tab-border-selected,\\s*var\\(--thv-accent\\)\\)`),
    );
    expect(css, `${hook} unselected text must fall back to the muted tone`).toMatch(
      new RegExp(`\\.${hook}[^{]*\\{[^}]*color:\\s*var\\(--pd-button-tab-text,\\s*var\\(--thv-muted\\)\\)`),
    );
  }
});

test('the font stack is local; --pd-font-family is not pretended to be a host token', () => {
  expect(css, 'the host injects colors only, never fonts').not.toContain('--pd-font-family');
  expect(css).toMatch(/font-family:\s*system-ui/);
});

/**
 * Stage 2b complete: --pd-border had zero consumers after the RI dialogs
 * adopted the library primitives, so the alias and its keep-alive guard
 * were retired together. Historical note: the token was never registered by
 * any Podman Desktop release (verified against the v1.12.0 and v1.31.0
 * color registries) — it was a local shim from the pre-adoption era.
 */

const DIALOGS_WITH_SHIMS = [
  'lib/RunForm.svelte',
  'lib/EditConfigurationDialog.svelte',
  'lib/ReauthDialog.svelte',
  'lib/RegistryConfigureDialog.svelte',
];

test('dialogs no longer carry inline --pd-* shims', () => {
  const sourceRoot = resolve(cssPath, '..');
  for (const rel of DIALOGS_WITH_SHIMS) {
    const source = readFileSync(resolve(sourceRoot, rel), 'utf8');
    expect(source, `${rel} must not self-define --pd-* tokens`).not.toContain('style="--pd-');
  }
});

/** Stage 2: the dialogs that adopted library primitives use real host tokens, not pseudo aliases. */
test('adopted dialogs no longer reference the removed pseudo tokens', () => {
  const sourceRoot = resolve(cssPath, '..');
  for (const rel of ['lib/RunForm.svelte', 'lib/EditConfigurationDialog.svelte', 'lib/ReauthDialog.svelte']) {
    const source = readFileSync(resolve(sourceRoot, rel), 'utf8');
    for (const gone of ['--pd-input-bg', '--pd-input-text', '--pd-content-fg', '--pd-border']) {
      expect(source, `${rel} must not reference ${gone}`).not.toContain(gone);
    }
  }
});

/**
 * Stage 2 (RI-dialogs follow-up): RegistryConfigureDialog and AddServerDialog adopted
 * the library primitives (Button, Input, Dropdown), so they no longer rely on the
 * `--thv-*` alias layer or the pseudo `--pd-*` tokens — the dialog shells, headers and
 * footers use the real `--pd-content-table-border` host token directly.
 */
const RI_DIALOGS_ON_PRIMITIVES = ['lib/RegistryConfigureDialog.svelte', 'lib/AddServerDialog.svelte'];

test('RI dialogs no longer reference the --thv-* or pseudo --pd-* alias layer', () => {
  const sourceRoot = resolve(cssPath, '..');
  for (const rel of RI_DIALOGS_ON_PRIMITIVES) {
    const source = readFileSync(resolve(sourceRoot, rel), 'utf8');
    expect(source, `${rel} must not use --thv-* aliases`).not.toContain('--thv-');
    for (const pseudo of ['--pd-border', '--pd-input-bg', '--pd-input-text', '--pd-content-fg']) {
      expect(source, `${rel} must not reference ${pseudo}`).not.toContain(pseudo);
    }
  }
});

/**
 * Stage 4 (dialogs + forms): the small confirmations (DeleteConfirmDialog,
 * ReauthDialog) are hosted in the library Modal, which owns the shell contract the
 * custom shell used to implement — role=dialog/aria-modal, the accessible name
 * (`name` prop → aria-label), the Tab focus trap, Escape → `onclose`, and the
 * focus-restore pattern (activeElement captured at instantiation, restored on
 * destroy; `focusContainer` moves focus in on open).
 */
const MODAL_HOSTED_DIALOGS = ['lib/DeleteConfirmDialog.svelte', 'lib/ReauthDialog.svelte'];

test('small confirmations are hosted in the library Modal with its focus contract', () => {
  const sourceRoot = resolve(cssPath, '..');
  for (const rel of MODAL_HOSTED_DIALOGS) {
    const source = readFileSync(resolve(sourceRoot, rel), 'utf8');
    expect(source, `${rel} must render the library Modal`).toMatch(/<Modal\b/);
    expect(source, `${rel} must move focus into the dialog on open`).toContain('focusContainer');
    expect(source, `${rel} must not use --thv-* aliases`).not.toContain('--thv-');
  }
});

/**
 * Stage 4: every dialog that stays custom (the 32rem Modal cap makes the library
 * Modal unusable for their bodies) is restyled onto the host modal-* tokens —
 * overlay fade, panel background, panel border — and no longer consumes the
 * `--thv-*` alias layer.
 */
const RESTYLED_DIALOG_SHELLS = [
  'lib/AddServerDialog.svelte',
  'lib/BulkStartDialog.svelte',
  'lib/EditConfigurationDialog.svelte',
  'lib/GroupsDialog.svelte',
  'lib/RegistryConfigureDialog.svelte',
  'lib/RegistryDetailsDialog.svelte',
  'lib/RunForm.svelte',
];

test('wide dialog shells are restyled onto the host modal-* tokens', () => {
  const sourceRoot = resolve(cssPath, '..');
  for (const rel of RESTYLED_DIALOG_SHELLS) {
    const source = readFileSync(resolve(sourceRoot, rel), 'utf8');
    expect(source, `${rel} shell must use the modal background`).toContain('--pd-modal-bg');
    expect(source, `${rel} shell must use the modal border`).toContain('--pd-modal-border');
    expect(source, `${rel} overlay must use the modal fade`).toContain('--pd-modal-fade');
    expect(source, `${rel} must not use --thv-* aliases`).not.toContain('--thv-');
  }
});

/**
 * VP-F (LUNA pass-2, finding 3): the library Modal renders its panel and fade
 * layer through bare --pd-modal-* tokens (no fallbacks), so the Modal-hosted
 * dialogs — Settings' secret write/delete modals, DeleteConfirmDialog,
 * ReauthDialog — rendered transparent in the standalone webview and the page
 * behind bled through the surface. The global [role=dialog] / fade-bg rules
 * give those surfaces the same fallback-decorated values the custom shells
 * carry above, without touching host themes.
 */
test('library Modal surfaces keep the same opaque fallbacks as the custom shells', () => {
  expect(css, 'every dialog panel must fall back to an opaque modal background').toMatch(
    /\[role=['"]dialog['"]\]\s*\{[^}]*background-color:\s*var\(--pd-modal-bg,\s*#f9fafb\)/,
  );
  expect(css, 'every dialog panel must fall back to the modal border color').toMatch(
    /\[role=['"]dialog['"]\]\s*\{[^}]*border-color:\s*var\(--pd-modal-border,\s*#c8c8c8\)/,
  );
  expect(css, 'the library Modal fade layer must fall back to an opaque fade').toMatch(
    /\[aria-label=['"]fade-bg['"]\]\s*\{[^}]*background-color:\s*var\(--pd-modal-fade,\s*#ffffff\)/,
  );
});
