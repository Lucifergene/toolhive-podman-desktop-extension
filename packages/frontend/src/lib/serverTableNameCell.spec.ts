import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Workload } from '/@shared/src/types';
import ServerTableAdapter from './serverTableAdapter.svelte';
import type { ServerTableContext } from './serverTableContext';

/**
 * The Name cell renders inside the library Table, so its spec mounts the real
 * adapter (which provides the row-scoped table context) and asserts per row:
 * the D06 status tile before the name link — green (filled) exactly for the
 * `running` status, the distinct host error fill for `error` (R01), degraded
 * for the advisory warning statuses, a spinner for the transitions and a
 * neutral outline for everything else — including remote rows. The tile is a
 * visual mapping only: the exact backend status text and the error/warning
 * text tones keep their own assertions below.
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

describe('ServerTableNameCell status tile (D06)', () => {
  test('renders the tile before the name link in every row, remotes included', async () => {
    await mountTable([w('alpha'), w('bravo', 'stopped'), remote('charlie')]);
    for (const name of ['alpha', 'bravo', 'charlie']) {
      const row = rowOf(name);
      const icon = within(row).getByTestId('row-server-icon');
      // The glyph the tile carries stays decorative; the status text carries the state.
      expect(icon.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      // The tile precedes the detail link in the name row.
      const link = within(row).getByRole('link', { name });
      expect(icon.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  test('running is a green filled tile with the exact status as its title — local and remote alike', async () => {
    await mountTable([w('alpha', 'running'), remote('bravo', 'running')]);
    for (const name of ['alpha', 'bravo']) {
      const icon = iconOf(name);
      expect(icon).toHaveClass('status-tile-running');
      expect(icon).toHaveClass('status-tile-solid');
      expect(icon).not.toHaveClass('status-tile-degraded');
      expect(icon).not.toHaveClass('status-tile-error');
      expect(icon).toHaveAttribute('title', 'running');
    }
  });

  test('error takes the distinct error tile role, never degraded amber or green (R01)', async () => {
    await mountTable([w('alpha', 'error'), remote('bravo', 'error')]);
    for (const name of ['alpha', 'bravo']) {
      const icon = iconOf(name);
      expect(icon).toHaveClass('status-tile-error');
      expect(icon).toHaveClass('status-tile-solid');
      expect(icon).not.toHaveClass('status-tile-degraded');
      expect(icon).not.toHaveClass('status-tile-running');
    }
  });

  test('advisory warning statuses get the degraded filled tile, distinct from stopped and error', async () => {
    await mountTable([
      w('alpha', 'unhealthy'),
      remote('charlie', 'unauthenticated'),
      w('delta', 'unknown'),
      w('echo', 'policy_stopped'),
    ]);
    for (const name of ['alpha', 'charlie', 'delta', 'echo']) {
      const icon = iconOf(name);
      expect(icon).toHaveClass('status-tile-degraded');
      expect(icon).toHaveClass('status-tile-solid');
      expect(icon).not.toHaveClass('status-tile-running');
      expect(icon).not.toHaveClass('status-tile-error');
    }
  });

  test.each(['starting', 'stopping', 'removing'])(
    'transition %s never presents as confirmed running: neutral outline with a spinner',
    async status => {
      await mountTable([w('alpha', status), remote('bravo', status)]);
      for (const name of ['alpha', 'bravo']) {
        const icon = iconOf(name);
        expect(icon).toHaveClass('status-tile-outline');
        expect(icon).not.toHaveClass('status-tile-running');
        expect(icon).not.toHaveClass('status-tile-degraded');
        expect(icon).not.toHaveClass('status-tile-error');
        // The native in-flight treatment: a spinner in place of the glyph.
        expect(icon.querySelector('[role="status"]')).not.toBeNull();
      }
    },
  );

  test.each(['stopped', 'auth_retrying'])('inactive status %s is a neutral outline tile, never green', async status => {
    await mountTable([w('alpha', status), remote('bravo', status)]);
    for (const name of ['alpha', 'bravo']) {
      const icon = iconOf(name);
      expect(icon).toHaveClass('status-tile-outline');
      expect(icon).not.toHaveClass('status-tile-running');
      expect(icon).not.toHaveClass('status-tile-degraded');
      expect(icon).not.toHaveClass('status-tile-error');
    }
  });

  test('the exact backend status text keeps its own tone beside the tile', async () => {
    await mountTable([w('alpha', 'error'), w('bravo', 'unhealthy'), w('charlie', 'auth_retrying')]);
    // R01: the hard failure takes the error text tone; the advisory keeps the warning tone.
    expect(within(rowOf('alpha')).getByTestId('row-status')).toHaveClass('error');
    expect(within(rowOf('alpha')).getByTestId('row-status')).not.toHaveClass('warning');
    expect(within(rowOf('alpha')).getByTestId('row-status')).toHaveTextContent('error');
    expect(within(rowOf('bravo')).getByTestId('row-status')).toHaveClass('warning');
    expect(within(rowOf('bravo')).getByTestId('row-status')).not.toHaveClass('error');
    expect(within(rowOf('bravo')).getByTestId('row-status')).toHaveTextContent('unhealthy');
    expect(within(rowOf('charlie')).getByTestId('row-status')).not.toHaveClass('warning');
    expect(within(rowOf('charlie')).getByTestId('row-status')).toHaveTextContent('auth retrying');
  });
});
