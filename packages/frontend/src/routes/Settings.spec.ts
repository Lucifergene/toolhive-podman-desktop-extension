import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { router } from 'tinro';
import Settings from './Settings.svelte';

const api = vi.hoisted(() => ({
  getServerInfo: vi.fn(),
  startServer: vi.fn(),
  installThv: vi.fn(),
  getConfiguration: vi.fn(),
  updateConfiguration: vi.fn(),
  getRegistryAuthStatus: vi.fn(),
  updateRegistryConfig: vi.fn(),
  registryLogin: vi.fn(),
  registryLogout: vi.fn(),
  listSecretKeys: vi.fn(),
  createOrUpdateSecret: vi.fn(),
  deleteSecret: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

beforeEach(() => {
  Object.values(api).forEach(m => m.mockReset());
  // Every test starts from the plain-navigation route (no lingering ?section= deep link).
  router.goto('/');
  api.getConfiguration.mockResolvedValue({ connectOnly: false });
  api.updateConfiguration.mockResolvedValue(undefined);
  api.startServer.mockResolvedValue({ starting: true });
  api.listSecretKeys.mockResolvedValue(['github', 'atlassian-token']);
  api.createOrUpdateSecret.mockResolvedValue(undefined);
  api.deleteSecret.mockResolvedValue(undefined);
});

/** Full v0.80.0 capability set (the mock's own server fixture shape). */
const CAPABILITIES = {
  packages: true,
  secrets: true,
  volumes: true,
  networkProfiles: true,
  podmanHostAccess: true,
  workloadEdit: true,
  groups: true,
  remoteAuth: true,
  registryAuth: true,
};

/** The live-probed default envelope: built-in registry, no auth. */
const DEFAULT_ENVELOPE = {
  auth_status: 'none',
  auth_type: '',
  registry_name: 'default',
  registry_type: 'default',
  registry_source: '',
};

/** A configured remote-URL registry with OAuth (the shape after a prior configure). */
const CONFIGURED_URL_ENVELOPE = {
  auth_status: 'configured',
  auth_type: 'oauth',
  registry_name: 'default',
  registry_type: 'url',
  registry_source: 'https://old.example.test/catalog.json',
  auth_config: {
    client_id: 'old-app',
    issuer: 'https://old.accounts.example.test',
    scopes: ['openid'],
    audience: 'old-registry',
  },
};
afterEach(cleanup);

describe('Settings', () => {
  test('renders discovered server info', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', socketPath: '/run/thv.sock', thvVersion: 'v0.80.1' });
    render(Settings);
    expect(await screen.findByText('/run/thv.sock')).toBeInTheDocument();
    expect(screen.getByTestId('mode-badge')).toHaveTextContent('discovered');
    expect(screen.getByText('v0.80.1')).toBeInTheDocument();
    expect(screen.queryByText(/below v0\.79\.0/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start server' })).not.toBeInTheDocument();
  });

  test('renders version warning when versionBelowFloor is true', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'spawned', thvVersion: 'v0.70.0', versionBelowFloor: true });
    render(Settings);
    expect(await screen.findByText('⚠ below v0.79.0')).toBeInTheDocument();
  });

  test('toggle updates configuration via api', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered' });
    render(Settings);
    // VP-B / LUNA Settings #3: the mockup's exact checkbox wording.
    const box = await screen.findByRole('checkbox', { name: 'Connect only to an existing ToolHive server' });
    expect(box).not.toBeChecked();
    expect(
      screen.getByText('Takes effect after reloading the extension / restarting Podman Desktop'),
    ).toBeInTheDocument();
    await fireEvent.click(box);
    expect(api.updateConfiguration).toHaveBeenCalledWith('toolhive', { connectOnly: true });
  });

  test('shows start button when no server', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'none' });
    render(Settings);
    const btn = await screen.findByRole('button', { name: 'Start server' });
    await fireEvent.click(btn);
    expect(api.startServer).toHaveBeenCalled();
  });

  test('polls server info after start until mode leaves none', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo
        .mockResolvedValueOnce({ mode: 'none' })
        .mockResolvedValueOnce({ mode: 'none', starting: true })
        .mockResolvedValue({ mode: 'spawned', thvVersion: 'v0.80.0' });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Start server' }));
      await vi.advanceTimersByTimeAsync(1000);
      expect(screen.getByTestId('mode-badge')).toHaveTextContent('none');
      await vi.advanceTimersByTimeAsync(1000);
      expect(screen.getByTestId('mode-badge')).toHaveTextContent('spawned');
      expect(api.getServerInfo).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  test('toggle reflects saved config even if getServerInfo fails', async () => {
    api.getServerInfo.mockRejectedValue(new Error('boom'));
    api.getConfiguration.mockResolvedValue({ connectOnly: true });
    render(Settings);
    expect(await screen.findByRole('checkbox', { name: /connect only/i })).toBeChecked();
  });

  test('unchecking connect-only persists false through the boolean callback (R03 seam)', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered' });
    api.getConfiguration.mockResolvedValue({ connectOnly: true });
    render(Settings);
    const box = await screen.findByRole('checkbox', { name: 'Connect only to an existing ToolHive server' });
    expect(box).toBeChecked();
    await fireEvent.click(box);
    expect(api.updateConfiguration).toHaveBeenCalledExactlyOnceWith('toolhive', { connectOnly: false });
    expect(box).not.toBeChecked();
  });

  test('a rejected connect-only toggle rolls the checkbox back to the persisted state (R03 seam)', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered' });
    api.getConfiguration.mockResolvedValue({ connectOnly: true });
    api.updateConfiguration.mockRejectedValue(new Error('boom'));
    render(Settings);
    const box = await screen.findByRole('checkbox', { name: 'Connect only to an existing ToolHive server' });
    expect(box).toBeChecked();
    await fireEvent.click(box);
    // The optimistic flip reverts on rejection and the shared banner states the failure.
    await vi.waitFor(() => expect(box).toBeChecked());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('boom');
    expect(api.updateConfiguration).toHaveBeenCalledExactlyOnceWith('toolhive', { connectOnly: false });
  });

  test('settings shows download hint when no binary', async () => {
    vi.useFakeTimers();
    try {
      api.installThv.mockResolvedValue({ started: true });
      api.getServerInfo
        .mockResolvedValueOnce({ mode: 'none', noBinary: true, lastError: 'whatever' })
        .mockResolvedValueOnce({ mode: 'none', noBinary: true, installState: 'downloading' })
        .mockResolvedValue({ mode: 'none', noBinary: false, installState: 'done' });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Download thv…' }));
      expect(api.installThv).toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1000);
      expect(screen.getByTestId('install-state')).toHaveTextContent('Downloading thv');
      await vi.advanceTimersByTimeAsync(1000);
      expect(screen.getByTestId('install-state')).toHaveTextContent('thv installed');
      expect(screen.queryByRole('button', { name: 'Download thv…' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Start server' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  test('hides download hint when binary exists', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'none', noBinary: false, lastError: 'thv binary not found' });
    render(Settings);
    await screen.findByRole('button', { name: 'Start server' });
    expect(screen.queryByRole('button', { name: 'Download thv…' })).not.toBeInTheDocument();
  });

  test('shows install error on failure', async () => {
    vi.useFakeTimers();
    try {
      api.installThv.mockResolvedValue({ started: true });
      api.getServerInfo
        .mockResolvedValueOnce({ mode: 'none', noBinary: true })
        .mockResolvedValue({ mode: 'none', noBinary: true, installState: 'failed', installError: 'boom' });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Download thv…' }));
      await vi.advanceTimersByTimeAsync(1000);
      expect(screen.getByRole('alert')).toHaveTextContent('boom');
    } finally {
      vi.useRealTimers();
    }
  });

  test('start stops polling on a fast failure and renders lastError with reason', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo
        .mockResolvedValueOnce({ mode: 'none' })
        .mockResolvedValue({ mode: 'none', reason: 'spawn-failed', lastError: 'thv serve exited 1: bind' });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Start server' }));
      await vi.advanceTimersByTimeAsync(1000);
      expect(screen.getByTestId('last-error')).toHaveTextContent('(spawn-failed): thv serve exited 1: bind');
      expect(screen.getByRole('button', { name: 'Start server' })).not.toBeDisabled();
      await vi.advanceTimersByTimeAsync(5000);
      expect(api.getServerInfo).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  test('start releases a stale starting state after a status RPC failure', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo
        .mockResolvedValueOnce({ mode: 'none' })
        .mockResolvedValueOnce({ mode: 'none', starting: true })
        .mockRejectedValue(new Error('status RPC unavailable'));
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Start server' }));
      await vi.advanceTimersByTimeAsync(4000);

      expect(screen.getByRole('alert')).toHaveTextContent('status RPC unavailable');
      expect(screen.getByRole('button', { name: 'Start server' })).not.toBeDisabled();
      expect(screen.queryByTestId('server-starting')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  test('keeps following a server start until retries settle after 20 seconds', async () => {
    vi.useFakeTimers();
    try {
      let polls = 0;
      api.getServerInfo.mockResolvedValueOnce({ mode: 'none' }).mockImplementation(async () => {
        polls++;
        if (polls <= 20) return { mode: 'none', starting: true };
        return {
          mode: 'none',
          reason: 'runtime-unavailable',
          lastError: 'thv serve exited 1: no container runtime available',
        };
      });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Start server' }));
      await vi.advanceTimersByTimeAsync(21_000);
      expect(screen.getByText(`ToolHive can't reach a container runtime`)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Start server' })).not.toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  test('settings tolerates intermittent status RPC failures while following a start', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo
        .mockResolvedValueOnce({ mode: 'none' })
        .mockRejectedValueOnce(new Error('intermittent status failure'))
        .mockRejectedValueOnce(new Error('intermittent status failure'))
        .mockResolvedValueOnce({ mode: 'none', starting: true })
        .mockRejectedValueOnce(new Error('intermittent status failure'))
        .mockRejectedValueOnce(new Error('intermittent status failure'))
        .mockResolvedValue({ mode: 'spawned' });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Start server' }));
      await vi.advanceTimersByTimeAsync(6000);

      expect(screen.getByTestId('mode-badge')).toHaveTextContent('spawned');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  test('releases a stuck starting state after the status deadline', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo.mockResolvedValueOnce({ mode: 'none' }).mockResolvedValue({ mode: 'none', starting: true });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      await fireEvent.click(screen.getByRole('button', { name: 'Start server' }));
      await vi.advanceTimersByTimeAsync(61_000);

      expect(screen.queryByTestId('server-starting')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Start server' })).not.toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  test('runtime-unavailable: shows the recovery checklist alongside the raw error', async () => {
    api.getServerInfo.mockResolvedValue({
      mode: 'none',
      reason: 'runtime-unavailable',
      lastError: 'thv serve exited 1: no container runtime available',
    });
    render(Settings);
    expect(await screen.findByText(`ToolHive can't reach a container runtime`)).toBeInTheDocument();
    expect(screen.getByText(/confirm the Podman machine shows/)).toBeInTheDocument();
    expect(screen.getByText(/thv serve exited 1: no container runtime available/)).toBeInTheDocument();
  });

  test('a different failure reason keeps the single-line rendering, no checklist', async () => {
    api.getServerInfo.mockResolvedValue({
      mode: 'none',
      reason: 'spawn-failed',
      lastError: 'thv serve exited 1: bind',
    });
    render(Settings);
    expect(
      await screen.findByText('Server failed to start (spawn-failed): thv serve exited 1: bind'),
    ).toBeInTheDocument();
    expect(screen.queryByText(`ToolHive can't reach a container runtime`)).toBeNull();
  });

  test('mounted mid-spawn shows a transitional state and follows it to the outcome', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo
        .mockResolvedValueOnce({ mode: 'none', starting: true })
        .mockResolvedValue({ mode: 'spawned', thvVersion: 'v0.80.0' });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      expect(screen.getByRole('button', { name: 'Starting…' })).toBeDisabled();
      await vi.advanceTimersByTimeAsync(1000);
      expect(screen.getByTestId('mode-badge')).toHaveTextContent('spawned');
    } finally {
      vi.useRealTimers();
    }
  });

  test('errors render through the shared ErrorBanner without a retry action (PB)', async () => {
    api.getServerInfo.mockRejectedValue(new Error('boom'));
    render(Settings);
    const alert = await screen.findByRole('alert');
    // Shared banner chrome: the unified title plus the raw message.
    expect(alert).toHaveTextContent('Cannot reach ToolHive');
    expect(alert).toHaveTextContent('boom');
    // Settings has no dedicated retry handler (Start server / Download thv already re-run
    // the failed operation), so the banner renders without onRetry per its props.
    expect(alert.querySelector('button')).toBeNull();
  });

  test('focuses the screen heading on mount', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered' });
    render(Settings);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Settings' }));
  });
});

describe('Settings — Registry tab (RG)', () => {
  test('the Registry tab is absent when the registryAuth capability is not advertised', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: { ...CAPABILITIES, registryAuth: false } });
    render(Settings);
    await screen.findByRole('button', { name: 'Connection & startup' });
    expect(screen.queryByRole('button', { name: 'Registry' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('registry-settings')).not.toBeInTheDocument();
    expect(api.getRegistryAuthStatus).not.toHaveBeenCalled();
  });

  test('the Registry tab is absent when capabilities are not advertised at all', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered' });
    render(Settings);
    await screen.findByRole('button', { name: 'Connection & startup' });
    expect(screen.queryByRole('button', { name: 'Registry' })).not.toBeInTheDocument();
  });

  test('shows the current registry source state and prefills the OAuth form from the envelope', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    api.getRegistryAuthStatus.mockResolvedValue(CONFIGURED_URL_ENVELOPE);
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));
    const section = await screen.findByTestId('registry-settings');
    expect(section).toHaveTextContent('Registry source');
    // The current-state card renders once the mount probe resolves the envelope.
    expect(await screen.findByText('https://old.example.test/catalog.json')).toBeInTheDocument();
    expect(section).toHaveTextContent('configured');
    // OAuth form prefilled from the non-secret auth_config — never a credential value.
    expect(screen.getByLabelText(/issuer/i)).toHaveValue('https://old.accounts.example.test');
    expect(screen.getByLabelText(/client id/i)).toHaveValue('old-app');
    expect(screen.getByLabelText(/scopes/i)).toHaveValue('openid');
    expect(screen.getByLabelText(/audience/i)).toHaveValue('old-registry');
  });

  test('form → review → apply round-trip sends the typed request and confirms from the envelope', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
      api.getRegistryAuthStatus
        .mockResolvedValueOnce(DEFAULT_ENVELOPE) // mount probe
        .mockResolvedValueOnce(DEFAULT_ENVELOPE) // apply poll probe 1: change not visible yet
        .mockResolvedValueOnce(DEFAULT_ENVELOPE) // apply poll probe 2: change not visible yet
        .mockResolvedValue({
          auth_status: 'configured',
          auth_type: 'oauth',
          registry_name: 'default',
          registry_type: 'url',
          registry_source: 'https://registry.example.test/catalog.json',
          auth_config: {
            client_id: 'registry-app',
            issuer: 'https://accounts.example.test',
            scopes: ['openid', 'profile'],
            audience: 'registry',
          },
        });
      api.updateRegistryConfig.mockResolvedValue({ type: 'url' });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));

      // Edit: remote JSON URL source + OAuth configuration.
      fireEvent.change(screen.getByLabelText(/source type/i), { target: { value: 'url' } });
      fireEvent.input(screen.getByLabelText(/registry url/i), {
        target: { value: 'https://registry.example.test/catalog.json' },
      });
      fireEvent.input(screen.getByLabelText(/issuer/i), { target: { value: 'https://accounts.example.test' } });
      fireEvent.input(screen.getByLabelText(/client id/i), { target: { value: 'registry-app' } });
      fireEvent.input(screen.getByLabelText(/scopes/i), { target: { value: 'openid, profile' } });
      fireEvent.input(screen.getByLabelText(/audience/i), { target: { value: 'registry' } });

      // Review: summary states what will change before anything is sent.
      fireEvent.click(screen.getByRole('button', { name: 'Review source change' }));
      const review = screen.getByTestId('registry-review');
      expect(review).toHaveTextContent('https://registry.example.test/catalog.json');
      expect(review).toHaveTextContent('registry-app');
      expect(api.updateRegistryConfig).not.toHaveBeenCalled();

      // Apply: kick-off accepted, then the poll confirms from ToolHive's own report.
      fireEvent.click(screen.getByRole('button', { name: 'Apply change' }));
      expect(api.updateRegistryConfig).toHaveBeenCalledExactlyOnceWith({
        url: 'https://registry.example.test/catalog.json',
        allow_private_ip: false,
        auth: {
          issuer: 'https://accounts.example.test',
          client_id: 'registry-app',
          scopes: ['openid', 'profile'],
          audience: 'registry',
        },
      });
      await vi.advanceTimersByTimeAsync(2_000);
      expect(screen.getByTestId('registry-apply-status')).toHaveTextContent('Applying');
      await vi.advanceTimersByTimeAsync(4_000);
      expect(screen.getByTestId('registry-apply-status')).toHaveTextContent('applied');
      expect(screen.queryByTestId('registry-review')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  test('private-IP checkbox: checked → review → apply carries allow_private_ip: true, then resets on confirm (R03)', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
      api.getRegistryAuthStatus
        .mockResolvedValueOnce(DEFAULT_ENVELOPE) // mount probe
        .mockResolvedValueOnce(DEFAULT_ENVELOPE) // apply poll 1: change not visible yet
        .mockResolvedValue({
          ...DEFAULT_ENVELOPE,
          registry_type: 'url',
          registry_source: 'https://registry.example.test/catalog.json',
        });
      api.updateRegistryConfig.mockResolvedValue({ type: 'url' });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));

      fireEvent.change(screen.getByLabelText(/source type/i), { target: { value: 'url' } });
      fireEvent.input(screen.getByLabelText(/registry url/i), {
        target: { value: 'https://registry.example.test/catalog.json' },
      });

      // The restored stable testid wraps the native checkbox seam; the
      // accessible name drives the interaction.
      const wrapper = screen.getByTestId('registry-allow-private-ip');
      const box = within(wrapper).getByRole('checkbox', { name: 'Allow private IP addresses' });
      expect(box).not.toBeChecked();
      await fireEvent.click(box);
      expect(box).toBeChecked();

      // Review states what will change before anything is sent — no write before apply.
      fireEvent.click(screen.getByRole('button', { name: 'Review source change' }));
      expect(screen.getByTestId('registry-review')).toBeInTheDocument();
      expect(api.updateRegistryConfig).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Apply change' }));
      expect(api.updateRegistryConfig).toHaveBeenCalledExactlyOnceWith({
        url: 'https://registry.example.test/catalog.json',
        allow_private_ip: true,
      });

      // The poll confirms from ToolHive's own report; the checkbox resets —
      // the flag is not reported upstream, so the operator re-decides per change.
      await vi.advanceTimersByTimeAsync(2_000);
      expect(screen.getByTestId('registry-apply-status')).toHaveTextContent('Applying');
      await vi.advanceTimersByTimeAsync(2_000);
      expect(screen.getByTestId('registry-apply-status')).toHaveTextContent('applied');
      expect(screen.queryByTestId('registry-review')).not.toBeInTheDocument();
      expect(box).not.toBeChecked();
    } finally {
      vi.useRealTimers();
    }
  });

  test('the private-IP checkbox is disabled while an apply is in flight (R03)', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
      api.getRegistryAuthStatus.mockResolvedValue(DEFAULT_ENVELOPE);
      // The kick-off never settles: applying stays true for the whole test.
      api.updateRegistryConfig.mockImplementation(() => new Promise(() => undefined));
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));

      fireEvent.change(screen.getByLabelText(/source type/i), { target: { value: 'url' } });
      fireEvent.input(screen.getByLabelText(/registry url/i), {
        target: { value: 'https://registry.example.test/catalog.json' },
      });
      const box = screen.getByRole('checkbox', { name: 'Allow private IP addresses' });
      expect(box).toBeEnabled();

      fireEvent.click(screen.getByRole('button', { name: 'Review source change' }));
      fireEvent.click(screen.getByRole('button', { name: 'Apply change' }));
      await vi.advanceTimersByTimeAsync(0);
      expect(screen.getByTestId('registry-apply-status')).toHaveTextContent('Applying');
      // The in-flight apply locks the checkbox and both review actions.
      expect(box).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Applying…' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  test('a checked private-IP box never leaks into other source kinds: the seam and the request key are url/api-only (R03)', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    api.getRegistryAuthStatus.mockResolvedValue(DEFAULT_ENVELOPE);
    api.updateRegistryConfig.mockResolvedValue({ type: 'default' });
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));
    await screen.findByTestId('registry-settings');

    fireEvent.change(screen.getByLabelText(/source type/i), { target: { value: 'url' } });
    fireEvent.input(screen.getByLabelText(/registry url/i), {
      target: { value: 'https://registry.example.test/catalog.json' },
    });
    const box = screen.getByRole('checkbox', { name: 'Allow private IP addresses' });
    await fireEvent.click(box);
    expect(box).toBeChecked();

    // Resetting to the built-in default removes the checkbox from the form
    // and drops allow_private_ip from the sparse-pointer request body.
    fireEvent.change(screen.getByLabelText(/source type/i), { target: { value: 'default' } });
    expect(screen.queryByTestId('registry-allow-private-ip')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review source change' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply change' }));
    expect(api.updateRegistryConfig).toHaveBeenCalledExactlyOnceWith({});
  });

  test('review states the reset-to-default and auth-clear overwrite semantics', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    api.getRegistryAuthStatus.mockResolvedValue(CONFIGURED_URL_ENVELOPE);
    api.updateRegistryConfig.mockResolvedValue({ type: 'default' });
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));
    await screen.findByTestId('registry-settings');

    // Switch back to the built-in default and empty every OAuth field.
    fireEvent.change(screen.getByLabelText(/source type/i), { target: { value: 'default' } });
    fireEvent.input(screen.getByLabelText(/issuer/i), { target: { value: '' } });
    fireEvent.input(screen.getByLabelText(/client id/i), { target: { value: '' } });
    fireEvent.input(screen.getByLabelText(/scopes/i), { target: { value: '' } });
    fireEvent.input(screen.getByLabelText(/audience/i), { target: { value: '' } });

    fireEvent.click(screen.getByRole('button', { name: 'Review source change' }));
    const review = screen.getByTestId('registry-review');
    expect(review).toHaveTextContent(/resets to the built-in ToolHive default/);
    expect(review).toHaveTextContent(/OAuth configuration is cleared/);
    fireEvent.click(screen.getByRole('button', { name: 'Apply change' }));
    // Sparse pointer semantics: an empty body resets the source AND clears auth.
    expect(api.updateRegistryConfig).toHaveBeenCalledExactlyOnceWith({});
  });

  test('apply surfaces typed rejections through the shared ErrorBanner', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    api.getRegistryAuthStatus.mockResolvedValue(DEFAULT_ENVELOPE);
    api.updateRegistryConfig.mockRejectedValue(
      Object.assign(
        new Error('PUT /api/v1beta/registry/default failed: 400 auth.issuer and auth.client_id are required'),
        {
          name: 'ToolHiveApiError',
        },
      ),
    );
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));
    await screen.findByTestId('registry-settings');
    fireEvent.input(screen.getByLabelText(/issuer/i), { target: { value: 'https://accounts.example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review source change' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply change' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('auth.issuer and auth.client_id are required');
  });

  test('an apply that never confirms ends in the honest not-confirmed state', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
      api.getRegistryAuthStatus.mockResolvedValue(DEFAULT_ENVELOPE); // never reflects the change
      api.updateRegistryConfig.mockResolvedValue({ type: 'pending' }); // kick-off ack
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));
      fireEvent.change(screen.getByLabelText(/source type/i), { target: { value: 'url' } });
      fireEvent.input(screen.getByLabelText(/registry url/i), {
        target: { value: 'https://registry.example.test/catalog.json' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Review source change' }));
      fireEvent.click(screen.getByRole('button', { name: 'Apply change' }));
      await vi.advanceTimersByTimeAsync(60_000);
      const status = screen.getByTestId('registry-apply-status');
      expect(status).toHaveTextContent(/not confirmed/i);
      expect(status).toHaveTextContent(/current reported state/i);
    } finally {
      vi.useRealTimers();
    }
  });

  test('a same-bucket source change must not confirm from the stale pre-change envelope (FR-B blocker)', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
      // Mount/tab-load probes AND the first apply-poll probes all report the
      // STALE pre-change envelope (same type bucket: url → url) — exactly the
      // false-confirm window the review found. A deterministic counter keeps
      // the mock immune to extra mount-time probes.
      const NEW_ENVELOPE = {
        auth_status: 'configured',
        auth_type: 'oauth',
        registry_name: 'default',
        registry_type: 'url',
        registry_source: 'https://new.example.test/catalog.json',
        auth_config: {
          client_id: 'new-app',
          issuer: 'https://new.accounts.example.test',
          scopes: ['openid'],
          audience: 'new-registry',
        },
      };
      // Deterministic stale window: every probe BEFORE the apply and the first
      // three probes AFTER it report the stale envelope; the fourth post-apply
      // probe reports the change. Immune to mount-time call-count variance.
      let applyClicked = false;
      let postApplyProbes = 0;
      api.updateRegistryConfig.mockImplementation(async () => {
        applyClicked = true;
        return { type: 'pending' };
      });
      api.getRegistryAuthStatus.mockImplementation(async () => {
        if (applyClicked) postApplyProbes += 1;
        return postApplyProbes <= 3 ? CONFIGURED_URL_ENVELOPE : NEW_ENVELOPE;
      });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));
      // Same-bucket change: url → a different url, plus updated auth fields.
      fireEvent.input(screen.getByLabelText(/registry url/i), {
        target: { value: 'https://new.example.test/catalog.json' },
      });
      fireEvent.input(screen.getByLabelText(/client id/i), { target: { value: 'new-app' } });
      fireEvent.input(screen.getByLabelText(/issuer/i), { target: { value: 'https://new.accounts.example.test' } });
      fireEvent.click(screen.getByRole('button', { name: 'Review source change' }));
      fireEvent.click(screen.getByRole('button', { name: 'Apply change' }));
      // The early probes (2s cadence) see only the stale envelope: NOT confirmed yet.
      await vi.advanceTimersByTimeAsync(6_000);
      expect(screen.getByTestId('registry-apply-status')).toHaveTextContent(/applying/i);
      expect(screen.getByTestId('registry-apply-status')).not.toHaveTextContent(/applied/i);
      // A later probe reports the requested source: NOW confirmed.
      await vi.advanceTimersByTimeAsync(2_000);
      expect(screen.getByTestId('registry-apply-status')).toHaveTextContent(/applied/i);
    } finally {
      vi.useRealTimers();
    }
  });

  test('sign-in wiring: kick-off, then confirmed only by reported authenticated', async () => {
    vi.useFakeTimers();
    try {
      api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
      api.getRegistryAuthStatus.mockReturnValueOnce(Promise.resolve(DEFAULT_ENVELOPE));
      api.registryLogin.mockResolvedValue({ status: 'authenticated' });
      render(Settings);
      await vi.advanceTimersByTimeAsync(0);
      fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));
      fireEvent.click(screen.getByRole('button', { name: 'Sign in…' }));
      expect(api.registryLogin).toHaveBeenCalledExactlyOnceWith();
      // Kick-off resolution is NOT sign-in: the busy state stays until the poll sees it.
      expect(screen.getByTestId('registry-sign-in-state')).toHaveTextContent(/Waiting for registry sign-in/);
      api.getRegistryAuthStatus.mockReturnValue(
        Promise.resolve({ ...DEFAULT_ENVELOPE, auth_status: 'authenticated', auth_type: 'oauth' }),
      );
      await vi.advanceTimersByTimeAsync(2_000);
      expect(screen.getByTestId('registry-sign-in-state')).toHaveTextContent(/Signed in to the registry/);
      expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  test('sign-in surfaces the typed failure when the kick-off rejects', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    api.getRegistryAuthStatus.mockResolvedValue(DEFAULT_ENVELOPE);
    api.registryLogin.mockRejectedValue(
      Object.assign(new Error('oauth is not configured for this registry: PUT /api/v1beta/registry/default'), {
        name: 'ToolHiveApiError',
      }),
    );
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in…' }));
    // Wait for the typed rejection to replace the pending state, then assert both surfaces.
    expect(await screen.findByText(/oauth is not configured/)).toBeInTheDocument();
    const state = screen.getByTestId('registry-sign-in-state');
    expect(state).toHaveAttribute('role', 'alert');
    expect(screen.getByRole('button', { name: 'Try sign-in again' })).toBeInTheDocument();
  });

  test('sign out clears the reported state and refreshes the envelope', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    api.getRegistryAuthStatus
      .mockResolvedValueOnce({ ...DEFAULT_ENVELOPE, auth_status: 'authenticated', auth_type: 'oauth' })
      .mockResolvedValueOnce(DEFAULT_ENVELOPE);
    api.registryLogout.mockResolvedValue({ status: 'logged_out' });
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'Registry' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(api.registryLogout).toHaveBeenCalledExactlyOnceWith();
    const state = await screen.findByTestId('registry-sign-in-state');
    expect(state).toHaveTextContent(/Signed out of the registry/);
  });
});

