import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { router } from 'tinro';
import Workloads from './Workloads.svelte';
import { resetSessionState } from '../lib/session';
import { MOCKUP_WORKLOADS } from '../api/mock/fixtures';
import { createMockToolHiveClient, type MockScenario } from '../api/mock/mock-client';
import {
  ToolHiveApiError,
  ToolHiveConnectionError,
  ToolHiveNoServerError,
  type BulkStartResult,
  type ServerInfo,
  type ToolHiveCapabilities,
  type UpdateWorkloadRequest,
  type Workload,
} from '/@shared/src/types';

const api = vi.hoisted(() => ({
  getWorkloads: vi.fn(),
  getWorkloadStatus: vi.fn(),
  stopWorkload: vi.fn(),
  startWorkload: vi.fn(),
  restartWorkload: vi.fn(),
  deleteWorkload: vi.fn(),
  finalizeDelete: vi.fn(),
  bulkStartWorkloads: vi.fn(),
  createWorkload: vi.fn(),
  getServerInfo: vi.fn(),
  startServer: vi.fn(),
  getConfiguration: vi.fn(),
  dismissCreate: vi.fn(),
  dismissEdit: vi.fn(),
  getWorkloadConfig: vi.fn(),
  updateWorkload: vi.fn(),
  listGroups: vi.fn(),
  createGroup: vi.fn(),
  deleteGroup: vi.fn(),
  listSecretKeys: vi.fn(),
  openContainerView: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

const w = (name: string, status = 'running', extra: Partial<Workload> = {}): Workload => ({
  name,
  package: `img/${name}`,
  status,
  url: `http://x/${name}`,
  group: 'default',
  ...extra,
});
const remote = (name: string, status = 'running', extra: Partial<Workload> = {}): Workload =>
  w(name, status, { remote: true, package: 'remote', url: `http://127.0.0.1:9/${name}`, ...extra });
const healthy: ServerInfo = { mode: 'discovered' };
const conn = () => new ToolHiveConnectionError('/s.sock', 'GET', '/workloads', 'ECONNREFUSED');

async function tick(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
}
async function mountWith(list: Workload[] = [w('alpha'), w('beta', 'stopped')]) {
  api.getWorkloads.mockResolvedValue(list);
  const r = render(Workloads);
  await tick(0);
  return r;
}

/** The locked mockup's 12 lifecycle/attention example rows (fixture-backed). */
async function mountMockup() {
  return mountWith(MOCKUP_WORKLOADS);
}

/** Open a row's ⋮ menu and pick Delete — the mockup's delete entry point. */
async function requestDelete(name: string) {
  await fireEvent.click(screen.getByRole('button', { name: `More actions for ${name}` }));
  await fireEvent.click(screen.getByRole('menuitem', { name: `Delete ${name}` }));
  await tick(0);
  expect(screen.getByRole('button', { name: `Confirm delete ${name}` })).toBeInTheDocument();
}

const searchBox = () => screen.getByRole('searchbox', { name: 'Search MCP servers' });
const typeSelect = () => screen.getByRole('combobox', { name: 'Type' });
const groupSelect = () => screen.getByRole('combobox', { name: 'Group' });
const selectAllBox = () => screen.getByRole('checkbox', { name: 'Select all visible MCP servers' }) as HTMLInputElement;
/**
 * The Servers table is the library Table (Stage 3): rows are `div[role="row"]`
 * elements whose accessible name is the workload name. The component has no row
 * attribute passthrough, so `data-testid="workload-row"`/`data-name` are gone
 * and queries go through the row role + accessible name.
 */
const rowNames = () =>
  screen
    .getAllByRole('row')
    .map(row => row.getAttribute('aria-label'))
    .filter((n): n is string => !!n);
const rowOf = (name: string) => screen.getByRole('row', { name }) as HTMLElement;
/**
 * The adapter renders its own keyboard-sortable header row (the library's sort
 * headers are mouse-only) and display:none's the library's header. No CSS
 * applies under jsdom, so the library's inert header is still in the DOM and
 * columnheader queries must scope to the adapter's header.
 */
const columnheader = (name: string | RegExp) =>
  within(screen.getByTestId('servers-header')).getByRole('columnheader', { name });

/**
 * Wire the api doubles to a real fixture-backed mock client (E0) so the bulk-start flow runs
 * end-to-end: getWorkloads serves the mockup's 12 examples and bulkStartWorkloads follows the
 * B2 semantics (startFailures script per-item failures, unknown names yield per-item 404s,
 * transitionDelayMs controls starting → running).
 */
function useMockClient(scenario: MockScenario = {}) {
  const client = createMockToolHiveClient({ transitionDelayMs: 0, ...scenario });
  api.getWorkloads.mockImplementation(() => client.getWorkloads());
  api.getWorkloadStatus.mockImplementation((name: string) => client.getWorkloadStatus(name));
  api.getServerInfo.mockImplementation(() => client.getServerInfo());
  api.bulkStartWorkloads.mockImplementation((names: string[]) => client.bulkStartWorkloads(names));
  api.getWorkloadConfig.mockImplementation((name: string) => client.getWorkloadConfig(name));
  api.updateWorkload.mockImplementation((name: string, request: UpdateWorkloadRequest) =>
    client.updateWorkload(name, request),
  );
  api.listGroups.mockImplementation(() => client.listGroups());
  api.createGroup.mockImplementation((name: string) => client.createGroup(name));
  api.deleteGroup.mockImplementation((name: string, withWorkloads: boolean) => client.deleteGroup(name, withWorkloads));
  api.listSecretKeys.mockImplementation(() => client.listSecretKeys());
  return client;
}

async function mountMockClient(scenario: MockScenario = {}) {
  const client = useMockClient(scenario);
  render(Workloads);
  await tick(0);
  return client;
}

async function selectServers(names: string[]) {
  for (const name of names) {
    await fireEvent.click(screen.getByRole('checkbox', { name: `Select server ${name}` }));
  }
  await tick(0);
}

async function openBulkDialog(names: string[]) {
  await selectServers(names);
  await fireEvent.click(screen.getByTestId('start-selected'));
  return screen.getByRole('dialog', { name: 'Start selected servers?' });
}

beforeEach(() => {
  vi.useFakeTimers();
  resetSessionState();
  Object.values(api).forEach(f => f.mockReset());
  api.getServerInfo.mockResolvedValue(healthy);
  api.stopWorkload.mockResolvedValue(undefined);
  api.startWorkload.mockResolvedValue(undefined);
  api.restartWorkload.mockResolvedValue(undefined);
  api.bulkStartWorkloads.mockResolvedValue([]);
  api.startServer.mockResolvedValue({ starting: true });
  api.getConfiguration.mockResolvedValue({ connectOnly: false });
  api.dismissCreate.mockResolvedValue(undefined);
  api.dismissEdit.mockResolvedValue(undefined);
  api.getWorkloadConfig.mockResolvedValue({ name: 'alpha', image: 'img/alpha', group: 'default' });
  api.updateWorkload.mockResolvedValue({ name: 'alpha' });
  api.listGroups.mockResolvedValue([{ name: 'default', registered_clients: [] }]);
  api.createGroup.mockResolvedValue({ name: 'qa' });
  api.deleteGroup.mockResolvedValue(undefined);
  api.listSecretKeys.mockResolvedValue([]);
  api.openContainerView.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Workloads', () => {
  test('presents the route with the mockup table columns', async () => {
    await mountWith();

    expect(screen.getByRole('heading', { name: 'MCP Servers', level: 1 })).toBeInTheDocument();
    expect(columnheader(/^Name$/)).toBeInTheDocument();
    expect(columnheader(/^Type$/)).toBeInTheDocument();
    expect(columnheader(/^Group$/)).toBeInTheDocument();
    expect(columnheader('Image / endpoint')).toBeInTheDocument();
    expect(columnheader('Actions')).toBeInTheDocument();
    // Sort buttons announce the column, the direction, and the unsorted state.
    expect(screen.getByRole('button', { name: 'Sort by name; currently asc' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sort by source; currently unsorted' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sort by group; currently unsorted' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sort by image; currently unsorted' })).toBeInTheDocument();
  });

  test('renders workloads from api', async () => {
    await mountWith();
    expect(rowNames()).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'alpha' })).toHaveAttribute('href', '/workloads/alpha');
    expect(screen.getByText('img/alpha')).toBeInTheDocument();
  });

  test('renders every mockup lifecycle/attention example with its exact backend status', async () => {
    await mountMockup();

    expect(rowNames()).toHaveLength(12);
    for (const name of MOCKUP_WORKLOADS.map(x => x.name)) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    // Exact backend statuses only — never inferred auth/health.
    const statuses = MOCKUP_WORKLOADS.map(x => x.status.replaceAll('_', ' '));
    const rendered = screen.getAllByTestId('row-status').map(el => el.textContent);
    for (const status of statuses) expect(rendered).toContain(status);
    // The zero-time started_at sentinel is never displayed.
    expect(screen.queryByText(/0001-01-01/)).toBeNull();
  });

  test('renders remote vs local treatment: proxy url for remotes, package for containers', async () => {
    await mountWith([w('kubernetes-server'), remote('github', 'running', { url: 'http://127.0.0.1:13700/mcp' })]);

    const kube = rowOf('kubernetes-server');
    const gh = rowOf('github');

    expect(within(kube).getByText('Local container')).toBeInTheDocument();
    expect(within(kube).getByTitle('img/kubernetes-server')).toHaveTextContent('img/kubernetes-server');
    expect(within(gh).getByText('Remote')).toBeInTheDocument();
    expect(within(gh).getByTitle('http://127.0.0.1:13700/mcp')).toHaveTextContent('http://127.0.0.1:13700/mcp');
  });

  test('keeps workload rows alphabetically ordered across refreshes', async () => {
    api.getWorkloads
      .mockResolvedValueOnce([w('zeta'), w('alpha')])
      .mockResolvedValueOnce([w('beta'), w('zeta'), w('alpha')]);
    render(Workloads);
    await tick(0);

    expect(rowNames()).toEqual(['alpha', 'zeta']);

    await tick(2000);

    expect(rowNames()).toEqual(['alpha', 'beta', 'zeta']);
  });

  test('shows loading indicator, not empty state, while first fetch pending', async () => {
    api.getWorkloads.mockReturnValue(new Promise(() => {}));
    render(Workloads);
    await tick(0);
    expect(screen.getByText('Loading MCP servers…')).toBeInTheDocument();
    expect(screen.queryByText('No MCP servers running yet')).toBeNull();
  });

  test('renders the exact backend status text on each row', async () => {
    await mountWith([w('a', 'starting'), w('b', 'error'), w('c', 'auth_retrying')]);

    const statuses = screen.getAllByTestId('row-status').map(el => el.textContent);
    expect(statuses).toEqual(expect.arrayContaining(['starting', 'error', 'auth retrying']));
  });

  test('styles hard failures in the error tone, advisory attention in the warning tone; auth retrying stays muted (R01)', async () => {
    await mountWith([
      w('err', 'error'),
      w('unhealthy', 'unhealthy'),
      w('unknown', 'unknown'),
      w('unauth', 'unauthenticated'),
      w('policy', 'policy_stopped'),
      w('retry', 'auth_retrying'),
    ]);

    // R01: `error` takes the distinct error role, never the advisory warning tone.
    expect(within(rowOf('err')).getByTestId('row-status')).toHaveClass('error');
    expect(within(rowOf('err')).getByTestId('row-status')).not.toHaveClass('warning');
    // The remaining WARNING_STATUSES keep the shared advisory warning tone.
    for (const name of ['unhealthy', 'unknown', 'unauth', 'policy']) {
      expect(within(rowOf(name)).getByTestId('row-status')).toHaveClass('warning');
      expect(within(rowOf(name)).getByTestId('row-status')).not.toHaveClass('error');
    }
    expect(within(rowOf('retry')).getByTestId('row-status')).not.toHaveClass('warning');
    expect(within(rowOf('retry')).getByTestId('row-status')).not.toHaveClass('error');
  });

  test('stop button calls stopWorkload', async () => {
    await mountWith();
    await fireEvent.click(screen.getByRole('button', { name: 'Stop alpha' }));
    expect(api.stopWorkload).toHaveBeenCalledWith('alpha');
  });

  test('start button calls startWorkload for stopped row', async () => {
    await mountWith();
    await fireEvent.click(screen.getByRole('button', { name: 'Start beta' }));
    expect(api.startWorkload).toHaveBeenCalledWith('beta');
  });

  test('restart button calls restartWorkload and is disabled for stopped rows', async () => {
    await mountWith();
    await fireEvent.click(screen.getByRole('button', { name: 'Restart server alpha' }));
    expect(api.restartWorkload).toHaveBeenCalledWith('alpha');
    expect(screen.getByRole('button', { name: 'Restart server beta' })).toBeDisabled();
  });

  test('delete asks for confirmation from the ⋮ menu', async () => {
    await mountWith();
    await requestDelete('alpha');
    expect(api.deleteWorkload).not.toHaveBeenCalled();
    api.deleteWorkload.mockResolvedValue({ stopIssued: true });
    api.getWorkloadStatus.mockResolvedValue({ status: 'running' });
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm delete alpha' }));
    expect(api.deleteWorkload).toHaveBeenCalledWith('alpha');
  });

  test('cancel restores the row', async () => {
    await mountWith();
    await requestDelete('alpha');
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel delete alpha' }));
    await tick(0);
    expect(screen.getByRole('button', { name: 'Stop alpha' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm delete alpha' })).toBeNull();
    expect(screen.getByRole('button', { name: 'More actions for alpha' })).toHaveFocus();
  });

  test('shows empty state with start button when no server (Review Focus 5)', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'none' });
    await mountWith([]);
    const btn = screen.getByRole('button', { name: 'Start server' });
    await fireEvent.click(btn);
    expect(api.startServer).toHaveBeenCalled();
  });

  test('renders error banner when getWorkloads rejects; retry recovers and polling resumes', async () => {
    api.getWorkloads.mockRejectedValue(conn());
    render(Workloads);
    await tick(0);
    expect(screen.getByRole('alert')).toHaveTextContent('ECONNREFUSED');
    const calls = api.getWorkloads.mock.calls.length;
    await tick(6000);
    expect(api.getWorkloads.mock.calls).toHaveLength(calls); // paused

    api.getWorkloads.mockResolvedValue([w('alpha')]);
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await tick(1000);
    expect(api.startServer).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'alpha' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    const after = api.getWorkloads.mock.calls.length;
    await tick(2000);
    expect(api.getWorkloads.mock.calls.length).toBeGreaterThan(after);
  });

  test('suppresses no-server poll rejections in empty state', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'none' });
    api.getWorkloads.mockRejectedValue(new ToolHiveNoServerError());
    render(Workloads);
    await tick(4000);
    expect(screen.getByRole('button', { name: 'Start server' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  test('suppresses NoServerError rejection even if server info says healthy', async () => {
    api.getWorkloads.mockRejectedValue(new ToolHiveNoServerError());
    render(Workloads);
    await tick(0);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  test('renders zero-workloads empty state with registry CTA', async () => {
    await mountWith([]);
    expect(screen.getByText('No MCP servers running yet')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Browse registry' }));
    expect(window.location.pathname + window.location.hash).toContain('/registry');
    let path = '';
    router.subscribe(r => (path = r.path))();
    expect(path).toBe('/registry');
  });

  test('confirmation survives poll re-render', async () => {
    await mountWith();
    await requestDelete('alpha');
    api.getWorkloads.mockResolvedValue([{ ...w('alpha'), status: 'starting' }, w('beta', 'stopped')]);
    await tick(2000);
    expect(screen.getByRole('button', { name: 'Confirm delete alpha' })).toBeInTheDocument();
  });

  // The modal must not share the confirm <button>'s accessible name: the dialog is named
  // by its heading ("Delete {name}?"), so name-only lookups resolve the button alone.
  test('confirm delete accessible name is unique across roles', async () => {
    await mountWith();
    await requestDelete('alpha');
    expect(screen.getByRole('dialog', { name: 'Delete alpha?' })).toBeInTheDocument();
    expect(screen.getAllByLabelText('Confirm delete alpha')).toHaveLength(1);
    expect(screen.getByLabelText('Confirm delete alpha').tagName).toBe('BUTTON');
  });

  test('keyed state dropped for vanished rows', async () => {
    await mountWith();
    await requestDelete('alpha');
    api.getWorkloads.mockResolvedValue([w('beta', 'stopped')]);
    await tick(2000);
    expect(screen.queryByRole('button', { name: 'Confirm delete alpha' })).toBeNull();
    api.getWorkloads.mockResolvedValue([w('alpha'), w('beta', 'stopped')]);
    await tick(2000);
    // Reappeared rows start fresh: delete is back behind the ⋮ menu, not mid-confirmation.
    await fireEvent.click(screen.getByRole('button', { name: 'More actions for alpha' }));
    expect(screen.getByRole('menuitem', { name: 'Delete alpha' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm delete alpha' })).toBeNull();
  });

  // The locked mockup's delete confirmation is a modal, not the F1 inline row: opening it
  // must close the ⋮ menu and move focus INTO the dialog (H1-C: focus never drops to <body>).
  test('delete confirmation opens as the mockup modal: menu closes, focus moves in', async () => {
    await mountWith();
    await requestDelete('alpha');

    // The ⋮ menu closed when the modal took over.
    expect(screen.queryByRole('menu')).toBeNull();
    const dialog = screen.getByRole('dialog', { name: 'Delete alpha?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText('Remove this MCP server through ToolHive?')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Confirm delete alpha' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel delete alpha' })).toBeInTheDocument();
    expect(dialog).toHaveFocus();
  });

  test('Escape cancels the delete modal and restores focus to the ⋮ trigger', async () => {
    await mountWith();
    await requestDelete('alpha');

    await fireEvent.keyDown(window, { key: 'Escape' });
    await tick(0);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.deleteWorkload).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'More actions for alpha' })).toHaveFocus();
  });

  test('retry button disabled while startServer pending', async () => {
    api.getWorkloads.mockRejectedValue(conn());
    render(Workloads);
    await tick(0);
    let resolveStart!: (v: { starting: true }) => void;
    api.startServer.mockReturnValue(new Promise(r => (resolveStart = r)));
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    const btn = screen.getByRole('button', { name: 'Retrying…' });
    expect(btn).toBeDisabled();
    await fireEvent.click(btn);
    expect(api.startServer).toHaveBeenCalledTimes(1);
    resolveStart({ starting: true });
    await tick(25000); // recovery bound; getWorkloads still rejects so banner stays
    expect(screen.getByRole('button', { name: 'Retry' })).not.toBeDisabled();
  });

  test('renders version warning banner when versionBelowFloor; dismiss hides it', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', versionBelowFloor: true, thvVersion: '0.70.0' });
    await mountWith();
    expect(screen.getByRole('status')).toHaveTextContent('0.70.0');
    await fireEvent.click(screen.getByRole('button', { name: 'Dismiss version warning' }));
    expect(screen.queryByText(/older than the supported/)).toBeNull();
    await tick(2000);
    expect(screen.queryByText(/older than the supported/)).toBeNull();
  });

  test('delete flow is frontend-driven', async () => {
    await mountWith();
    api.deleteWorkload.mockResolvedValue({ stopIssued: true });
    api.getWorkloadStatus.mockResolvedValueOnce({ status: 'running' }).mockResolvedValue({ status: 'stopped' });
    api.finalizeDelete.mockResolvedValue(undefined);
    await requestDelete('alpha');
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm delete alpha' }));
    await tick(0);
    expect(screen.getByText('Deleting…')).toBeInTheDocument();
    await tick(2000);
    expect(api.finalizeDelete).not.toHaveBeenCalled();
    await tick(2000);
    expect(api.finalizeDelete).toHaveBeenCalledWith('alpha');
    expect(screen.queryByRole('link', { name: 'alpha' })).toBeNull();
    await tick(2000); // poll still returning alpha must not resurrect it
    expect(screen.queryByRole('link', { name: 'alpha' })).toBeNull();
  });

  test('delete timeout shows row guidance, no banner', async () => {
    await mountWith();
    api.deleteWorkload.mockResolvedValue({ stopIssued: true });
    api.getWorkloadStatus.mockResolvedValue({ status: 'running' });
    await requestDelete('alpha');
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm delete alpha' }));
    await tick(32000);
    const row = screen.getByTestId('row-error');
    expect(within(row).getByText(/did not reach stopped within 30s/)).toBeInTheDocument();
    expect(api.finalizeDelete).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(rowNames()).toHaveLength(2);
  });

  test('failed stop surfaces transient row error', async () => {
    await mountWith();
    api.stopWorkload.mockRejectedValue(new Error('stop blew up'));
    await fireEvent.click(screen.getByRole('button', { name: 'Stop alpha' }));
    await waitFor(() => expect(screen.getByTestId('row-error')).toHaveTextContent('stop blew up'));
    expect(rowNames()).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  test('first-load untyped rejection (RPC Timeout) shows the banner, not the false empty state', async () => {
    api.getWorkloads.mockRejectedValue(new Error('Timeout'));
    render(Workloads);
    await tick(0);
    expect(screen.getByRole('alert')).toHaveTextContent('Timeout');
    expect(screen.queryByText('No MCP servers running yet')).toBeNull();
  });

  test('already-stopped delete ({stopIssued:false}) hides the row without polling', async () => {
    await mountWith();
    api.deleteWorkload.mockResolvedValue({ stopIssued: false });
    await requestDelete('beta');
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm delete beta' }));
    await tick(0);
    expect(screen.queryByRole('link', { name: 'beta' })).toBeNull();
    await tick(4000); // poll still returning beta must not resurrect it
    expect(screen.queryByRole('link', { name: 'beta' })).toBeNull();
    expect(api.getWorkloadStatus).not.toHaveBeenCalled();
    expect(api.finalizeDelete).not.toHaveBeenCalled();
  });

  test('404 from the delete status poll means deleted: row pruned, no error', async () => {
    await mountWith();
    api.deleteWorkload.mockResolvedValue({ stopIssued: true });
    api.getWorkloadStatus.mockRejectedValue(new ToolHiveApiError(404, 'not found', 'GET', '/s'));
    await requestDelete('alpha');
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm delete alpha' }));
    await tick(2000);
    expect(screen.queryByRole('link', { name: 'alpha' })).toBeNull();
    expect(screen.queryByTestId('row-error')).toBeNull();
    expect(api.finalizeDelete).not.toHaveBeenCalled();
  });

  test('server starting renders a transitional state, not the not-running empty state', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'none', starting: true });
    await mountWith([]);
    expect(screen.getByTestId('server-starting')).toHaveTextContent('Starting ToolHive server…');
    expect(screen.queryByText('ToolHive server is not running')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start server' })).toBeNull();
  });

  test('runtime-unavailable: shows the recovery checklist, not just raw stderr', async () => {
    api.getServerInfo.mockResolvedValue({
      mode: 'none',
      reason: 'runtime-unavailable',
      lastError: 'thv serve exited 1: no container runtime available',
    });
    await mountWith([]);
    expect(screen.getByText(`ToolHive can't reach a container runtime`)).toBeInTheDocument();
    expect(screen.getByText(/confirm the Podman machine shows/)).toBeInTheDocument();
    expect(screen.getByText(/thv serve exited 1: no container runtime available/)).toBeInTheDocument();
  });

  test('a different failure reason does not show the runtime checklist', async () => {
    api.getServerInfo.mockResolvedValue({
      mode: 'none',
      reason: 'spawn-failed',
      lastError: 'thv serve exited 1: bind',
    });
    await mountWith([]);
    expect(screen.queryByText(`ToolHive can't reach a container runtime`)).toBeNull();
    expect(screen.getByText('thv serve exited 1: bind')).toBeInTheDocument();
  });

  test('recover stops waiting as soon as the attempt fails', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'none' });
    await mountWith([]);
    api.getServerInfo.mockResolvedValue({ mode: 'none', lastError: 'thv binary not found', noBinary: true });
    await fireEvent.click(screen.getByRole('button', { name: 'Start server' }));
    await tick(1000);
    expect(screen.getAllByText('thv binary not found').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Start server' })).not.toBeDisabled();
  });

  test('recovery stops after repeated status RPC failures and exposes the retry action again', async () => {
    api.getWorkloads.mockRejectedValue(conn());
    render(Workloads);
    await tick(0);
    api.getServerInfo.mockRejectedValue(new Error('Timeout'));

    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await tick(3000);

    expect(api.getServerInfo).toHaveBeenCalledTimes(4); // initial render plus three failed status polls
    expect(screen.getByText('Timeout')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).not.toBeDisabled();
  });

  // Value: protects=intermittent status errors do not abort recovery after a successful poll;
  // fails_when=successful starting polls stop resetting the consecutive RPC failure counter;
  // why_new=existing recovery tests exercise only consecutive failures or uninterrupted success;
  // seam=none; no_claim=actual Desktop RPC availability (client boundary is mocked).
  test('successful starting status polls reset the consecutive recovery failure count', async () => {
    api.getWorkloads.mockRejectedValueOnce(conn()).mockResolvedValue([w('recovered')]);
    api.getServerInfo
      .mockResolvedValueOnce(healthy)
      .mockRejectedValueOnce(new Error('intermittent status failure'))
      .mockRejectedValueOnce(new Error('intermittent status failure'))
      .mockResolvedValueOnce({ mode: 'none', starting: true })
      .mockRejectedValueOnce(new Error('intermittent status failure'))
      .mockRejectedValueOnce(new Error('intermittent status failure'))
      .mockResolvedValue({ mode: 'spawned' });
    render(Workloads);
    await tick(0);

    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await tick(5000);
    expect(screen.getByRole('button', { name: 'Retrying…' })).toBeDisabled();
    expect(screen.queryByText('intermittent status failure')).toBeNull();

    await tick(1000);
    expect(screen.getByRole('link', { name: 'recovered' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Stop recovered' })).toBeEnabled();
  });

  test('recovery releases a stale starting state after status RPC failures', async () => {
    api.getServerInfo
      .mockResolvedValueOnce({ mode: 'none' })
      .mockResolvedValueOnce({ mode: 'none', starting: true })
      .mockRejectedValue(conn());
    await mountWith([]);

    await fireEvent.click(screen.getByRole('button', { name: 'Start server' }));
    await tick(4000);

    expect(screen.queryByTestId('server-starting')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('ECONNREFUSED');
    expect(screen.getByRole('button', { name: 'Start server' })).not.toBeDisabled();
  });

  test('recovery follows a backend retry beyond 20 seconds and clears the connection banner', async () => {
    let polls = 0;
    api.getWorkloads.mockRejectedValueOnce(conn()).mockResolvedValue([w('recovered')]);
    api.getServerInfo.mockResolvedValueOnce(healthy).mockImplementation(async () => {
      polls++;
      if (polls <= 20) return { mode: 'none', starting: true };
      return { mode: 'spawned' };
    });
    render(Workloads);
    await tick(0);
    expect(screen.getByRole('alert')).toHaveTextContent('ECONNREFUSED');

    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await tick(21_000);

    expect(screen.getByRole('link', { name: 'recovered' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Stop recovered' })).toBeInTheDocument();
  });

  test('releases a stuck starting state after the recovery status deadline', async () => {
    api.getServerInfo.mockResolvedValueOnce({ mode: 'none' }).mockResolvedValue({ mode: 'none', starting: true });
    await mountWith([]);

    await fireEvent.click(screen.getByRole('button', { name: 'Start server' }));
    await tick(61_000);

    expect(screen.queryByTestId('server-starting')).toBeNull();
    expect(screen.getByRole('button', { name: 'Start server' })).not.toBeDisabled();
  });

  test('no binary: empty state links to Settings for the thv download', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'none', noBinary: true, lastError: 'thv binary not found' });
    await mountWith([]);
    await fireEvent.click(screen.getByRole('link', { name: 'Open Settings to install thv' }));
    let path = '';
    router.subscribe(r => (path = r.path))();
    expect(path).toBe('/settings');
  });

  test('connect-only: connection banner action is labelled Start server', async () => {
    api.getConfiguration.mockResolvedValue({ connectOnly: true });
    api.getWorkloads.mockRejectedValue(conn());
    render(Workloads);
    await tick(0);
    expect(screen.getByRole('alert')).toHaveTextContent('ECONNREFUSED');
    expect(screen.getByRole('button', { name: 'Start server' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  test('pending create shows progress instead of the empty state', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', creates: [{ name: 'fetch', state: 'creating' }] });
    await mountWith([]);
    expect(screen.getByTestId('create-pending')).toHaveTextContent('Creating fetch');
    expect(screen.queryByText('No MCP servers running yet')).toBeNull();
    api.getWorkloads.mockResolvedValue([w('fetch', 'starting')]);
    await tick(2000);
    expect(screen.queryByTestId('create-pending')).toBeNull();
    expect(screen.getByRole('link', { name: 'fetch' })).toBeInTheDocument();
  });

  test('failed create shows a dismissible error banner', async () => {
    api.getServerInfo.mockResolvedValue({
      mode: 'discovered',
      creates: [{ name: 'bad', state: 'failed', error: 'image pull failed' }],
    });
    await mountWith();
    expect(screen.getByTestId('create-error')).toHaveTextContent('image pull failed');
    api.getServerInfo.mockResolvedValue({ mode: 'discovered' });
    await fireEvent.click(screen.getByRole('button', { name: 'Dismiss create error for bad' }));
    expect(api.dismissCreate).toHaveBeenCalledWith('bad');
    expect(screen.queryByTestId('create-error')).toBeNull();
  });

  test('pending edit shows an edit-pending banner that clears when the edit completes', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', edits: [{ name: 'alpha', state: 'editing' }] });
    await mountWith();
    expect(screen.getByTestId('edit-pending')).toHaveTextContent('Editing alpha');
    api.getServerInfo.mockResolvedValue({ mode: 'discovered' });
    await tick(2000);
    expect(screen.queryByTestId('edit-pending')).toBeNull();
  });

  test('failed edit shows a dismissible error banner', async () => {
    api.getServerInfo.mockResolvedValue({
      mode: 'discovered',
      edits: [{ name: 'bad', state: 'failed', error: 'edit failed: simulated failure' }],
    });
    await mountWith();
    expect(screen.getByTestId('edit-error')).toHaveTextContent('edit failed: simulated failure');
    api.getServerInfo.mockResolvedValue({ mode: 'discovered' });
    await fireEvent.click(screen.getByRole('button', { name: 'Dismiss edit error for bad' }));
    expect(api.dismissEdit).toHaveBeenCalledWith('bad');
    expect(screen.queryByTestId('edit-error')).toBeNull();
  });
});

describe('Workloads table: sorting (F1-01)', () => {
  test('clicking a column header sorts ascending; clicking again reverses; aria-sort follows', async () => {
    await mountWith([remote('zeta'), w('alpha')]);

    const typeHeader = columnheader(/^Type$/);
    expect(typeHeader).toHaveAttribute('aria-sort', 'none');

    await fireEvent.click(screen.getByRole('button', { name: 'Sort by source; currently unsorted' }));
    await tick(0);
    expect(rowNames()).toEqual(['alpha', 'zeta']);
    expect(typeHeader).toHaveAttribute('aria-sort', 'ascending');
    expect(screen.getByRole('button', { name: 'Sort by source; currently asc' })).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'Sort by source; currently asc' }));
    await tick(0);
    expect(rowNames()).toEqual(['zeta', 'alpha']);
    expect(typeHeader).toHaveAttribute('aria-sort', 'descending');
    expect(columnheader(/^Name$/)).toHaveAttribute('aria-sort', 'none');
  });

  test('sorting by group and image works; name sort is the default', async () => {
    await mountWith([w('zeta', 'running', { group: 'aaa' }), w('alpha', 'running', { group: 'zzz' })]);
    expect(rowNames()).toEqual(['alpha', 'zeta']); // default: name ascending

    await fireEvent.click(screen.getByRole('button', { name: 'Sort by group; currently unsorted' }));
    await tick(0);
    expect(rowNames()).toEqual(['zeta', 'alpha']);

    await fireEvent.click(screen.getByRole('button', { name: 'Sort by name; currently unsorted' }));
    await tick(0);
    expect(rowNames()).toEqual(['alpha', 'zeta']);
    await fireEvent.click(screen.getByRole('button', { name: 'Sort by name; currently asc' }));
    await tick(0);
    expect(rowNames()).toEqual(['zeta', 'alpha']);
  });
});

describe('Workloads table: status tabs and filters (F1-02)', () => {
  test('tabs All · Running · Starting/stopping · Stopped · Needs attention exist with All active', async () => {
    await mountWith();
    expect(screen.getByRole('group', { name: 'Server status filters' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^All$/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Running' })).toHaveAttribute('aria-pressed', 'false');
    // VP-F: the selected filter alone carries the accent-selected hook (the
    // library tab tokens give every tab the same dark underline in standalone).
    expect(screen.getByRole('button', { name: /^All$/ })).toHaveClass('filter-tab-active');
    expect(screen.getByRole('button', { name: 'Running' })).not.toHaveClass('filter-tab-active');
    expect(screen.getByRole('button', { name: 'Starting / stopping' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stopped' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Needs attention' })).toBeInTheDocument();
  });

  test('clicking a tab filters rows and synchronizes the search box token', async () => {
    await mountWith([w('a'), w('b', 'stopped'), w('c', 'starting')]);

    await fireEvent.click(screen.getByRole('button', { name: 'Running' }));
    await tick(0);
    expect(rowNames()).toEqual(['a']);
    expect(searchBox()).toHaveValue('is:running');
    expect(screen.getByRole('button', { name: 'Running' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Running' })).toHaveClass('filter-tab-active');
    expect(screen.getByRole('button', { name: /^All$/ })).not.toHaveClass('filter-tab-active');

    await fireEvent.click(screen.getByRole('button', { name: 'Starting / stopping' }));
    await tick(0);
    expect(rowNames()).toEqual(['c']);
    expect(searchBox()).toHaveValue('is:transitioning');
    expect(screen.getByRole('button', { name: 'Starting / stopping' })).toHaveClass('filter-tab-active');
    expect(screen.getByRole('button', { name: 'Running' })).not.toHaveClass('filter-tab-active');

    await fireEvent.click(screen.getByRole('button', { name: /^All$/ }));
    await tick(0);
    expect(rowNames()).toHaveLength(3);
    expect(searchBox()).toHaveValue('');
    expect(screen.getByRole('button', { name: /^All$/ })).toHaveClass('filter-tab-active');
  });

  test('tab switches preserve ordinary search text; All removes only the token', async () => {
    await mountMockup();

    await fireEvent.input(searchBox(), { target: { value: 'server is:running' } });
    await tick(0);
    expect(rowNames()).toEqual(['kubernetes-server']);
    expect(searchBox()).toHaveValue('server is:running');

    await fireEvent.click(screen.getByRole('button', { name: 'Needs attention' }));
    await tick(0);
    expect(rowNames()).toContain('legacy-server');
    expect(searchBox()).toHaveValue('server is:attention');
    expect(rowNames()).not.toContain('kubernetes-server');

    await fireEvent.click(screen.getByRole('button', { name: /^All$/ }));
    await tick(0);
    expect(searchBox()).toHaveValue('server');
  });

  test('typing a status token activates the matching tab; text still filters', async () => {
    await mountWith([w('a'), w('b', 'stopped')]);

    await fireEvent.input(searchBox(), { target: { value: 'is:stopped' } });
    await tick(0);
    expect(rowNames()).toEqual(['b']);
    expect(screen.getByRole('button', { name: 'Stopped' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('contradictory tokens normalize to the last one entered', async () => {
    await mountWith([w('a'), w('b', 'stopped')]);

    await fireEvent.input(searchBox(), { target: { value: 'is:running is:stopped' } });
    await tick(0);
    expect(searchBox()).toHaveValue('is:stopped');
    expect(rowNames()).toEqual(['b']);
    expect(screen.getByRole('button', { name: 'Stopped' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('policy_stopped is Needs attention, not ordinary Stopped; unhealthy/unauthenticated too', async () => {
    await mountWith([
      w('stopped', 'stopped'),
      w('policy', 'policy_stopped'),
      w('unhealthy', 'unhealthy'),
      w('unauth', 'unauthenticated'),
    ]);

    await fireEvent.click(screen.getByRole('button', { name: 'Stopped' }));
    await tick(0);
    expect(rowNames()).toEqual(['stopped']);

    await fireEvent.click(screen.getByRole('button', { name: 'Needs attention' }));
    await tick(0);
    expect(rowNames()).toEqual(['policy', 'unauth', 'unhealthy']);
  });

  test('type filter narrows to Local container or Remote', async () => {
    await mountWith([w('local'), remote('far')]);

    await fireEvent.change(typeSelect(), { target: { value: 'local' } });
    await tick(0);
    expect(rowNames()).toEqual(['local']);

    await fireEvent.change(typeSelect(), { target: { value: 'remote' } });
    await tick(0);
    expect(rowNames()).toEqual(['far']);

    await fireEvent.change(typeSelect(), { target: { value: 'all' } });
    await tick(0);
    expect(rowNames()).toHaveLength(2);
  });

  test('group filter narrows to the selected group', async () => {
    await mountWith([w('a', 'running', { group: 'default' }), w('b', 'running', { group: 'engineering' })]);

    await fireEvent.change(groupSelect(), { target: { value: 'engineering' } });
    await tick(0);
    expect(rowNames()).toEqual(['b']);

    await fireEvent.change(groupSelect(), { target: { value: 'all' } });
    await tick(0);
    expect(rowNames()).toHaveLength(2);
  });

  test('search text matches name, group, type and image/upstream fields', async () => {
    await mountWith([w('kubernetes-server', 'running', { group: 'engineering' }), remote('docs')]);

    await fireEvent.input(searchBox(), { target: { value: 'engineering' } });
    await tick(0);
    expect(rowNames()).toEqual(['kubernetes-server']);

    await fireEvent.input(searchBox(), { target: { value: 'remote' } });
    await tick(0);
    expect(rowNames()).toEqual(['docs']);

    await fireEvent.input(searchBox(), { target: { value: 'img/kubernetes-server' } });
    await tick(0);
    expect(rowNames()).toEqual(['kubernetes-server']);
  });

  test('per-tab empty states match the mockup copy', async () => {
    await mountWith([w('a', 'stopped'), w('b', 'stopped')]);

    await fireEvent.click(screen.getByRole('button', { name: 'Starting / stopping' }));
    await tick(0);
    expect(screen.getByTestId('filter-empty')).toHaveTextContent('No starting or stopping MCP servers.');

    await fireEvent.click(screen.getByRole('button', { name: 'Running' }));
    await tick(0);
    expect(screen.getByTestId('filter-empty')).toHaveTextContent('No running MCP servers.');

    await fireEvent.click(screen.getByRole('button', { name: 'Needs attention' }));
    await tick(0);
    expect(screen.getByTestId('filter-empty')).toHaveTextContent('No servers needing attention MCP servers.');
  });

  test('clearing an empty result resets search, status, type and group filters', async () => {
    await mountWith([w('a', 'running', { group: 'default' }), w('b', 'stopped', { group: 'engineering' })]);

    await fireEvent.click(screen.getByRole('button', { name: 'Stopped' }));
    await fireEvent.input(searchBox(), { target: { value: 'is:stopped nomatch' } });
    await fireEvent.change(typeSelect(), { target: { value: 'remote' } });
    await fireEvent.change(groupSelect(), { target: { value: 'engineering' } });
    await tick(0);
    expect(screen.getByTestId('filter-empty')).toHaveTextContent('No matching MCP servers.');

    await fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
    await tick(0);
    expect(searchBox()).toHaveValue('');
    expect(typeSelect()).toHaveValue('all');
    expect(groupSelect()).toHaveValue('all');
    expect(screen.getByRole('button', { name: 'All', pressed: true })).toBeInTheDocument();
    expect(rowNames()).toEqual(['a', 'b']);
  });

  test('type/group excluding everything on the All tab shows the generic filters message', async () => {
    await mountWith([w('a')]);

    await fireEvent.change(typeSelect(), { target: { value: 'remote' } });
    await tick(0);
    expect(screen.getByTestId('filter-empty')).toHaveTextContent('No MCP servers match the selected filters.');
    await fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
    expect(typeSelect()).toHaveValue('all');
    expect(rowNames()).toEqual(['a']);
  });
});

describe('Workloads table: selection model (F1-03)', () => {
  test('select-all selects only the visible rows and reports the count', async () => {
    await mountWith([w('a'), w('b', 'stopped'), w('c', 'starting')]);

    await fireEvent.input(searchBox(), { target: { value: 'is:running' } });
    await tick(0);
    expect(rowNames()).toEqual(['a']);

    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server a' }));
    await tick(0);
    expect(screen.getByTestId('selection-count')).toHaveTextContent('1 selected');
    expect(screen.getByTestId('selection-count')).not.toHaveAttribute('hidden');
    expect(screen.getByRole('checkbox', { name: 'Select server a' })).toBeChecked();
  });

  test('select-all checkbox checks all visible, unchecks all, and disables when nothing is visible', async () => {
    await mountWith([w('a'), w('b', 'stopped')]);

    const box = selectAllBox();
    expect(box).toBeEnabled();
    expect(box).not.toBeChecked();

    await fireEvent.click(box);
    await tick(0);
    expect(screen.getByRole('checkbox', { name: 'Select server a' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select server b' })).toBeChecked();
    expect(box).toBeChecked();
    expect(screen.getByTestId('selection-count')).toHaveTextContent('2 selected');

    await fireEvent.click(box);
    await tick(0);
    expect(screen.getByRole('checkbox', { name: 'Select server a' })).not.toBeChecked();
    expect(screen.getByTestId('selection-count')).toHaveAttribute('hidden');

    await fireEvent.input(searchBox(), { target: { value: 'nomatch' } });
    await tick(0);
    expect(selectAllBox()).toBeDisabled();
  });

  test('select-all shows indeterminate state for partial selection', async () => {
    await mountWith([w('a'), w('b', 'stopped')]);

    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server a' }));
    await tick(0);
    // The library Checkbox renders the partial state as its indeterminate icon
    // (it does not set the native input.indeterminate property).
    const icon = selectAllBox().closest('label')?.querySelector('svg');
    expect(icon).toHaveClass('text-[var(--pd-input-checkbox-indeterminate)]');
    expect(selectAllBox().checked).toBe(false);
    expect(screen.getByTestId('selection-count')).toHaveTextContent('1 selected');
  });

  test('select-all is disabled when filters exclude every row', async () => {
    await mountWith([w('a')]);

    await fireEvent.input(searchBox(), { target: { value: 'nomatch' } });
    await tick(0);
    expect(selectAllBox()).toBeDisabled();
  });

  test('selection survives polling', async () => {
    await mountWith();

    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server alpha' }));
    api.getWorkloads.mockResolvedValue([w('alpha'), w('beta', 'stopped')]);
    await tick(2000);
    expect(screen.getByRole('checkbox', { name: 'Select server alpha' })).toBeChecked();
    expect(screen.getByTestId('selection-count')).toHaveTextContent('1 selected');
  });

  // Stage 3 mitigation: the library Table keys rows by object identity while the
  // poll replaces workload objects wholesale; the adapter's stable row cache must
  // keep the row DOM (and the keyboard focus inside it) alive across polls.
  test('keyboard focus inside a row survives the poll (stable row reconciliation)', async () => {
    await mountWith();

    const box = screen.getByRole('checkbox', { name: 'Select server alpha' });
    box.focus();
    expect(box).toHaveFocus();

    // The poll answers with brand-new workload objects (fresh identities).
    api.getWorkloads.mockResolvedValue([{ ...w('alpha'), status: 'starting' }, w('beta', 'stopped')]);
    await tick(2000);

    expect(screen.getByRole('checkbox', { name: 'Select server alpha' })).toHaveFocus();
    expect(within(rowOf('alpha')).getByTestId('row-status')).toHaveTextContent('starting');
  });

  // FR-A review: the custom sort-header row must be ADOPTED into the library
  // Table's rowgroup, or the ARIA table has no columnheaders and the in-table
  // aria-sort context is lost.
  test('the sort-header row lives inside the ARIA table (rowgroup adoption)', async () => {
    await mountWith();

    const header = screen.getByTestId('servers-header');
    const table = header.closest('[role="table"]');
    expect(table, 'the header row must be inside the role=table subtree').not.toBeNull();
    expect(table?.getAttribute('aria-label')).toBe('MCP servers');
    const rowgroup = header.parentElement;
    expect(rowgroup?.getAttribute('role')).toBe('rowgroup');
    // The accessible table now has columnheader descendants.
    expect(within(table as HTMLElement).getAllByRole('columnheader').length).toBeGreaterThan(0);
    // The library's own (hidden) header row stays out of view but in the tree.
    expect(document.querySelectorAll('[role="table"] [role="row"]').length).toBeGreaterThan(1);
  });

  test('selection is cleared when the selected row vanishes', async () => {
    await mountWith();

    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server alpha' }));
    await tick(0);
    expect(screen.getByTestId('selection-count')).toHaveTextContent('1 selected');

    api.getWorkloads.mockResolvedValue([w('beta', 'stopped')]);
    await tick(2000);
    expect(screen.getByTestId('selection-count')).toHaveAttribute('hidden');
    expect(screen.getByRole('checkbox', { name: 'Select server beta' })).not.toBeChecked();
  });

  test('changing search, type, group or status clears the selection', async () => {
    await mountWith([w('a'), remote('far')]);

    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server a' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server far' }));
    await tick(0);
    expect(screen.getByTestId('selection-count')).toHaveTextContent('2 selected');

    await fireEvent.input(searchBox(), { target: { value: 'x' } });
    await tick(0);
    expect(screen.getByTestId('selection-count')).toHaveAttribute('hidden');

    await fireEvent.input(searchBox(), { target: { value: '' } });
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server far' }));
    await tick(0);
    expect(screen.getByTestId('selection-count')).toHaveTextContent('1 selected');
    await fireEvent.change(typeSelect(), { target: { value: 'local' } });
    await tick(0);
    expect(screen.getByTestId('selection-count')).toHaveAttribute('hidden');

    await fireEvent.change(typeSelect(), { target: { value: 'all' } });
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server far' }));
    await tick(0);
    expect(screen.getByTestId('selection-count')).toHaveTextContent('1 selected');
    await fireEvent.click(screen.getByRole('button', { name: 'Running' }));
    await tick(0);
    expect(screen.getByTestId('selection-count')).toHaveAttribute('hidden');
  });

  test('Start selected counts every selected workload except Running and Starting', async () => {
    await mountWith([
      w('running'),
      w('starting', 'starting'),
      w('stopped', 'stopped'),
      w('unhealthy', 'unhealthy'),
      remote('unauth', 'unauthenticated'),
    ]);
    const button = screen.getByTestId('start-selected');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Start selected (0)');

    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server running' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server starting' }));
    await tick(0);
    expect(button).toBeDisabled();

    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server stopped' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server unhealthy' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server unauth' }));
    await tick(0);
    expect(button).toBeEnabled();
    expect(button).toHaveTextContent('Start selected (3)');
  });

  test('Start selected forwards the eligible selection to the onBulkStart hook', async () => {
    const onBulkStart = vi.fn();
    api.getWorkloads.mockResolvedValue([w('a'), w('b', 'stopped')]);
    render(Workloads, { props: { onBulkStart } });
    await tick(0);

    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server a' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server b' }));
    await fireEvent.click(screen.getByTestId('start-selected'));
    expect(onBulkStart).toHaveBeenCalledTimes(1);
    const targets = onBulkStart.mock.calls[0][0] as Workload[];
    expect(targets.map(t => t.name)).toEqual(['b']);
    // A custom hook replaces the built-in preview flow, it does not stack on top of it.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.bulkStartWorkloads).not.toHaveBeenCalled();
  });

  test('Start selected with no hook opens the built-in preview dialog', async () => {
    await mountWith([w('a', 'stopped')]);
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Select server a' }));
    await fireEvent.click(screen.getByTestId('start-selected'));
    const dialog = screen.getByRole('dialog', { name: 'Start selected servers?' });
    expect(within(dialog).getByRole('button', { name: 'Start' })).toBeInTheDocument();
    // Nothing starts until the single confirm.
    expect(api.bulkStartWorkloads).not.toHaveBeenCalled();
  });
});

describe('Workloads table: row actions and ⋮ menu (F1-04)', () => {
  test('non-stopped rows show Stop; stopped rows show Start (mockup behavior)', async () => {
    await mountWith([w('running'), w('stopped', 'stopped'), w('unhealthy', 'unhealthy')]);

    expect(screen.getByRole('button', { name: 'Stop running' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start stopped' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop unhealthy' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start unhealthy' })).toBeNull();
  });

  test('⋮ menu offers the details link and the separated, last delete action', async () => {
    await mountWith();
    await fireEvent.click(screen.getByRole('button', { name: 'More actions for alpha' }));

    const menu = screen.getByRole('menu');
    expect(menu).toHaveAttribute('aria-label', 'Actions for alpha');
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map(i => i.textContent)).toEqual(['View logs', 'Open container', 'Container logs', 'Delete server…']);
    expect(items[3]).toHaveAttribute('aria-label', 'Delete alpha');
  });

  test('View logs navigates to the detail page', async () => {
    await mountWith();
    await fireEvent.click(screen.getByRole('button', { name: 'More actions for alpha' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'View logs' }));
    let path = '';
    router.subscribe(r => (path = r.path))();
    expect(path).toBe('/workloads/alpha');
  });
});

describe('Workloads table: native container links in the ⋮ menu (CL)', () => {
  test('container-backed rows offer Open container and Container logs; remote rows never do', async () => {
    await mountWith([w('alpha'), remote('echo')]);

    await fireEvent.click(screen.getByRole('button', { name: 'More actions for alpha' }));
    expect(screen.getByRole('menuitem', { name: 'Open container' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Container logs' })).toBeInTheDocument();
    // Remote workloads have no local MCP container: the entries are absent, not disabled.
    await fireEvent.click(document.body);
    await fireEvent.click(screen.getByRole('button', { name: 'More actions for echo' }));
    expect(screen.queryByRole('menuitem', { name: 'Open container' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Container logs' })).toBeNull();
  });

  test('Open container and Container logs call openContainerView with the row name and view', async () => {
    await mountWith([w('alpha')]);

    await fireEvent.click(screen.getByRole('button', { name: 'More actions for alpha' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Open container' }));
    await tick(0);
    expect(api.openContainerView).toHaveBeenCalledExactlyOnceWith('alpha', 'container');

    await fireEvent.click(screen.getByRole('button', { name: 'More actions for alpha' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Container logs' }));
    await tick(0);
    expect(api.openContainerView).toHaveBeenLastCalledWith('alpha', 'logs');
    expect(api.openContainerView).toHaveBeenCalledTimes(2);
  });

  test('a failed navigation surfaces the typed error through the row-error pattern', async () => {
    api.openContainerView.mockRejectedValue({
      name: 'ToolHiveContainerNavigationError',
      message: 'workload alpha has no matching container in Podman Desktop',
    });
    await mountWith([w('alpha')]);

    await fireEvent.click(screen.getByRole('button', { name: 'More actions for alpha' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Open container' }));

    await waitFor(() =>
      expect(screen.getByTestId('row-error')).toHaveTextContent(
        'workload alpha has no matching container in Podman Desktop',
      ),
    );
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    // The row keeps its actions: the failure is transient row state, never a modal.
    expect(rowNames()).toHaveLength(1);
  });

  test('a successful navigation shows no row error', async () => {
    await mountWith([w('alpha')]);

    await fireEvent.click(screen.getByRole('button', { name: 'More actions for alpha' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Open container' }));
    await tick(0);

    expect(api.openContainerView).toHaveBeenCalledExactlyOnceWith('alpha', 'container');
    expect(screen.queryByTestId('row-error')).toBeNull();
  });
});

describe('Workloads table: status ⓘ popover (F1-05)', () => {
  test('rows with status_context show ⓘ that reveals the context and links to details', async () => {
    await mountWith([
      w('atlassian', 'unhealthy', { status_context: 'Local workload health check failed; restart required.' }),
    ]);

    await fireEvent.click(screen.getByTestId('status-info'));
    const panel = screen.getByTestId('status-popover');
    expect(panel).toHaveTextContent('Local workload health check failed; restart required.');
    expect(panel).toHaveTextContent('unhealthy');
    expect(screen.getByRole('link', { name: 'View details →' })).toHaveAttribute('href', '/workloads/atlassian');
  });

  test('the ⓘ popover link navigates to the detail page', async () => {
    await mountWith([w('a', 'error', { status_context: 'Failed.' })]);

    await fireEvent.click(screen.getByTestId('status-info'));
    await fireEvent.click(screen.getByRole('link', { name: 'View details →' }));
    let path = '';
    router.subscribe(r => (path = r.path))();
    expect(path).toBe('/workloads/a');
  });

  test('rows without status_context render no ⓘ', async () => {
    await mountWith([w('kubernetes-server'), w('playwright', 'stopped')]);

    expect(screen.queryByTestId('status-info')).toBeNull();
  });
});

describe('Bulk start flow (F2)', () => {
  test('Start selected opens the preview dialog with the eligible/skipped split', async () => {
    await mountWith([
      w('alpha', 'running'),
      w('begin', 'starting'),
      w('gamma', 'stopped'),
      w('delta', 'unhealthy'),
      remote('echo', 'unauthenticated'),
    ]);

    const dialog = await openBulkDialog(['alpha', 'begin', 'gamma', 'delta', 'echo']);

    expect(within(dialog).getByText('Start 3 selected MCP servers through ToolHive?')).toBeInTheDocument();
    expect(within(dialog).getByText('Will start (3)')).toBeInTheDocument();
    expect(within(dialog).getByText('Skipped — already running or starting (2)')).toBeInTheDocument();
    const items = within(dialog).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    // Eligible, in table order, with their exact backend statuses (never remapped).
    expect(items[0]).toHaveTextContent('delta');
    expect(items[0]).toHaveTextContent('unhealthy');
    expect(items[1]).toHaveTextContent('echo');
    expect(items[1]).toHaveTextContent('unauthenticated');
    expect(items[2]).toHaveTextContent('gamma');
    expect(items[2]).toHaveTextContent('stopped');
    // Skipped with their reason: the status itself.
    expect(items[3]).toHaveTextContent('alpha');
    expect(items[3]).toHaveTextContent('running');
    expect(items[4]).toHaveTextContent('begin');
    expect(items[4]).toHaveTextContent('starting');
    // An accepted request never proves authentication or health (spec honesty).
    expect(within(dialog).getByText(/does not prove authentication or health/)).toBeInTheDocument();
  });

  test('one confirm issues a single bulkStartWorkloads call with the eligible names', async () => {
    await mountWith([w('gamma', 'stopped'), w('delta', 'unhealthy')]);
    const dialog = await openBulkDialog(['gamma', 'delta']);

    api.bulkStartWorkloads.mockResolvedValue([
      { name: 'delta', accepted: true },
      { name: 'gamma', accepted: true },
    ]);
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Start' }));
    await tick(0);

    expect(api.bulkStartWorkloads).toHaveBeenCalledTimes(1);
    expect(api.bulkStartWorkloads).toHaveBeenCalledWith(['delta', 'gamma']);
    // No second confirmation anywhere: the dialog is gone and the results callout took over.
    expect(screen.queryByRole('dialog')).toBeNull();
    const callout = screen.getByTestId('bulk-start-feedback');
    expect(callout).toHaveTextContent('Start requests finished: 2 accepted, 0 failed.');
    expect(callout).toHaveTextContent('delta: Start request issued — starting.');
    expect(callout).toHaveTextContent('gamma: Start request issued — starting.');
  });

  test('the callout sits between the toolbar and the status tabs (mockup placement)', async () => {
    await mountWith([w('gamma', 'stopped')]);
    const dialog = await openBulkDialog(['gamma']);
    api.bulkStartWorkloads.mockResolvedValue([{ name: 'gamma', accepted: true }]);
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Start' }));
    await tick(0);

    const callout = screen.getByTestId('bulk-start-feedback');
    const search = screen.getByRole('searchbox', { name: 'Search MCP servers' });
    const filters = screen.getByRole('group', { name: 'Server status filters' });
    expect(search.compareDocumentPosition(callout)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(callout.compareDocumentPosition(filters)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  test('start-selected stays disabled while the bulk run is in flight', async () => {
    await mountWith([w('gamma', 'stopped')]);
    const dialog = await openBulkDialog(['gamma']);

    let resolveBulk!: (results: BulkStartResult[]) => void;
    api.bulkStartWorkloads.mockReturnValue(new Promise<BulkStartResult[]>(resolve => (resolveBulk = resolve)));
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Start' }));
    await tick(0);

    expect(screen.getByTestId('bulk-start-feedback')).toHaveTextContent('Starting 1 selected server…');
    expect(screen.getByTestId('start-selected')).toBeDisabled();

    resolveBulk([{ name: 'gamma', accepted: true }]);
    await tick(0);
    expect(screen.getByTestId('start-selected')).toBeEnabled();
  });

  test('cancel closes the dialog and keeps the selection', async () => {
    await mountWith([w('alpha', 'running'), w('gamma', 'stopped')]);
    const dialog = await openBulkDialog(['alpha', 'gamma']);

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await tick(0);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Select server alpha' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select server gamma' })).toBeChecked();
    expect(screen.getByTestId('selection-count')).toHaveTextContent('2 selected');
    expect(api.bulkStartWorkloads).not.toHaveBeenCalled();
  });

  test('end-to-end via the mock client: all-success run, follow-up status from the poll', async () => {
    // startFailures is passed explicitly: the mock's DEFAULT now scripts the mockup's
    // illustrative atlassian failure (VP-B / visual-pass-1 MCP Servers #4), so the
    // all-success path opts out of it.
    await mountMockClient({ startFailures: {} });
    const dialog = await openBulkDialog(['atlassian', 'playwright']);

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Start' }));
    await tick(0);

    const callout = screen.getByTestId('bulk-start-feedback');
    expect(callout).toHaveTextContent('Start requests finished: 2 accepted, 0 failed.');
    expect(callout).toHaveTextContent('atlassian: Start request issued — starting.');
    expect(callout).toHaveTextContent('playwright: Start request issued — starting.');
    // ACCEPTED ≠ RUNNING: the callout never claims running — the table poll does.
    expect(callout).not.toHaveTextContent(/is now running/i);

    // The poll observes starting → running in the table's normal status column.
    await tick(2000);
    expect(within(rowOf('atlassian')).getByTestId('row-status')).toHaveTextContent('running');
    expect(within(rowOf('playwright')).getByTestId('row-status')).toHaveTextContent('running');
  });

  test('partial failure via the startFailures knob: accepted and failed both render, nothing aborts', async () => {
    await mountMockClient({
      startFailures: {
        atlassian: {
          status: 400,
          message: 'POST /api/v1beta/workloads/atlassian/restart failed: 400 unhealthy workload',
        },
      },
    });
    const dialog = await openBulkDialog(['atlassian', 'playwright']);

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Start' }));
    await tick(0);

    const callout = screen.getByTestId('bulk-start-feedback');
    expect(callout).toHaveTextContent('Start requests finished: 1 accepted, 1 failed.');
    expect(callout).toHaveTextContent(
      'atlassian: POST /api/v1beta/workloads/atlassian/restart failed: 400 unhealthy workload',
    );
    // The sibling still ran.
    expect(callout).toHaveTextContent('playwright: Start request issued — starting.');
    // The failed item was not started: its row keeps the exact backend status.
    await tick(2000);
    expect(within(rowOf('atlassian')).getByTestId('row-status')).toHaveTextContent('unhealthy');
    expect(within(rowOf('playwright')).getByTestId('row-status')).toHaveTextContent('running');
  });

  test('a workload that vanishes before confirm yields a per-item 404 without aborting siblings', async () => {
    // startFailures passed explicitly for the same reason as the all-success test: the
    // sibling here must be accepted, which the mockup's default atlassian failure would mask.
    const client = await mountMockClient({ startFailures: {} });
    const dialog = await openBulkDialog(['atlassian', 'playwright']);

    // playwright (stopped) disappears from the backend before the confirm is issued.
    await client.deleteWorkload('playwright');

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Start' }));
    await tick(0);

    const callout = screen.getByTestId('bulk-start-feedback');
    expect(callout).toHaveTextContent('Start requests finished: 1 accepted, 1 failed.');
    expect(callout).toHaveTextContent('playwright: workload playwright not found');
    expect(callout).toHaveTextContent('atlassian: Start request issued — starting.');
  });

  test('a whole-call rejection (no server) surfaces the existing error banner', async () => {
    await mountWith([w('gamma', 'stopped')]);
    const dialog = await openBulkDialog(['gamma']);

    api.bulkStartWorkloads.mockRejectedValue(new ToolHiveNoServerError());
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Start' }));
    await tick(0);

    expect(screen.getByRole('alert')).toHaveTextContent('Cannot reach ToolHive');
    expect(screen.getByRole('alert')).toHaveTextContent('no toolhive server');
    expect(screen.queryByTestId('bulk-start-feedback')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('the results callout is dismissible', async () => {
    await mountWith([w('gamma', 'stopped')]);
    const dialog = await openBulkDialog(['gamma']);
    api.bulkStartWorkloads.mockResolvedValue([{ name: 'gamma', accepted: true }]);
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Start' }));
    await tick(0);

    await fireEvent.click(screen.getByRole('button', { name: 'Dismiss bulk start feedback' }));
    expect(screen.queryByTestId('bulk-start-feedback')).toBeNull();
    // Dismissal does not disturb the table.
    expect(screen.getByRole('link', { name: 'gamma' })).toBeInTheDocument();
  });

  test('the dialog is unreachable while the eligible count is zero', async () => {
    await mountWith([w('alpha', 'running'), w('begin', 'starting')]);
    await selectServers(['alpha', 'begin']);

    const button = screen.getByTestId('start-selected');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Start selected (0)');
    // fireEvent dispatches on disabled elements too; the hook itself must guard.
    await fireEvent.click(button);
    await tick(0);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.bulkStartWorkloads).not.toHaveBeenCalled();
  });
});

describe('Workload edit & groups entry points (F5)', () => {
  /** ServerInfo advertising every capability, optionally overridden. */
  const caps = (over: Partial<ToolHiveCapabilities> = {}): ServerInfo => ({
    mode: 'discovered',
    capabilities: {
      packages: true,
      secrets: true,
      volumes: true,
      networkProfiles: true,
      podmanHostAccess: true,
      workloadEdit: true,
      groups: true,
      remoteAuth: true,
      registryAuth: true,
      ...over,
    },
  });

  async function openEditDialog(name: string) {
    await fireEvent.click(screen.getByRole('button', { name: `More actions for ${name}` }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Edit configuration…' }));
    await tick(0);
    await tick(0);
    return screen.getByTestId('edit-configuration-dialog');
  }

  test('⋮ menu shows Edit configuration… first when the workloadEdit capability is on', async () => {
    api.getServerInfo.mockResolvedValue(caps());
    await mountWith([w('alpha')]);

    await fireEvent.click(screen.getByRole('button', { name: 'More actions for alpha' }));
    const items = within(screen.getByRole('menu')).getAllByRole('menuitem');
    expect(items.map(i => i.textContent)).toEqual([
      'Edit configuration…',
      'View logs',
      'Open container',
      'Container logs',
      'Delete server…',
    ]);
  });

  test('⋮ menu hides the edit entry when the workloadEdit capability is off', async () => {
    api.getServerInfo.mockResolvedValue(caps({ workloadEdit: false }));
    await mountWith([w('alpha')]);

    await fireEvent.click(screen.getByRole('button', { name: 'More actions for alpha' }));
    expect(screen.queryByRole('menuitem', { name: 'Edit configuration…' })).toBeNull();
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual([
      'View logs',
      'Open container',
      'Container logs',
      'Delete server…',
    ]);
  });

  test('⋮ menu hides the edit entry when no capabilities are advertised', async () => {
    await mountWith([w('alpha')]);

    await fireEvent.click(screen.getByRole('button', { name: 'More actions for alpha' }));
    expect(screen.queryByRole('menuitem', { name: 'Edit configuration…' })).toBeNull();
  });

  test('Manage groups appears in the toolbar only when the groups capability is on', async () => {
    api.getServerInfo.mockResolvedValue(caps());
    await mountWith();
    expect(screen.getByTestId('manage-groups')).toHaveTextContent('Manage groups');
  });

  test('Manage groups is absent when the groups capability is off', async () => {
    api.getServerInfo.mockResolvedValue(caps({ groups: false }));
    await mountWith();
    expect(screen.queryByTestId('manage-groups')).toBeNull();
  });

  test('Manage groups is absent when no capabilities are advertised', async () => {
    await mountWith();
    expect(screen.queryByTestId('manage-groups')).toBeNull();
  });

  test('Edit configuration… opens the edit dialog for that row', async () => {
    useMockClient();
    render(Workloads);
    await tick(0);

    const dialog = await openEditDialog('github');

    expect(dialog).toBeInTheDocument();
    expect(api.getWorkloadConfig).toHaveBeenCalledWith('github');
  });

  test('a running workload edit requires the downtime acknowledgement; kick-off closes the dialog and the poll shows starting → running', async () => {
    useMockClient();
    render(Workloads);
    await tick(0);

    await openEditDialog('kubernetes-server');
    const submitButton = screen.getByTestId('edit-submit');
    expect(submitButton).toBeDisabled();
    expect(screen.getByTestId('edit-acknowledgement')).toHaveTextContent(/kubernetes-server is running/i);

    await fireEvent.click(screen.getByTestId('edit-acknowledgement').querySelector('input') as HTMLInputElement);
    expect(submitButton).toBeEnabled();
    // Group assignment rides on the edit (picker backed by listGroups, never free text).
    const groupSelect = within(screen.getByTestId('edit-configuration-dialog')).getByLabelText('Group');
    expect((groupSelect as HTMLSelectElement).value).toBe('engineering');
    await fireEvent.change(groupSelect, { target: { value: 'default' } });
    await fireEvent.click(submitButton);
    await tick(0);

    expect(api.updateWorkload).toHaveBeenCalledTimes(1);
    const request = (api.updateWorkload.mock.calls[0] as [string, UpdateWorkloadRequest])[1];
    expect('name' in request).toBe(false);
    expect(request.group).toBe('default');
    expect(request.network_isolation).toBe(true); // ALWAYS explicit
    expect(screen.queryByTestId('edit-configuration-dialog')).toBeNull();
    // KICK-OFF ≠ RUNNING: the table poll observes starting → running with the new group.
    await tick(2000);
    expect(within(rowOf('kubernetes-server')).getByTestId('row-status')).toHaveTextContent('running');
    expect(rowOf('kubernetes-server')).not.toHaveTextContent('engineering');
  });

  test('a stopped workload edit needs no downtime acknowledgement', async () => {
    useMockClient();
    render(Workloads);
    await tick(0);

    await openEditDialog('playwright');

    expect(screen.queryByTestId('edit-acknowledgement')).toBeNull();
    expect(screen.getByTestId('edit-submit')).toBeEnabled();
  });

  test('an edit kicked off from the dialog surfaces the edit-pending banner, then clears on success', async () => {
    useMockClient({ transitionDelayMs: 300 });
    render(Workloads);
    await tick(0);

    await openEditDialog('playwright');
    await fireEvent.click(screen.getByTestId('edit-submit'));
    await tick(0);

    // Kick-off closes the dialog; the banner tracks the in-flight edit (image-pull phase).
    expect(screen.queryByTestId('edit-configuration-dialog')).toBeNull();
    expect(screen.getByTestId('edit-pending')).toHaveTextContent('Editing playwright');
    // The workload keeps its pre-edit status until the edit is accepted.
    expect(within(rowOf('playwright')).getByTestId('row-status')).toHaveTextContent('stopped');
    await tick(2000); // next poll: the entry dropped at acceptance, the swap is under way
    expect(screen.queryByTestId('edit-pending')).toBeNull();
    await tick(2000);
    expect(within(rowOf('playwright')).getByTestId('row-status')).toHaveTextContent('running');
  });

  test('a failed edit from the dialog surfaces the dismissible edit-error banner', async () => {
    useMockClient({ editOutcome: 'fail' });
    render(Workloads);
    await tick(0);

    await openEditDialog('playwright');
    await fireEvent.click(screen.getByTestId('edit-submit'));
    await tick(0);
    expect(screen.queryByTestId('edit-configuration-dialog')).toBeNull();

    await tick(2000); // the failed entry arrives with the next poll
    expect(screen.getByTestId('edit-error')).toHaveTextContent('edit failed: simulated failure');
    await fireEvent.click(screen.getByRole('button', { name: 'Dismiss edit error for playwright' }));
    expect(api.dismissEdit).toHaveBeenCalledWith('playwright');
    expect(screen.queryByTestId('edit-error')).toBeNull();
  });

  test('a kick-off rejection shows the error in the dialog — no RPC-timeout special case remains', async () => {
    useMockClient();
    render(Workloads);
    await tick(0);

    await openEditDialog('playwright');
    api.updateWorkload.mockRejectedValueOnce(new Error('Timeout'));
    await fireEvent.click(screen.getByTestId('edit-submit'));
    await tick(0);

    expect(screen.getByTestId('edit-error')).toHaveTextContent('Timeout');
    expect(screen.queryByTestId('edit-timeout-note')).toBeNull();
    expect(screen.getByTestId('edit-configuration-dialog')).toBeInTheDocument();
  });

  test('Manage groups opens the modal: member counts derive from the live list, create and delete flow through', async () => {
    useMockClient();
    render(Workloads);
    await tick(0);

    await fireEvent.click(screen.getByTestId('manage-groups'));
    await tick(0);

    const dialog = screen.getByTestId('groups-dialog');
    expect(api.listGroups).toHaveBeenCalled();
    expect(
      within(dialog)
        .getAllByTestId('group-row')
        .map(r => r.getAttribute('data-name')),
    ).toEqual(['default', 'engineering']);
    // Member counts are derived from the live list, not the group object (spike §2.1).
    expect(within(dialog).getAllByTestId('group-member-count')[0]).toHaveTextContent('7 MCP servers');
    expect(within(dialog).getAllByTestId('group-member-count')[1]).toHaveTextContent('5 MCP servers');

    // Create: the new group appears immediately.
    await fireEvent.input(within(dialog).getByLabelText('Group name'), { target: { value: 'qa' } });
    await fireEvent.click(within(dialog).getByTestId('create-group'));
    await tick(0);
    expect(
      within(dialog)
        .getAllByTestId('group-row')
        .map(r => r.getAttribute('data-name')),
    ).toContain('qa');

    // Delete (keep-servers path): the confirm makes the with-workloads choice explicit.
    const engineering = within(dialog)
      .getAllByTestId('group-row')
      .find(r => r.getAttribute('data-name') === 'engineering') as HTMLElement;
    await fireEvent.click(within(engineering).getByTestId('delete-group'));
    expect(screen.getByTestId('group-delete-confirm')).toHaveTextContent(/move 5 member MCP servers/i);
    await fireEvent.click(screen.getByTestId('confirm-delete-group'));
    await tick(0);
    expect(api.deleteGroup).toHaveBeenCalledWith('engineering', false);
    expect(
      within(dialog)
        .getAllByTestId('group-row')
        .map(r => r.getAttribute('data-name')),
    ).not.toContain('engineering');
  });

  test('deleting the default group through the modal surfaces the typed 400', async () => {
    useMockClient();
    render(Workloads);
    await tick(0);

    await fireEvent.click(screen.getByTestId('manage-groups'));
    await tick(0);

    const dialog = screen.getByTestId('groups-dialog');
    const defaultRow = within(dialog)
      .getAllByTestId('group-row')
      .find(r => r.getAttribute('data-name') === 'default') as HTMLElement;
    await fireEvent.click(within(defaultRow).getByTestId('delete-group'));
    await fireEvent.click(screen.getByTestId('confirm-delete-group'));
    await tick(0);

    expect(within(dialog).getByTestId('group-delete-error')).toHaveTextContent('cannot delete group default');
    // The rejection keeps the confirmation open: nothing was deleted.
    expect(screen.getByTestId('group-delete-confirm')).toBeInTheDocument();
  });
});

describe('Add server CTA (F7)', () => {
  test('the header CTA opens the shared Add MCP server dialog and Cancel closes it', async () => {
    await mountWith();
    await fireEvent.click(screen.getByRole('button', { name: /add server/i }));
    await tick(0);
    const dialog = screen.getByRole('dialog', { name: 'Add MCP server' });
    expect(dialog).toHaveTextContent('One shared workflow: Registry, Local image/package, or Remote URL.');
    expect(within(dialog).getByRole('button', { name: 'Review configuration' })).toBeInTheDocument();

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await tick(0);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('the CTA is disabled while there is no ToolHive server', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'none' });
    await mountWith([]);
    expect(screen.getByRole('button', { name: /add server/i })).toBeDisabled();
  });

  test('a local reference continues into the onAddServer hook as the image prefill', async () => {
    const onAddServer = vi.fn();
    api.getWorkloads.mockResolvedValue([w('alpha')]);
    render(Workloads, { props: { onAddServer } });
    await tick(0);

    await fireEvent.click(screen.getByRole('button', { name: /add server/i }));
    await fireEvent.input(screen.getByLabelText(/image, package, or upstream url/i), {
      target: { value: 'mcp/fetch' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    await tick(0);

    expect(onAddServer).toHaveBeenCalledExactlyOnceWith({ image: 'mcp/fetch' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('the remote source submits a url-based create and follows progress on MCP Servers (RI)', async () => {
    const onAddServer = vi.fn();
    api.getWorkloads.mockResolvedValue([w('alpha')]);
    api.createWorkload.mockResolvedValue({ name: 'mcp-example-test' });
    render(Workloads, { props: { onAddServer } });
    await tick(0);

    await fireEvent.click(screen.getByRole('button', { name: /add server/i }));
    // The Add-server dialog's source type is the library Dropdown (button/popup): open it
    // via the labelled trigger and click the option (fireEvent.change cannot reach it).
    await fireEvent.click(screen.getByLabelText('Server type'));
    await fireEvent.click(screen.getByRole('button', { name: 'Remote URL' }));
    await fireEvent.input(screen.getByLabelText(/image, package, or upstream url/i), {
      target: { value: 'https://mcp.example.test/mcp' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    await tick(0);

    // The create request carries url (no image); the name is derived from the URL's host.
    expect(api.createWorkload).toHaveBeenCalledExactlyOnceWith({
      name: 'mcp-example-test',
      url: 'https://mcp.example.test/mcp',
      transport: 'streamable-http',
    });
    // Post-submit matches the other install paths: the create-pending banner lives on MCP Servers.
    let path = '';
    router.subscribe(r => (path = r.path))();
    expect(path).toBe('/');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onAddServer).not.toHaveBeenCalled();
  });
});
