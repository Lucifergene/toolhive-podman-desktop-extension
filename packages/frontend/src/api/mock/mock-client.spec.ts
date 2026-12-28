import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import type { ToolHiveApi, ToolHiveRedesignApi } from '/@shared/src/toolhive-api';
import {
  CONTRACTS,
  ToolHiveApiError,
  ToolHiveRegistryError,
  isZeroTimestamp,
  type UpdateWorkloadRequest,
  type WorkloadConfig,
} from '/@shared/src/types';
import { createMockToolHiveClient, isMockClientRequested, selectToolHiveClient } from './mock-client';

/** The complete method surface a Wave-1 UI may call, existing and S1 additions alike. */
const FULL_SURFACE = [
  'getWorkloads',
  'getWorkloadStatus',
  'stopWorkload',
  'startWorkload',
  'restartWorkload',
  'deleteWorkload',
  'finalizeDelete',
  'getLogs',
  'getProxyLogs',
  'listRegistry',
  'searchRegistry',
  'refreshRegistry',
  'listSecretKeys',
  'createOrUpdateSecret',
  'deleteSecret',
  'createWorkload',
  'dismissCreate',
  'beginVolumePathSelection',
  'getVolumePathSelection',
  'abandonVolumePathSelection',
  'getServerInfo',
  'startServer',
  'installThv',
  'getConfiguration',
  'updateConfiguration',
  'bulkStartWorkloads',
  'updateWorkload',
  'dismissEdit',
  'getWorkloadConfig',
  'exportWorkload',
  'listGroups',
  'createGroup',
  'deleteGroup',
  'getRegistryAuthStatus',
  'registryLogin',
  'registryLogout',
  'updateRegistryConfig',
  'openContainerView',
];

describe('createMockToolHiveClient — surface', () => {
  test('implements the full ToolHiveRedesignApi surface', () => {
    const client = createMockToolHiveClient();
    expectTypeOf(client).toExtend<ToolHiveRedesignApi>();
    const api: ToolHiveRedesignApi = client;
    for (const method of FULL_SURFACE) {
      expect(typeof (api as unknown as Record<string, unknown>)[method]).toBe('function');
    }
    const alphabetical = (values: string[]): string[] => [...values].sort((a, b) => a.localeCompare(b));
    expect(alphabetical(Object.keys(api))).toEqual(alphabetical(FULL_SURFACE));
  });

  test('serves the 12 mockup examples by default and the 9 live workloads on demand', async () => {
    expect(await createMockToolHiveClient().getWorkloads()).toHaveLength(12);
    const live = await createMockToolHiveClient({ dataset: 'live' }).getWorkloads();
    expect(live).toHaveLength(9);
    expect(live.find(w => w.name === 'exa')?.status).toBe('running');
  });

  test('returns copies: UI mutations never leak into mock state', async () => {
    const client = createMockToolHiveClient();
    const rows = await client.getWorkloads();
    rows[0].status = 'tampered';
    const fresh = await client.getWorkloads();
    expect(fresh[0].status).not.toBe('tampered');
  });
});

