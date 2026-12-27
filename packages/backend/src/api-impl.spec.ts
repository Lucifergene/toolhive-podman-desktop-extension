import { describe, expect, test, vi } from 'vitest';

import { ToolHiveApiError, ToolHiveConnectionError, type CreateWorkloadRequest } from '/@shared/src/types';
import { ToolHiveApiImpl } from './api-impl';
import { getToolHiveCapabilities } from './create-workload';
import { REQUEST_TIMEOUT_MS } from './toolhive-rest-client';

function setup(
  clientOverrides: Record<string, unknown> | null = {},
  managerOverrides: Record<string, unknown> = {},
  pickHostPath?: () => Promise<string | undefined>,
) {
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
    getInfo: () => ({ mode: 'discovered', thvVersion: 'v0.79.0', versionBelowFloor: false }),
    ensureServer: vi.fn().mockResolvedValue({ mode: 'spawned' }),
    ...managerOverrides,
  };
  return {
    client: client as any,
    manager: manager as any,
    api: new ToolHiveApiImpl({ manager: manager as any, pickHostPath } as any),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('ToolHiveApiImpl', () => {
  test('volume path selection starts without waiting and remains pending beyond the RPC timeout', async () => {
    vi.useFakeTimers();
    try {
      const picker = deferred<string | undefined>();
      const pickHostPath = vi.fn(() => picker.promise);
      const { api } = setup({}, {}, pickHostPath);

      const { operationId } = await api.beginVolumePathSelection();
      expect(operationId).toEqual(expect.any(String));
      expect(pickHostPath).toHaveBeenCalledOnce();

      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);
      expect(await api.getVolumePathSelection(operationId)).toEqual({ state: 'pending' });
    } finally {
      vi.useRealTimers();
    }
  });

  test('volume path selection returns a chosen path exactly once', async () => {
    const picker = deferred<string | undefined>();
    const { api } = setup({}, {}, () => picker.promise);
    const { operationId } = await api.beginVolumePathSelection();

    picker.resolve('/Users/test/data');
    await vi.waitFor(async () =>
      expect(await api.getVolumePathSelection(operationId)).toEqual({
        state: 'selected',
        path: '/Users/test/data',
      }),
    );

    expect(await api.getVolumePathSelection(operationId)).toEqual({ state: 'expired' });
  });

  test('native picker cancellation returns a cancelled result', async () => {
    const { api } = setup({}, {}, async () => undefined);
    const { operationId } = await api.beginVolumePathSelection();

    await vi.waitFor(async () => expect(await api.getVolumePathSelection(operationId)).toEqual({ state: 'cancelled' }));
  });

  test('native picker failures become cancelled without exposing dialog errors', async () => {
    const picker = deferred<string | undefined>();
    const { api } = setup({}, {}, () => picker.promise);
    const { operationId } = await api.beginVolumePathSelection();
    picker.reject(new Error('native dialog failed with private path /Users/test/secret'));

    await vi.waitFor(async () => expect(await api.getVolumePathSelection(operationId)).toEqual({ state: 'cancelled' }));
  });

  test('bounds the number of retained volume picker operations', async () => {
    const { api } = setup({}, {}, () => new Promise<string | undefined>(() => {}));
    for (let i = 0; i < 100; i++) await api.beginVolumePathSelection();

    await expect(api.beginVolumePathSelection()).rejects.toMatchObject({
      message: expect.stringContaining('too many volume path selections'),
    });
  });

  test('abandoning a pending picker discards its late path', async () => {
    const picker = deferred<string | undefined>();
    const nextPicker = deferred<string | undefined>();
    const pickHostPath = vi.fn().mockReturnValueOnce(picker.promise).mockReturnValueOnce(nextPicker.promise);
    const { api } = setup({}, {}, pickHostPath);
    const { operationId } = await api.beginVolumePathSelection();

    await api.abandonVolumePathSelection(operationId);
    expect(await api.getVolumePathSelection(operationId)).toEqual({ state: 'cancelled' });

    picker.resolve('/Users/test/abandoned');
    await vi.waitFor(async () => expect(await api.getVolumePathSelection(operationId)).toEqual({ state: 'cancelled' }));

    const { operationId: nextOperationId } = await api.beginVolumePathSelection();
    nextPicker.resolve('/Users/test/later-form');
    await vi.waitFor(async () =>
      expect(await api.getVolumePathSelection(nextOperationId)).toEqual({
        state: 'selected',
        path: '/Users/test/later-form',
      }),
    );
  });

  test('expired picker operation IDs remain expired and never expose a stale path', async () => {
    vi.useFakeTimers();
    try {
      const { api } = setup({}, {}, async () => '/Users/test/stale');
      const { operationId } = await api.beginVolumePathSelection();
      await vi.advanceTimersByTimeAsync(10 * 60 * 1000);

      expect(await api.getVolumePathSelection(operationId)).toEqual({ state: 'expired' });
      expect(await api.getVolumePathSelection(operationId)).toEqual({ state: 'expired' });
    } finally {
      vi.useRealTimers();
    }
  });

  test('repeated abandonment does not extend the original picker expiry', async () => {
    vi.useFakeTimers();
    try {
      const { api } = setup({}, {}, () => new Promise<string | undefined>(() => {}));
      const { operationId } = await api.beginVolumePathSelection();

      await api.abandonVolumePathSelection(operationId);
      await vi.advanceTimersByTimeAsync(10 * 60 * 1000 - 1);
      await api.abandonVolumePathSelection(operationId);
      await vi.advanceTimersByTimeAsync(1);

      expect(await api.getVolumePathSelection(operationId)).toEqual({ state: 'expired' });
    } finally {
      vi.useRealTimers();
    }
  });

  test('picker bookkeeping helpers are not exposed as RPC methods', () => {
    const { api } = setup();
    const registeredRpcMethods = Object.getOwnPropertyNames(ToolHiveApiImpl.prototype).filter(
      name => name !== 'constructor' && typeof api[name as keyof ToolHiveApiImpl] === 'function',
    );

    expect(
      registeredRpcMethods.filter(name =>
        ['finishVolumePathSelection', 'removeExpiredVolumePickerOperations'].includes(name),
      ),
    ).toEqual([]);
  });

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
    // eslint-disable-next-line no-null/no-null -- setup()'s null sentinel means "no client/manager available", distinct from its {} default.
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
    const { api } = setup({ createWorkload }, { getInfo: () => ({ mode: 'discovered', thvVersion: 'v0.79.0' }) });
    const req = { name: 'fetch', image: 'mcp/fetch:latest' };
    expect(await api.createWorkload(req)).toEqual({ name: 'fetch' });
    expect(createWorkload).toHaveBeenCalledWith(req);
    expect((await api.getServerInfo()).creates).toEqual([{ name: 'fetch', state: 'creating' }]);
    await expect(api.createWorkload(req)).rejects.toMatchObject({ message: expect.stringContaining('already') });
    settle.ok({ name: 'fetch', port: 1 });
    await new Promise(r => setTimeout(r, 0));
    expect((await api.getServerInfo()).creates).toBeUndefined();
  });

  test('stores a new secret under the next available key and sends only its reference', async () => {
    const canary = 'never-forward-or-retain-this-secret';
    const createWorkload = vi.fn().mockReturnValue(new Promise(() => {}));
    const listSecretKeys = vi.fn().mockResolvedValue(['token', 'token_2']);
    const createSecretKey = vi.fn().mockResolvedValue('token_3');
    const { api } = setup({ createWorkload, listSecretKeys, createSecretKey });

    expect(
      await api.createWorkload({
        name: 'fetch',
        image: 'mcp/fetch',
        newSecrets: [{ name: 'token', target: 'TOKEN', value: canary }],
      }),
    ).toEqual({ name: 'fetch' });
    await new Promise(r => setTimeout(r, 0));

    expect(createSecretKey).toHaveBeenCalledExactlyOnceWith('token_3', canary);
    expect(createWorkload).toHaveBeenCalledExactlyOnceWith({
      name: 'fetch',
      image: 'mcp/fetch',
      secrets: [{ name: 'token_3', target: 'TOKEN' }],
    });
    expect(JSON.stringify(createWorkload.mock.calls)).not.toContain(canary);
    expect(JSON.stringify(await api.getServerInfo())).not.toContain(canary);
  });

  test('passes existing secret references without creating a duplicate secret', async () => {
    const createWorkload = vi.fn().mockReturnValue(new Promise(() => {}));
    const listSecretKeys = vi.fn();
    const createSecretKey = vi.fn();
    const { api } = setup({ createWorkload, listSecretKeys, createSecretKey });

    await api.createWorkload({
      name: 'fetch',
      image: 'mcp/fetch',
      secrets: [{ name: 'saved-token', target: 'TOKEN' }],
    });
    await new Promise(r => setTimeout(r, 0));

    expect(listSecretKeys).not.toHaveBeenCalled();
    expect(createSecretKey).not.toHaveBeenCalled();
    expect(createWorkload).toHaveBeenCalledExactlyOnceWith({
      name: 'fetch',
      image: 'mcp/fetch',
      secrets: [{ name: 'saved-token', target: 'TOKEN' }],
    });
  });

  test('does not start workload creation when a new secret cannot be stored', async () => {
    const canary = 'super-secret-value';
    const createWorkload = vi.fn();
    const createSecretKey = vi
      .fn()
      .mockRejectedValue(new ToolHiveApiError(500, `failed ${canary}`, 'POST', '/secrets'));
    const { api } = setup({
      createWorkload,
      listSecretKeys: vi.fn().mockResolvedValue([]),
      createSecretKey,
    });

    const kickoff = await api.createWorkload({
      name: 'fetch',
      image: 'mcp/fetch',
      newSecrets: [{ name: 'token', target: 'TOKEN', value: canary }],
    });
    expect(JSON.stringify(kickoff)).not.toContain(canary);
    await new Promise(r => setTimeout(r, 0));

    expect(createSecretKey).toHaveBeenCalledOnce();
    expect(createWorkload).not.toHaveBeenCalled();
    const status = await api.getServerInfo();
    expect(status.creates).toEqual([{ name: 'fetch', state: 'failed', error: expect.any(String) }]);
    expect(JSON.stringify(status)).not.toContain(canary);
  });

  test('stores secrets sequentially and retains prior writes if a later secret fails', async () => {
    const firstValue = 'first-secret-value';
    const secondValue = 'second-secret-value';
    const createWorkload = vi.fn();
    const createSecretKey = vi
      .fn()
      .mockResolvedValueOnce('first')
      .mockRejectedValueOnce(new ToolHiveApiError(500, `failed ${secondValue}`, 'POST', '/secrets'));
    const { api } = setup({
      createWorkload,
      listSecretKeys: vi.fn().mockResolvedValue([]),
      createSecretKey,
    });

    await api.createWorkload({
      name: 'fetch',
      image: 'mcp/fetch',
      newSecrets: [
        { name: 'first', target: 'FIRST', value: firstValue },
        { name: 'second', target: 'SECOND', value: secondValue },
      ],
    });
    await new Promise(r => setTimeout(r, 0));

    expect(createSecretKey.mock.calls).toEqual([
      ['first', firstValue],
      ['second', secondValue],
    ]);
    expect(createWorkload).not.toHaveBeenCalled();
    const status = await api.getServerInfo();
    expect(status.creates?.[0]).toMatchObject({ name: 'fetch', state: 'failed' });
    expect(JSON.stringify(status)).not.toContain(firstValue);
    expect(JSON.stringify(status)).not.toContain(secondValue);
  });

  test('redacts a workload endpoint echo before retaining create failure status', async () => {
    const canary = 'super-secret-value';
    const { api } = setup({
      listSecretKeys: vi.fn().mockResolvedValue([]),
      createSecretKey: vi.fn().mockResolvedValue('token'),
      createWorkload: vi
        .fn()
        .mockRejectedValue(new ToolHiveApiError(500, `body echoed ${canary}`, 'POST', '/workloads')),
    });

    await api.createWorkload({
      name: 'fetch',
      image: 'mcp/fetch',
      newSecrets: [{ name: 'token', target: 'TOKEN', value: canary }],
    });
    await new Promise(r => setTimeout(r, 0));

    const serializedStatus = JSON.stringify(await api.getServerInfo());
    expect(serializedStatus).not.toContain(canary);
    expect(serializedStatus).toContain('[redacted]');
  });

  test('redacts a long echoed secret before the ToolHive error-body snippet is truncated', async () => {
    const canary = 'long-secret-canary-'.repeat(20);
    expect(canary.length).toBeGreaterThan(200);
    const { api } = setup({
      listSecretKeys: vi.fn().mockResolvedValue([]),
      createSecretKey: vi.fn().mockResolvedValue('long-token'),
      createWorkload: vi.fn().mockRejectedValue(new ToolHiveApiError(500, canary, 'POST', '/workloads')),
    });

    await api.createWorkload({
      name: 'fetch',
      image: 'mcp/fetch',
      newSecrets: [{ name: 'long-token', target: 'TOKEN', value: canary }],
    });
    await new Promise(r => setTimeout(r, 0));

    const serializedStatus = JSON.stringify(await api.getServerInfo());
    expect(serializedStatus).not.toContain(canary.slice(0, 64));
    expect(serializedStatus).toContain('[redacted]');
  });

  test('returns source-verified ToolHive capability flags at the supported version thresholds', () => {
    expect(getToolHiveCapabilities('v0.79.0')).toEqual({
      packages: true,
      secrets: true,
      volumes: true,
      networkProfiles: true,
      podmanHostAccess: false,
    });
    expect(getToolHiveCapabilities('v0.80.0')).toEqual({
      packages: true,
      secrets: true,
      volumes: true,
      networkProfiles: true,
      podmanHostAccess: true,
    });
    expect(getToolHiveCapabilities('v0.78.9')).toEqual({
      packages: false,
      secrets: false,
      volumes: false,
      networkProfiles: false,
      podmanHostAccess: false,
    });
    expect(getToolHiveCapabilities()).toEqual({
      packages: false,
      secrets: false,
      volumes: false,
      networkProfiles: false,
      podmanHostAccess: false,
    });
    expect(getToolHiveCapabilities('development')).toEqual(getToolHiveCapabilities());
    expect(getToolHiveCapabilities('v0.80.0-rc.1')).toEqual({
      packages: false,
      secrets: false,
      volumes: false,
      networkProfiles: false,
      podmanHostAccess: false,
    });
  });

  test('rejects selected Podman host access when the connected server is still v0.79', async () => {
    const createWorkload = vi.fn();
    const { api } = setup({ createWorkload }, { getInfo: () => ({ mode: 'discovered', thvVersion: 'v0.79.0' }) });

    await expect(
      api.createWorkload({
        name: 'fetch',
        image: 'mcp/fetch',
        networkAccess: {
          mode: 'proxy',
          destinations: 'anywhere',
          hosts: [],
          ports: [],
          allowHostAccess: true,
        },
      }),
    ).rejects.toMatchObject({ message: expect.stringContaining('v0.80.0') });
    expect(createWorkload).not.toHaveBeenCalled();
  });

  test('maps normal create input to the REST wire payload and omits empty newSecrets', async () => {
    const createWorkload = vi.fn().mockReturnValue(new Promise(() => {}));
    const { api } = setup({ createWorkload }, { getInfo: () => ({ mode: 'discovered', thvVersion: 'v0.79.0' }) });
    const request: CreateWorkloadRequest = {
      name: 'custom',
      image: 'npx://@example/server',
      transport: 'stdio',
      proxy_mode: 'streamable-http',
      target_port: 3000,
      proxy_port: 8080,
      group: 'dev',
      env_vars: { REGION: 'eu' },
      cmd_arguments: ['--verbose'],
      secrets: [{ name: 'existing-token', target: 'TOKEN' }],
      newSecrets: [],
      volumes: [{ host: '/Users/test/data', container: '/data', accessMode: 'ro' }],
      networkAccess: {
        mode: 'proxy',
        destinations: 'selected',
        hosts: ['api.example.com'],
        ports: [443],
        allowHostAccess: false,
      },
    };
    expect(await api.createWorkload(request)).toEqual({ name: 'custom' });
    expect(createWorkload).toHaveBeenCalledExactlyOnceWith({
      name: 'custom',
      image: 'npx://@example/server',
      transport: 'stdio',
      proxy_mode: 'streamable-http',
      target_port: 3000,
      proxy_port: 8080,
      group: 'dev',
      env_vars: { REGION: 'eu' },
      cmd_arguments: ['--verbose'],
      secrets: [{ name: 'existing-token', target: 'TOKEN' }],
      volumes: ['/Users/test/data:/data:ro'],
      network_isolation: true,
      permission_profile: {
        network: { outbound: { allow_host: ['api.example.com'], allow_port: [443], insecure_allow_all: false } },
      },
      allow_docker_gateway: false,
    });
    expect((await api.getServerInfo()).creates).toEqual([{ name: 'custom', state: 'creating' }]);
  });

  test('refreshRegistry delegates to the REST client', async () => {
    const refreshRegistry = vi.fn().mockResolvedValue(undefined);
    const { api } = setup({ refreshRegistry });
    await expect(api.refreshRegistry()).resolves.toBeUndefined();
    expect(refreshRegistry).toHaveBeenCalledExactlyOnceWith();
  });

  test('listSecretKeys returns names through the REST client', async () => {
    const listSecretKeys = vi.fn().mockResolvedValue(['token', 'other']);
    const { api } = setup({ listSecretKeys });
    expect(await api.listSecretKeys()).toEqual(['token', 'other']);
    expect(listSecretKeys).toHaveBeenCalledExactlyOnceWith();
  });

  test.each(['refreshRegistry', 'listSecretKeys'] as const)('%s preserves typed RPC error envelopes', async method => {
    const { api } = setup({
      [method]: vi.fn().mockRejectedValue(new ToolHiveApiError(503, 'unavailable', 'GET', '/endpoint')),
    });
    await expect(api[method]()).rejects.toMatchObject({ name: 'ToolHiveApiError', status: 503 });
  });

  test.each(['refreshRegistry', 'listSecretKeys'] as const)('%s rejects safely with no server', async method => {
    const { api } = setup({}, { getClient: () => undefined });
    await expect(api[method]()).rejects.toMatchObject({ name: 'ToolHiveNoServerError' });
  });

  test('failed background create surfaces via getServerInfo and is dismissible', async () => {
    const err = new ToolHiveApiError(500, 'pull failed', 'POST', '/api/v1beta/workloads');
    const { api } = setup(
      { createWorkload: vi.fn().mockRejectedValue(err) },
      { getInfo: () => ({ mode: 'discovered', thvVersion: 'v0.79.0' }) },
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
    // eslint-disable-next-line no-null/no-null -- setup()'s null sentinel means "no client/manager available", distinct from its {} default.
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

  test('bulkStartWorkloads accepts every item in an all-success batch', async () => {
    const { api, client } = setup();
    expect(await api.bulkStartWorkloads(['a', 'b', 'c'])).toStrictEqual([
      { name: 'a', accepted: true },
      { name: 'b', accepted: true },
      { name: 'c', accepted: true },
    ]);
    expect(client.restartWorkload).toHaveBeenCalledTimes(3);
    expect(client.restartWorkload).toHaveBeenCalledWith('b');
  });

  test('bulkStartWorkloads reports per-item 404 and 400 failures without aborting the batch', async () => {
    const restartWorkload = vi.fn((name: string) => {
      if (name === 'ghost') {
        return Promise.reject(
          new ToolHiveApiError(404, 'workload not found', 'POST', '/api/v1beta/workloads/ghost/restart'),
        );
      }
      if (name === 'bad!name') {
        return Promise.reject(
          new ToolHiveApiError(
            400,
            'invalid workload name: workload name can only contain alphanumeric characters, dots, hyphens, and underscores',
            'POST',
            '/api/v1beta/workloads/bad%21name/restart',
          ),
        );
      }
      return Promise.resolve(undefined);
    });
    const { api, client } = setup({ restartWorkload });
    expect(await api.bulkStartWorkloads(['a', 'ghost', 'bad!name', 'd'])).toStrictEqual([
      { name: 'a', accepted: true },
      {
        name: 'ghost',
        accepted: false,
        error: { status: 404, message: expect.stringContaining('workload not found') },
      },
      {
        name: 'bad!name',
        accepted: false,
        error: { status: 400, message: expect.stringContaining('invalid workload name') },
      },
      { name: 'd', accepted: true },
    ]);
    expect(client.restartWorkload).toHaveBeenCalledTimes(4);
  });

  test('bulkStartWorkloads carries per-item transport failures while the rest still resolve', async () => {
    const restartWorkload = vi.fn((name: string) => {
      if (name === 'down') {
        return Promise.reject(
          new ToolHiveConnectionError(
            '/Users/test/thv.sock',
            'POST',
            '/api/v1beta/workloads/down/restart',
            'ECONNREFUSED',
          ),
        );
      }
      if (name === 'hung') {
        return Promise.reject(
          new ToolHiveConnectionError(
            '/Users/test/thv.sock',
            'POST',
            '/api/v1beta/workloads/hung/restart',
            'ETIMEDOUT',
          ),
        );
      }
      return Promise.resolve(undefined);
    });
    const { api, client } = setup({ restartWorkload });
    const results = await api.bulkStartWorkloads(['a', 'down', 'hung', 'b']);
    expect(results).toStrictEqual([
      { name: 'a', accepted: true },
      { name: 'down', accepted: false, error: { message: expect.stringContaining('ECONNREFUSED') } },
      { name: 'hung', accepted: false, error: { message: expect.stringContaining('ETIMEDOUT') } },
      { name: 'b', accepted: true },
    ]);
    // Transport failures were never answered by the server: no REST status, only the message.
    expect(results[1].error).not.toHaveProperty('status');
    expect(results[2].error).not.toHaveProperty('status');
    expect(client.restartWorkload).toHaveBeenCalledTimes(4);
  });

  test('bulkStartWorkloads resolves an empty batch to empty results without issuing restarts', async () => {
    const { api, client } = setup();
    expect(await api.bulkStartWorkloads([])).toStrictEqual([]);
    expect(client.restartWorkload).not.toHaveBeenCalled();
  });

  test('bulkStartWorkloads preserves input order when items settle at different times', async () => {
    const restartWorkload = vi.fn(
      (name: string) => new Promise<void>(resolve => setTimeout(resolve, name === 'slow' ? 10 : 0)),
    );
    const { api } = setup({ restartWorkload });
    expect(await api.bulkStartWorkloads(['slow', 'fast-a', 'fast-b'])).toStrictEqual([
      { name: 'slow', accepted: true },
      { name: 'fast-a', accepted: true },
      { name: 'fast-b', accepted: true },
    ]);
  });

  test('bulkStartWorkloads rejects with ToolHiveNoServerError envelope when no server', async () => {
    const { api } = setup({}, { getClient: () => undefined });
    await expect(api.bulkStartWorkloads(['a'])).rejects.toMatchObject({ name: 'ToolHiveNoServerError' });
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
    expect(await api.getServerInfo()).toEqual({
      ...info,
      capabilities: {
        packages: true,
        secrets: true,
        volumes: true,
        networkProfiles: true,
        podmanHostAccess: true,
      },
    });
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
