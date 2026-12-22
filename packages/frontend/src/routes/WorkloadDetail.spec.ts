import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { router } from 'tinro';
import WorkloadDetail from './WorkloadDetail.svelte';
import { ToolHiveConnectionError } from '/@shared/src/types';

const api = vi.hoisted(() => ({
  getWorkloads: vi.fn(),
  getWorkloadStatus: vi.fn(),
  getLogs: vi.fn(),
  getProxyLogs: vi.fn(),
  restartWorkload: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  api.getWorkloads.mockResolvedValue([
    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- mocked test fixture URL, never dispatched over the network.
    { name: 'slack', package: 'img/slack', status: 'running', url: 'http://x/slack' },
  ]);
  api.getWorkloadStatus.mockResolvedValue({ status: 'running' });
  api.getLogs.mockResolvedValue({ name: 'slack', logs: 'hello workload log' });
  api.getProxyLogs.mockResolvedValue({ name: 'slack', logs: 'hello proxy log' });
  api.restartWorkload.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function mount() {
  const r = render(WorkloadDetail, { name: 'slack' });
  await screen.findByText('hello workload log');
  return r;
}

describe('WorkloadDetail', () => {
  test('loads and renders logs for a workload', async () => {
    const { container } = await mount();
    expect(api.getLogs).toHaveBeenCalledWith('slack');
    expect(container.querySelector('pre')).toHaveTextContent('hello workload log');
  });

  test('switches to proxy logs tab', async () => {
    await mount();
    await fireEvent.click(screen.getByRole('tab', { name: 'Proxy logs' }));
    expect(await screen.findByText('hello proxy log')).toBeInTheDocument();
    expect(api.getProxyLogs).toHaveBeenCalledWith('slack');
  });

  test('restart button calls restartWorkload', async () => {
    await mount();
    await fireEvent.click(screen.getByRole('button', { name: 'Restart slack' }));
    await waitFor(() => expect(api.restartWorkload).toHaveBeenCalledWith('slack'));
  });

  test('copy button copies the workload URL', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await mount();
    await fireEvent.click(await screen.findByRole('button', { name: 'Copy URL' }));
    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- asserting against the mocked fixture URL above, not a real request.
    expect(writeText).toHaveBeenCalledWith('http://x/slack');
    expect(await screen.findByText('Copied')).toBeInTheDocument();
  });

  test('copy falls back to select-and-copy when clipboard is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const exec = vi.fn().mockReturnValue(true);
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    await mount();
    await fireEvent.click(await screen.findByRole('button', { name: 'Copy URL' }));
    expect(exec).toHaveBeenCalledWith('copy');
    expect(await screen.findByText('Copied')).toBeInTheDocument();
  });

  test('renders back affordance to MCP Servers', async () => {
    const goto = vi.spyOn(router, 'goto').mockImplementation(() => {});
    await mount();
    await fireEvent.click(screen.getByText(/Back to MCP Servers/));
    expect(goto).toHaveBeenCalledWith('/');
  });

  test('renders empty-logs placeholder', async () => {
    api.getLogs.mockResolvedValue({ name: 'slack', logs: '' });
    render(WorkloadDetail, { name: 'slack' });
    expect(await screen.findByText('No logs yet')).toBeInTheDocument();
  });

  test('renders error banner when log fetch fails; Retry re-fetches', async () => {
    api.getLogs.mockRejectedValueOnce(new ToolHiveConnectionError('/s.sock', 'GET', '/logs', 'ECONNREFUSED'));
    render(WorkloadDetail, { name: 'slack' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach ToolHive');
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('hello workload log')).toBeInTheDocument();
    expect(api.getLogs).toHaveBeenCalledTimes(2);
  });
});
