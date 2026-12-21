import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Registry from './Registry.svelte';

const api = vi.hoisted(() => ({
  listRegistry: vi.fn(),
  searchRegistry: vi.fn(),
  refreshRegistry: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  api.listRegistry.mockReset();
  api.searchRegistry.mockReset();
  api.refreshRegistry.mockReset();
  api.listRegistry.mockResolvedValue([
    { name: 'io.github.stacklok/time', title: 'Time', description: 'clock', image: 'ghcr.io/x/time:1' },
  ]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Registry', () => {
  test('Run sends the image and sanitized name to the shared form callback', async () => {
    const onAddServer = vi.fn();
    render(Registry, { onAddServer });
    await vi.advanceTimersByTimeAsync(0);
    await fireEvent.click(screen.getByRole('button', { name: 'Run Time' }));
    expect(onAddServer).toHaveBeenCalledWith({ image: 'ghcr.io/x/time:1', name: 'time' });
  });

  test('debounces search and shows no-match copy', async () => {
    api.searchRegistry.mockResolvedValue([]);
    render(Registry);
    await vi.advanceTimersByTimeAsync(0);
    await fireEvent.input(screen.getByLabelText('Search registry'), { target: { value: 'zzz' } });
    await vi.advanceTimersByTimeAsync(299);
    expect(api.searchRegistry).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(api.searchRegistry).toHaveBeenCalledWith('zzz');
    expect(await screen.findByText('No matches for "zzz"')).toBeInTheDocument();
  });

  test('load failure renders ErrorBanner', async () => {
    api.listRegistry.mockImplementation(async () => {
      throw new Error('down');
    });
    render(Registry);
    await vi.advanceTimersByTimeAsync(0);
    expect(screen.getByRole('alert')).toHaveTextContent('down');
  });

  test('shows live total and labels the filtered count as results', async () => {
    api.listRegistry.mockResolvedValue([
      { name: 'io.github.stacklok/time', title: 'Time', image: 'ghcr.io/x/time:1' },
      { name: 'io.example/remote', title: 'Remote server', description: 'Hosted elsewhere' },
    ]);
    api.searchRegistry.mockResolvedValue([{ name: 'io.example/remote', title: 'Remote server' }]);
    render(Registry);
    await vi.advanceTimersByTimeAsync(0);

    expect(screen.getByText('2 servers in ToolHive registry')).toBeInTheDocument();
    await fireEvent.input(screen.getByLabelText('Search registry'), { target: { value: 'remote' } });
    await vi.advanceTimersByTimeAsync(300);

    expect(await screen.findByText('1 result (2 total in ToolHive registry)')).toBeInTheDocument();
  });

  test('keeps the unfiltered total when the first list response arrives after search', async () => {
    let finishList!: (servers: { name: string; title: string; image?: string }[]) => void;
    api.listRegistry.mockReturnValueOnce(
      new Promise(resolve => {
        finishList = resolve;
      }),
    );
    api.searchRegistry.mockResolvedValue([{ name: 'io.example/remote', title: 'Remote server' }]);
    render(Registry);
    await fireEvent.input(screen.getByLabelText('Search registry'), { target: { value: 'remote' } });
    await vi.advanceTimersByTimeAsync(300);
    expect(api.searchRegistry).toHaveBeenCalledWith('remote');
    await vi.advanceTimersByTimeAsync(0);
    expect(screen.getByText('Remote server')).toBeInTheDocument();

    finishList([
      { name: 'io.example/remote', title: 'Remote server' },
      { name: 'io.github.stacklok/time', title: 'Time', image: 'ghcr.io/x/time:1' },
    ]);

    await vi.advanceTimersByTimeAsync(0);
    expect(screen.getByText('1 result (2 total in ToolHive registry)')).toBeInTheDocument();
  });

  test('refreshes once, reloads the active query and updates the live total', async () => {
    const remote = { name: 'io.example/remote', title: 'Remote server', description: 'Hosted elsewhere' };
    api.listRegistry
      .mockResolvedValueOnce([{ name: 'io.github.stacklok/time', title: 'Time', image: 'ghcr.io/x/time:1' }])
      .mockResolvedValueOnce([{ name: 'io.github.stacklok/time', title: 'Time', image: 'ghcr.io/x/time:1' }, remote]);
    api.searchRegistry.mockResolvedValue([remote]);
    let finishRefresh!: () => void;
    api.refreshRegistry.mockReturnValueOnce(new Promise<void>(resolve => (finishRefresh = resolve)));
    render(Registry);
    await vi.advanceTimersByTimeAsync(0);
    await fireEvent.input(screen.getByLabelText('Search registry'), { target: { value: 'remote' } });
    await vi.advanceTimersByTimeAsync(300);
    await screen.findByText('Remote server');

    const refresh = screen.getByRole('button', { name: 'Refresh registry' });
    await fireEvent.click(refresh);
    expect(refresh).toBeDisabled();
    expect(refresh).toHaveTextContent('Refreshing…');
    await fireEvent.click(refresh);
    finishRefresh();

    expect(await screen.findByText('1 result (2 total in ToolHive registry)')).toBeInTheDocument();
    expect(api.refreshRegistry).toHaveBeenCalledExactlyOnceWith();
    expect(api.listRegistry).toHaveBeenCalledTimes(2);
    expect(api.searchRegistry).toHaveBeenCalledTimes(2);
  });

  test('applies the latest query after a pending search debounce overlaps refresh', async () => {
    const refreshedEntries = [
      { name: 'io.example/fresh', title: 'Fresh result' },
      { name: 'io.example/other', title: 'Other refreshed server' },
    ];
    let refreshFinished = false;
    api.listRegistry
      .mockResolvedValueOnce([{ name: 'io.example/old', title: 'Old result' }])
      .mockResolvedValueOnce(refreshedEntries);
    api.searchRegistry.mockImplementation(async () =>
      refreshFinished ? [refreshedEntries[0]] : [{ name: 'io.example/old', title: 'Stale search result' }],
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
    await vi.advanceTimersByTimeAsync(0);
    await fireEvent.input(screen.getByLabelText('Search registry'), { target: { value: 'fresh' } });
    const refresh = screen.getByRole('button', { name: 'Refresh registry' });
    await fireEvent.click(refresh);

    await vi.advanceTimersByTimeAsync(300);
    expect(api.searchRegistry).not.toHaveBeenCalled();
    expect(refresh).toBeDisabled();

    finishRefresh();
    await vi.advanceTimersByTimeAsync(0);

    expect(api.searchRegistry).toHaveBeenCalledExactlyOnceWith('fresh');
    expect(screen.getByText('1 result (2 total in ToolHive registry)')).toBeInTheDocument();
    expect(screen.getByText('Fresh result')).toBeInTheDocument();
    expect(screen.queryByText('Stale search result')).not.toBeInTheDocument();
  });

  test('refresh failure keeps the last good results and shows an actionable error', async () => {
    api.refreshRegistry.mockRejectedValueOnce(new Error('registry unavailable'));
    render(Registry);
    await vi.advanceTimersByTimeAsync(0);
    await screen.findByText('Time');

    await fireEvent.click(screen.getByRole('button', { name: 'Refresh registry' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('registry unavailable');
    expect(screen.getByText('Time')).toBeInTheDocument();
    expect(screen.getByText('1 server in ToolHive registry')).toBeInTheDocument();
  });

  test('failed refresh releases loading and allows retry after preempting the initial load', async () => {
    let finishInitialLoad!: (servers: { name: string; title: string; image?: string }[]) => void;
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
    await vi.advanceTimersByTimeAsync(0);

    await fireEvent.click(screen.getByRole('button', { name: 'Refresh registry' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('refresh unavailable');
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();

    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Recovered server')).toBeInTheDocument();
    finishInitialLoad([{ name: 'io.example/stale', title: 'Stale server' }]);
  });

  test('keeps remote entries discoverable without exposing a local Run action', async () => {
    api.listRegistry.mockResolvedValue([
      { name: 'io.example/remote', title: 'Remote server', description: 'Hosted elsewhere' },
    ]);
    render(Registry);
    await vi.advanceTimersByTimeAsync(0);

    expect(await screen.findByText('Remote server')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Run Remote server' })).not.toBeInTheDocument();
    expect(screen.getByText('Not available for local install')).toBeInTheDocument();
  });
});
