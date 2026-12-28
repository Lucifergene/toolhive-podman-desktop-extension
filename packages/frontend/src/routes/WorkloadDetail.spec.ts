import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { router } from 'tinro';
import type { Workload } from '/@shared/src/types';
import { ToolHiveConnectionError } from '/@shared/src/types';
import WorkloadDetail from './WorkloadDetail.svelte';

const api = vi.hoisted(() => ({
  getWorkloads: vi.fn(),
  getWorkloadStatus: vi.fn(),
  getWorkloadConfig: vi.fn(),
  getLogs: vi.fn(),
  getProxyLogs: vi.fn(),
  getServerInfo: vi.fn(),
  updateWorkload: vi.fn(),
  restartWorkload: vi.fn(),
  listGroups: vi.fn(),
  listSecretKeys: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

const localWorkload = (overrides: Partial<Workload> = {}): Workload => ({
  name: 'slack',
  package: 'img/slack',
  status: 'running',
  url: 'http://127.0.0.1:61863/mcp',
  port: 61863,
  group: 'default',
  transport_type: 'stdio',
  proxy_mode: 'streamable-http',
  created_at: '2026-12-01T14:37:41.399785+05:30',
  started_at: '0001-01-01T00:00:00Z',
  ...overrides,
});

const remoteWorkload = (overrides: Partial<Workload> = {}): Workload =>
  localWorkload({
    name: 'github',
    package: 'remote',
    status: 'unauthenticated',
    remote: true,
    url: 'http://127.0.0.1:13700/mcp',
    transport_type: 'streamable-http',
    status_context: 'Remote server rejected authentication; update credentials.',
    ...overrides,
  });

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  api.getWorkloads.mockResolvedValue([localWorkload()]);
  api.getWorkloadStatus.mockResolvedValue({ status: 'running' });
  api.getWorkloadConfig.mockResolvedValue({ name: 'github', url: 'https://mcp.example.test/github' });
  api.getLogs.mockResolvedValue({ name: 'slack', logs: 'hello workload log' });
  api.getProxyLogs.mockResolvedValue({ name: 'slack', logs: 'hello proxy log' });
  // No capabilities advertised by default: the F5 edit surface is absent unless a test opts in.
  api.getServerInfo.mockResolvedValue({ mode: 'discovered' });
  api.updateWorkload.mockResolvedValue({ name: 'slack', port: 61863 });
  api.restartWorkload.mockResolvedValue(undefined);
  api.listGroups.mockResolvedValue([{ name: 'default', registered_clients: [] }]);
  api.listSecretKeys.mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // Deep-link tests drive the shared tinro router; park it back on '/' so every test
  // starts from the plain-navigation state (no lingering ?section=logs).
  router.goto('/');
});

async function mountOverview(props: { name?: string; onEditConfiguration?: () => void } = {}) {
  const r = render(WorkloadDetail, { name: props.name ?? 'slack', onEditConfiguration: props.onEditConfiguration });
  await screen.findByTestId('detail-overview');
  return r;
}

async function mountLogs(props: { name?: string } = {}) {
  const r = await mountOverview(props);
  await fireEvent.click(screen.getByTestId('detail-tab-logs'));
  return r;
}

async function mountTools(props: { name?: string } = {}) {
  const r = await mountOverview(props);
  await fireEvent.click(screen.getByTestId('detail-tab-tools'));
  return r;
}

async function mountConfiguration(props: { name?: string } = {}) {
  const r = await mountOverview(props);
  await fireEvent.click(screen.getByTestId('detail-tab-configuration'));
  return r;
}

/** ServerInfo with every capability on, optionally overridden. */
const capInfo = (workloadEdit: boolean) => ({
  mode: 'discovered' as const,
  capabilities: {
    packages: true,
    secrets: true,
    volumes: true,
    networkProfiles: true,
    podmanHostAccess: true,
    workloadEdit,
    groups: true,
    remoteAuth: true,
    registryAuth: true,
  },
});

describe('WorkloadDetail · Overview (F4-01)', () => {
  test('loads the workload and renders exact status with full context', async () => {
    await mountOverview();
    expect(api.getWorkloads).toHaveBeenCalledTimes(1);
    expect(api.getWorkloadStatus).toHaveBeenCalledWith('slack');
    expect(screen.getByTestId('detail-meta-line')).toHaveTextContent('Local container');
    expect(screen.getByTestId('detail-status')).toHaveTextContent('running');
    expect(screen.getByTestId('detail-meta-line')).toHaveTextContent('Group: default');
    expect(screen.getByLabelText('Workload URL')).toHaveValue('http://127.0.0.1:61863/mcp');
    expect(screen.getByRole('button', { name: 'Copy URL' })).toBeInTheDocument();
    expect(screen.getByText('stdio · proxy streamable-http')).toBeInTheDocument();
    expect(screen.getByTestId('overview-status')).toHaveTextContent('running');
    expect(screen.getByTestId('overview-reason')).toHaveTextContent('No additional status context available.');
    expect(screen.getByTestId('overview-created')).toHaveTextContent('2026-12-01 14:37:41 +05:30');
  });

  test('formats exact multi-word statuses with spaces, never remapping them', async () => {
    api.getWorkloads.mockResolvedValue([remoteWorkload({ status: 'policy_stopped' })]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'policy_stopped' });
    await mountOverview({ name: 'github' });
    expect(screen.getByTestId('detail-status')).toHaveTextContent('policy stopped');
    expect(screen.getByTestId('overview-status')).toHaveTextContent('policy stopped');
    // Policy stopped is an attention class, not an ordinary stop: warning tone + policy guidance.
    expect(screen.getByTestId('detail-status')).toHaveClass('warning');
    expect(screen.getByTestId('recovery-callout')).toHaveTextContent(/Policy enforcement stopped this server/);
  });

  test('ordinary stopped renders the neutral guidance and the muted tone', async () => {
    api.getWorkloads.mockResolvedValue([localWorkload({ status: 'stopped' })]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'stopped' });
    await mountOverview();
    expect(screen.getByTestId('detail-status')).not.toHaveClass('warning');
    expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
      'This server is stopped. Use Start from the Servers list when ready.',
    );
    expect(screen.getByTestId('recovery-callout')).not.toHaveTextContent(/policy/i);
  });

  test('prefers the status endpoint over the list field', async () => {
    api.getWorkloads.mockResolvedValue([localWorkload({ status: 'stopped' })]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'running' });
    await mountOverview();
    expect(screen.getByTestId('detail-status')).toHaveTextContent('running');
  });

  test('never displays started_at (zero-time sentinel)', async () => {
    const { container } = await mountOverview();
    expect(container.textContent).not.toContain('0001');
    expect(container.textContent).not.toMatch(/started/i);
  });

  test('fetches the upstream URL from the run-config echo for remotes only', async () => {
    api.getWorkloads.mockResolvedValue([remoteWorkload({ status: 'running' })]);
    await mountOverview({ name: 'github' });
    expect(api.getWorkloadConfig).toHaveBeenCalledWith('github');
    expect(await screen.findByText('https://mcp.example.test/github')).toBeInTheDocument();
  });

  test('does not fetch the run-config echo for local workloads', async () => {
    await mountOverview();
    expect(api.getWorkloadConfig).not.toHaveBeenCalled();
    expect(screen.queryByText('Upstream')).toBeNull();
  });

  test('degrades the Upstream row to Unavailable when the config echo fails, without a page error', async () => {
    api.getWorkloads.mockResolvedValue([remoteWorkload({ status: 'running' })]);
    api.getWorkloadConfig.mockRejectedValueOnce(
      new ToolHiveConnectionError('/s.sock', 'GET', '/workloads/github', 'ECONNREFUSED'),
    );
    await mountOverview({ name: 'github' });
    expect(await screen.findByText('Unavailable')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('renders each attention class with its recovery guidance', async () => {
    const cases: Array<[Workload['status'], RegExp, string]> = [
      ['unhealthy', /Local health checks failed and this server needs a restart/, 'View logs'],
      ['error', /Inspect the workload logs and configuration before retrying/, 'View logs'],
      ['unknown', /Inspect the workload logs and configuration before retrying/, 'View logs'],
    ];
    for (const [status, message, action] of cases) {
      cleanup();
      api.getWorkloads.mockResolvedValue([localWorkload({ status })]);
      api.getWorkloadStatus.mockResolvedValue({ status });
      render(WorkloadDetail, { name: 'slack' });
      await screen.findByTestId('recovery-callout');
      expect(screen.getByTestId('recovery-callout')).toHaveTextContent(message);
      expect(screen.getByRole('button', { name: action })).toBeInTheDocument();
    }
  });

  test('remote attention classes get the remote guidance variants', async () => {
    const cases: Array<[Workload['status'], RegExp, string]> = [
      ['unhealthy', /Remote health checks continue automatically/, 'View proxy logs'],
      ['auth_retrying', /ToolHive is retrying token refresh automatically/, 'View proxy logs'],
    ];
    for (const [status, message, action] of cases) {
      cleanup();
      api.getWorkloads.mockResolvedValue([remoteWorkload({ status })]);
      api.getWorkloadStatus.mockResolvedValue({ status });
      render(WorkloadDetail, { name: 'github' });
      await screen.findByTestId('recovery-callout');
      expect(screen.getByTestId('recovery-callout')).toHaveTextContent(message);
      expect(screen.getByRole('button', { name: action })).toBeInTheDocument();
    }
  });

  test('the unauthenticated re-auth action is gated on the remoteAuth capability (F6)', async () => {
    api.getWorkloads.mockResolvedValue([remoteWorkload()]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'unauthenticated' });
    render(WorkloadDetail, { name: 'github' });
    await screen.findByTestId('recovery-callout');
    expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
      /Review remote authentication settings and replace expired credentials/,
    );
    expect(screen.getByTestId('overview-reason')).toHaveTextContent(
      'Remote server rejected authentication; update credentials.',
    );
    // No capabilities advertised (default mock): the F6 action stays absent, never dead.
    expect(screen.queryByRole('button', { name: 'Review authentication' })).toBeNull();
  });

  test('shows a not-found callout when the list no longer reports the workload', async () => {
    api.getWorkloads.mockResolvedValue([]);
    render(WorkloadDetail, { name: 'gone' });
    expect(await screen.findByText('gone is not reported by ToolHive.')).toBeInTheDocument();
  });

  test('header shows the D06 status tile next to the workload name, green for exact running', async () => {
    await mountOverview();
    const icon = screen.getByTestId('detail-server-icon');
    expect(icon.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(icon).toHaveClass('status-tile-running');
    // Same header title as before the tile: the icon sits beside the h1, not inside it.
    expect(screen.getByRole('heading', { name: 'slack', level: 1 })).toBeInTheDocument();
  });

  test('header tile takes the degraded role for advisory warning statuses, never green (no inference)', async () => {
    api.getWorkloads.mockResolvedValue([localWorkload({ status: 'unhealthy' })]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'unhealthy' });
    await mountOverview();
    const icon = screen.getByTestId('detail-server-icon');
    expect(icon).toHaveClass('status-tile-degraded');
    expect(icon).not.toHaveClass('status-tile-error');
    expect(icon).not.toHaveClass('status-tile-running');
    expect(screen.getByTestId('detail-status')).toHaveTextContent('unhealthy');
    expect(screen.getByTestId('detail-status')).toHaveClass('warning');
  });

  test('header tile and meta line take the distinct error role for a hard failure (R01)', async () => {
    api.getWorkloads.mockResolvedValue([localWorkload({ status: 'error' })]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'error' });
    await mountOverview();
    const icon = screen.getByTestId('detail-server-icon');
    expect(icon).toHaveClass('status-tile-error');
    expect(icon).toHaveClass('status-tile-solid');
    expect(icon).not.toHaveClass('status-tile-degraded');
    expect(icon).not.toHaveClass('status-tile-running');
    expect(screen.getByTestId('detail-status')).toHaveTextContent('error');
    expect(screen.getByTestId('detail-status')).toHaveClass('error');
    expect(screen.getByTestId('detail-status')).not.toHaveClass('warning');
  });
});

