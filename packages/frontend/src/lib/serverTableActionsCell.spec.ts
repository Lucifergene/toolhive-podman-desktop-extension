import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Workload } from '/@shared/src/types';
import ServerTableAdapter from './serverTableAdapter.svelte';
import type { ServerRowState, ServerTableContext } from './serverTableContext';

/**
 * The Actions cell renders inside the library Table, so its spec mounts the
 * real adapter (which provides the row-scoped table context). D12 swapped the
 * hand-drawn stroke SVGs for the host icon family (FontAwesome solid through
 * svelte-fa); these tests pin the new glyph rendering AND the carried-over
 * semantics: accessible names, Start/Stop mutual exclusion, Restart disabling
 * and the busy/deleting lock. Handlers stay unwired here — Workloads.spec.ts
 * owns the action dispatch behavior.
 */

const w = (name: string, status = 'running', extra: Partial<Workload> = {}): Workload => ({
  name,
  package: `img/${name}`,
  status,
  url: `http://127.0.0.1:1/${name}`,
  group: 'default',
  ...extra,
});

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

async function mountTable(workloads: Workload[], rowStates: Record<string, ServerRowState> = {}) {
  const rendered = render(ServerTableAdapter, {
    props: { visible: workloads, rowStates, context: tableContext() },
  });
  await screen.findByRole('table');
  return rendered;
}

function actionButton(label: string): HTMLElement {
  return screen.getByRole('button', { name: label });
}

afterEach(cleanup);

describe('ServerTableActionsCell glyphs and semantics (D12)', () => {
  test('stopped rows show a solid Start glyph; running rows a solid Stop glyph', async () => {
    await mountTable([w('stopped-server', 'stopped'), w('running-server', 'running')]);
    for (const label of ['Start stopped-server', 'Stop running-server']) {
      const button = actionButton(label);
      // The host-family glyph: a solid FontAwesome svg (no stroke language),
      // decorative on its own — the accessible name stays on the button.
      const glyph = button.querySelector('svg');
      expect(glyph).not.toBeNull();
      expect(glyph).toHaveAttribute('aria-hidden', 'true');
      expect(glyph?.getAttribute('stroke')).toBeNull();
      // The 28px hit area is unchanged.
      expect(button.className).toContain('icon-button');
    }
    expect(screen.queryByRole('button', { name: 'Start running-server' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Stop stopped-server' })).toBeNull();
  });

  test('Restart stays present on every row, disabled while stopped', async () => {
    await mountTable([w('stopped-server', 'stopped'), w('running-server', 'running')]);
    expect(actionButton('Restart server stopped-server')).toBeDisabled();
    expect(actionButton('Restart server running-server')).toBeEnabled();
  });

  test('busy and deleting rows lock Start/Stop and Restart', async () => {
    await mountTable([w('busy-server', 'stopped'), w('deleting-server', 'running')], {
      'busy-server': { busy: true },
      'deleting-server': { deleting: true },
    });
    expect(actionButton('Start busy-server')).toBeDisabled();
    expect(actionButton('Restart server busy-server')).toBeDisabled();
    expect(actionButton('Stop deleting-server')).toBeDisabled();
    expect(actionButton('Restart server deleting-server')).toBeDisabled();
  });

  test('the overflow menu trigger keeps its own glyph and accessible name', async () => {
    await mountTable([w('alpha')]);
    const row = screen.getByRole('row', { name: 'alpha' });
    const trigger = within(row).getByTestId('row-menu-trigger');
    expect(trigger).toHaveAttribute('aria-label', 'More actions for alpha');
    expect(trigger.querySelector('svg')).not.toBeNull();
  });
});