describe('mock lifecycle operations (kick-off + poll, like the real backend)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('startWorkload flips to starting, then running; started_at stays the zero sentinel', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 300 });
    await client.startWorkload('playwright');
    await expect(client.getWorkloadStatus('playwright')).resolves.toEqual({ status: 'starting' });
    await vi.advanceTimersByTimeAsync(300);
    const rows = await client.getWorkloads();
    const playwright = rows.find(w => w.name === 'playwright');
    expect(playwright?.status).toBe('running');
    expect(isZeroTimestamp(playwright?.started_at)).toBe(true);
  });

  test('restart clears an attention status_context once the workload runs', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 300 });
    await client.restartWorkload('legacy-server');
    await vi.advanceTimersByTimeAsync(300);
    const legacy = (await client.getWorkloads()).find(w => w.name === 'legacy-server');
    expect(legacy?.status).toBe('running');
    expect(legacy?.status_context).toBeUndefined();
  });

  test('startWorkload rejects 404 for unknown names and scripted failures for known ones', async () => {
    const client = createMockToolHiveClient({
      startFailures: { 'new-server': { status: 500, message: 'image pull failed' } },
    });
    await expect(client.startWorkload('ghost')).rejects.toMatchObject({ status: 404 });
    await expect(client.startWorkload('ghost')).rejects.toBeInstanceOf(ToolHiveApiError);
    await expect(client.startWorkload('new-server')).rejects.toMatchObject({ status: 500 });
  });

  test('stopWorkload goes stopping then stopped', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 300 });
    await client.stopWorkload('kubernetes-server');
    await expect(client.getWorkloadStatus('kubernetes-server')).resolves.toEqual({ status: 'stopping' });
    await vi.advanceTimersByTimeAsync(300);
    await expect(client.getWorkloadStatus('kubernetes-server')).resolves.toEqual({ status: 'stopped' });
  });

  test('deleteWorkload issues a stop for a running workload and deletes a stopped one directly', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 300 });
    await expect(client.deleteWorkload('atlassian')).resolves.toEqual({ stopIssued: true });
    await expect(client.deleteWorkload('playwright')).resolves.toEqual({ stopIssued: false });
    await vi.advanceTimersByTimeAsync(300);
    await client.finalizeDelete('atlassian');
    const names = (await client.getWorkloads()).map(w => w.name);
    expect(names).not.toContain('atlassian');
    expect(names).not.toContain('playwright');
    await expect(client.finalizeDelete('atlassian')).rejects.toMatchObject({ status: 404 });
  });

  test('bulkStartWorkloads composes per-item outcomes without cancelling siblings', async () => {
    const client = createMockToolHiveClient({
      transitionDelayMs: 300,
      startFailures: { 'new-server': { status: 500, message: 'image pull failed' } },
    });
    const results = await client.bulkStartWorkloads(['playwright', 'new-server', 'ghost']);
    expect(results).toEqual([
      { name: 'playwright', accepted: true },
      { name: 'new-server', accepted: false, error: { status: 500, message: 'image pull failed' } },
      { name: 'ghost', accepted: false, error: { status: 404, message: 'workload ghost not found' } },
    ]);
    await vi.advanceTimersByTimeAsync(300);
    // The accepted item really started; the failed and unknown ones did not change state.
    await expect(client.getWorkloadStatus('playwright')).resolves.toEqual({ status: 'running' });
    await expect(client.getWorkloadStatus('new-server')).resolves.toEqual({ status: 'starting' });
    await expect(client.getWorkloadStatus('ghost')).rejects.toMatchObject({ status: 404 });
  });

  test('the default scenario scripts the mockup bulk-start example: one accepted, one failed', async () => {
    // VP-B / visual-pass-1 MCP Servers #4: selecting atlassian + playwright must
    // reproduce the locked mockup's outcome, not an all-success run.
    const client = createMockToolHiveClient();
    const results = await client.bulkStartWorkloads(['atlassian', 'playwright']);
    expect(results).toEqual([
      {
        name: 'atlassian',
        accepted: false,
        error: { status: 400, message: 'Start request failed; server remains Unhealthy.' },
      },
      { name: 'playwright', accepted: true },
    ]);
    // The failed start left the workload untouched: still unhealthy, like the mockup.
    await expect(client.getWorkloadStatus('atlassian')).resolves.toEqual({ status: 'unhealthy' });
    // The single-start path rejects with the same scripted failure, hydrated into the
    // typed REST error (method/path prefix + status + body).
    await expect(client.startWorkload('atlassian')).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 400,
      message: expect.stringContaining('Start request failed; server remains Unhealthy.'),
    });
  });

  test('an explicit startFailures scenario replaces the mockup default', async () => {
    const client = createMockToolHiveClient({ startFailures: {} });
    const results = await client.bulkStartWorkloads(['atlassian', 'playwright']);
    expect(results).toEqual([
      { name: 'atlassian', accepted: true },
      { name: 'playwright', accepted: true },
    ]);
  });
});

