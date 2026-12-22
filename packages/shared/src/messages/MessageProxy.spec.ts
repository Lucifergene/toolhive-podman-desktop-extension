import { test, expect, beforeAll, vi } from 'vitest';
import { RpcBrowser, RpcExtension } from './MessageProxy';
import type { Webview } from '@podman-desktop/api';

let webview: Webview;
let window: Window;
let api: PodmanDesktopApi;
let windowListener: (message: unknown) => void;
let webviewListener: (message: unknown) => void;

beforeAll(() => {
  webview = {
    onDidReceiveMessage: (listener: (message: unknown) => void) => {
      webviewListener = listener;
    },
    postMessage: async (message: unknown): Promise<void> => {
      windowListener({ data: message } as MessageEvent);
    },
  } as unknown as Webview;

  window = {
    addEventListener: (channel: string, listener: (message: unknown) => void) => {
      expect(channel).toBe('message');
      windowListener = listener;
    },
  } as unknown as Window;

  api = {
    postMessage: (message: unknown) => {
      webviewListener(message);
    },
  } as unknown as PodmanDesktopApi;
});

test('Test register channel no argument', async () => {
  const rpcExtension = new RpcExtension(webview);
  const rpcBrowser = new RpcBrowser(window, api);

  rpcExtension.register('ping', () => {
    return Promise.resolve('pong');
  });

  expect(await rpcBrowser.invoke('ping')).toBe('pong');
});

test('Test register channel one argument', async () => {
  const rpcExtension = new RpcExtension(webview);
  const rpcBrowser = new RpcBrowser(window, api);

  rpcExtension.register('double', (value: number) => {
    return Promise.resolve(value * 2);
  });

  expect(await rpcBrowser.invoke('double', 4)).toBe(8);
});

test('Test register channel multiple arguments', async () => {
  const rpcExtension = new RpcExtension(webview);
  const rpcBrowser = new RpcBrowser(window, api);

  rpcExtension.register('sum', (...args: number[]) => {
    return Promise.resolve(args.reduce((prev, current) => prev + current, 0));
  });

  expect(await rpcBrowser.invoke('sum', 1, 2, 3, 4, 5)).toBe(15);
});

test('Test register instance with async', async () => {
  class Dummy {
    async ping(): Promise<string> {
      return 'pong';
    }
  }

  const rpcExtension = new RpcExtension(webview);
  const rpcBrowser = new RpcBrowser(window, api);

  rpcExtension.registerInstance(Dummy, new Dummy());

  const proxy = rpcBrowser.getProxy<Dummy>();
  expect(await proxy.ping()).toBe('pong');
});

test('Test raising exception', async () => {
  const rpcExtension = new RpcExtension(webview);
  const rpcBrowser = new RpcBrowser(window, api);

  rpcExtension.register('raiseError', () => {
    throw new Error('big error');
  });

  await expect(rpcBrowser.invoke('raiseError')).rejects.toThrow('big error');
});

test('error envelope round-trips through the real MessageProxy', async () => {
  const { ToolHiveConnectionError } = await import('../types');
  const rpcExtension = new RpcExtension(webview);
  const rpcBrowser = new RpcBrowser(window, api);

  rpcExtension.register('conn', () =>
    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value for round-tripping an error message, never written to disk.
    Promise.reject(new ToolHiveConnectionError('/tmp/s.sock', 'GET', '/x', 'ECONNREFUSED').toJSON()),
  );

  await expect(rpcBrowser.invoke('conn')).rejects.toMatchObject({
    name: 'ToolHiveConnectionError',
    message: expect.stringContaining('ECONNREFUSED'),
    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value asserted on, never written to disk.
    socketPath: '/tmp/s.sock',
  });
});

test('extension malformed-request diagnostics do not log the request object', async () => {
  const canary = 'rpc-secret-canary';
  const diagnostic = vi.spyOn(console, 'error').mockImplementation(() => {});
  const extension = new RpcExtension(webview);
  expect(extension.methods).toBeInstanceOf(Map);

  webviewListener({ payload: canary });

  expect(diagnostic).toHaveBeenCalledWith('Received incompatible message.');
  expect(JSON.stringify(diagnostic.mock.calls)).not.toContain(canary);
  diagnostic.mockRestore();
});

test('browser incompatible-message diagnostics do not log the message object', () => {
  const canary = 'rpc-secret-canary';
  const diagnostic = vi.spyOn(console, 'error').mockImplementation(() => {});
  const browser = new RpcBrowser(window, api);
  expect(browser.promises).toBeInstanceOf(Map);

  windowListener({ data: { id: 1, channel: 'createWorkload', args: [], payload: canary } } as MessageEvent);

  expect(diagnostic).toHaveBeenCalledWith('Received incompatible message.');
  expect(JSON.stringify(diagnostic.mock.calls)).not.toContain(canary);
  diagnostic.mockRestore();
});