describe('Settings — ToolHive Secrets tab (VP-B)', () => {
  test('renders the fourth section between Registry and Diagnostics when the secrets capability is advertised', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    render(Settings);
    await screen.findByRole('button', { name: 'Connection & startup' });
    const tabs = screen
      .getAllByRole('button')
      .filter(b => b.closest('[aria-label="Settings sections"]'))
      .map(b => b.textContent);
    expect(tabs).toEqual(['Connection & startup', 'Registry', 'ToolHive Secrets', 'Diagnostics']);
  });

  test('the tab is absent without the secrets capability', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: { ...CAPABILITIES, secrets: false } });
    render(Settings);
    await screen.findByRole('button', { name: 'Connection & startup' });
    expect(screen.queryByRole('button', { name: 'ToolHive Secrets' })).not.toBeInTheDocument();
    expect(api.listSecretKeys).not.toHaveBeenCalled();
  });

  test('the tab is absent when capabilities are not advertised at all', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered' });
    render(Settings);
    await screen.findByRole('button', { name: 'Connection & startup' });
    expect(screen.queryByRole('button', { name: 'ToolHive Secrets' })).not.toBeInTheDocument();
  });

  test('lists key NAMES only: rows render the store keys, never any value', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'ToolHive Secrets' }));
    const section = await screen.findByTestId('secrets-settings');
    expect(section).toHaveTextContent('Manage secret names and replace values without revealing stored credentials.');
    expect(await within(section).findByText('github')).toBeInTheDocument();
    expect(within(section).getByText('atlassian-token')).toBeInTheDocument();
    // The standing invariant: rows are key names only — every row offers the write actions.
    expect(within(section).getByRole('button', { name: 'Replace value for github' })).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Delete github' })).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'New secret' })).toBeInTheDocument();
  });

  test('an empty store renders an honest empty state', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    api.listSecretKeys.mockResolvedValue([]);
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'ToolHive Secrets' }));
    expect(await screen.findByText('No secrets stored yet.')).toBeInTheDocument();
  });

  test('new secret flow: name + value go to createOrUpdateSecret once; the list refreshes; the value never renders', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    api.listSecretKeys.mockResolvedValueOnce(['github']).mockResolvedValue(['github', 'new-token']);
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'ToolHive Secrets' }));
    await screen.findByText('github');

    fireEvent.click(screen.getByRole('button', { name: 'New secret' }));
    const dialog = screen.getByRole('dialog', { name: 'Write a secret' });
    const valueInput = within(dialog).getByLabelText(/new value/i);
    // Masked input, per ADR 0003.
    expect(valueInput).toHaveAttribute('type', 'password');
    expect(valueInput).toHaveAttribute('autocomplete', 'off');
    fireEvent.input(within(dialog).getByLabelText(/secret name/i), { target: { value: 'new-token' } });
    fireEvent.input(valueInput, { target: { value: 'raw-new-secret-value' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create secret' }));

    expect(api.createOrUpdateSecret).toHaveBeenCalledExactlyOnceWith('new-token', 'raw-new-secret-value');
    expect(await screen.findByText('new-token')).toBeInTheDocument();
    // The dialog is gone and the raw value is nowhere in the DOM.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('raw-new-secret-value')).not.toBeInTheDocument();
    expect(api.listSecretKeys).toHaveBeenCalledTimes(2);
  });

  test('replace value flow: the existing key is fixed and the value is re-sent through the same RPC', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'ToolHive Secrets' }));
    await screen.findByText('github');

    fireEvent.click(screen.getByRole('button', { name: 'Replace value for github' }));
    const dialog = screen.getByRole('dialog', { name: 'Replace github' });
    // The key is fixed: no name input in the replace dialog.
    expect(within(dialog).queryByLabelText(/secret name/i)).not.toBeInTheDocument();
    expect(within(dialog).getByText('github')).toBeInTheDocument();
    fireEvent.input(within(dialog).getByLabelText(/new value/i), { target: { value: 'replaced-secret-value' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace value' }));

    expect(api.createOrUpdateSecret).toHaveBeenCalledExactlyOnceWith('github', 'replaced-secret-value');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('a create-or-replace with an empty value or name never reaches the RPC', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'ToolHive Secrets' }));
    await screen.findByText('github');

    fireEvent.click(screen.getByRole('button', { name: 'New secret' }));
    const dialog = screen.getByRole('dialog', { name: 'Write a secret' });
    fireEvent.input(within(dialog).getByLabelText(/secret name/i), { target: { value: 'new-token' } });
    // No value: the submit must not call the RPC.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create secret' }));
    expect(api.createOrUpdateSecret).not.toHaveBeenCalled();
  });

  test('delete flow: confirmation states the blast radius, then removes the row', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    api.listSecretKeys.mockResolvedValueOnce(['github', 'atlassian-token']).mockResolvedValue(['atlassian-token']);
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'ToolHive Secrets' }));
    await screen.findByText('github');

    fireEvent.click(screen.getByRole('button', { name: 'Delete github' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete github?' });
    expect(within(dialog).getByText(/Workloads referencing it keep the reference/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm delete github' }));
    expect(api.deleteSecret).toHaveBeenCalledExactlyOnceWith('github');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('atlassian-token')).toBeInTheDocument();
    expect(screen.queryByText('github')).not.toBeInTheDocument();
  });

  test('delete cancellation keeps the secret', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'ToolHive Secrets' }));
    await screen.findByText('github');

    fireEvent.click(screen.getByRole('button', { name: 'Delete github' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel delete github' }));
    expect(api.deleteSecret).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('github')).toBeInTheDocument();
  });

  test('secrets RPC failures surface through the shared ErrorBanner', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    api.createOrUpdateSecret.mockRejectedValue(
      Object.assign(new Error('POST /api/v1beta/secrets/default/keys failed: 500 store unavailable'), {
        name: 'ToolHiveApiError',
      }),
    );
    render(Settings);
    fireEvent.click(await screen.findByRole('button', { name: 'ToolHive Secrets' }));
    await screen.findByText('github');

    fireEvent.click(screen.getByRole('button', { name: 'Replace value for github' }));
    const dialog = screen.getByRole('dialog', { name: 'Replace github' });
    fireEvent.input(within(dialog).getByLabelText(/new value/i), { target: { value: 'will-fail' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replace value' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('store unavailable');
  });
});

