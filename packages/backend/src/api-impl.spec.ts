import { describe, expect, test, vi } from 'vitest';

import { ToolHiveConnectionError } from '/@shared/src/types';
import { ToolHiveApiImpl } from './api-impl';

function setup(clientOverrides: Record<string, unknown> | null = {}, managerOverrides: Record<string, unknown> = {}) {
  const client = clientOverrides
    ? {
        listWorkloads: vi.fn(),
        getWorkloadStatus: vi.fn(),
        stopWorkload: vi.fn().mockResolvedValue(undefined),
        restartWorkload: vi.fn().mockResolvedValue(undefined),
        deleteWorkload: vi.fn().mockResolvedValue(undefined),
        listRegistry: vi.fn(),
        ...clientOverrides,
      }
    : undefined;
  const manager = {
    getClient: () => client,
    ensureServer: vi.fn().mockResolvedValue({ mode: 'spawned' }),
    ...managerOverrides,
  };
  return { client: client as any, manager: manager as any, api: new ToolHiveApiImpl({ manager: manager as any }) };
}

describe('ToolHiveApiImpl', () => {
  test('api-impl lists workloads through the client', async () => {
    const w = [
      { name: 'a', package: 'p', status: 'running' },
      { name: 'b', package: 'p', status: 'stopped' },
    ];
    const { api } = setup({ listWorkloads: vi.fn().mockResolvedValue(w) });
    expect(await api.getWorkloads()).toEqual(w);
  });

  test('api-impl surfaces connection error (Review Focus 2)', async () => {
    const err = new ToolHiveConnectionError('/s', 'GET', '/workloads', 'ECONNREFUSED');
    const { api } = setup({ listWorkloads: vi.fn().mockRejectedValue(err) });
    await expect(api.getWorkloads()).rejects.toMatchObject({ name: 'ToolHiveConnectionError', socketPath: '/s' });
  });

  test('rejects with ToolHiveNoServerError envelope when no server', async () => {
    const { api } = setup(null);
    await expect(api.getWorkloads()).rejects.toMatchObject({ name: 'ToolHiveNoServerError' });
  });

  test('deleteWorkload issues stop and returns immediately', async () => {
    const { api, client } = setup({ getWorkloadStatus: vi.fn().mockResolvedValue({ status: 'running' }) });
    expect(await api.deleteWorkload('x')).toEqual({ stopIssued: true });
    expect(client.stopWorkload).toHaveBeenCalledWith('x');
    expect(client.deleteWorkload).not.toHaveBeenCalled();
  });

  test('deleteWorkload skips stop when already stopped', async () => {
    const { api, client } = setup({ getWorkloadStatus: vi.fn().mockResolvedValue({ status: 'stopped' }) });
    await api.deleteWorkload('x');
    expect(client.stopWorkload).not.toHaveBeenCalled();
    expect(client.deleteWorkload).toHaveBeenCalledWith('x');
  });

  test('finalizeDelete issues the raw DELETE', async () => {
    const { api, client } = setup();
    await api.finalizeDelete('x');
    expect(client.deleteWorkload).toHaveBeenCalledWith('x');
  });

  test('startWorkload delegates to restartWorkload', async () => {
    const { api, client } = setup();
    await api.startWorkload('x');
    expect(client.restartWorkload).toHaveBeenCalledWith('x');
  });

  test('searchRegistry filters client-side', async () => {
    const { api } = setup({
      listRegistry: vi
        .fn()
        .mockResolvedValue([
          { name: 'github' },
          { name: 'other', description: 'talks to GitHub too' },
          { name: 'fetch', title: 'Fetch', description: 'web' },
        ]),
    });
    expect((await api.searchRegistry('GITHUB')).map(r => r.name)).toEqual(['github', 'other']);
  });

  test('startServer calls ensureServer with manual true and returns fast', async () => {
    const ensureServer = vi.fn().mockReturnValue(new Promise(() => {}));
    const { api } = setup({}, { ensureServer });
    const t = Date.now();
    expect(await api.startServer()).toEqual({ starting: true });
    expect(Date.now() - t).toBeLessThan(1000);
    expect(ensureServer).toHaveBeenCalledWith({ manual: true });
  });

  test('getServerInfo delegates to manager.getInfo', async () => {
    const info = { mode: 'spawned', pid: 5, thvVersion: 'v0.80.0', versionBelowFloor: false };
    const { api } = setup({}, { getInfo: vi.fn().mockReturnValue(info) });
    expect(await api.getServerInfo()).toEqual(info);
  });

  test('startServer resolves starting even when ensureServer rejects', async () => {
    const ensureServer = vi.fn().mockRejectedValue(new Error('boom'));
    const { api } = setup({}, { ensureServer });
    expect(await api.startServer()).toEqual({ starting: true });
    await new Promise(r => setTimeout(r, 0));
  });

  test('api-impl installThv kicks off and returns fast', async () => {
    const manager = { getClient: () => undefined, getInfo: () => ({ mode: 'none', noBinary: true }) } as any;
    const install = vi.fn(() => new Promise<string>(() => {}));
    const api = new ToolHiveApiImpl({ manager, installer: { install } });
    expect(await api.installThv()).toEqual({ started: true });
    expect(install).toHaveBeenCalledTimes(1);
    expect((await api.getServerInfo()).installState).toBe('downloading');
    await api.installThv(); // already running: no second install
    expect(install).toHaveBeenCalledTimes(1);
  });

  test('installState transitions surface via getServerInfo', async () => {
    const manager = { getClient: () => undefined, getInfo: () => ({ mode: 'none', noBinary: true }) } as any;
    let phase!: (p: 'downloading' | 'verifying') => void;
    let finish!: () => void;
    let fail!: (e: Error) => void;
    const install = vi.fn(
      (onPhase?: (p: 'downloading' | 'verifying') => void) =>
        new Promise<string>((res, rej) => {
          phase = onPhase!;
          finish = () => res('/p/thv');
          fail = rej;
        }),
    );
    const api = new ToolHiveApiImpl({ manager, installer: { install } });
    expect((await api.getServerInfo()).installState).toBeUndefined();
    await api.installThv();
    phase('verifying');
    expect((await api.getServerInfo()).installState).toBe('verifying');
    finish();
    await new Promise(r => setTimeout(r, 0));
    const done = await api.getServerInfo();
    expect(done.installState).toBe('done');
    expect(done.noBinary).toBe(false);

    await api.installThv();
    fail(new Error('boom'));
    await new Promise(r => setTimeout(r, 0));
    const failed = await api.getServerInfo();
    expect(failed).toMatchObject({ installState: 'failed', installError: 'boom', noBinary: true });
  });
});
