import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Registry from './Registry.svelte';

const api = vi.hoisted(() => ({ listRegistry: vi.fn(), searchRegistry: vi.fn() }));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  api.listRegistry.mockReset();
  api.searchRegistry.mockReset();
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
});
