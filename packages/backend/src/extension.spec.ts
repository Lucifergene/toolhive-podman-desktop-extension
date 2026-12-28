import { beforeEach, describe, expect, test, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  panel: { webview: { html: '', asWebviewUri: (u: unknown) => u }, reveal: vi.fn(), dispose: vi.fn() },
  createWebviewPanel: vi.fn(),
  showNotification: vi.fn(),
  registerCommand: vi.fn(),
  registerInstance: vi.fn(),
  ensureServer: vi.fn(),
  shutdown: vi.fn(),
  managerOpts: [] as unknown[],
  apiOpts: [] as Record<string, unknown>[],
  showOpenDialog: vi.fn(),
  listContainers: vi.fn(),
  navigateToContainer: vi.fn(),
  navigateToContainerLogs: vi.fn(),
  navigateToContainerInspect: vi.fn(),
  navigateToContainerTerminal: vi.fn(),
}));

vi.mock('@podman-desktop/api', () => ({
  window: {
    createWebviewPanel: hoisted.createWebviewPanel,
    showNotification: hoisted.showNotification,
    showOpenDialog: hoisted.showOpenDialog,
  },
  commands: { registerCommand: hoisted.registerCommand },
  configuration: { getConfiguration: () => ({ get: () => true }) },
  containerEngine: { listContainers: hoisted.listContainers },
  navigation: {
    navigateToContainer: hoisted.navigateToContainer,
    navigateToContainerLogs: hoisted.navigateToContainerLogs,
    navigateToContainerInspect: hoisted.navigateToContainerInspect,
    navigateToContainerTerminal: hoisted.navigateToContainerTerminal,
  },
  Uri: { joinPath: (_b: unknown, ...p: string[]) => ({ fsPath: '/ext/' + p.join('/'), toString: () => p.join('/') }) },
}));
vi.mock('node:fs', () => ({
  default: { promises: { readFile: vi.fn().mockResolvedValue('<html><script src="./a.js"></script></html>') } },
}));
vi.mock('/@shared/src/messages/MessageProxy', () => ({
  RpcExtension: class {
    registerInstance = hoisted.registerInstance;
  },
}));
vi.mock('./api-impl', () => ({
  ToolHiveApiImpl: class {
    constructor(opts: { pickHostPath: () => Promise<string | undefined> }) {
      hoisted.apiOpts.push(opts);
    }
  },
}));
vi.mock('./server-manager', () => ({
  ServerManager: class {
    constructor(opts: unknown) {
      hoisted.managerOpts.push(opts);
    }
    ensureServer = hoisted.ensureServer;
    shutdown = hoisted.shutdown;
  },
}));

import { activate, deactivate } from './extension';

const ctx = { extensionUri: {}, storagePath: '/store', subscriptions: [] as unknown[] };

beforeEach(() => {
  vi.clearAllMocks();
  hoisted.managerOpts.length = 0;
  hoisted.apiOpts.length = 0;
  hoisted.panel.webview.html = '';
  hoisted.createWebviewPanel.mockReturnValue(hoisted.panel);
  hoisted.ensureServer.mockResolvedValue({ mode: 'none' });
  hoisted.showOpenDialog.mockResolvedValue(undefined);
});

describe('extension', () => {
  test('activate creates panel and registers rpc instance', async () => {
    await activate(ctx as never);
    expect(hoisted.createWebviewPanel).toHaveBeenCalledWith('toolhive', 'MCP Servers', expect.anything());
    expect(hoisted.panel.webview.html).toContain('<script');
    expect(hoisted.registerInstance).toHaveBeenCalledTimes(1);
    expect(hoisted.managerOpts[0]).toMatchObject({ storageDir: '/store', connectOnly: true });
    expect(hoisted.registerCommand).toHaveBeenCalledWith('toolhive.openDashboard', expect.any(Function));
  });

  test('injects a native host path picker that returns the selected Uri fsPath', async () => {
    hoisted.showOpenDialog.mockResolvedValue([{ fsPath: '/Users/test/data' }]);
    await activate(ctx as never);

    const { pickHostPath } = hoisted.apiOpts[0] as { pickHostPath: () => Promise<string | undefined> };
    await expect(pickHostPath()).resolves.toBe('/Users/test/data');
    expect(hoisted.showOpenDialog).toHaveBeenCalledExactlyOnceWith({ selectors: ['openFile', 'openDirectory'] });
  });

  test('native host path picker returns undefined when the user cancels', async () => {
    hoisted.showOpenDialog.mockResolvedValue(undefined);
    await activate(ctx as never);

    const { pickHostPath } = hoisted.apiOpts[0] as { pickHostPath: () => Promise<string | undefined> };
    await expect(pickHostPath()).resolves.toBeUndefined();
  });

  test('injects container navigation wired to the Podman Desktop engine and navigation APIs', async () => {
    hoisted.listContainers.mockResolvedValue([]);
    await activate(ctx as never);

    const { containerNavigation } = hoisted.apiOpts[0] as {
      containerNavigation: Record<string, (arg?: unknown) => Promise<unknown>>;
    };
    await containerNavigation.listContainers();
    expect(hoisted.listContainers).toHaveBeenCalledOnce();
    await containerNavigation.navigateToContainer('id-1');
    expect(hoisted.navigateToContainer).toHaveBeenCalledExactlyOnceWith('id-1');
    await containerNavigation.navigateToContainerLogs('id-2');
    expect(hoisted.navigateToContainerLogs).toHaveBeenCalledExactlyOnceWith('id-2');
    await containerNavigation.navigateToContainerInspect('id-3');
    expect(hoisted.navigateToContainerInspect).toHaveBeenCalledExactlyOnceWith('id-3');
    await containerNavigation.navigateToContainerTerminal('id-4');
    expect(hoisted.navigateToContainerTerminal).toHaveBeenCalledExactlyOnceWith('id-4');
  });

  test('activate creates panel before awaiting server', async () => {
    let resolve!: (v: unknown) => void;
    hoisted.ensureServer.mockReturnValue(new Promise(r => (resolve = r)));
    const p = activate(ctx as never);
    await vi.waitFor(() => expect(hoisted.ensureServer).toHaveBeenCalled());
    expect(hoisted.createWebviewPanel).toHaveBeenCalled();
    expect(hoisted.registerInstance).toHaveBeenCalled();
    await p; // activate does not wait on the server
    resolve({ mode: 'none' });
  });

  test('activate works when no server is available', async () => {
    await activate(ctx as never);
    await new Promise(r => setTimeout(r, 0));
    expect(hoisted.showNotification).not.toHaveBeenCalled();
  });

  test('activate posts notification on manager error', async () => {
    hoisted.ensureServer.mockResolvedValue({ mode: 'none', lastError: 'thv binary not found' });
    await activate(ctx as never);
    await vi.waitFor(() => expect(hoisted.showNotification).toHaveBeenCalledTimes(1));
    expect(hoisted.showNotification.mock.calls[0][0]).toMatchObject({ type: 'error' });
  });

  test('deactivate shuts down manager', async () => {
    await activate(ctx as never);
    await deactivate();
    expect(hoisted.shutdown).toHaveBeenCalledTimes(1);
  });
});
