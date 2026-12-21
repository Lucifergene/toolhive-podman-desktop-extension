import { describe, expect, test, vi } from 'vitest';

import { ToolHiveApiError, ToolHiveConnectionError } from '/@shared/src/types';
import { ToolHiveApiImpl } from './api-impl';
import { REQUEST_TIMEOUT_MS } from './toolhive-rest-client';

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
    expect(client.stopWorkload).toHaveBeenCalledWith('x', expect.any(Number));
    expect(client.deleteWorkload).not.toHaveBeenCalled();
  });

  test('deleteWorkload skips stop when already stopped', async () => {
    const { api, client } = setup({ getWorkloadStatus: vi.fn().mockResolvedValue({ status: 'stopped' }) });
    await api.deleteWorkload('x');
    expect(client.stopWorkload).not.toHaveBeenCalled();
    expect(client.deleteWorkload).toHaveBeenCalledWith('x', expect.any(Number));
  });

  test('deleteWorkload status + stop share one REST deadline under the RPC timeout', async () => {
    const { api, client } = setup({ getWorkloadStatus: vi.fn().mockResolvedValue({ status: 'running' }) });
    await api.deleteWorkload('x');
    const statusBudget = client.getWorkloadStatus.mock.calls[0][1] as number;
    const stopBudget = client.stopWorkload.mock.calls[0][1] as number;
    expect(statusBudget).toBeLessThanOrEqual(REQUEST_TIMEOUT_MS);
    expect(stopBudget).toBeLessThanOrEqual(statusBudget);
    expect(stopBudget).toBeGreaterThan(0);
  });

  test('createWorkload kicks off and resolves before the POST settles', async () => {
    let settle!: { ok: (v: unknown) => void; fail: (e: Error) => void };
    const createWorkload = vi.fn(() => new Promise((ok, fail) => (settle = { ok, fail: fail as (e: Error) => void })));
    const { api } = setup({ createWorkload }, { getInfo: () => ({ mode: 'discovered' }) });
    const req = { name: 'fetch', image: 'mcp/fetch:latest' };
    expect(await api.createWorkload(req)).toEqual({ name: 'fetch' });
    expect(createWorkload).toHaveBeenCalledWith(req);
    expect((await api.getServerInfo()).creates).toEqual([{ name: 'fetch', state: 'creating' }]);
    await expect(api.createWorkload(req)).rejects.toMatchObject({ message: expect.stringContaining('already') });
    settle.ok({ name: 'fetch', port: 1 });
    await new Promise(r => setTimeout(r, 0));
    expect((await api.getServerInfo()).creates).toBeUndefined();
  });

  test('failed background create surfaces via getServerInfo and is dismissible', async () => {
    const err = new ToolHiveApiError(500, 'pull failed', 'POST', '/api/v1beta/workloads');
    const { api } = setup(
      { createWorkload: vi.fn().mockRejectedValue(err) },
      { getInfo: () => ({ mode: 'discovered' }) },
    );
    await api.createWorkload({ name: 'bad', image: 'nope' });
    await new Promise(r => setTimeout(r, 0));
    expect((await api.getServerInfo()).creates).toEqual([
      { name: 'bad', state: 'failed', error: expect.stringContaining('pull failed') },
    ]);
    await api.dismissCreate('bad');
    expect((await api.getServerInfo()).creates).toBeUndefined();
  });

  test('createWorkload with no server rejects with ToolHiveNoServerError envelope', async () => {
    const { api } = setup(null);
    await expect(api.createWorkload({ name: 'a', image: 'b' })).rejects.toMatchObject({
      name: 'ToolHiveNoServerError',
    });
  });

  test('withClient is not exposed as an RPC channel (not a prototype method)', () => {
    expect(Object.getOwnPropertyNames(ToolHiveApiImpl.prototype)).not.toContain('withClient');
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