describe('mock edit round-trip (updateWorkload / getWorkloadConfig / exportWorkload)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('getWorkloadConfig serves the captured live echo for exa', async () => {
    const client = createMockToolHiveClient({ dataset: 'live' });
    const config = await client.getWorkloadConfig('exa');
    expect(config).toMatchObject({
      name: 'exa',
      url: 'https://mcp.exa.ai/mcp',
      proxy_port: 12544,
      oauth_config: { callback_port: 8666 },
    });
    await expect(client.getWorkloadConfig('ghost')).rejects.toMatchObject({ status: 404 });
  });

  test('synthesizes echoes for the mockup remotes with their upstream URLs', async () => {
    const client = createMockToolHiveClient();
    const config = await client.getWorkloadConfig('github');
    expect(config.url).toBe('https://mcp.example.test/github');
    expect(config.image).toBe('https://mcp.example.test/github');
    expect(config.oauth_config?.callback_port).toBe(8666);
    const container = await client.getWorkloadConfig('playwright');
    expect(container.image).toBe('mcr.microsoft.com/playwright/mcp:latest');
    expect(container.url).toBeUndefined();
  });

  test('getWorkloadConfig destructures straight into updateWorkload and back', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 300 });
    const config: WorkloadConfig = await client.getWorkloadConfig('playwright');
    const { name, ...request } = config;
    const update: UpdateWorkloadRequest = request;
    // Kick-off only: the promise proves the edit was queued, never acceptance or running.
    expect(await client.updateWorkload(name, update)).toEqual({ name: 'playwright' });
    await vi.advanceTimersByTimeAsync(600); // acceptance (300) then the swap's start (300)
    await expect(client.getWorkloadStatus('playwright')).resolves.toEqual({ status: 'running' });
    const updated = (await client.getWorkloads()).find(w => w.name === 'playwright');
    expect(updated?.port).toBe(60045); // preserved: the echoed proxy_port rides the round-trip
  });

  test('updateWorkload is a full-replace recreate with upstream semantics', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 300 });
    // Group must already exist; a missing group resets to default; port 0/omitted preserves the
    // port; network_isolation omitted means ON. REST failures are BACKGROUND outcomes now: they
    // land in the edit entry, never in the kick-off promise.
    await expect(
      client.updateWorkload('kubernetes-server', { image: 'ghcr.io/x/new:1', group: 'nope' }),
    ).resolves.toEqual({ name: 'kubernetes-server' });
    await vi.advanceTimersByTimeAsync(300);
    expect((await client.getServerInfo()).edits).toEqual([
      { name: 'kubernetes-server', state: 'failed', error: expect.stringContaining(`group 'nope' does not exist`) },
    ]);
    // A failed entry does not block a retry: only an in-flight edit does.
    await client.dismissEdit('kubernetes-server');
    await client.updateWorkload('kubernetes-server', {
      image: 'ghcr.io/x/new:1',
      tools: ['list', 'get'],
    });
    await vi.advanceTimersByTimeAsync(600);
    const updated = (await client.getWorkloads()).find(w => w.name === 'kubernetes-server');
    expect(updated).toMatchObject({
      package: 'ghcr.io/x/new:1',
      status: 'running',
      port: 64397,
      group: 'default',
      tools: ['list', 'get'],
    });
    const echo = await client.getWorkloadConfig('kubernetes-server');
    expect(echo.network_isolation).toBe(true);
    // Editing into a remote workload flips the remote markers once the edit applies.
    await client.updateWorkload('playwright', { url: 'https://mcp.example.test/pw', transport: 'streamable-http' });
    await vi.advanceTimersByTimeAsync(600);
    const asRemote = (await client.getWorkloads()).find(w => w.name === 'playwright');
    expect(asRemote?.remote).toBe(true);
    expect(asRemote?.package).toBe('remote');
    // A ghost edit kicks off too, and its typed 404 lands in the entry.
    await expect(client.updateWorkload('ghost', { image: 'x:1' })).resolves.toEqual({ name: 'ghost' });
    await vi.advanceTimersByTimeAsync(300);
    expect((await client.getServerInfo()).edits).toEqual([
      { name: 'ghost', state: 'failed', error: expect.stringContaining('404') },
    ]);
  });

  test('updateWorkload kicks off: edits reports the in-flight edit and drops the entry on success', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 10 });
    await client.updateWorkload('playwright', { image: 'mcr.microsoft.com/playwright/mcp:latest' });
    expect((await client.getServerInfo()).edits).toEqual([{ name: 'playwright', state: 'editing' }]);
    // The duplicate guard mirrors the backend's synchronous rejection.
    await expect(client.updateWorkload('playwright', {})).rejects.toThrow(/already being edited/);
    // Until acceptance the workload keeps its current status (upstream pulls the image first).
    await expect(client.getWorkloadStatus('playwright')).resolves.toEqual({ status: 'stopped' });
    await vi.advanceTimersByTimeAsync(10);
    expect((await client.getServerInfo()).edits ?? []).toHaveLength(0);
    await expect(client.getWorkloadStatus('playwright')).resolves.toEqual({ status: 'starting' });
    await vi.advanceTimersByTimeAsync(10);
    await expect(client.getWorkloadStatus('playwright')).resolves.toEqual({ status: 'running' });
  });

  test('editOutcome=fail surfaces a failed entry dismissEdit clears', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 10, editOutcome: 'fail' });
    await client.updateWorkload('playwright', { image: 'x:1' });
    await vi.advanceTimersByTimeAsync(10);
    expect((await client.getServerInfo()).edits).toEqual([
      { name: 'playwright', state: 'failed', error: 'edit failed: simulated failure' },
    ]);
    // The edit never applied: the workload keeps its pre-edit state.
    await expect(client.getWorkloadStatus('playwright')).resolves.toEqual({ status: 'stopped' });
    await client.dismissEdit('playwright');
    expect((await client.getServerInfo()).edits ?? []).toHaveLength(0);
  });

  test('editOutcome=stay-pending keeps the entry editing and not dismissible', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 10, editOutcome: 'stay-pending' });
    await client.updateWorkload('playwright', { image: 'x:1' });
    await vi.advanceTimersByTimeAsync(10);
    expect((await client.getServerInfo()).edits).toEqual([{ name: 'playwright', state: 'editing' }]);
    // A pending edit must run its course: dismissEdit only clears failed entries.
    await client.dismissEdit('playwright');
    expect((await client.getServerInfo()).edits).toEqual([{ name: 'playwright', state: 'editing' }]);
  });

  test('exportWorkload returns an opaque redacted blob; unknown names reject', async () => {
    const client = createMockToolHiveClient({ dataset: 'live' });
    const exported = (await client.exportWorkload('exa')) as Record<string, unknown>;
    expect(exported.name).toBe('exa');
    // Redacted shape: credentials are referenced via their source, never inlined as values.
    expect(exported.secrets).toEqual([]);
    expect((exported.remote_auth_config as Record<string, unknown>).token_source).toBe('secret-manager');
    const mockup = (await client.exportWorkload('atlassian')) as Record<string, unknown>;
    expect(mockup.name).toBe('atlassian');
    await expect(client.exportWorkload('ghost')).rejects.toMatchObject({ status: 404 });
  });
});