describe('WorkloadDetail · edit configuration (F5)', () => {
  const editConfig = () => ({
    name: 'slack',
    image: 'img/slack',
    transport: 'stdio' as const,
    proxy_mode: 'streamable-http' as const,
    proxy_port: 61863,
    env_vars: {},
    secrets: [],
    volumes: [],
    cmd_arguments: [],
    network_isolation: false,
    group: 'default',
  });

  test('renders no Edit configuration button when the workloadEdit capability is off', async () => {
    api.getServerInfo.mockResolvedValue(capInfo(false));
    await mountOverview();
    expect(screen.queryByTestId('edit-configuration')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit configuration' })).toBeNull();
  });

  test('renders no Edit configuration button when no capabilities are advertised', async () => {
    await mountOverview();
    expect(screen.queryByRole('button', { name: 'Edit configuration' })).toBeNull();
  });

  test('the seam prop cannot bypass the capability gate', async () => {
    api.getServerInfo.mockResolvedValue(capInfo(false));
    await mountOverview({ onEditConfiguration: vi.fn() });
    expect(screen.queryByRole('button', { name: 'Edit configuration' })).toBeNull();
  });

  test('fires the onEditConfiguration seam override from the header action', async () => {
    api.getServerInfo.mockResolvedValue(capInfo(true));
    const onEditConfiguration = vi.fn();
    await mountOverview({ onEditConfiguration });
    await fireEvent.click(screen.getByTestId('edit-configuration'));
    expect(onEditConfiguration).toHaveBeenCalledTimes(1);
    // The override intercepts the action: the built-in dialog never opens.
    expect(screen.queryByTestId('edit-configuration-dialog')).toBeNull();
  });

  test('opens the edit dialog in place when the capability is on and no override is passed', async () => {
    api.getServerInfo.mockResolvedValue(capInfo(true));
    api.getWorkloadConfig.mockResolvedValue(editConfig());
    await mountOverview();
    await fireEvent.click(screen.getByTestId('edit-configuration'));
    expect(await screen.findByTestId('edit-configuration-dialog')).toBeInTheDocument();
    expect(api.getWorkloadConfig).toHaveBeenCalledWith('slack');
  });

  test('an accepted edit closes the dialog and returns to the table (the poll shows starting → running)', async () => {
    api.getServerInfo.mockResolvedValue(capInfo(true));
    api.getWorkloadConfig.mockResolvedValue(editConfig());
    const goto = vi.spyOn(router, 'goto').mockImplementation(() => {});
    await mountOverview();
    await fireEvent.click(screen.getByTestId('edit-configuration'));
    await screen.findByTestId('edit-configuration-dialog');
    // slack is running: the downtime acknowledgement is required before the submit.
    await fireEvent.click(screen.getByTestId('edit-acknowledgement').querySelector('input') as HTMLInputElement);
    await fireEvent.click(screen.getByTestId('edit-submit'));
    await waitFor(() => expect(api.updateWorkload).toHaveBeenCalled());
    expect(api.updateWorkload).toHaveBeenCalledWith('slack', expect.objectContaining({ network_isolation: false }));
    await waitFor(() => expect(goto).toHaveBeenCalledWith('/'));
    expect(screen.queryByTestId('edit-configuration-dialog')).toBeNull();
  });

  // FR-A review: one Escape press in the edit dialog must close ONLY the
  // dialog — the page must not navigate away underneath it (the guard is
  // state-based now; the old DOM query raced the dialog's own handler).
  test('Escape in the edit dialog closes the dialog without leaving the page', async () => {
    api.getServerInfo.mockResolvedValue(capInfo(true));
    api.getWorkloadConfig.mockResolvedValue(editConfig());
    const goto = vi.spyOn(router, 'goto').mockImplementation(() => {});
    await mountOverview();
    await fireEvent.click(screen.getByTestId('edit-configuration'));
    const dialog = await screen.findByTestId('edit-configuration-dialog');
    await fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('edit-configuration-dialog')).toBeNull());
    expect(goto).not.toHaveBeenCalledWith('/');
    // A second Escape with no dialog open DOES return to the table.
    await fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(goto).toHaveBeenCalledWith('/'));
  });

  test('the policy-stopped recovery action opens the edit dialog when supported', async () => {
    api.getServerInfo.mockResolvedValue(capInfo(true));
    api.getWorkloads.mockResolvedValue([localWorkload({ status: 'policy_stopped' })]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'policy_stopped' });
    api.getWorkloadConfig.mockResolvedValue(editConfig());
    render(WorkloadDetail, { name: 'slack' });
    await screen.findByTestId('recovery-callout');
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    expect(await screen.findByTestId('edit-configuration-dialog')).toBeInTheDocument();
  });

  test('the policy-stopped recovery action is absent when the workloadEdit capability is off', async () => {
    api.getWorkloads.mockResolvedValue([localWorkload({ status: 'policy_stopped' })]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'policy_stopped' });
    await mountOverview();
    expect(screen.getByTestId('recovery-callout')).toHaveTextContent(/Policy enforcement stopped this server/);
    expect(screen.queryByRole('button', { name: 'Review configuration' })).toBeNull();
  });
});

