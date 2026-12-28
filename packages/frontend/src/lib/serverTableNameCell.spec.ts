import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Workload } from '/@shared/src/types';
import ServerTableAdapter from './serverTableAdapter.svelte';
import type { ServerTableContext } from './serverTableContext';

/**
 * The Name cell renders inside the library Table, so its spec mounts the real
 * adapter (which provides the row-scoped table context) and asserts per row:
 * the MCP glyph before the name link, green for the exact `running` status and
 * muted for every other status — including remote rows.
 */

const w = (name: string, status = 'running', extra: Partial<Workload> = {}): Workload => ({
  name,
  package: `img/${name}`,
  status,
  url: `http://127.0.0.1:1/${name}`,
  group: 'default',
  ...extra,
});

const remote = (name: string, status = 'running', extra: Partial<Workload> = {}): Workload =>
  w(name, status, { remote: true, package: 'remote', url: `http://127.0.0.1:2/${name}`, ...extra });

function tableContext(): ServerTableContext {
  return {
    navigate: vi.fn(),
    toggleRow: vi.fn(),
    runAction: vi.fn(),
    requestDelete: vi.fn(),
    openEdit: vi.fn(),
    openContainerView: vi.fn(),
    dismissError: vi.fn(),
  };
}

async function mountTable(workloads: Workload[]) {
  // The adapter's `context` prop collides with the Svelte render option name,
  // so the explicit `props` form is required here.
  const rendered = render(ServerTableAdapter, { props: { visible: workloads, context: tableContext() } });
  await screen.findByRole('table');
  return rendered;
}

function rowOf(name: string): HTMLElement {
  return screen.getByRole('row', { name });
}

function iconOf(name: string): HTMLElement {
  return within(rowOf(name)).getByTestId('row-server-icon');
}

afterEach(cleanup);

describe('ServerTableNameCell MCP glyph', () => {
  test('renders the decorative glyph before the name link in every row, remotes included', async () => {
    await mountTable([w('alpha'), w('bravo', 'stopped'), remote('charlie')]);
    for (const name of ['alpha', 'bravo', 'charlie']) {
      const row = rowOf(name);
      const icon = within(row).getByTestId('row-server-icon');
      const link = within(row).getByRole('link', { name });
      expect(icon.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      // The glyph precedes the detail link in the name line.
      expect(icon.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  test('the glyph is green exactly for the running status — local and remote alike', async () => {
    await mountTable([w('alpha', 'running'), remote('bravo', 'running')]);
    expect(iconOf('alpha')).toHaveClass('row-icon-running');
    expect(iconOf('bravo')).toHaveClass('row-icon-running');
  });

  test.each(['stopped', 'starting', 'unhealthy', 'error', 'unauthenticated', 'auth_retrying'])(
    'the glyph stays muted (never green) for status %s',
    async status => {
      await mountTable([w('alpha', status), remote('bravo', status)]);
      expect(iconOf('alpha')).not.toHaveClass('row-icon-running');
      expect(iconOf('bravo')).not.toHaveClass('row-icon-running');
    },
  );
});