describe('mock groups API', () => {
  test('create duplicates reject 409; deleting default rejects 400; missing rejects 404', async () => {
    const client = createMockToolHiveClient();
    await expect(client.createGroup('qa')).resolves.toEqual({ name: 'qa' });
    await expect(client.createGroup('qa')).rejects.toMatchObject({ status: 409 });
    await expect(client.deleteGroup(CONTRACTS.protectedGroupName, false)).rejects.toMatchObject({ status: 400 });
    await expect(client.deleteGroup('ghost-group', false)).rejects.toMatchObject({ status: 404 });
  });

  test('deleteGroup with withWorkloads=false moves members to default; true deletes them', async () => {
    const mover = createMockToolHiveClient();
    await mover.deleteGroup('engineering', false);
    const kubernetes = (await mover.getWorkloads()).find(w => w.name === 'kubernetes-server');
    expect(kubernetes?.group).toBe('default');

    const deleter = createMockToolHiveClient();
    await deleter.deleteGroup('engineering', true);
    const names = (await deleter.getWorkloads()).map(w => w.name);
    expect(names).not.toContain('kubernetes-server');
    expect(names).not.toContain('github');
    expect((await deleter.listGroups()).map(g => g.name)).toEqual(['default']);
  });
});

describe('mock registry auth and structured registry errors', () => {
  test('login/logout transitions the auth status, keeping the envelope fields', async () => {
    const client = createMockToolHiveClient();
    // The live-probed default envelope: built-in default registry, no auth.
    await expect(client.getRegistryAuthStatus()).resolves.toEqual({
      auth_status: 'none',
      auth_type: '',
      registry_name: 'default',
      registry_type: 'default',
      registry_source: '',
    });
    await expect(client.registryLogin()).resolves.toEqual({ status: 'authenticated' });
    await expect(client.getRegistryAuthStatus()).resolves.toEqual({
      auth_status: 'authenticated',
      auth_type: 'oauth',
      registry_name: 'default',
      registry_type: 'default',
      registry_source: '',
    });
    // Logout clears cached TOKENS, not the configuration: with no auth_config set the state
    // falls back to 'none' (a configured registry would read 'configured' after logout).
    await expect(client.registryLogout()).resolves.toEqual({ status: 'logged_out' });
    await expect(client.getRegistryAuthStatus()).resolves.toEqual({
      auth_status: 'none',
      auth_type: '',
      registry_name: 'default',
      registry_type: 'default',
      registry_source: '',
    });
  });

  test('logout after configuring auth keeps the configuration and reports configured', async () => {
    const client = createMockToolHiveClient();
    await client.updateRegistryConfig({
      auth: { client_id: 'registry-app', issuer: 'https://accounts.example.test', scopes: ['openid'] },
    });
    await client.registryLogin();
    await expect(client.getRegistryAuthStatus()).resolves.toMatchObject({
      auth_status: 'authenticated',
      auth_type: 'oauth',
      auth_config: { client_id: 'registry-app', issuer: 'https://accounts.example.test' },
    });
    await client.registryLogout();
    // Upstream logout clears cached tokens; the OAuth configuration survives it.
    await expect(client.getRegistryAuthStatus()).resolves.toMatchObject({
      auth_status: 'configured',
      auth_type: 'oauth',
      auth_config: { client_id: 'registry-app' },
    });
  });

  test('updateRegistryConfig applies source and auth, mirroring the upstream handler', async () => {
    const client = createMockToolHiveClient();
    // Remote JSON catalog: .json-suffixed URLs detect as type 'url' upstream.
    await expect(
      client.updateRegistryConfig({
        url: 'https://registry.example.test/catalog.json',
        allow_private_ip: true,
        auth: {
          client_id: 'registry-app',
          issuer: 'https://accounts.example.test',
          scopes: ['openid'],
          audience: 'registry',
        },
      }),
    ).resolves.toEqual({ type: 'url' });
    await expect(client.getRegistryAuthStatus()).resolves.toEqual({
      auth_status: 'configured',
      auth_type: 'oauth',
      registry_name: 'default',
      registry_type: 'url',
      registry_source: 'https://registry.example.test/catalog.json',
      auth_config: {
        client_id: 'registry-app',
        issuer: 'https://accounts.example.test',
        scopes: ['openid'],
        audience: 'registry',
      },
    });

    // An API URL without the .json suffix detects as 'api' (upstream probes; the mock mirrors).
    await expect(client.updateRegistryConfig({ api_url: 'https://registry.example.test' })).resolves.toEqual({
      type: 'api',
    });
    const cleared = await client.getRegistryAuthStatus();
    expect(cleared).toMatchObject({
      registry_type: 'api',
      registry_source: 'https://registry.example.test',
      // No auth in the request ⇒ CLEARED (upstream overwrites auth on every update).
      auth_status: 'none',
      auth_type: '',
    });
    expect(cleared.auth_config).toBeUndefined();

    // Local file sources detect as 'file'; private IPs are not applicable upstream.
    await expect(client.updateRegistryConfig({ local_path: '/Users/demo/registry.json' })).resolves.toEqual({
      type: 'file',
    });
    await expect(client.getRegistryAuthStatus()).resolves.toMatchObject({
      registry_type: 'file',
      registry_source: '/Users/demo/registry.json',
    });

    // No source fields ⇒ RESET to the built-in default (upstream UnsetRegistry).
    await expect(client.updateRegistryConfig({})).resolves.toEqual({ type: 'default' });
    await expect(client.getRegistryAuthStatus()).resolves.toMatchObject({
      registry_type: 'default',
      registry_source: '',
    });
  });

  test('updateRegistryConfig rejects typed when auth lacks issuer or client_id', async () => {
    const client = createMockToolHiveClient();
    await expect(
      client.updateRegistryConfig({ auth: { issuer: 'https://accounts.example.test' } }),
    ).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 400,
      message: expect.stringContaining('auth.issuer and auth.client_id are required'),
    });
  });

  test('registryError rejects with the typed structured error the frontend branches on', async () => {
    const client = createMockToolHiveClient({ registryError: 'registry_auth_required' });
    await expect(client.listRegistry()).rejects.toBeInstanceOf(ToolHiveRegistryError);
    await expect(client.listRegistry()).rejects.toMatchObject({
      code: 'registry_auth_required',
      status: 503,
    });
    await expect(client.searchRegistry('slack')).rejects.toMatchObject({ code: 'registry_auth_required' });
    const legacy = createMockToolHiveClient({ registryError: 'registry_legacy_format' });
    await expect(legacy.listRegistry()).rejects.toMatchObject({ code: 'registry_legacy_format', status: 502 });
  });

  test('listRegistry and searchRegistry serve the fixture catalog', async () => {
    const client = createMockToolHiveClient();
    const all = await client.listRegistry();
    expect(all).toHaveLength(8);
    expect(all.some(s => s.tier === 'Official')).toBe(true);
    const hits = await client.searchRegistry('slack');
    expect(hits.map(s => s.name)).toEqual(['io.github.stacklok/slack-remote']);
    await expect(client.refreshRegistry()).resolves.toBeUndefined();
  });
});