describe('WorkloadDetail · re-authenticate (F6)', () => {
  /** ServerInfo advertising remote auth (and NOT workload edit, to isolate the F6 gate). */
  const remoteAuthInfo = (remoteAuth: boolean) => ({
    mode: 'discovered' as const,
    capabilities: {
      packages: true,
      secrets: true,
      volumes: true,
      networkProfiles: true,
      podmanHostAccess: true,
      remoteAuth,
    },
  });

  async function mountUnauthenticated() {
    api.getWorkloads.mockResolvedValue([remoteWorkload()]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'unauthenticated' });
    render(WorkloadDetail, { name: 'github' });
    await screen.findByTestId('recovery-callout');
  }

  test('no Review authentication button when the remoteAuth capability is off', async () => {
    api.getServerInfo.mockResolvedValue(remoteAuthInfo(false));
    await mountUnauthenticated();
    expect(screen.queryByRole('button', { name: 'Review authentication' })).toBeNull();
  });

  test('the seam prop cannot bypass the capability gate', async () => {
    api.getServerInfo.mockResolvedValue(remoteAuthInfo(false));
    api.getWorkloads.mockResolvedValue([remoteWorkload()]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'unauthenticated' });
    render(WorkloadDetail, { name: 'github', onReviewAuthentication: vi.fn() });
    await screen.findByTestId('recovery-callout');
    expect(screen.queryByRole('button', { name: 'Review authentication' })).toBeNull();
  });

  test('Review authentication opens the re-auth dialog when the capability is on', async () => {
    api.getServerInfo.mockResolvedValue(remoteAuthInfo(true));
    await mountUnauthenticated();
    await fireEvent.click(screen.getByRole('button', { name: 'Review authentication' }));
    const dialog = await screen.findByTestId('reauth-dialog');
    expect(dialog).toHaveTextContent('Re-authenticate github');
    expect(dialog).toHaveTextContent(/restarts this server/);
    expect(screen.getByTestId('reauth-honesty-note')).toHaveTextContent(/Running/);
    expect(screen.getByTestId('reauth-context')).toHaveTextContent(
      'Remote server rejected authentication; update credentials.',
    );
  });

  test('the seam override fires instead of the built-in dialog', async () => {
    api.getServerInfo.mockResolvedValue(remoteAuthInfo(true));
    const onReviewAuthentication = vi.fn();
    api.getWorkloads.mockResolvedValue([remoteWorkload()]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'unauthenticated' });
    render(WorkloadDetail, { name: 'github', onReviewAuthentication });
    await screen.findByTestId('recovery-callout');
    await fireEvent.click(screen.getByRole('button', { name: 'Review authentication' }));
    expect(onReviewAuthentication).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('reauth-dialog')).toBeNull();
  });

  test('an accepted restart issues restartWorkload and returns to the polling table', async () => {
    api.getServerInfo.mockResolvedValue(remoteAuthInfo(true));
    const goto = vi.spyOn(router, 'goto').mockImplementation(() => {});
    await mountUnauthenticated();
    await fireEvent.click(screen.getByRole('button', { name: 'Review authentication' }));
    await screen.findByTestId('reauth-dialog');
    await fireEvent.click(screen.getByTestId('reauth-submit'));
    await vi.waitFor(() => expect(api.restartWorkload).toHaveBeenCalledExactlyOnceWith('github'));
    await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/'));
    expect(screen.queryByTestId('reauth-dialog')).toBeNull();
  });

  test('a rejected restart keeps the dialog open with the typed error and no navigation', async () => {
    api.getServerInfo.mockResolvedValue(remoteAuthInfo(true));
    const goto = vi.spyOn(router, 'goto').mockImplementation(() => {});
    api.restartWorkload.mockRejectedValueOnce(
      new ToolHiveConnectionError('/s.sock', 'POST', '/workloads/github/restart', 'ECONNREFUSED'),
    );
    await mountUnauthenticated();
    await fireEvent.click(screen.getByRole('button', { name: 'Review authentication' }));
    await screen.findByTestId('reauth-dialog');
    await fireEvent.click(screen.getByTestId('reauth-submit'));
    expect(await screen.findByTestId('reauth-unavailable')).toBeInTheDocument();
    expect(screen.getByTestId('reauth-dialog')).toBeInTheDocument();
    expect(goto).not.toHaveBeenCalledWith('/');
  });

  test('Cancel closes the re-auth dialog without issuing a restart', async () => {
    api.getServerInfo.mockResolvedValue(remoteAuthInfo(true));
    await mountUnauthenticated();
    await fireEvent.click(screen.getByRole('button', { name: 'Review authentication' }));
    await screen.findByTestId('reauth-dialog');
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('reauth-dialog')).toBeNull();
    expect(api.restartWorkload).not.toHaveBeenCalled();
  });

  test('auth_retrying stays actionless: no re-auth action even when the capability is on', async () => {
    api.getServerInfo.mockResolvedValue(remoteAuthInfo(true));
    api.getWorkloads.mockResolvedValue([remoteWorkload({ status: 'auth_retrying' })]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'auth_retrying' });
    render(WorkloadDetail, { name: 'github' });
    await screen.findByTestId('recovery-callout');
    expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
      /ToolHive is retrying token refresh automatically/,
    );
    expect(screen.queryByRole('button', { name: 'Review authentication' })).toBeNull();
    expect(screen.queryByTestId('reauth-dialog')).toBeNull();
    // F4's transient copy keeps its proxy-logs pointer and nothing else.
    expect(screen.getByRole('button', { name: 'View proxy logs' })).toBeInTheDocument();
  });
});

