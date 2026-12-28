import { describe, expect, test, vi } from 'vitest';

import {
  ToolHiveApiError,
  ToolHiveConnectionError,
  ToolHiveRegistryError,
  type CreateWorkloadRequest,
  type UpdateRegistryAuthConfig,
  type UpdateWorkloadRequest,
} from '/@shared/src/types';
import {
  findWorkloadContainer,
  REGISTRY_LOGIN_FAST_WINDOW_MS,
  REGISTRY_UPDATE_FAST_WINDOW_MS,
  ToolHiveApiImpl,
  type ContainerInfoLike,
  type ContainerNavigation,
} from './api-impl';
import { getToolHiveCapabilities } from './create-workload';
import { REQUEST_TIMEOUT_MS } from './toolhive-rest-client';

function setup(
  clientOverrides: Record<string, unknown> | null = {},
  managerOverrides: Record<string, unknown> = {},
  pickHostPath?: () => Promise<string | undefined>,
  containerNavigation?: ContainerNavigation,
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
    api: new ToolHiveApiImpl({ manager: manager as any, pickHostPath, containerNavigation } as any),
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
      workloadEdit: false,
      groups: false,
      remoteAuth: false,
      registryAuth: false,
    });
    expect(getToolHiveCapabilities('v0.80.0')).toEqual({
      packages: true,
      secrets: true,
      volumes: true,
      networkProfiles: true,
      podmanHostAccess: true,
      workloadEdit: true,
      groups: true,
      remoteAuth: true,
      registryAuth: true,
    });
    expect(getToolHiveCapabilities('v0.78.9')).toEqual({
      packages: false,
      secrets: false,
      volumes: false,
      networkProfiles: false,
      podmanHostAccess: false,
      workloadEdit: false,
      groups: false,
      remoteAuth: false,
      registryAuth: false,
    });
    expect(getToolHiveCapabilities()).toEqual({
      packages: false,
      secrets: false,
      volumes: false,
      networkProfiles: false,
      podmanHostAccess: false,
      workloadEdit: false,
      groups: false,
      remoteAuth: false,
      registryAuth: false,
    });
    expect(getToolHiveCapabilities('development')).toEqual(getToolHiveCapabilities());
    expect(getToolHiveCapabilities('v0.80.0-rc.1')).toEqual({
      packages: false,
      secrets: false,
      volumes: false,
      networkProfiles: false,
      podmanHostAccess: false,
      workloadEdit: false,
      groups: false,
      remoteAuth: false,
      registryAuth: false,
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

  test('RI: a url-only create kicks off and passes the url wire payload through unchanged', async () => {
    const createWorkload = vi.fn().mockReturnValue(new Promise(() => {}));
    const { api } = setup({ createWorkload }, { getInfo: () => ({ mode: 'discovered', thvVersion: 'v0.80.0' }) });
    expect(
      await api.createWorkload({
        name: 'exa',
        url: 'https://mcp.exa.ai/mcp',
        transport: 'streamable-http',
      }),
    ).toEqual({ name: 'exa' });
    // B3-01 §1.2: the create request carries url + transport only — remote creates need no image,
    // and OAuth resolution is upstream's server-side flow.
    expect(createWorkload).toHaveBeenCalledExactlyOnceWith({
      name: 'exa',
      url: 'https://mcp.exa.ai/mcp',
      transport: 'streamable-http',
    });
    expect((await api.getServerInfo()).creates).toEqual([{ name: 'exa', state: 'creating' }]);
  });

  test('RI: rejects a create carrying both image and url without scheduling anything', async () => {
    const createWorkload = vi.fn();
    const { api } = setup({ createWorkload });
    await expect(
      api.createWorkload({ name: 'x', image: 'mcp/fetch', url: 'https://mcp.example.test/mcp' }),
    ).rejects.toMatchObject({ message: expect.stringContaining('not both') });
    expect(createWorkload).not.toHaveBeenCalled();
    expect((await api.getServerInfo()).creates).toBeUndefined();
  });

  test('RI: rejects a create carrying neither image nor url without scheduling anything', async () => {
    const createWorkload = vi.fn();
    const { api } = setup({ createWorkload });
    await expect(api.createWorkload({ name: 'x' })).rejects.toMatchObject({
      message: expect.stringContaining('exactly one reference'),
    });
    expect(createWorkload).not.toHaveBeenCalled();
    expect((await api.getServerInfo()).creates).toBeUndefined();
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

  // -------------------------------------------------------------------------
  // B3-03 workload edit, H1-A background status: kick-off + getServerInfo().edits —
  // the creates[] pattern for edits. The promise proves the edit was queued only;
  // REST failures land in the entry, success drops it, the workload list poll is
  // the source of truth for starting → running.
  // -------------------------------------------------------------------------

  test('updateWorkload kicks off and resolves before the POST settles', async () => {
    let settle!: { ok: (v: unknown) => void; fail: (e: Error) => void };
    const updateWorkload = vi.fn(() => new Promise((ok, fail) => (settle = { ok, fail: fail as (e: Error) => void })));
    const { api, client } = setup({ updateWorkload });
    const request: UpdateWorkloadRequest = {
      image: 'https://mcp.exa.ai/mcp',
      network_isolation: false, // MUST be explicit: omitted means ON upstream
      group: 'default',
    };
    expect(await api.updateWorkload('exa', request)).toEqual({ name: 'exa' });
    expect(updateWorkload).toHaveBeenCalledExactlyOnceWith('exa', request);
    expect((await api.getServerInfo()).edits).toEqual([{ name: 'exa', state: 'editing' }]);
    // One edit at a time per workload: a second kick-off rejects while the first is in flight,
    // and never reaches the REST client.
    await expect(api.updateWorkload('exa', request)).rejects.toMatchObject({
      message: expect.stringContaining('already'),
    });
    expect(updateWorkload).toHaveBeenCalledOnce();
    // Kick-off never claims success: no status calls of its own, ever.
    expect(client.getWorkloadStatus).not.toHaveBeenCalled();
    expect(client.listWorkloads).not.toHaveBeenCalled();
    // Success drops the entry — the workload list poll is the source of truth from here.
    settle.ok({ name: 'exa', port: 12544 });
    await new Promise(r => setTimeout(r, 0));
    expect((await api.getServerInfo()).edits).toBeUndefined();
  });

  test('updateWorkload REST rejections (400 unknown group, 404 unknown workload) land in edits[].error', async () => {
    const updateWorkload = vi
      .fn()
      .mockRejectedValueOnce(
        new ToolHiveApiError(400, `group 'nope' does not exist`, 'POST', '/api/v1beta/workloads/exa/edit'),
      )
      .mockRejectedValueOnce(
        new ToolHiveApiError(404, 'workload not found', 'POST', '/api/v1beta/workloads/ghost/edit'),
      );
    const { api } = setup({ updateWorkload });
    // The kick-off resolves for both — the REST answer arrives in the background.
    await expect(api.updateWorkload('exa', {})).resolves.toEqual({ name: 'exa' });
    await expect(api.updateWorkload('ghost', {})).resolves.toEqual({ name: 'ghost' });
    await new Promise(r => setTimeout(r, 0));
    expect((await api.getServerInfo()).edits).toEqual([
      { name: 'exa', state: 'failed', error: expect.stringContaining(`group 'nope' does not exist`) },
      { name: 'ghost', state: 'failed', error: expect.stringContaining('404') },
    ]);
  });

  test('failed background edit surfaces via getServerInfo and is dismissible', async () => {
    const err = new ToolHiveApiError(500, 'image pull failed', 'POST', '/api/v1beta/workloads/bad/edit');
    const { api } = setup({ updateWorkload: vi.fn().mockRejectedValue(err) });
    await api.updateWorkload('bad', {});
    await new Promise(r => setTimeout(r, 0));
    expect((await api.getServerInfo()).edits).toEqual([
      { name: 'bad', state: 'failed', error: expect.stringContaining('image pull failed') },
    ]);
    await api.dismissEdit('bad');
    expect((await api.getServerInfo()).edits).toBeUndefined();
  });

  test('a pending edit is not dismissible — only a failed entry is', async () => {
    const { api } = setup({ updateWorkload: vi.fn().mockReturnValue(new Promise(() => {})) });
    await api.updateWorkload('busy', {});
    await api.dismissEdit('busy');
    expect((await api.getServerInfo()).edits).toEqual([{ name: 'busy', state: 'editing' }]);
  });

  test('background edits and creates coexist in getServerInfo', async () => {
    const { api } = setup({
      updateWorkload: vi.fn().mockReturnValue(new Promise(() => {})),
      createWorkload: vi.fn().mockReturnValue(new Promise(() => {})),
    });
    await api.updateWorkload('exa', {});
    await api.createWorkload({ name: 'fresh', image: 'mcp/fetch' });
    const { edits, creates } = await api.getServerInfo();
    expect(creates).toEqual([{ name: 'fresh', state: 'creating' }]);
    expect(edits).toEqual([{ name: 'exa', state: 'editing' }]);
  });

  test('getWorkloadConfig and exportWorkload delegate to the client', async () => {
    const config = { name: 'exa', image: 'https://mcp.exa.ai/mcp', network_isolation: true };
    const exported = { name: 'exa', redacted: true };
    const { api, client } = setup({
      getWorkloadConfig: vi.fn().mockResolvedValue(config),
      exportWorkload: vi.fn().mockResolvedValue(exported),
    });
    expect(await api.getWorkloadConfig('exa')).toEqual(config);
    expect(await api.exportWorkload('exa')).toEqual(exported);
    expect(client.getWorkloadConfig).toHaveBeenCalledExactlyOnceWith('exa');
    expect(client.exportWorkload).toHaveBeenCalledExactlyOnceWith('exa');
  });

  test('getWorkloadConfig propagates a typed 404 envelope', async () => {
    const getWorkloadConfig = vi
      .fn()
      .mockRejectedValue(new ToolHiveApiError(404, 'workload not found', 'GET', '/api/v1beta/workloads/ghost'));
    const { api } = setup({ getWorkloadConfig });
    await expect(api.getWorkloadConfig('ghost')).rejects.toMatchObject({ name: 'ToolHiveApiError', status: 404 });
  });

  // -------------------------------------------------------------------------
  // B3-04 groups surface
  // -------------------------------------------------------------------------

  test('group surface delegates with the exact wire arguments', async () => {
    const groups = [{ name: 'default', registered_clients: ['vscode'] }];
    const { api, client } = setup({
      listGroups: vi.fn().mockResolvedValue(groups),
      createGroup: vi.fn().mockResolvedValue({ name: 'dev' }),
      deleteGroup: vi.fn().mockResolvedValue(undefined),
    });
    expect(await api.listGroups()).toEqual(groups);
    expect(await api.createGroup('dev')).toEqual({ name: 'dev' });
    await api.deleteGroup('dev', true);
    expect(client.listGroups).toHaveBeenCalledExactlyOnceWith();
    expect(client.createGroup).toHaveBeenCalledExactlyOnceWith('dev');
    expect(client.deleteGroup).toHaveBeenCalledExactlyOnceWith('dev', true);
  });

  test('group rejections keep typed envelopes: 409 conflict and protected-default 400', async () => {
    const createGroup = vi
      .fn()
      .mockRejectedValue(new ToolHiveApiError(409, 'group dev already exists', 'POST', '/api/v1beta/groups'));
    const deleteGroup = vi
      .fn()
      .mockRejectedValue(
        new ToolHiveApiError(400, 'cannot delete group default', 'DELETE', '/api/v1beta/groups/default'),
      );
    const { api } = setup({ createGroup, deleteGroup });
    await expect(api.createGroup('dev')).rejects.toMatchObject({ name: 'ToolHiveApiError', status: 409 });
    await expect(api.deleteGroup('default', false)).rejects.toMatchObject({ name: 'ToolHiveApiError', status: 400 });
  });

  // -------------------------------------------------------------------------
  // B3-05 registry auth surface
  // -------------------------------------------------------------------------

  test('registry auth status and logout delegate to the client', async () => {
    const status = { auth_status: 'none' as const, auth_type: '' };
    const { api, client } = setup({
      getRegistryAuthStatus: vi.fn().mockResolvedValue(status),
      registryLogout: vi.fn().mockResolvedValue({ status: 'logged_out' }),
    });
    expect(await api.getRegistryAuthStatus()).toEqual(status);
    expect(await api.registryLogout()).toEqual({ status: 'logged_out' });
    expect(client.getRegistryAuthStatus).toHaveBeenCalledExactlyOnceWith();
    expect(client.registryLogout).toHaveBeenCalledExactlyOnceWith();
  });

  test('registryLogin passes a fast 200 through unchanged', async () => {
    const registryLogin = vi.fn().mockResolvedValue({ status: 'authenticated' });
    const { api } = setup({ registryLogin });
    expect(await api.registryLogin()).toEqual({ status: 'authenticated' });
    expect(registryLogin).toHaveBeenCalledExactlyOnceWith();
  });

  test('registryLogin rejects typed when OAuth is not configured (fast 400)', async () => {
    const registryLogin = vi
      .fn()
      .mockRejectedValue(
        new ToolHiveApiError(
          400,
          'oauth is not configured: PUT /api/v1beta/registry/default',
          'POST',
          '/api/v1beta/registry/auth/login',
        ),
      );
    const { api } = setup({ registryLogin });
    await expect(api.registryLogin()).rejects.toMatchObject({ name: 'ToolHiveApiError', status: 400 });
  });

  test('registryLogin resolves promptly once the interactive window runs long, swallowing the late outcome', async () => {
    vi.useFakeTimers();
    try {
      const login = deferred<{ status: 'authenticated' }>();
      const registryLogin = vi.fn(() => login.promise);
      const { api } = setup({ registryLogin });
      let settled: string | undefined;
      const pending = api.registryLogin().then(
        () => (settled = 'resolved'),
        () => (settled = 'rejected'),
      );

      await vi.advanceTimersByTimeAsync(REGISTRY_LOGIN_FAST_WINDOW_MS - 1);
      expect(settled).toBeUndefined(); // still inside the fast-answer window

      await vi.advanceTimersByTimeAsync(1);
      await pending;
      expect(settled).toBe('resolved'); // kick-off acknowledgment, not proof of authentication

      // The flow continues server-side; a late failure must never surface as an unhandled rejection.
      login.reject(new ToolHiveApiError(500, 'late login failure', 'POST', '/api/v1beta/registry/auth/login'));
      await vi.advanceTimersByTimeAsync(0);
    } finally {
      vi.useRealTimers();
    }
  });

  // -------------------------------------------------------------------------
  // RG registry configure surface (PUT /registry/default via the REST client)
  // -------------------------------------------------------------------------

  test('updateRegistryConfig passes a fast 200 through unchanged with the resolved type', async () => {
    const updateRegistryConfig = vi.fn().mockResolvedValue({ type: 'url' });
    const { api } = setup({ updateRegistryConfig });
    const request: UpdateRegistryAuthConfig = {
      url: 'https://registry.example.test/catalog.json',
      auth: { client_id: 'registry-app', issuer: 'https://accounts.example.test' },
    };
    expect(await api.updateRegistryConfig(request)).toEqual({ type: 'url' });
    expect(updateRegistryConfig).toHaveBeenCalledExactlyOnceWith(request);
  });

  test('updateRegistryConfig rejects typed on a fast 400 (missing issuer or client_id)', async () => {
    const updateRegistryConfig = vi
      .fn()
      .mockRejectedValue(
        new ToolHiveApiError(400, 'auth.issuer and auth.client_id are required', 'PUT', '/api/v1beta/registry/default'),
      );
    const { api } = setup({ updateRegistryConfig });
    await expect(api.updateRegistryConfig({ auth: {} })).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 400,
    });
  });

  test('updateRegistryConfig resolves promptly as a kick-off ack once the update runs long, swallowing the late outcome', async () => {
    vi.useFakeTimers();
    try {
      const update = deferred<{ type: string }>();
      const updateRegistryConfig = vi.fn(() => update.promise);
      const { api } = setup({ updateRegistryConfig });
      let settled: string | undefined;
      const pending = api.updateRegistryConfig({ url: 'https://slow.example.test/catalog.json' }).then(
        (result: { type: string }) => {
          settled = result.type;
        },
        () => (settled = 'rejected'),
      );

      await vi.advanceTimersByTimeAsync(REGISTRY_UPDATE_FAST_WINDOW_MS - 1);
      expect(settled).toBeUndefined(); // still inside the fast-answer window

      await vi.advanceTimersByTimeAsync(1);
      await pending;
      // Kick-off acknowledgment: the type is the literal 'pending' sentinel — the server
      // detects the registry type, so the client must never fabricate it on this path.
      expect(settled).toBe('pending');

      // The update continues server-side; a late failure must never surface as an unhandled
      // rejection — getRegistryAuthStatus is the poll surface and the source of truth.
      update.reject(new ToolHiveApiError(504, 'registry unreachable', 'PUT', '/api/v1beta/registry/default'));
      await vi.advanceTimersByTimeAsync(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test('structured registry errors reject with the serialized ToolHiveRegistryError envelope', async () => {
    const listRegistry = vi
      .fn()
      .mockRejectedValue(
        new ToolHiveRegistryError(
          'registry_auth_required',
          503,
          'registry requires authentication: POST to /api/v1beta/registry/auth/login',
        ),
      );
    const { api } = setup({ listRegistry });
    await expect(api.listRegistry()).rejects.toMatchObject({
      name: 'ToolHiveRegistryError',
      status: 503,
      code: 'registry_auth_required',
      message: expect.stringContaining('/registry/auth/login'),
    });
  });

  test.each([
    ['updateWorkload', (api: ToolHiveApiImpl) => api.updateWorkload('x', {})],
    ['getWorkloadConfig', (api: ToolHiveApiImpl) => api.getWorkloadConfig('x')],
    ['exportWorkload', (api: ToolHiveApiImpl) => api.exportWorkload('x')],
    ['listGroups', (api: ToolHiveApiImpl) => api.listGroups()],
    ['createGroup', (api: ToolHiveApiImpl) => api.createGroup('dev')],
    ['deleteGroup', (api: ToolHiveApiImpl) => api.deleteGroup('dev', false)],
    ['getRegistryAuthStatus', (api: ToolHiveApiImpl) => api.getRegistryAuthStatus()],
    ['registryLogin', (api: ToolHiveApiImpl) => api.registryLogin()],
    ['registryLogout', (api: ToolHiveApiImpl) => api.registryLogout()],
    ['updateRegistryConfig', (api: ToolHiveApiImpl) => api.updateRegistryConfig({})],
  ] as const)('%s rejects with the ToolHiveNoServerError envelope when no server', async (_method, invoke) => {
    const { api } = setup({}, { getClient: () => undefined });
    await expect(invoke(api)).rejects.toMatchObject({ name: 'ToolHiveNoServerError' });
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
        workloadEdit: true,
        groups: true,
        remoteAuth: true,
        registryAuth: true,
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

  describe('secrets write surface (VP-B)', () => {
    test('createOrUpdateSecret stores a new key with a single POST and never falls back to PUT', async () => {
      const createSecretKey = vi.fn().mockResolvedValue('token');
      const updateSecretKey = vi.fn();
      const { api } = setup({ createSecretKey, updateSecretKey });

      await expect(api.createOrUpdateSecret('token', 'value-once')).resolves.toBeUndefined();
      expect(createSecretKey).toHaveBeenCalledExactlyOnceWith('token', 'value-once', expect.any(Number));
      expect(updateSecretKey).not.toHaveBeenCalled();
    });

    test('createOrUpdateSecret falls back to PUT on the typed 409 conflict (upstream has no upsert)', async () => {
      const createSecretKey = vi
        .fn()
        .mockRejectedValue(
          new ToolHiveApiError(409, 'secret already exists', 'POST', '/api/v1beta/secrets/default/keys'),
        );
      const updateSecretKey = vi.fn().mockResolvedValue(undefined);
      const { api } = setup({ createSecretKey, updateSecretKey });

      await expect(api.createOrUpdateSecret('token', 'value-2')).resolves.toBeUndefined();
      expect(createSecretKey).toHaveBeenCalledExactlyOnceWith('token', 'value-2', expect.any(Number));
      expect(updateSecretKey).toHaveBeenCalledExactlyOnceWith('token', 'value-2', expect.any(Number));
    });

    test('createOrUpdateSecret surfaces the PUT failure after the 409 fallback (key vanished concurrently)', async () => {
      const createSecretKey = vi
        .fn()
        .mockRejectedValue(
          new ToolHiveApiError(409, 'secret already exists', 'POST', '/api/v1beta/secrets/default/keys'),
        );
      const updateSecretKey = vi
        .fn()
        .mockRejectedValue(
          new ToolHiveApiError(404, 'secret not found', 'PUT', '/api/v1beta/secrets/default/keys/token'),
        );
      const { api } = setup({ createSecretKey, updateSecretKey });

      await expect(api.createOrUpdateSecret('token', 'value-2')).rejects.toMatchObject({
        name: 'ToolHiveApiError',
        status: 404,
      });
    });

    test('createOrUpdateSecret surfaces non-conflict POST failures without a PUT', async () => {
      const createSecretKey = vi
        .fn()
        .mockRejectedValue(
          new ToolHiveApiError(400, 'both key and value are required', 'POST', '/api/v1beta/secrets/default/keys'),
        );
      const updateSecretKey = vi.fn();
      const { api } = setup({ createSecretKey, updateSecretKey });

      await expect(api.createOrUpdateSecret('token', '')).rejects.toMatchObject({
        name: 'ToolHiveApiError',
        status: 400,
      });
      expect(updateSecretKey).not.toHaveBeenCalled();
    });

    test('deleteSecret delegates the raw DELETE', async () => {
      const deleteSecretKey = vi.fn().mockResolvedValue(undefined);
      const { api } = setup({ deleteSecretKey });

      await expect(api.deleteSecret('token')).resolves.toBeUndefined();
      expect(deleteSecretKey).toHaveBeenCalledExactlyOnceWith('token');
    });

    test('secrets write RPCs reject with the no-server envelope when no server is running', async () => {
      const { api } = setup({}, { getClient: () => undefined });
      await expect(api.createOrUpdateSecret('token', 'value')).rejects.toMatchObject({
        name: 'ToolHiveNoServerError',
      });
      await expect(api.deleteSecret('token')).rejects.toMatchObject({ name: 'ToolHiveNoServerError' });
    });
  });

  describe('openContainerView', () => {
    /** A ToolHive-managed primary container, shaped like Podman Desktop's ContainerInfo. */
    const managed = (name: string, extra: Partial<ContainerInfoLike> = {}): ContainerInfoLike => ({
      engineId: 'podman-machine',
      engineName: 'Podman Machine',
      Id: `id-${name}`,
      Names: [`/${name}`],
      Labels: { toolhive: 'true', 'toolhive-basename': name },
      State: 'running',
      ...extra,
    });

    function navigation(containers: ContainerInfoLike[] = []) {
      return {
        listContainers: vi.fn().mockResolvedValue(containers),
        navigateToContainer: vi.fn().mockResolvedValue(undefined),
        navigateToContainerLogs: vi.fn().mockResolvedValue(undefined),
        navigateToContainerInspect: vi.fn().mockResolvedValue(undefined),
        navigateToContainerTerminal: vi.fn().mockResolvedValue(undefined),
      };
    }

    test('findWorkloadContainer matches by the toolhive-basename label (leading-slash names normalized)', () => {
      const container = managed('alpha', { Names: ['/alpha'] });
      expect(findWorkloadContainer([container], 'alpha')).toEqual({ state: 'matched', container });
    });

    test('findWorkloadContainer falls back to the exact container name when the label is absent', () => {
      // Pre-label containers: exact name (with or without the Dockerode slash) still matches.
      const container = managed('renamed', {
        Id: 'id-alpha',
        Names: ['alpha'],
        Labels: { toolhive: 'true' },
      });
      expect(findWorkloadContainer([container], 'alpha')).toEqual({ state: 'matched', container });
    });

    test('findWorkloadContainer prefers the single running container among same-basename matches', () => {
      const stopped = managed('alpha', { Id: 'id-stopped', State: 'exited' });
      const running = managed('alpha', { Id: 'id-running', State: 'running' });
      expect(findWorkloadContainer([stopped, running], 'alpha')).toEqual({ state: 'matched', container: running });
    });

    test('findWorkloadContainer never matches auxiliary sidecar containers', () => {
      // Sidecars carry toolhive=true and basename <workload>-<suffix> plus the auxiliary-workload
      // flag; even a sidecar whose basename collides with the workload must be skipped.
      const sidecar = managed('alpha', {
        Id: 'id-sidecar',
        Names: ['/alpha-dns'],
        Labels: { toolhive: 'true', 'toolhive-basename': 'alpha', 'toolhive-auxiliary-workload': 'true' },
      });
      expect(findWorkloadContainer([sidecar], 'alpha')).toEqual({ state: 'not-found' });
    });

    test('findWorkloadContainer never matches unmanaged containers, even with an identical name', () => {
      const foreign = managed('alpha', { Labels: {} });
      expect(findWorkloadContainer([foreign], 'alpha')).toEqual({ state: 'not-found' });
    });

    test('findWorkloadContainer reports ambiguous when no unique match exists', () => {
      const a = managed('alpha', { Id: 'id-a', engineId: 'podman' });
      const b = managed('alpha', { Id: 'id-b', engineId: 'docker' });
      expect(findWorkloadContainer([a, b], 'alpha')).toEqual({ state: 'ambiguous', count: 2 });
      const stoppedA = { ...a, State: 'exited' };
      const stoppedB = { ...b, State: 'exited' };
      expect(findWorkloadContainer([stoppedA, stoppedB], 'alpha')).toEqual({ state: 'ambiguous', count: 2 });
    });

    test.each([
      ['container', 'navigateToContainer'],
      ['logs', 'navigateToContainerLogs'],
      ['inspect', 'navigateToContainerInspect'],
      ['terminal', 'navigateToContainerTerminal'],
    ] as const)('resolves the id and navigates: view %s calls %s', async (view, navigationMethod) => {
      const nav = navigation([managed('alpha', { Id: 'id-alpha' })]);
      const { api } = setup({}, {}, undefined, nav);
      await api.openContainerView('alpha', view);
      expect(nav.listContainers).toHaveBeenCalledOnce();
      expect(nav[navigationMethod]).toHaveBeenCalledExactlyOnceWith('id-alpha');
      // Only the requested destination is ever called.
      for (const [name, fn] of Object.entries(nav)) {
        if (name !== navigationMethod && name !== 'listContainers') expect(fn).not.toHaveBeenCalled();
      }
    });

    test('rejects with the typed envelope when no container matches', async () => {
      const { api } = setup({}, {}, undefined, navigation([managed('beta')]));
      await expect(api.openContainerView('alpha', 'container')).rejects.toMatchObject({
        name: 'ToolHiveContainerNavigationError',
        message: expect.stringContaining('workload alpha has no matching container'),
      });
    });

    test('rejects with the typed envelope when the match is ambiguous (never picks the first)', async () => {
      const nav = navigation([
        managed('alpha', { Id: 'id-a', engineId: 'podman' }),
        managed('alpha', { Id: 'id-b', engineId: 'docker' }),
      ]);
      const { api } = setup({}, {}, undefined, nav);
      await expect(api.openContainerView('alpha', 'logs')).rejects.toMatchObject({
        name: 'ToolHiveContainerNavigationError',
        message: expect.stringContaining('matches 2 containers'),
      });
      expect(nav.navigateToContainerLogs).not.toHaveBeenCalled();
    });

    test('rejects with the typed envelope when listing the engine fails, preserving the cause', async () => {
      const nav = navigation();
      nav.listContainers.mockRejectedValue(new Error('engine offline'));
      const { api } = setup({}, {}, undefined, nav);
      await expect(api.openContainerView('alpha', 'container')).rejects.toMatchObject({
        name: 'ToolHiveContainerNavigationError',
        message: expect.stringContaining('engine offline'),
      });
    });

    test('rejects with the typed envelope when the navigation call fails, preserving the cause', async () => {
      const nav = navigation([managed('alpha')]);
      nav.navigateToContainer.mockRejectedValue(new Error('Container with id id-alpha cannot be found.'));
      const { api } = setup({}, {}, undefined, nav);
      await expect(api.openContainerView('alpha', 'container')).rejects.toMatchObject({
        name: 'ToolHiveContainerNavigationError',
        message: expect.stringContaining('Container with id id-alpha cannot be found.'),
      });
    });

    test('rejects typed when the Podman Desktop container APIs are not wired', async () => {
      const { api } = setup(); // no containerNavigation: headless/test context
      await expect(api.openContainerView('alpha', 'container')).rejects.toMatchObject({
        name: 'ToolHiveContainerNavigationError',
        message: expect.stringContaining('not available'),
      });
    });

    test('container matching helpers are not exposed as RPC methods', () => {
      const { api } = setup({}, {}, undefined, navigation());
      const registeredRpcMethods = Object.getOwnPropertyNames(ToolHiveApiImpl.prototype).filter(
        name => name !== 'constructor' && typeof api[name as keyof ToolHiveApiImpl] === 'function',
      );
      expect(registeredRpcMethods.filter(name => name.startsWith('openContainerViewIn'))).toEqual([]);
      expect(registeredRpcMethods).toContain('openContainerView');
    });
  });
});