describe('mock creates and server info', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('createWorkload succeeds and reports progress via getServerInfo().creates', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 10 });
    await client.createWorkload({ name: 'brand-new', image: 'example/new:1', group: 'default' });
    expect((await client.getServerInfo()).creates).toEqual([{ name: 'brand-new', state: 'creating' }]);
    await vi.advanceTimersByTimeAsync(10);
    expect((await client.getServerInfo()).creates ?? []).toHaveLength(0);
    const created = (await client.getWorkloads()).find(w => w.name === 'brand-new');
    expect(created).toMatchObject({
      status: 'running',
      package: 'example/new:1',
      group: 'default',
      started_at: CONTRACTS.zeroTimestampSentinel,
    });
  });

  test('createOutcome=fail surfaces a failed entry dismissCreate clears', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 10, createOutcome: 'fail' });
    await client.createWorkload({ name: 'bad', image: 'x:1' });
    await vi.advanceTimersByTimeAsync(10);
    expect((await client.getServerInfo()).creates).toEqual([
      { name: 'bad', state: 'failed', error: 'image pull failed: simulated failure' },
    ]);
    await client.dismissCreate('bad');
    expect((await client.getServerInfo()).creates ?? []).toHaveLength(0);
  });

  test('createOutcome=stay-pending keeps the entry pending', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 10, createOutcome: 'stay-pending' });
    await client.createWorkload({ name: 'slow', image: 'x:1' });
    await vi.advanceTimersByTimeAsync(10);
    expect((await client.getServerInfo()).creates).toEqual([{ name: 'slow', state: 'creating' }]);
  });

  test('a url-based create spawns a remote workload that transitions starting → running', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 10 });
    await client.createWorkload({ name: 'exa', url: 'https://mcp.exa.ai/mcp', transport: 'streamable-http' });
    expect((await client.getServerInfo()).creates).toEqual([{ name: 'exa', state: 'creating' }]);
    const created = (await client.getWorkloads()).find(w => w.name === 'exa');
    // Remote markers per the real backend's list payload: remote: true, package: 'remote',
    // and the LOCAL proxy url (the upstream URL lives in the run-config echo, not the list).
    expect(created).toMatchObject({
      remote: true,
      package: 'remote',
      status: 'starting',
      transport_type: 'streamable-http',
      proxy_mode: 'streamable-http',
      group: 'default',
      started_at: CONTRACTS.zeroTimestampSentinel,
    });
    expect(created?.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
    await vi.advanceTimersByTimeAsync(10);
    expect((await client.getWorkloads()).find(w => w.name === 'exa')?.status).toBe('running');
    expect((await client.getServerInfo()).creates ?? []).toHaveLength(0);
  });

  test('createOutcome=fail surfaces a failed url create and leaves no workload', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 10, createOutcome: 'fail' });
    await client.createWorkload({ name: 'bad-remote', url: 'https://mcp.example.test/bad' });
    await vi.advanceTimersByTimeAsync(10);
    expect((await client.getServerInfo()).creates).toEqual([
      { name: 'bad-remote', state: 'failed', error: 'remote create failed: simulated failure' },
    ]);
    expect((await client.getWorkloads()).find(w => w.name === 'bad-remote')).toBeUndefined();
  });

  test('createOutcome=stay-pending keeps a url create pending and its workload starting', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 10, createOutcome: 'stay-pending' });
    await client.createWorkload({ name: 'slow-remote', url: 'https://mcp.example.test/slow' });
    await vi.advanceTimersByTimeAsync(10);
    expect((await client.getServerInfo()).creates).toEqual([{ name: 'slow-remote', state: 'creating' }]);
    await expect(client.getWorkloadStatus('slow-remote')).resolves.toEqual({ status: 'starting' });
  });

  test('mirrors the backend exactly-one-of create rule (RI)', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 0 });
    await expect(
      client.createWorkload({ name: 'both', image: 'mcp/fetch', url: 'https://mcp.example.test/mcp' }),
    ).rejects.toThrow(/not both/);
    await expect(client.createWorkload({ name: 'neither' })).rejects.toThrow(/exactly one reference/);
    expect((await client.getServerInfo()).creates ?? []).toHaveLength(0);
    expect((await client.getWorkloads()).find(w => w.name === 'both')).toBeUndefined();
  });

  test('getServerInfo advertises v0.80.0 with the full capability set', async () => {
    const client = createMockToolHiveClient();
    const info = await client.getServerInfo();
    expect(info.thvVersion).toBe('v0.80.0');
    expect(info.capabilities).toMatchObject({
      workloadEdit: true,
      groups: true,
      remoteAuth: true,
      registryAuth: true,
    });
    await expect(client.startServer()).resolves.toEqual({ starting: true });
    await expect(client.installThv()).resolves.toEqual({ started: true });
  });
});