describe('WorkloadDetail · logs (F4-03)', () => {
  test('fetches MCP logs when entering the Logs section', async () => {
    await mountLogs();
    expect(api.getLogs).toHaveBeenCalledWith('slack');
    expect(api.getProxyLogs).not.toHaveBeenCalled();
    expect(await screen.findByText('hello workload log')).toBeInTheDocument();
    expect(document.querySelector('pre')).toHaveTextContent('hello workload log');
  });

  test('switches to proxy logs', async () => {
    await mountLogs();
    await fireEvent.click(screen.getByTestId('log-kind-proxy'));
    expect(await screen.findByText('hello proxy log')).toBeInTheDocument();
    expect(api.getProxyLogs).toHaveBeenCalledWith('slack');
    expect(api.getLogs).toHaveBeenCalledTimes(1);
  });

  test('switching back to MCP logs refetches the workload log', async () => {
    await mountLogs();
    await fireEvent.click(screen.getByTestId('log-kind-proxy'));
    await screen.findByText('hello proxy log');
    await fireEvent.click(screen.getByTestId('log-kind-logs'));
    expect(await screen.findByText('hello workload log')).toBeInTheDocument();
    expect(api.getLogs).toHaveBeenCalledTimes(2);
  });

  test('renders empty-logs placeholder', async () => {
    api.getLogs.mockResolvedValue({ name: 'slack', logs: '' });
    await mountLogs();
    expect(await screen.findByText('No logs yet')).toBeInTheDocument();
  });

  test('renders an error banner when the log fetch fails; Retry re-fetches', async () => {
    await mountOverview();
    api.getLogs.mockRejectedValueOnce(new ToolHiveConnectionError('/s.sock', 'GET', '/logs', 'ECONNREFUSED'));
    await fireEvent.click(screen.getByTestId('detail-tab-logs'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach ToolHive');
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('hello workload log')).toBeInTheDocument();
    expect(api.getLogs).toHaveBeenCalledTimes(2);
  });

  test('keeps working when the overview fails but logs succeed', async () => {
    api.getWorkloads.mockRejectedValueOnce(new ToolHiveConnectionError('/s.sock', 'GET', '/workloads', 'ECONNREFUSED'));
    render(WorkloadDetail, { name: 'slack' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach ToolHive');
    await fireEvent.click(screen.getByTestId('detail-tab-logs'));
    expect(await screen.findByText('hello workload log')).toBeInTheDocument();
  });
});

describe('WorkloadDetail · tab strip (VP-A)', () => {
  test('renders Overview, Tools, Configuration and Logs in the mockup order', async () => {
    await mountOverview();
    const strip = screen.getByRole('group', { name: 'Server detail sections' });
    expect(strip.textContent?.replace(/\s+/g, '')).toBe('OverviewToolsConfigurationLogs');
    expect(screen.getByTestId('detail-tab-overview')).toHaveAttribute('aria-pressed', 'true');
    for (const id of ['tools', 'configuration', 'logs']) {
      expect(screen.getByTestId(`detail-tab-${id}`)).toHaveAttribute('aria-pressed', 'false');
    }
  });

  test('switching sections moves the pressed state; Overview stays reachable again', async () => {
    await mountLogs();
    await fireEvent.click(screen.getByTestId('detail-tab-tools'));
    expect(screen.getByTestId('detail-tab-tools')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('detail-tab-logs')).toHaveAttribute('aria-pressed', 'false');
    await fireEvent.click(screen.getByTestId('detail-tab-overview'));
    expect(screen.getByTestId('detail-tab-overview')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('detail-overview')).toBeInTheDocument();
  });
});

describe('WorkloadDetail · Tools tab (VP-A)', () => {
  test('shows the honest empty state when the workload has no tools filter', async () => {
    await mountTools();
    expect(screen.getByTestId('tools-empty-state')).toHaveTextContent(
      'No tool filter configured — this server exposes all its tools.',
    );
    expect(screen.getByTestId('tools-honesty-note')).toBeInTheDocument();
  });

  test('renders the configured tools filter from the list payload — never an invented inventory', async () => {
    api.getWorkloads.mockResolvedValue([localWorkload({ tools: ['list_pods', 'get_resource'] })]);
    await mountTools();
    const list = screen.getByTestId('tools-filter-list');
    expect(list).toHaveTextContent('list_pods');
    expect(list).toHaveTextContent('get_resource');
    expect(screen.queryByTestId('tools-empty-state')).toBeNull();
    // The Tools tab reads the already-loaded list payload; it never fetches the config echo.
    expect(api.getWorkloadConfig).not.toHaveBeenCalled();
  });

  test('carries the honesty note: filter is configuration, live introspection is unavailable', async () => {
    await mountTools();
    expect(screen.getByTestId('tools-honesty-note')).toHaveTextContent(/introspection/i);
    expect(screen.getByTestId('tools-honesty-note')).toHaveTextContent(/configuration, not discovery/i);
  });

  test('keeps the list error banner with its retry when the tab is opened after a failure', async () => {
    api.getWorkloads.mockRejectedValueOnce(new ToolHiveConnectionError('/s.sock', 'GET', '/workloads', 'ECONNREFUSED'));
    render(WorkloadDetail, { name: 'slack' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach ToolHive');
    await fireEvent.click(screen.getByTestId('detail-tab-tools'));
    expect(screen.getByRole('alert')).toHaveTextContent('Cannot reach ToolHive');
    expect(screen.queryByTestId('tools-empty-state')).toBeNull();
  });
});

describe('WorkloadDetail · Configuration tab (VP-A)', () => {
  /** A container run-config echo with meaningful collections in every rendered field. */
  const echoConfig = () => ({
    name: 'slack',
    image: 'img/slack',
    transport: 'stdio' as const,
    proxy_mode: 'streamable-http' as const,
    proxy_port: 61863,
    target_port: 61863,
    group: 'default',
    env_vars: { SLACK_API_URL: 'https://slack.example.internal/api' },
    secrets: [{ name: 'slack-token', target: 'SLACK_TOKEN' }],
    volumes: ['/data:/data:rw'],
    network_isolation: false,
    permission_profile: {
      name: 'image',
      network: { outbound: { insecure_allow_all: true }, inbound: {} },
    },
  });

  test('fetches the run-config echo when the tab opens', async () => {
    api.getWorkloadConfig.mockResolvedValue(echoConfig());
    await mountConfiguration();
    expect(api.getWorkloadConfig).toHaveBeenCalledWith('slack');
    expect(await screen.findByTestId('detail-configuration')).toBeInTheDocument();
  });

  test('renders the meaningful fields read-only: env KEYS and secret REFERENCES, never values', async () => {
    api.getWorkloadConfig.mockResolvedValue(echoConfig());
    await mountConfiguration();
    const section = await screen.findByTestId('detail-configuration');
    expect(screen.getByTestId('config-source')).toHaveTextContent('img/slack');
    expect(screen.getByTestId('config-transport')).toHaveTextContent('stdio');
    expect(screen.getByTestId('config-proxy-mode')).toHaveTextContent('streamable-http');
    expect(screen.getByTestId('config-group')).toHaveTextContent('default');
    expect(screen.getByTestId('config-env-keys')).toHaveTextContent('SLACK_API_URL');
    const refs = screen.getByTestId('config-secret-refs');
    expect(refs).toHaveTextContent('slack-token');
    expect(refs).toHaveTextContent('SLACK_TOKEN');
    expect(screen.getByTestId('config-volumes')).toHaveTextContent('/data:/data:rw');
    // The env var VALUE never renders — keys and references only.
    expect(section.textContent).not.toContain('https://slack.example.internal/api');
    expect(section).toHaveTextContent(/stored values are never displayed/i);
  });

  test('shows a loading state while the echo is in flight', async () => {
    let resolve!: (value: unknown) => void;
    api.getWorkloadConfig.mockImplementation(() => new Promise(r => (resolve = r)));
    await mountOverview();
    await fireEvent.click(screen.getByTestId('detail-tab-configuration'));
    expect(await screen.findByText('Loading configuration…')).toBeInTheDocument();
    resolve(echoConfig());
    expect(await screen.findByTestId('detail-configuration')).toBeInTheDocument();
  });

  test('renders an error banner with Retry when the echo fetch fails', async () => {
    api.getWorkloadConfig.mockRejectedValueOnce(
      new ToolHiveConnectionError('/s.sock', 'GET', '/workloads/slack', 'ECONNREFUSED'),
    );
    await mountConfiguration();
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach ToolHive');
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('detail-configuration')).toBeInTheDocument();
    expect(api.getWorkloadConfig).toHaveBeenCalledTimes(2);
  });

  test('the tab Edit action is gated on the workloadEdit capability', async () => {
    api.getWorkloadConfig.mockResolvedValue(echoConfig());
    await mountConfiguration();
    expect(screen.queryByTestId('configuration-edit')).toBeNull();
  });

  test('the tab Edit action opens the existing edit dialog when the capability is on', async () => {
    api.getServerInfo.mockResolvedValue(capInfo(true));
    api.getWorkloadConfig.mockResolvedValue(echoConfig());
    await mountConfiguration();
    await fireEvent.click(screen.getByTestId('configuration-edit'));
    expect(await screen.findByTestId('edit-configuration-dialog')).toBeInTheDocument();
  });

  test('re-entering the tab refetches the echo, and the header Refresh refreshes it too', async () => {
    api.getWorkloadConfig.mockResolvedValue(echoConfig());
    await mountConfiguration();
    await screen.findByTestId('detail-configuration');
    await fireEvent.click(screen.getByTestId('detail-tab-overview'));
    await fireEvent.click(screen.getByTestId('detail-tab-configuration'));
    await screen.findByTestId('detail-configuration');
    expect(api.getWorkloadConfig).toHaveBeenCalledTimes(2);
    await fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(api.getWorkloadConfig).toHaveBeenCalledTimes(3));
  });
});

describe('WorkloadDetail · logs toolbar (VP-A)', () => {
  test('renders Search logs, Copy filtered logs and Refresh alongside the MCP/Proxy toggles', async () => {
    await mountLogs();
    expect(screen.getByLabelText('Search logs')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy filtered logs' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh logs' })).toBeInTheDocument();
    expect(screen.getByTestId('log-kind-logs')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('log-kind-proxy')).toHaveAttribute('aria-pressed', 'false');
  });

  test('searching filters lines case-insensitively and shows the match count', async () => {
    api.getLogs.mockResolvedValue({ name: 'slack', logs: 'INFO starting\nWARN timeout\ninfo ready\n' });
    await mountLogs();
    await fireEvent.input(screen.getByLabelText('Search logs'), { target: { value: 'info' } });
    const pre = screen.getByRole('region', { name: 'Log output' });
    expect(pre).toHaveTextContent('INFO starting');
    expect(pre).toHaveTextContent('info ready');
    expect(pre.textContent).not.toContain('WARN timeout');
    expect(screen.getByTestId('log-match-count')).toHaveTextContent('2 of 3 lines match');
  });

  test('a search with no hits shows the no-match empty state; clearing restores every line', async () => {
    api.getLogs.mockResolvedValue({ name: 'slack', logs: 'alpha\nbeta' });
    await mountLogs();
    await fireEvent.input(screen.getByLabelText('Search logs'), { target: { value: 'zzz' } });
    expect(await screen.findByTestId('no-log-matches')).toHaveTextContent('zzz');
    expect(screen.queryByRole('region', { name: 'Log output' })).toBeNull();
    await fireEvent.input(screen.getByLabelText('Search logs'), { target: { value: '' } });
    expect(await screen.findByRole('region', { name: 'Log output' })).toHaveTextContent('alpha');
    expect(screen.getByRole('region', { name: 'Log output' })).toHaveTextContent('beta');
  });

  test('Copy filtered logs copies exactly the filtered lines', async () => {
    api.getLogs.mockResolvedValue({ name: 'slack', logs: 'INFO starting\nWARN timeout\nINFO ready' });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await mountLogs();
    await fireEvent.input(screen.getByLabelText('Search logs'), { target: { value: 'timeout' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Copy filtered logs' }));
    expect(writeText).toHaveBeenCalledWith('WARN timeout');
    expect(await screen.findByTestId('copy-logs-copied')).toHaveTextContent('Copied');
  });

  test('copy falls back to the select-and-copy path when the clipboard API is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const exec = vi.fn().mockReturnValue(true);
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    await mountLogs();
    await fireEvent.click(screen.getByRole('button', { name: 'Copy filtered logs' }));
    expect(exec).toHaveBeenCalledWith('copy');
    expect(await screen.findByTestId('copy-logs-copied')).toHaveTextContent('Copied');
  });

  test('when even the fallback fails, the honest hint appears instead of a false Copied', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const exec = vi.fn().mockReturnValue(false);
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    await mountLogs();
    await fireEvent.click(screen.getByRole('button', { name: 'Copy filtered logs' }));
    expect(await screen.findByTestId('copy-logs-hint')).toHaveTextContent(/select the log lines/i);
    expect(screen.queryByTestId('copy-logs-copied')).toBeNull();
  });

  test('Refresh logs refetches the current log kind, preserving the MCP/Proxy toggle', async () => {
    await mountLogs();
    await fireEvent.click(screen.getByTestId('log-kind-proxy'));
    expect(await screen.findByText('hello proxy log')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Refresh logs' }));
    await waitFor(() => expect(api.getProxyLogs).toHaveBeenCalledTimes(2));
    // The MCP payload is not refetched by the logs toolbar; only the visible kind is.
    expect(api.getLogs).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('log-kind-proxy')).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('hello proxy log')).toBeInTheDocument();
  });
});

describe('WorkloadDetail · recovery actions navigate to logs', () => {
  test('the View logs action opens the MCP logs viewer', async () => {
    api.getWorkloads.mockResolvedValue([localWorkload({ status: 'error' })]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'error' });
    await mountOverview();
    await fireEvent.click(screen.getByRole('button', { name: 'View logs' }));
    expect(await screen.findByText('hello workload log')).toBeInTheDocument();
    expect(api.getLogs).toHaveBeenCalledWith('slack');
    expect(screen.getByTestId('log-kind-logs')).toHaveAttribute('aria-pressed', 'true');
  });

  test('the View proxy logs action opens the proxy logs viewer', async () => {
    api.getWorkloads.mockResolvedValue([remoteWorkload({ status: 'auth_retrying' })]);
    api.getWorkloadStatus.mockResolvedValue({ status: 'auth_retrying' });
    await mountOverview({ name: 'github' });
    await fireEvent.click(screen.getByRole('button', { name: 'View proxy logs' }));
    expect(await screen.findByText('hello proxy log')).toBeInTheDocument();
    expect(api.getProxyLogs).toHaveBeenCalledWith('github');
    expect(screen.getByTestId('log-kind-proxy')).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('WorkloadDetail · logs deep link (?section=logs, PB)', () => {
  test('arriving with ?section=logs opens the Logs section directly', async () => {
    router.goto('/workloads/slack?section=logs');
    render(WorkloadDetail, { name: 'slack' });
    expect(await screen.findByText('hello workload log')).toBeInTheDocument();
    expect(screen.getByTestId('detail-tab-logs')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('detail-tab-overview')).toHaveAttribute('aria-pressed', 'false');
    expect(api.getLogs).toHaveBeenCalledWith('slack');
    // The deep link jumps straight to logs, but the overview data still loads behind it.
    expect(api.getWorkloads).toHaveBeenCalledWith();
  });

  test('plain navigation (no param) lands on Overview, as today', async () => {
    router.goto('/workloads/slack');
    render(WorkloadDetail, { name: 'slack' });
    await screen.findByTestId('detail-overview');
    expect(screen.getByTestId('detail-tab-overview')).toHaveAttribute('aria-pressed', 'true');
    expect(api.getLogs).not.toHaveBeenCalled();
  });

  test('section params other than logs are ignored: Overview stays the default', async () => {
    // Contract: the deep link is ?section=logs only (RowMenu's "View logs" is its sole entry
    // point). Even real section names — tools, configuration — do not deep-link; the tabs
    // themselves are the only way to reach them.
    router.goto('/workloads/slack?section=tools');
    render(WorkloadDetail, { name: 'slack' });
    await screen.findByTestId('detail-overview');
    expect(api.getLogs).not.toHaveBeenCalled();
    expect(api.getWorkloadConfig).not.toHaveBeenCalled();
  });

  test('the deep link keeps the default MCP log kind; the log toggle still works after', async () => {
    // Contract: only ?section=logs exists — no log-kind param. The kind stays the default
    // (MCP logs) and can be switched in-section, exactly like clicking the Logs tab.
    router.goto('/workloads/slack?section=logs');
    render(WorkloadDetail, { name: 'slack' });
    expect(await screen.findByText('hello workload log')).toBeInTheDocument();
    expect(screen.getByTestId('log-kind-logs')).toHaveAttribute('aria-pressed', 'true');
    expect(api.getProxyLogs).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByTestId('log-kind-proxy'));
    expect(await screen.findByText('hello proxy log')).toBeInTheDocument();
  });
});

describe('WorkloadDetail · page chrome', () => {
  test('renders the back affordance to MCP Servers', async () => {
    const goto = vi.spyOn(router, 'goto').mockImplementation(() => {});
    await mountOverview();
    // The library DetailsPage breadcrumb: a link labelled "Back" whose text is
    // the MCP Servers page (Stage 3 replaced the custom "← Back" link).
    await fireEvent.click(screen.getByRole('link', { name: 'Back' }));
    expect(goto).toHaveBeenCalledWith('/');
  });

  test('Refresh re-fetches status and workloads', async () => {
    await mountOverview();
    await fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(api.getWorkloads).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(api.getWorkloadStatus).toHaveBeenCalledTimes(2));
  });

  test('Refresh also refreshes the visible logs', async () => {
    await mountLogs();
    await fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(api.getLogs).toHaveBeenCalledTimes(2));
  });

  test('the Overview tab is the default and switching back keeps it the active section', async () => {
    await mountLogs();
    await fireEvent.click(screen.getByTestId('detail-tab-overview'));
    expect(screen.getByTestId('detail-tab-overview')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('detail-tab-logs')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('detail-overview')).toBeInTheDocument();
  });
});
