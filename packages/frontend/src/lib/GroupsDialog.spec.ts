import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { RegistryGroup, Workload } from '/@shared/src/types';
import { ToolHiveApiError } from '/@shared/src/types';
import GroupsDialog from './GroupsDialog.svelte';

const api = vi.hoisted(() => ({
  listGroups: vi.fn(),
  createGroup: vi.fn(),
  deleteGroup: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

const w = (name: string, group: string, status = 'running'): Workload => ({
  name,
  package: `img/${name}`,
  status,
  group,
});

const groups = (): RegistryGroup[] => [
  { name: 'default', registered_clients: ['claude-code'] },
  { name: 'engineering', registered_clients: [] },
];

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  api.listGroups.mockResolvedValue(groups());
  api.createGroup.mockResolvedValue({ name: 'qa' });
  api.deleteGroup.mockResolvedValue(undefined);
});
afterEach(cleanup);

async function mountDialog(workloads: Workload[] = [w('slack', 'default'), w('github', 'engineering')]) {
  const onClose = vi.fn();
  const onChanged = vi.fn();
  render(GroupsDialog, { workloads, onClose, onChanged });
  await screen.findByTestId('group-list');
  return { onClose, onChanged };
}

function groupRow(name: string): HTMLElement {
  const row = screen.getAllByTestId('group-row').find(r => r.getAttribute('data-name') === name);
  if (!row) throw new Error(`group row ${name} not found`);
  return row;
}

describe('GroupsDialog (F5-02)', () => {
  test('lists groups with member counts derived from the live workloads list', async () => {
    await mountDialog([w('slack', 'default'), w('atlassian', 'default'), w('github', 'engineering')]);
    expect(api.listGroups).toHaveBeenCalledTimes(1);
    expect(within(groupRow('default')).getByTestId('group-member-count')).toHaveTextContent('2 MCP servers');
    expect(within(groupRow('engineering')).getByTestId('group-member-count')).toHaveTextContent('1 MCP server');
  });

  test('creating a group adds it to the list and notifies the parent', async () => {
    const { onChanged } = await mountDialog();
    await fireEvent.input(screen.getByLabelText('Group name'), { target: { value: 'qa' } });
    await fireEvent.click(screen.getByTestId('create-group'));
    await waitFor(() => expect(api.createGroup).toHaveBeenCalledWith('qa'));
    expect(within(groupRow('qa')).getByTestId('group-member-count')).toHaveTextContent('No MCP servers');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  test('a name conflict surfaces the typed 409', async () => {
    api.createGroup.mockRejectedValueOnce(
      new ToolHiveApiError(409, 'group default already exists', 'POST', '/api/v1beta/groups'),
    );
    await mountDialog();
    await fireEvent.input(screen.getByLabelText('Group name'), { target: { value: 'default' } });
    await fireEvent.click(screen.getByTestId('create-group'));
    expect(await screen.findByTestId('group-create-error')).toHaveTextContent('group default already exists');
  });

  test('the delete confirmation enumerates members and states exactly what each path does', async () => {
    await mountDialog([w('slack', 'default'), w('github', 'engineering', 'stopped')]);
    await fireEvent.click(within(groupRow('engineering')).getByTestId('delete-group'));
    const confirm = await screen.findByTestId('group-delete-confirm');
    expect(within(confirm).getByTestId('group-delete-members')).toHaveTextContent(
      'This group has 1 member MCP server: github (stopped).',
    );
    expect(confirm).toHaveTextContent(/Keep the servers — move 1 member MCP server to the default group/i);
    expect(confirm).toHaveTextContent(/Delete the servers — permanently delete 1 member MCP server/i);
  });

  test('the default (keep servers) path moves members: deleteGroup is called with withWorkloads=false', async () => {
    const { onChanged } = await mountDialog();
    await fireEvent.click(within(groupRow('engineering')).getByTestId('delete-group'));
    await fireEvent.click(screen.getByTestId('confirm-delete-group'));
    await waitFor(() => expect(api.deleteGroup).toHaveBeenCalledWith('engineering', false));
    await waitFor(() => expect(screen.queryByTestId('group-delete-confirm')).toBeNull());
    expect(screen.queryByTestId('group-row')?.textContent ?? '').not.toContain('engineering');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  test('the destructive path deletes member workloads: deleteGroup is called with withWorkloads=true', async () => {
    await mountDialog();
    await fireEvent.click(within(groupRow('engineering')).getByTestId('delete-group'));
    await fireEvent.click(screen.getByTestId('delete-mode-delete'));
    await fireEvent.click(screen.getByTestId('confirm-delete-group'));
    await waitFor(() => expect(api.deleteGroup).toHaveBeenCalledWith('engineering', true));
  });

  test('deleting the default group surfaces the typed 400 from the API', async () => {
    api.deleteGroup.mockRejectedValueOnce(
      new ToolHiveApiError(400, 'cannot delete group default', 'DELETE', '/api/v1beta/groups/default'),
    );
    await mountDialog();
    await fireEvent.click(within(groupRow('default')).getByTestId('delete-group'));
    await fireEvent.click(screen.getByTestId('confirm-delete-group'));
    expect(await screen.findByTestId('group-delete-error')).toHaveTextContent('cannot delete group default');
    // The confirmation stays open: the attempt was rejected, nothing was deleted.
    expect(screen.getByTestId('group-delete-confirm')).toBeInTheDocument();
  });

  test('the protected default group offers no reachable Delete action; other groups keep theirs', async () => {
    await mountDialog();
    const defaultDelete = within(groupRow('default')).getByTestId('delete-group');
    expect(defaultDelete).toBeDisabled();
    expect(defaultDelete).toHaveAttribute('title', 'The default group is protected');
    expect(within(groupRow('engineering')).getByTestId('delete-group')).toBeEnabled();
    expect(within(groupRow('engineering')).getByTestId('delete-group')).not.toHaveAttribute('title');
  });

  test('Escape cancels an open confirmation first, and only then closes the modal', async () => {
    const { onClose } = await mountDialog();
    await fireEvent.click(within(groupRow('engineering')).getByTestId('delete-group'));
    expect(screen.getByTestId('group-delete-confirm')).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('group-delete-confirm')).toBeNull();
    expect(screen.getByTestId('group-list')).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('a load failure shows an error with Retry', async () => {
    api.listGroups.mockRejectedValueOnce(new Error('boom'));
    const onClose = vi.fn();
    render(GroupsDialog, { workloads: [], onClose, onChanged: vi.fn() });
    expect(await screen.findByTestId('groups-load-error')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByTestId('group-list');
    expect(api.listGroups).toHaveBeenCalledTimes(2);
  });
});