describe('mock volume path selection', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('selected: pending until the picker resolves, then consumed exactly once', async () => {
    const client = createMockToolHiveClient({ transitionDelayMs: 10, volumeSelectionPath: '/data/choice' });
    const { operationId } = await client.beginVolumePathSelection();
    await expect(client.getVolumePathSelection(operationId)).resolves.toEqual({ state: 'pending' });
    await vi.advanceTimersByTimeAsync(10);
    await expect(client.getVolumePathSelection(operationId)).resolves.toEqual({
      state: 'selected',
      path: '/data/choice',
    });
    await expect(client.getVolumePathSelection(operationId)).resolves.toEqual({ state: 'expired' });
  });

  test('cancelled outcome and abandon both land in cancelled', async () => {
    const cancelled = createMockToolHiveClient({ transitionDelayMs: 10, volumeSelectionOutcome: 'cancelled' });
    const { operationId } = await cancelled.beginVolumePathSelection();
    await vi.advanceTimersByTimeAsync(10);
    await expect(cancelled.getVolumePathSelection(operationId)).resolves.toEqual({ state: 'cancelled' });

    const client = createMockToolHiveClient({ transitionDelayMs: 10 });
    const { operationId: pending } = await client.beginVolumePathSelection();
    await client.abandonVolumePathSelection(pending);
    await expect(client.getVolumePathSelection(pending)).resolves.toEqual({ state: 'cancelled' });
  });

  test('unknown operation ids expire', async () => {
    const client = createMockToolHiveClient();
    await expect(client.getVolumePathSelection('nope')).resolves.toEqual({ state: 'expired' });
  });
});

