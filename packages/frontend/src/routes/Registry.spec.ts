import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { router } from 'tinro';
import Registry from './Registry.svelte';
import { ToolHiveApiError, ToolHiveRegistryError, type RegistryServer } from '/@shared/src/types';
import { AUTH_POLL_ATTEMPTS, AUTH_POLL_INTERVAL_MS } from '../lib/registryAuthFlow';

const api = vi.hoisted(() => ({
  listRegistry: vi.fn(),
  searchRegistry: vi.fn(),
  refreshRegistry: vi.fn(),
  getServerInfo: vi.fn(),
  createWorkload: vi.fn(),
  getRegistryAuthStatus: vi.fn(),
  registryLogin: vi.fn(),
  registryLogout: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

const localEntry: RegistryServer = {
  name: 'io.github.stacklok/time',
  title: 'Time',
  description: 'clock',
  image: 'ghcr.io/x/time:1',
};
const remoteEntry: RegistryServer = {
  name: 'io.example/remote',
  title: 'Remote server',
  description: 'Hosted elsewhere',
  url: 'https://mcp.example.test/remote',
};
const catalog: RegistryServer[] = [localEntry, remoteEntry];

/** Server info advertising the registryAuth capability (gates the Settings Registry tab + its shortcuts). */
const authCapableInfo = () => ({
  mode: 'spawned' as const,
  thvVersion: 'v0.80.0',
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
  },
});

async function tick(ms = 0) {
  await vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(router, 'goto').mockImplementation(() => {});
  api.listRegistry.mockReset();
  api.searchRegistry.mockReset();
  api.refreshRegistry.mockReset();
  api.getServerInfo.mockReset();
  api.createWorkload.mockReset();
  api.getRegistryAuthStatus.mockReset();
  api.registryLogin.mockReset();
  api.registryLogout.mockReset();
  api.listRegistry.mockResolvedValue(catalog);
  // No registryAuth capability advertised by default: the F6 auth UI is absent unless a
  // test opts in (mirrors the F5 spec's default for workloadEdit).
  api.getServerInfo.mockResolvedValue({
    mode: 'spawned',
    thvVersion: 'v0.80.0',
    capabilities: { packages: true, secrets: true, volumes: true, networkProfiles: true, podmanHostAccess: true },
  });
  api.createWorkload.mockResolvedValue({ name: 'time' });
  api.getRegistryAuthStatus.mockResolvedValue({ auth_status: 'configured', auth_type: 'oauth' });
  api.registryLogin.mockResolvedValue({ status: 'authenticated' });
  api.registryLogout.mockResolvedValue({ status: 'logged_out' });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Registry', () => {
  test('renders the catalog as cards with kind badges and the live count', async () => {
    render(Registry);
    await tick(0);
    const results = screen.getByTestId('registry-results');
    expect(results).toHaveClass('registry-grid');
    expect(screen.getByText('Time')).toBeInTheDocument();
    expect(screen.getByText('Remote server')).toBeInTheDocument();
    expect(screen.getByText('Hosted elsewhere')).toBeInTheDocument();
    const [localCard, remoteCard] = screen.getAllByTestId('registry-card');
    expect(within(localCard!).getByTestId('registry-kind-badge')).toHaveTextContent('Local');
    expect(within(remoteCard!).getByTestId('registry-kind-badge')).toHaveTextContent('Remote');
    expect(screen.getByText('2 entries in catalog')).toBeInTheDocument();
  });

  test('toggles the Cards/List view and keeps it independent of filtering', async () => {
    render(Registry);
    await tick(0);
    expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true');
    await fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByTestId('registry-results')).toHaveClass('registry-list');
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
    await fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    expect(screen.getByTestId('registry-results')).toHaveClass('registry-grid');
  });

  test('type filter offers All/Local/Remote only and filters client-side', async () => {
    render(Registry);
    await tick(0);
    const select = screen.getByLabelText('Registry type filter');
    expect([...select.querySelectorAll('option')].map(option => option.textContent)).toEqual([
      'All types',
      'Local servers',
      'Remote servers',
    ]);
    expect(screen.queryByText('Collections')).not.toBeInTheDocument();

    await fireEvent.change(select, { target: { value: 'remote' } });
    expect(screen.getByText('Remote server')).toBeInTheDocument();
    expect(screen.queryByText('Time')).not.toBeInTheDocument();
    expect(screen.getByText('1 entry in catalog')).toBeInTheDocument();

    await fireEvent.change(select, { target: { value: 'local' } });
    expect(screen.getByText('Time')).toBeInTheDocument();
    expect(screen.queryByText('Remote server')).not.toBeInTheDocument();

    await fireEvent.change(select, { target: { value: 'all' } });
    expect(screen.getByText('2 entries in catalog')).toBeInTheDocument();
  });

  test('debounces search and shows the no-match copy', async () => {
    api.searchRegistry.mockResolvedValue([]);
    render(Registry);
    await tick(0);
    await fireEvent.input(screen.getByLabelText('Search registry'), { target: { value: 'zzz' } });
    await tick(299);
    expect(api.searchRegistry).not.toHaveBeenCalled();
    await tick(1);
    expect(api.searchRegistry).toHaveBeenCalledWith('zzz');
    expect(await screen.findByText('No catalog entries match your search and type filter.')).toBeInTheDocument();
    expect(screen.getByText('0 entries in catalog')).toBeInTheDocument();
  });

  test('shows the empty-catalog copy when nothing is loaded and nothing is filtered', async () => {
    api.listRegistry.mockResolvedValue([]);
    render(Registry);
    await tick(0);
    expect(await screen.findByText('No catalog entries in the ToolHive registry.')).toBeInTheDocument();
  });

  test('load failure renders ErrorBanner', async () => {
    api.listRegistry.mockImplementation(async () => {
      throw new Error('down');
    });
    render(Registry);
    await tick(0);
    expect(screen.getByRole('alert')).toHaveTextContent('down');
  });

  test('search results are not clobbered by a late list response', async () => {
    let finishList!: (servers: RegistryServer[]) => void;
    api.listRegistry.mockReturnValueOnce(
      new Promise(resolve => {
        finishList = resolve;
      }),
    );
    api.searchRegistry.mockResolvedValue([remoteEntry]);
    render(Registry);
    await fireEvent.input(screen.getByLabelText('Search registry'), { target: { value: 'remote' } });
    await tick(300);
    expect(api.searchRegistry).toHaveBeenCalledWith('remote');
    await tick(0);
    expect(screen.getByText('Remote server')).toBeInTheDocument();
    expect(screen.queryByText('Time')).not.toBeInTheDocument();

    finishList(catalog);
    await tick(0);
    // The stale list response (from the initial unfiltered load) is discarded.
    expect(screen.getByText('Remote server')).toBeInTheDocument();
    expect(screen.queryByText('Time')).not.toBeInTheDocument();
    expect(screen.getByText('1 entry in catalog')).toBeInTheDocument();
  });

  test('refreshes once, reloads the active query and updates the count', async () => {
    api.listRegistry.mockResolvedValueOnce([localEntry]).mockResolvedValueOnce([localEntry, remoteEntry]);
    api.searchRegistry.mockResolvedValue([remoteEntry]);
    let finishRefresh!: () => void;
    api.refreshRegistry.mockReturnValueOnce(new Promise<void>(resolve => (finishRefresh = resolve)));
    render(Registry);
    await tick(0);
    await fireEvent.input(screen.getByLabelText('Search registry'), { target: { value: 'remote' } });
    await tick(300);
    await screen.findByText('Remote server');

    const refresh = screen.getByRole('button', { name: 'Refresh catalog' });
    await fireEvent.click(refresh);
    expect(refresh).toBeDisabled();
    expect(refresh).toHaveTextContent('Refreshing…');
    await fireEvent.click(refresh);
    finishRefresh();

    await vi.waitFor(() => expect(api.searchRegistry).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Refresh catalog' })).toBeEnabled());
    expect(screen.getByText('1 entry in catalog')).toBeInTheDocument();
    expect(screen.getByText('Remote server')).toBeInTheDocument();
    expect(api.refreshRegistry).toHaveBeenCalledExactlyOnceWith();
    expect(api.listRegistry).toHaveBeenCalledTimes(2);
  });

  test('applies the latest query after a pending search debounce overlaps refresh', async () => {
    const refreshedEntries: RegistryServer[] = [
      { name: 'io.example/fresh', title: 'Fresh result' },
      { name: 'io.example/other', title: 'Other refreshed server' },
    ];
    let refreshFinished = false;
    api.listRegistry
      .mockResolvedValueOnce([{ name: 'io.example/old', title: 'Old result' }])
      .mockResolvedValueOnce(refreshedEntries);
    api.searchRegistry.mockImplementation(async () =>
      refreshFinished ? [refreshedEntries[0]!] : [{ name: 'io.example/old', title: 'Stale search result' }],
    );
    let finishRefresh!: () => void;
    api.refreshRegistry.mockReturnValueOnce(
      new Promise<void>(resolve => {
        finishRefresh = () => {
          refreshFinished = true;
          resolve();
        };
      }),
    );
    render(Registry);
    await tick(0);
    await fireEvent.input(screen.getByLabelText('Search registry'), { target: { value: 'fresh' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Refresh catalog' }));

    await tick(300);
    expect(api.searchRegistry).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Refresh catalog' })).toBeDisabled();

    finishRefresh();
    await tick(0);

    expect(api.searchRegistry).toHaveBeenCalledExactlyOnceWith('fresh');
    expect(screen.getByText('1 entry in catalog')).toBeInTheDocument();
    expect(screen.getByText('Fresh result')).toBeInTheDocument();
    expect(screen.queryByText('Stale search result')).not.toBeInTheDocument();
  });

  test('refresh failure keeps the last good results and shows the typed registry error', async () => {
    api.refreshRegistry.mockRejectedValueOnce(
      new ToolHiveRegistryError('registry_auth_required', 503, 'registry requires authentication'),
    );
    render(Registry);
    await tick(0);
    await screen.findByText('Time');

    await fireEvent.click(screen.getByRole('button', { name: 'Refresh catalog' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('registry requires authentication');
    expect(screen.getByText('Time')).toBeInTheDocument();
    expect(screen.getByText('2 entries in catalog')).toBeInTheDocument();
  });

  test('failed refresh releases loading and allows retry after preempting the initial load', async () => {
    let finishInitialLoad!: (servers: RegistryServer[]) => void;
    api.listRegistry.mockReturnValueOnce(
      new Promise(resolve => {
        finishInitialLoad = resolve;
      }),
    );
    api.refreshRegistry.mockRejectedValueOnce(new Error('refresh unavailable'));
    api.listRegistry.mockResolvedValueOnce([
      { name: 'io.example/recovered', title: 'Recovered server', image: 'ghcr.io/x/recovered:1' },
    ]);
    render(Registry);
    await tick(0);

    await fireEvent.click(screen.getByRole('button', { name: 'Refresh catalog' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('refresh unavailable');
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();

    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Recovered server')).toBeInTheDocument();
    finishInitialLoad([{ name: 'io.example/stale', title: 'Stale server' }]);
    await tick(0);
    expect(screen.queryByText('Stale server')).not.toBeInTheDocument();
  });

  test('Add custom server opens the existing manual create flow without prefill', async () => {
    const onAddServer = vi.fn();
    render(Registry, { onAddServer });
    await tick(0);
    await fireEvent.click(screen.getByRole('button', { name: 'Add custom server' }));
    expect(onAddServer).toHaveBeenCalledExactlyOnceWith();
  });

  test('Configure source sits beside Add custom server and navigates to Settings (the Registry tab)', async () => {
    api.getServerInfo.mockResolvedValue(authCapableInfo());
    render(Registry);
    await tick(0);
    expect(screen.getByRole('button', { name: 'Add custom server' })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Configure source' }));
    // Deep link (VP-B follow-up): the ?section param makes Settings open the Registry
    // tab directly instead of landing on Connection & startup.
    expect(router.goto).toHaveBeenCalledExactlyOnceWith('/settings?section=registry');
  });

  test('without the registryAuth capability the Configure source shortcut stays absent', async () => {
    // Default beforeEach capabilities: registryAuth is not advertised, so Settings
    // would have no Registry tab to land on — the shortcut must not render.
    render(Registry);
    await tick(0);
    expect(screen.getByRole('button', { name: 'Add custom server' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Configure source' })).toBeNull();
  });

  test('card Configure opens the configure flow prefilled from the entry', async () => {
    render(Registry);
    await tick(0);
    await fireEvent.click(screen.getByRole('button', { name: 'Configure Time' }));
    const dialog = await screen.findByRole('dialog', { name: 'Configure Time' });
    expect(dialog).toHaveTextContent('ghcr.io/x/time:1');
    expect(screen.getByLabelText('Workload name')).toHaveValue('time');
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('More details shows the entry, and Configure installation continues into the configure flow', async () => {
    render(Registry);
    await tick(0);
    await fireEvent.click(screen.getAllByRole('button', { name: 'More details →' })[0]!);
    const details = await screen.findByRole('dialog', { name: 'Time' });
    expect(details).toHaveTextContent('clock');
    expect(details).toHaveTextContent('ghcr.io/x/time:1');
    await fireEvent.click(screen.getByRole('button', { name: 'Configure installation' }));
    const configure = await screen.findByRole('dialog', { name: 'Configure Time' });
    expect(configure).toHaveTextContent('ghcr.io/x/time:1');
  });

  test('installing from the configure flow uses the create pipeline and follows progress to MCP Servers', async () => {
    render(Registry);
    await tick(0);
    await fireEvent.click(screen.getByRole('button', { name: 'Configure Time' }));
    await screen.findByRole('dialog', { name: 'Configure Time' });
    await tick(0);
    await fireEvent.input(screen.getByLabelText('Group'), { target: { value: 'default' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Review installation' }));
    await screen.findByText('Review the configuration before installing.');
    await fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    await tick(0);
    expect(api.createWorkload).toHaveBeenCalledExactlyOnceWith({
      name: 'time',
      image: 'ghcr.io/x/time:1',
      transport: 'stdio',
      proxy_mode: 'streamable-http',
      group: 'default',
    });
    expect(router.goto).toHaveBeenCalledWith('/');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('remote cards install through a url-based create and follow progress to MCP Servers (RI)', async () => {
    render(Registry);
    await tick(0);
    await fireEvent.click(screen.getByRole('button', { name: 'Configure Remote server' }));
    const dialog = await screen.findByRole('dialog', { name: 'Configure Remote server' });
    expect(dialog).toHaveTextContent('https://mcp.example.test/remote');
    await tick(0);
    await fireEvent.click(screen.getByRole('button', { name: 'Review installation' }));
    await screen.findByText('Review the configuration before installing.');
    await fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    await tick(0);
    // The request carries url (no image); the entry declares no transport, so the remote
    // fallback applies (streamable-http, never stdio for a URL-backed server).
    expect(api.createWorkload).toHaveBeenCalledExactlyOnceWith({
      name: 'remote',
      url: 'https://mcp.example.test/remote',
      transport: 'streamable-http',
    });
    expect(router.goto).toHaveBeenCalledWith('/');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Registry · registry auth (F6)', () => {
  // Imported from the flow module so the spec tracks the component's cadence/budget.
  const POLL_MS = AUTH_POLL_INTERVAL_MS;
  const POLL_COUNT = AUTH_POLL_ATTEMPTS;

  const authRequiredError = () =>
    new ToolHiveRegistryError('registry_auth_required', 503, 'registry requires authentication');

  /** Renders with the auth-required error blocking the catalog and waits for the banner. */
  async function mountAuthRequired() {
    api.getServerInfo.mockResolvedValue(authCapableInfo());
    api.listRegistry.mockRejectedValueOnce(authRequiredError());
    render(Registry);
    await tick(0);
    await vi.waitFor(() => expect(screen.getByTestId('registry-auth-banner')).toBeInTheDocument());
    return screen.getByTestId('registry-auth-banner');
  }

  test('a typed registry_auth_required error shows the sign-in banner instead of the generic error banner', async () => {
    const banner = await mountAuthRequired();
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Registry sign-in required');
    expect(banner).toHaveTextContent('registry requires authentication');
    expect(banner).toHaveTextContent('Current sign-in state: configured.');
    expect(screen.getByTestId('registry-auth-sign-in')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    // The auth banner owns the typed error; the generic banner stays absent.
    expect(screen.queryByText('Cannot reach ToolHive')).toBeNull();
    expect(api.getRegistryAuthStatus).toHaveBeenCalledTimes(1);
  });

  test('signing in is kick-off + poll: pending never claims signed-in; confirmation reloads the catalog', async () => {
    const banner = await mountAuthRequired();
    await fireEvent.click(screen.getByTestId('registry-auth-sign-in'));
    await tick(0);
    expect(api.registryLogin).toHaveBeenCalledExactlyOnceWith();
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Waiting for registry sign-in');
    expect(banner).not.toHaveTextContent('Signed in to the registry');
    expect(banner).toHaveTextContent('Current sign-in state: configured.');
    expect(screen.getByTestId('registry-auth-pending')).toBeDisabled();
    // First probe still reports configured; the banner keeps waiting.
    await tick(POLL_MS);
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Waiting for registry sign-in');
    // ToolHive reporting authenticated is the only proof this UI accepts.
    api.getRegistryAuthStatus.mockResolvedValueOnce({ auth_status: 'authenticated', auth_type: 'oauth' });
    await tick(POLL_MS);
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Signed in to the registry');
    expect(api.listRegistry).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(screen.getByText('Time')).toBeInTheDocument());
    expect(screen.getByTestId('registry-auth-sign-out')).toBeInTheDocument();
  });

  test('an unconfirmed sign-in times out honestly and offers to try again or reload', async () => {
    const banner = await mountAuthRequired();
    await fireEvent.click(screen.getByTestId('registry-auth-sign-in'));
    await tick(0);
    await tick(POLL_MS * POLL_COUNT);
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Registry sign-in not confirmed');
    expect(banner).toHaveTextContent(/not confirmed within two minutes/);
    expect(banner).not.toHaveTextContent('Signed in to the registry');
    expect(screen.getByTestId('registry-auth-retry-sign-in')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload catalog' })).toBeInTheDocument();
    // Trying again restarts the flow and can still confirm.
    api.getRegistryAuthStatus.mockResolvedValueOnce({ auth_status: 'authenticated', auth_type: 'oauth' });
    await fireEvent.click(screen.getByTestId('registry-auth-retry-sign-in'));
    await tick(0);
    expect(api.registryLogin).toHaveBeenCalledTimes(2);
    await tick(POLL_MS);
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Signed in to the registry');
  });

  test('the typed 400 (OAuth not configured) surfaces its message plus the honest configuration pointer', async () => {
    const banner = await mountAuthRequired();
    api.registryLogin.mockRejectedValueOnce(
      new ToolHiveApiError(400, 'oauth is not configured for registry', 'POST', '/api/v1beta/registry/auth/login'),
    );
    await fireEvent.click(screen.getByTestId('registry-auth-sign-in'));
    await tick(0);
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Registry sign-in failed');
    expect(banner).toHaveTextContent(/oauth is not configured for registry/);
    // RG: the honest configuration pointer now names the in-extension Settings section.
    expect(banner).toHaveTextContent(/Configure it in Settings → Registry/);
    // The banner stays action-light: the Configure source affordance lives in the
    // page heading (which this mount renders, capability advertised), not here.
    expect(within(banner).queryByRole('button', { name: 'Configure source' })).toBeNull();
    expect(screen.getByTestId('registry-auth-retry-sign-in')).toBeInTheDocument();
    // The failure is terminal for this attempt: no poll was started.
    expect(api.getRegistryAuthStatus).toHaveBeenCalledTimes(1);
  });

  test('signing out refreshes the reported state and the catalog; the banner follows the outcome', async () => {
    await mountAuthRequired();
    api.getRegistryAuthStatus.mockResolvedValueOnce({ auth_status: 'authenticated', auth_type: 'oauth' });
    await fireEvent.click(screen.getByTestId('registry-auth-sign-in'));
    await tick(0);
    await tick(POLL_MS);
    await vi.waitFor(() => expect(screen.getByTestId('registry-auth-sign-out')).toBeInTheDocument());
    // After sign-out the catalog is blocked again: the derived auth-required banner returns.
    api.listRegistry.mockRejectedValueOnce(authRequiredError());
    await fireEvent.click(screen.getByTestId('registry-auth-sign-out'));
    await tick(0);
    expect(api.registryLogout).toHaveBeenCalledExactlyOnceWith();
    await vi.waitFor(() =>
      expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Registry sign-in required'),
    );
    expect(api.getRegistryAuthStatus).toHaveBeenCalledTimes(3);
    expect(screen.queryByTestId('registry-auth-sign-out')).toBeNull();
  });

  test('signing out with a working catalog shows the signed-out strip with an honest state report', async () => {
    await mountAuthRequired();
    api.getRegistryAuthStatus.mockResolvedValueOnce({ auth_status: 'authenticated', auth_type: 'oauth' });
    await fireEvent.click(screen.getByTestId('registry-auth-sign-in'));
    await tick(0);
    await tick(POLL_MS);
    await vi.waitFor(() => expect(screen.getByTestId('registry-auth-sign-out')).toBeInTheDocument());
    await fireEvent.click(screen.getByTestId('registry-auth-sign-out'));
    await tick(0);
    expect(api.registryLogout).toHaveBeenCalledExactlyOnceWith();
    await vi.waitFor(() =>
      expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Signed out of the registry'),
    );
    expect(screen.getByTestId('registry-auth-banner')).toHaveTextContent(
      /reports the registry sign-in state as configured/,
    );
    expect(screen.getByTestId('registry-auth-sign-in')).toBeInTheDocument();
  });

  test('the registryAuth capability gate keeps the auth UI absent for the typed error', async () => {
    // Default beforeEach capabilities: registryAuth is not advertised.
    api.listRegistry.mockRejectedValueOnce(authRequiredError());
    render(Registry);
    await tick(0);
    expect(screen.queryByTestId('registry-auth-banner')).toBeNull();
    expect(await screen.findByRole('alert')).toHaveTextContent('registry requires authentication');
  });

  test('no auth chrome when nothing is actionable, even when already authenticated', async () => {
    api.getServerInfo.mockResolvedValue(authCapableInfo());
    api.getRegistryAuthStatus.mockResolvedValue({ auth_status: 'authenticated', auth_type: 'oauth' });
    render(Registry);
    await tick(0);
    await screen.findByText('Time');
    expect(screen.queryByTestId('registry-auth-banner')).toBeNull();
    expect(api.registryLogin).not.toHaveBeenCalled();
  });
});
