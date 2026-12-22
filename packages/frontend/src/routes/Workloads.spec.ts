import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { router } from 'tinro';
import Workloads from './Workloads.svelte';
import { resetSessionState } from '../lib/session';
import {
  ToolHiveApiError,
  ToolHiveConnectionError,
  ToolHiveNoServerError,
  type ServerInfo,
  type Workload,
} from '/@shared/src/types';

const api = vi.hoisted(() => ({
  getWorkloads: vi.fn(),
  getWorkloadStatus: vi.fn(),
  stopWorkload: vi.fn(),
  startWorkload: vi.fn(),
  deleteWorkload: vi.fn(),
  finalizeDelete: vi.fn(),
  getServerInfo: vi.fn(),
  startServer: vi.fn(),
  getConfiguration: vi.fn(),
  dismissCreate: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

const w = (name: string, status = 'running'): Workload => ({
  name,
  package: `img/${name}`,
  status,
  url: `http://x/${name}`,
  group: 'default',
});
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

beforeEach(() => {
  vi.useFakeTimers();
  resetSessionState();
  Object.values(api).forEach(f => f.mockReset());
  api.getServerInfo.mockResolvedValue(healthy);
  api.stopWorkload.mockResolvedValue(undefined);
  api.startWorkload.mockResolvedValue(undefined);
  api.startServer.mockResolvedValue({ starting: true });
  api.getConfiguration.mockResolvedValue({ connectOnly: false });
  api.dismissCreate.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Workloads', () => {
  test('presents the route as MCP Servers with MCP-oriented table headings', async () => {
    await mountWith();

    expect(screen.getByRole('heading', { name: 'MCP Servers', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'MCP Server' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Image' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Package' })).toBeNull();
  });

  test('renders workloads from api', async () => {
    await mountWith();
    expect(screen.getAllByTestId('workload-row')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'alpha' })).toHaveAttribute('href', '/workloads/alpha');
    expect(screen.getByText('img/alpha')).toBeInTheDocument();
  });

  test('keeps workload rows alphabetically ordered across refreshes', async () => {
    api.getWorkloads
      .mockResolvedValueOnce([w('zeta'), w('alpha')])
      .mockResolvedValueOnce([w('beta'), w('zeta'), w('alpha')]);
    render(Workloads);
    await tick(0);

    const rowNames = () => screen.getAllByTestId('workload-row').map(row => row.getAttribute('data-name'));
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

  test('renders starting status as pending badge (Review Focus 3)', async () => {
    await mountWith([w('a', 'starting')]);
    expect(screen.getByTestId('status-badge')).toHaveClass('status-pending');
  });

  test('renders unknown status as grey badge with raw text', async () => {
    await mountWith([w('a', 'error')]);
    const b = screen.getByTestId('status-badge');
    expect(b).toHaveClass('status-grey');
    expect(b).toHaveTextContent('error');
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

  test('delete asks for confirmation', async () => {
    await mountWith();
    await fireEvent.click(screen.getByRole('button', { name: 'Delete alpha' }));
    expect(api.deleteWorkload).not.toHaveBeenCalled();
    api.deleteWorkload.mockResolvedValue({ stopIssued: true });
    api.getWorkloadStatus.mockResolvedValue({ status: 'running' });
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm delete alpha' }));
    expect(api.deleteWorkload).toHaveBeenCalledWith('alpha');
  });

  test('cancel restores the row', async () => {
    await mountWith();
    await fireEvent.click(screen.getByRole('button', { name: 'Delete alpha' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel delete alpha' }));
    expect(screen.getByRole('button', { name: 'Delete alpha' })).toBeInTheDocument();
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
    await fireEvent.click(screen.getByRole('button', { name: 'Delete alpha' }));
    api.getWorkloads.mockResolvedValue([{ ...w('alpha'), status: 'starting' }, w('beta', 'stopped')]);
    await tick(2000);
    expect(screen.getByRole('button', { name: 'Confirm delete alpha' })).toBeInTheDocument();
  });

  // The confirm <button> and its role="group" wrapper both carried
  // aria-label="Confirm delete alpha". Existing tests scope to role=button so
  // they passed, but assistive tech announces the name twice and any lookup by
  // accessible name alone resolves the group (document order) and clicks nothing.
  test('confirm delete accessible name is unique across roles', async () => {
    await mountWith();
    await fireEvent.click(screen.getByRole('button', { name: 'Delete alpha' }));
    expect(screen.getAllByLabelText('Confirm delete alpha')).toHaveLength(1);
    expect(screen.getByLabelText('Confirm delete alpha').tagName).toBe('BUTTON');
  });

  test('keyed state dropped for vanished rows', async () => {
    await mountWith();
    await fireEvent.click(screen.getByRole('button', { name: 'Delete alpha' }));
    api.getWorkloads.mockResolvedValue([w('beta', 'stopped')]);
    await tick(2000);
    expect(screen.queryByRole('button', { name: 'Confirm delete alpha' })).toBeNull();
    api.getWorkloads.mockResolvedValue([w('alpha'), w('beta', 'stopped')]);
    await tick(2000);
    expect(screen.getByRole('button', { name: 'Delete alpha' })).toBeInTheDocument(); // not confirming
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
    await fireEvent.click(screen.getByRole('button', { name: 'Delete alpha' }));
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
    await fireEvent.click(screen.getByRole('button', { name: 'Delete alpha' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm delete alpha' }));
    await tick(32000);
    const row = screen.getByTestId('row-error');
    expect(within(row).getByText(/did not reach stopped within 30s/)).toBeInTheDocument();
    expect(api.finalizeDelete).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.getAllByTestId('workload-row')).toHaveLength(2);
  });

  test('failed stop surfaces transient row error', async () => {
    await mountWith();
    api.stopWorkload.mockRejectedValue(new Error('stop blew up'));
    await fireEvent.click(screen.getByRole('button', { name: 'Stop alpha' }));
    await waitFor(() => expect(screen.getByTestId('row-error')).toHaveTextContent('stop blew up'));
    expect(screen.getAllByTestId('workload-row')).toHaveLength(2);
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
    await fireEvent.click(screen.getByRole('button', { name: 'Delete beta' }));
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
    await fireEvent.click(screen.getByRole('button', { name: 'Delete alpha' }));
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
});