describe('mock client selection', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.pushState({}, '', '/');
  });
  afterEach(() => {
    window.localStorage.clear();
    window.history.pushState({}, '', '/');
  });

  test('isMockClientRequested honors the localStorage flag and the ?mockApi query param', () => {
    expect(isMockClientRequested()).toBe(false);
    window.localStorage.setItem('toolhive.mockApi', '1');
    expect(isMockClientRequested()).toBe(true);
    window.localStorage.removeItem('toolhive.mockApi');
    expect(isMockClientRequested()).toBe(false);
    window.history.pushState({}, '', '/?mockApi=1');
    expect(isMockClientRequested()).toBe(true);
    window.history.pushState({}, '', '/?mockApi=true');
    expect(isMockClientRequested()).toBe(true);
    window.history.pushState({}, '', '/?mockApi=0');
    expect(isMockClientRequested()).toBe(false);
    window.history.pushState({}, '', '/');
  });

  test('selectToolHiveClient swaps in the mock only when requested', async () => {
    const realStub = { getWorkloads: async () => [{ name: 'real', package: 'p', status: 'running' }] };
    const real = realStub as unknown as ToolHiveApi;
    window.localStorage.setItem('toolhive.mockApi', '1');
    const mocked = selectToolHiveClient(real);
    expect(await mocked.getWorkloads()).toHaveLength(12);
    window.localStorage.removeItem('toolhive.mockApi');
    const passthrough = selectToolHiveClient(real);
    expect(passthrough).toBe(real);
    expectTypeOf(passthrough).toExtend<ToolHiveRedesignApi>();
  });
});

