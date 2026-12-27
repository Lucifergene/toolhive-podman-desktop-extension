import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { router } from 'tinro';
import App from './App.svelte';

const state = vi.hoisted(() => ({ url: '/' }));
const api = vi.hoisted(() => ({
  getServerInfo: vi.fn(),
  getWorkloads: vi.fn(),
  getConfiguration: vi.fn(),
  listRegistry: vi.fn(),
  searchRegistry: vi.fn(),
  listSecretKeys: vi.fn(),
  createWorkload: vi.fn(),
  beginVolumePathSelection: vi.fn(),
  getVolumePathSelection: vi.fn(),
  abandonVolumePathSelection: vi.fn(),
}));

vi.mock('./api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: state.url }),
}));

const info = {
  mode: 'spawned',
  thvVersion: '0.80.0',
  capabilities: { packages: true, secrets: true, volumes: true, networkProfiles: true, podmanHostAccess: true },
};

function trackRoute() {
  let currentPath = '';
  const unsubscribe = router.subscribe(route => (currentPath = route.path));
  return {
    get path() {
      return currentPath;
    },
    unsubscribe,
  };
}

beforeEach(() => {
  state.url = '/';
  for (const call of Object.values(api)) call.mockReset();
  api.getServerInfo.mockResolvedValue(info);
  api.getWorkloads.mockResolvedValue([]);
  api.getConfiguration.mockResolvedValue({});
  api.listRegistry.mockResolvedValue([{ name: 'io.github.stacklok/time', title: 'Time', image: 'ghcr.io/x/time:1' }]);
  api.searchRegistry.mockResolvedValue([]);
  api.listSecretKeys.mockResolvedValue([]);
  api.createWorkload.mockResolvedValue({ name: 'server' });
});

afterEach(() => {
  cleanup();
  router.goto('/');
});

describe('App custom-server dialog', () => {
  test('opens the App-owned dialog from MCP Servers and restores focus on close', async () => {
    render(App);
    const trigger = await screen.findByRole('button', { name: /enter image manually/i });
    trigger.focus();
    await fireEvent.click(trigger);
    expect(await screen.findByRole('dialog', { name: /add local mcp server/i })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: /close dialog/i }));
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  test('opens the registry configure flow from an image-backed entry without leaving Registry', async () => {
    const route = trackRoute();
    render(App);
    await waitFor(() => expect(screen.getByRole('button', { name: /browse registry/i })).toBeInTheDocument());
    await fireEvent.click(screen.getByRole('button', { name: /browse registry/i }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Configure Time' }));
    expect(await screen.findByRole('dialog', { name: 'Configure Time' })).toBeInTheDocument();
    expect(screen.getByLabelText('Workload name')).toHaveValue('time');
    await waitFor(() => expect(route.path).toBe('/registry'));
    route.unsubscribe();
  });

  test('Add custom server on Registry opens the shared dialog without leaving Registry', async () => {
    const route = trackRoute();
    render(App);
    await waitFor(() => expect(screen.getByRole('button', { name: /browse registry/i })).toBeInTheDocument());
    await fireEvent.click(screen.getByRole('button', { name: /browse registry/i }));
    await fireEvent.click(await screen.findByRole('button', { name: /add custom server/i }));
    expect(await screen.findByRole('dialog', { name: /add local mcp server/i })).toBeInTheDocument();
    await waitFor(() => expect(route.path).toBe('/registry'));
    route.unsubscribe();
  });

  test('legacy /run query links open the modal and canonicalize to the parent route', async () => {
    const route = trackRoute();
    state.url = '/run?image=ghcr.io%2Fx%2Fclock%3A1&name=my-clock';
    render(App);
    expect(await screen.findByRole('dialog', { name: /add local mcp server/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveValue('my-clock');
    expect(screen.getByLabelText(/^image$/i)).toHaveValue('ghcr.io/x/clock:1');
    await waitFor(() => expect(route.path).toBe('/'));
    route.unsubscribe();
  });

  test('successful submission closes the dialog and returns to MCP Servers', async () => {
    const route = trackRoute();
    render(App);
    const trigger = await screen.findByRole('button', { name: /enter image manually/i });
    await fireEvent.click(trigger);
    await fireEvent.input(screen.getByLabelText(/^name/i), { target: { value: 'new-server' } });
    await fireEvent.input(screen.getByLabelText(/^image$/i), { target: { value: 'mcp/new' } });
    await fireEvent.click(screen.getByRole('button', { name: /^install$/i }));
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'new-server',
          image: 'mcp/new',
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(route.path).toBe('/'));
    route.unsubscribe();
  });
});