describe('Settings — section deep link (?section=, one-shot)', () => {
  test('arriving with ?section=registry opens the Registry tab directly', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    api.getRegistryAuthStatus.mockResolvedValue(DEFAULT_ENVELOPE);
    router.goto('/settings?section=registry');
    render(Settings);
    expect(await screen.findByTestId('registry-settings')).toBeInTheDocument();
    expect(screen.getByTestId('settings-tab-registry')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('settings-tab-connection')).toHaveAttribute('aria-pressed', 'false');
  });

  test('arriving with ?section=secrets opens the Secrets tab and loads the key list', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    router.goto('/settings?section=secrets');
    render(Settings);
    expect(await screen.findByTestId('secrets-settings')).toBeInTheDocument();
    expect(screen.getByTestId('settings-tab-secrets')).toHaveAttribute('aria-pressed', 'true');
    // The deep link bypasses the tab click, so it must trigger the key-list load itself.
    expect(await screen.findByText('github')).toBeInTheDocument();
    expect(api.listSecretKeys).toHaveBeenCalled();
  });

  test('plain navigation (no param) lands on Connection & startup, as today', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    router.goto('/settings');
    render(Settings);
    await screen.findByTestId('settings-tab-connection');
    expect(screen.getByTestId('settings-tab-connection')).toHaveAttribute('aria-pressed', 'true');
    expect(api.listSecretKeys).not.toHaveBeenCalled();
  });

  test('an unrecognized section param is ignored: Connection & startup stays the default', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    router.goto('/settings?section=tools');
    render(Settings);
    await screen.findByTestId('settings-tab-connection');
    expect(screen.getByTestId('settings-tab-connection')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a deep link whose section is not capability-advertised stays on Connection & startup (no dead end)', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: { ...CAPABILITIES, registryAuth: false } });
    router.goto('/settings?section=registry');
    render(Settings);
    await screen.findByTestId('settings-tab-connection');
    expect(screen.getByTestId('settings-tab-connection')).toHaveAttribute('aria-pressed', 'true');
    // The Registry tab does not exist on this server: the deep link must not strand the
    // user on a section that cannot render.
    expect(screen.queryByTestId('settings-tab-registry')).not.toBeInTheDocument();
  });

  test('the deep link is one-shot: a later in-app tab switch wins over the param', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: CAPABILITIES });
    router.goto('/settings?section=secrets');
    render(Settings);
    await screen.findByTestId('secrets-settings');
    fireEvent.click(screen.getByTestId('settings-tab-connection'));
    expect(screen.getByTestId('settings-tab-connection')).toHaveAttribute('aria-pressed', 'true');
  });
});