describe('mock logs and secrets', () => {
  test('serves fixture logs and secret keys; unknown workloads reject', async () => {
    const client = createMockToolHiveClient();
    const logs = await client.getLogs('github');
    expect(logs.name).toBe('github');
    expect(logs.logs).toContain('GitHub MCP Server starting');
    expect((await client.getProxyLogs('github')).logs).toContain('proxy listening');
    await expect(client.getLogs('ghost')).rejects.toMatchObject({ status: 404 });
    await expect(client.listSecretKeys()).resolves.toEqual(['github']);
  });

  test('the secrets store is mutable: create, replace and delete round-trip key names only', async () => {
    const client = createMockToolHiveClient();
    expect(await client.listSecretKeys()).toEqual(['github']);
    // Create: a new key appears in the list.
    await client.createOrUpdateSecret('atlassian-token', 'value-one');
    expect(await client.listSecretKeys()).toEqual(['github', 'atlassian-token']);
    // Replace: the existing key is re-written WITHOUT a duplicate row.
    await client.createOrUpdateSecret('github', 'value-two');
    expect(await client.listSecretKeys()).toEqual(['github', 'atlassian-token']);
    // Delete: the key disappears; deleting it again rejects 404 typed.
    await client.deleteSecret('github');
    expect(await client.listSecretKeys()).toEqual(['atlassian-token']);
    await expect(client.deleteSecret('github')).rejects.toMatchObject({ status: 404 });
    await expect(client.deleteSecret('github')).rejects.toBeInstanceOf(ToolHiveApiError);
  });

  test('each mock instance seeds a fresh secrets store (no leakage between clients)', async () => {
    const first = createMockToolHiveClient();
    const second = createMockToolHiveClient();
    await first.createOrUpdateSecret('created-by-first', 'value');
    expect(await second.listSecretKeys()).toEqual(['github']);
  });

  test('secret values never surface: only key names cross the read surface', async () => {
    const client = createMockToolHiveClient();
    const canary = 'raw-value-never-rendered';
    await client.createOrUpdateSecret('github', canary);
    const keys = await client.listSecretKeys();
    expect(keys).toEqual(['github']);
    expect(JSON.stringify(keys)).not.toContain(canary);
  });
});
