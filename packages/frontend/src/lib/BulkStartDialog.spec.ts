import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Workload } from '/@shared/src/types';
import BulkStartDialog from './BulkStartDialog.svelte';

afterEach(cleanup);

const w = (name: string, status = 'stopped'): Workload => ({
  name,
  package: `img/${name}`,
  status,
  url: `http://x/${name}`,
  group: 'default',
});

function mount(props: { targets: Workload[]; skipped?: Workload[] }) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(BulkStartDialog, {
    props: { targets: props.targets, skipped: props.skipped ?? [], onConfirm, onCancel },
  });
  return { onConfirm, onCancel };
}

describe('BulkStartDialog', () => {
  test('renders a named modal with the eligible/skipped split and exact statuses', () => {
    mount({ targets: [w('gamma', 'stopped'), w('delta', 'unhealthy')], skipped: [w('alpha', 'running')] });

    const dialog = screen.getByRole('dialog', { name: 'Start selected servers?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText('Start 2 selected MCP servers through ToolHive?')).toBeInTheDocument();
    expect(within(dialog).getByText('Will start (2)')).toBeInTheDocument();
    expect(within(dialog).getByText('Skipped — already running or starting (1)')).toBeInTheDocument();

    const items = within(dialog).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('gamma');
    expect(items[0]).toHaveTextContent('stopped');
    expect(items[1]).toHaveTextContent('delta');
    expect(items[1]).toHaveTextContent('unhealthy');
    expect(items[2]).toHaveTextContent('alpha');
    expect(items[2]).toHaveTextContent('running');

    // An accepted request never proves authentication or health (spec honesty).
    expect(within(dialog).getByText(/does not prove authentication or health/)).toBeInTheDocument();
  });

  test('hides the skipped section when nothing is skipped; singular copy for one target', () => {
    mount({ targets: [w('gamma')] });

    expect(screen.getByText('Start 1 selected MCP server through ToolHive?')).toBeInTheDocument();
    expect(screen.getByText('Will start (1)')).toBeInTheDocument();
    expect(screen.queryByText(/Skipped/)).toBeNull();
  });

  test('exactly one confirm action: Start (primary) plus Cancel', () => {
    mount({ targets: [w('gamma')] });

    const dialog = screen.getByRole('dialog');
    const buttons = within(dialog).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    const start = within(dialog).getByRole('button', { name: 'Start' });
    expect(start).toBeInTheDocument();
    expect(start).toHaveClass('thv-button-primary');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  test('Start confirms once; Cancel cancels; neither triggers the other', async () => {
    const { onConfirm, onCancel } = mount({ targets: [w('gamma')] });

    await fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  test('Escape cancels', async () => {
    const { onCancel, onConfirm } = mount({ targets: [w('gamma')] });

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  test('Tab wraps inside the modal (focus trap like the mockup native dialog)', async () => {
    mount({ targets: [w('gamma')] });

    const cancel = screen.getByRole('button', { name: 'Cancel' });
    const start = screen.getByRole('button', { name: 'Start' });
    start.focus();
    await fireEvent.keyDown(window, { key: 'Tab' });
    expect(cancel).toHaveFocus();
    await fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(start).toHaveFocus();
  });
});
