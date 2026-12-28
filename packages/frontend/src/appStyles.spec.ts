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

test('tailwind scans the ui-svelte sources for the production build', () => {
  expect(css).toMatch(/@source\s+['"][^'"]*node_modules\/@podman-desktop\/ui-svelte\/dist['"]/);
});

test('the font stack is local; --pd-font-family is not pretended to be a host token', () => {
  expect(css, 'the host injects colors only, never fonts').not.toContain('--pd-font-family');
  expect(css).toMatch(/font-family:\s*system-ui/);
});

/**
 * `--pd-border` is not registered by any Podman Desktop release (verified against the
 * v1.31.0 color registry). Stage 2 migrated RunForm, EditConfigurationDialog and
 * ReauthDialog off it; AddServerDialog and RegistryConfigureDialog (owned by the
 * remote-installs worker) still reference it, so the alias stays until their
 * follow-up swap — then it must be deleted together with this guard.
 */
test('app.css still defines the --pd-border alias for the RI-owned dialogs', () => {
  const definition = /--pd-border:\s/.exec(css);
  expect(definition, '--pd-border must be defined in :root while the RI dialogs consume it').not.toBeNull();
});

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
