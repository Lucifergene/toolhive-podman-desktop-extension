import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Settings from './Settings.svelte';

const api = vi.hoisted(() => ({
  getServerInfo: vi.fn(),
  startServer: vi.fn(),
  installThv: vi.fn(),
  getConfiguration: vi.fn(),
  updateConfiguration: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

beforeEach(() => {
  Object.values(api).forEach(m => m.mockReset());
  api.getConfiguration.mockResolvedValue({ connectOnly: false });
  api.updateConfiguration.mockResolvedValue(undefined);
  api.startServer.mockResolvedValue({ starting: true });
});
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
    const box = await screen.findByRole('checkbox', { name: /connect only/i });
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
