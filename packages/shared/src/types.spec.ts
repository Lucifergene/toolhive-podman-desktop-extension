import { describe, expect, expectTypeOf, test } from 'vitest';
import {
  CONTRACTS,
  isRegistryErrorCode,
  isWorkload,
  ToolHiveApiError,
  ToolHiveConnectionError,
  ToolHiveDeleteTimeoutError,
  ToolHiveNoServerError,
  ToolHiveRegistryError,
  type BulkStartResult,
  type CreateStatus,
  type CreateWorkloadRequest,
  type EditStatus,
  type LogsPayload,
  type RegistryAuthStatus,
  type RegistryGroup,
  type RegistryOAuthConfig,
  type RegistryServer,
  type RemoteOAuthConfig,
  type RegistryErrorCode,
  type SerializedToolHiveError,
  type ServerInfo,
  type ToolHiveCapabilities,
  type ToolHiveCreateWorkloadRequest,
  type UpdateRegistryAuthConfig,
  type UpdateWorkloadRequest,
  type Workload,
  type WorkloadConfig,
  type WorkloadStatus,
} from './types';
import type { ContainerView, ToolHiveApi, ToolHiveRedesignApi } from './toolhive-api';

describe('isWorkload', () => {
  test('accepts a minimal workload', () => {
    expect(isWorkload({ name: 'fetch', package: 'ghcr.io/x/fetch:1', status: 'running' })).toBe(true);
  });
  test('rejects {} and non-objects', () => {
    expect(isWorkload({})).toBe(false);
    // eslint-disable-next-line no-null/no-null -- exercising isWorkload's own null branch requires passing a literal null.
    expect(isWorkload(null)).toBe(false);
    expect(isWorkload('x')).toBe(false);
  });
});

describe('types compile-time usage', () => {
  test('keeps transient create input separate from the ToolHive wire contract', () => {
    const request: CreateWorkloadRequest = {
      name: 'custom',
      image: 'npx://@example/server',
      transport: 'stdio',
      proxy_mode: 'streamable-http',
      target_port: 3000,
      cmd_arguments: ['--verbose'],
      secrets: [{ name: 'stored', target: 'TOKEN' }],
      newSecrets: [{ name: 'new', target: 'NEW_TOKEN', value: 'transient' }],
      volumes: [{ host: '/data', container: '/data', accessMode: 'ro' }],
      networkAccess: {
        mode: 'proxy',
        destinations: 'selected',
        hosts: ['example.com'],
        ports: [443],
        allowHostAccess: false,
      },
    };
    expect(request.newSecrets?.[0].value).toBe('transient');
    expectTypeOf<Extract<keyof ToolHiveCreateWorkloadRequest, 'newSecrets' | 'networkAccess'>>().toEqualTypeOf<never>();
    expectTypeOf<NonNullable<ToolHiveCreateWorkloadRequest['secrets']>[number]>().toEqualTypeOf<{
      name: string;
      target: string;
    }>();
    expectTypeOf<NonNullable<ToolHiveCreateWorkloadRequest['volumes']>>().toEqualTypeOf<string[]>();
    expectTypeOf<ToolHiveApi['listSecretKeys']>().toEqualTypeOf<() => Promise<string[]>>();
    expectTypeOf<ToolHiveApi['refreshRegistry']>().toEqualTypeOf<() => Promise<void>>();
    expectTypeOf<Parameters<ToolHiveApi['createWorkload']>[0]>().toEqualTypeOf<CreateWorkloadRequest>();
  });

  test('all types are usable', () => {
    const w: Workload = { name: 'a', package: 'p', status: 'starting', url: 'u', port: 1, group: 'g', created_at: 't' };
    const r: RegistryServer = { name: 'a', title: 'A', description: 'd', image: 'i', repository: 'r' };
    const c: CreateWorkloadRequest = { name: 'a', image: 'i', env_vars: { K: 'V' }, group: 'g', proxy_port: 1 };
    const s: ServerInfo = { mode: 'none', reason: 'no-binary', noBinary: true, installState: 'done' };
    const capabilities: ToolHiveCapabilities = {
      packages: true,
      secrets: true,
      volumes: true,
      networkProfiles: true,
      podmanHostAccess: false,
    };
    const l: LogsPayload = { name: 'a', logs: '' };
    const api: Partial<ToolHiveApi> = {
      deleteWorkload: async () => ({ stopIssued: true }),
      finalizeDelete: async () => {},
      startServer: async () => ({ starting: true }),
    };
    expect([w, r, c, s, capabilities, l, api]).toHaveLength(7);
  });

  test('S1 workload fields are usable and stay optional', () => {
    const local: Workload = {
      name: 'github',
      package: 'ghcr.io/github/github-mcp-server:v2.2.0',
      status: 'running',
      transport_type: 'stdio',
      proxy_mode: 'streamable-http',
      status_context: 'workload status mismatch: file indicates running, but runtime shows stopped',
      labels: { 'org.opencontainers.image.title': 'github-mcp-server' },
      tools: ['search'],
      created_at: '2026-12-27T22:20:12.52202+05:30',
      started_at: '0001-01-01T00:00:00Z',
      group: 'default',
      url: 'http://127.0.0.1:13700/mcp',
      port: 13700,
    };
    // remote is omitempty: absent means false, never inferred from other fields.
    const remote: Workload = {
      name: 'exa',
      package: 'remote',
      status: 'auth_retrying',
      remote: true,
      labels: { toolhive: 'true', 'toolhive-name': 'exa', 'toolhive-port': '12544' },
    };
    const minimal: Workload = { name: 'a', package: 'p', status: 'unhealthy' };
    expect(local.labels?.['org.opencontainers.image.title']).toBe('github-mcp-server');
    expect(remote.remote).toBe(true);
    expect(minimal.remote).toBeUndefined();
    expectTypeOf<Workload['status']>().toEqualTypeOf<WorkloadStatus | string>();
  });

  test('S1 registry fields are usable and carry no collections concept', () => {
    const container: RegistryServer = {
      name: 'io.github.stacklok/filesystem',
      title: 'Filesystem',
      description: 'Filesystem operations',
      image: 'ghcr.io/stacklok/dockyard/npx/server-filesystem:2.4.0',
      repository: 'https://github.com/modelcontextprotocol/servers',
      tier: 'Community',
      status: 'Active',
      tags: ['create_directory', 'edit_file', 'filesystem'],
      metadata: { stars: 89916, last_updated: '2026-08-28T04:52:41Z' },
      overview: '## Filesystem MCP Server',
      transport: 'stdio',
    };
    const remoteEntry: RegistryServer = {
      name: 'io.github.stacklok/buildkite-remote',
      title: 'Buildkite',
      url: 'https://mcp.buildkite.com/mcp',
      tier: 'Official',
      status: 'Active',
      transport: 'streamable-http',
    };
    expect(container.metadata?.stars).toBe(89916);
    expect(remoteEntry.image).toBeUndefined();
    expectTypeOf<Extract<keyof RegistryServer, 'collections'>>().toEqualTypeOf<never>();
  });

  test('RI: create input is exactly-one-of image/url; remote creates carry url and no image', () => {
    // Remote (URL-backed) create: the thv createRequest "Remote server specific fields" (B3-01 §1.2).
    // OAuth resolution is upstream's server-side flow — the request carries only url/transport.
    const remote: CreateWorkloadRequest = {
      name: 'exa',
      url: 'https://mcp.exa.ai/mcp',
      transport: 'streamable-http',
    };
    expect(remote.url).toBe('https://mcp.exa.ai/mcp');
    expect('image' in remote).toBe(false);
    // The wire shape mirrors the input: url passes through, image stays optional so a remote
    // create cannot smuggle an image reference (validation rejects both-set, never a fallback).
    const wire: ToolHiveCreateWorkloadRequest = { name: 'exa', url: remote.url, transport: 'streamable-http' };
    expect(wire.url).toBe('https://mcp.exa.ai/mcp');
    expectTypeOf<CreateWorkloadRequest['image']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<CreateWorkloadRequest['url']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<ToolHiveCreateWorkloadRequest['image']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<ToolHiveCreateWorkloadRequest['url']>().toEqualTypeOf<string | undefined>();
  });

  test('capabilities keep working without the optional S1 booleans and accept them', () => {
    const legacy: ToolHiveCapabilities = {
      packages: true,
      secrets: true,
      volumes: true,
      networkProfiles: true,
      podmanHostAccess: false,
    };
    const v080: ToolHiveCapabilities = {
      ...legacy,
      workloadEdit: true,
      groups: true,
      remoteAuth: true,
      registryAuth: true,
    };
    expect([legacy.podmanHostAccess, v080.groups]).toEqual([false, true]);
  });

  test('edit round-trip: WorkloadConfig destructures exactly into UpdateWorkloadRequest', () => {
    const config: WorkloadConfig = {
      name: 'exa',
      image: 'https://mcp.exa.ai/mcp',
      url: 'https://mcp.exa.ai/mcp',
      transport: 'streamable-http',
      proxy_mode: 'streamable-http',
      proxy_port: 12544,
      env_vars: { MCP_TRANSPORT: 'streamable-http' },
      secrets: [],
      volumes: [],
      network_isolation: true,
      trust_proxy_headers: false,
      // eslint-disable-next-line no-null/no-null -- the live v0.80.0 echo serializes tools as JSON null.
      tools: null,
      // eslint-disable-next-line no-null/no-null -- the live v0.80.0 echo serializes tools_override as JSON null.
      tools_override: null,
      group: 'default',
      oidc: { issuer: '', audience: '', jwks_url: '', introspection_url: '', client_id: '', client_secret: '' },
      oauth_config: { callback_port: 8666 },
      permission_profile: {
        name: 'network',
        network: { outbound: { insecure_allow_all: true }, inbound: {} },
      },
    };
    const { name, ...request } = config;
    const update: UpdateWorkloadRequest = request;
    expect(name).toBe('exa');
    expect(update.oauth_config?.callback_port).toBe(8666);
    expect(update.network_isolation).toBe(true);
    expectTypeOf<UpdateWorkloadRequest>().toEqualTypeOf<Omit<WorkloadConfig, 'name'>>();
    expectTypeOf<Extract<keyof UpdateWorkloadRequest, 'name'>>().toEqualTypeOf<never>();
  });

  test('groups, registry auth and bulk start payload types are usable', () => {
    const group: RegistryGroup = {
      name: 'default',
      registered_clients: ['claude-code', 'codex', 'vscode', 'opencode'],
    };
    const engineering: RegistryGroup = {
      name: 'engineering',
      registered_clients: ['vscode'],
      plugins: ['example-plugin'],
      skills: ['example-skill'],
    };
    const auth: RegistryAuthStatus = { auth_status: 'none', auth_type: '' };
    const ok: BulkStartResult = { name: 'github', accepted: true };
    const notFound: BulkStartResult = {
      name: 'ghost',
      accepted: false,
      error: { status: 404, message: 'workload not found' },
    };
    const transport: BulkStartResult = {
      name: 'exa',
      accepted: false,
      error: { message: 'ECONNREFUSED' },
    };
    const oauth: RemoteOAuthConfig = {
      client_id: 'app',
      client_secret: { name: 'stored-secret', target: 'CLIENT_SECRET' },
      bearer_token: { name: 'stored-token', target: 'BEARER_TOKEN' },
      scopes: ['read'],
      use_pkce: true,
      callback_port: 8666,
      resource: 'https://mcp.example.test',
    };
    expect([
      group.registered_clients,
      engineering.plugins,
      auth.auth_status,
      ok.accepted,
      notFound.error?.status,
      transport.error?.message,
      oauth.callback_port,
    ]).toHaveLength(7);
  });

  test('AE: EditStatus mirrors CreateStatus for background edits; ServerInfo.edits stays optional', () => {
    const editing: EditStatus = { name: 'slack', state: 'editing' };
    const failed: EditStatus = {
      name: 'slack',
      state: 'failed',
      error: `POST /api/v1beta/workloads/slack/edit failed: 400 group 'nope' does not exist`,
    };
    const info: ServerInfo = { mode: 'discovered', edits: [editing, failed] };
    expect(info.edits?.map(e => e.state)).toEqual(['editing', 'failed']);
    expect(info.edits?.[1].error).toContain('400');
    // The states stay operation-specific: EditStatus never admits 'creating', CreateStatus never
    // 'editing' — a consumer of either list can branch on the full union without dead cases.
    expectTypeOf<EditStatus['state']>().toEqualTypeOf<'editing' | 'failed'>();
    expectTypeOf<CreateStatus['state']>().toEqualTypeOf<'creating' | 'failed'>();
    // Additive: ServerInfo without edits keeps compiling and reads as "no edit in flight".
    const legacy: ServerInfo = { mode: 'none' };
    expect(legacy.edits).toBeUndefined();
  });

  test('RG: registry configure request carries the B3-01 wire shape (spike §3.1)', () => {
    // Full PUT /registry/default body per the spike: source fields + allow_private_ip + auth.
    const full: UpdateRegistryAuthConfig = {
      url: 'https://registry.example.test/catalog.json',
      allow_private_ip: false,
      auth: {
        client_id: 'registry-app',
        issuer: 'https://accounts.example.test',
        scopes: ['openid'],
        audience: 'registry',
      },
    };
    expect(full.auth?.issuer).toBe('https://accounts.example.test');
    // Auth-only subset (a request that keeps a custom source must re-send it, but the
    // shape itself allows auth-only — upstream then RESETS the source to the default).
    const authOnly: UpdateRegistryAuthConfig = {
      auth: { client_id: 'registry-app', issuer: 'https://accounts.example.test' },
    };
    expect(authOnly.auth?.scopes).toBeUndefined();
    // Local-file subset with the private-IP flag (ignored upstream for files, still wire-legal).
    const localFile: UpdateRegistryAuthConfig = {
      local_path: '/Users/demo/registry.json',
      allow_private_ip: true,
    };
    expect(localFile.local_path).toBe('/Users/demo/registry.json');
    // The reset-to-default request is the empty body: no source fields, no auth.
    const reset: UpdateRegistryAuthConfig = {};
    expect(Object.keys(reset)).toHaveLength(0);
    // OAuth config has ONLY the public fields — no secret ever crosses this surface.
    expectTypeOf<
      Extract<keyof RegistryOAuthConfig, 'client_secret' | 'bearer_token' | 'value'>
    >().toEqualTypeOf<never>();
    expectTypeOf<UpdateRegistryAuthConfig['auth']>().toEqualTypeOf<RegistryOAuthConfig | undefined>();
  });

  test('RG: RegistryAuthStatus gains the registry source envelope fields additively', () => {
    // The extended read shape: the GET /registry envelope entry (upstream registryInfo) now
    // surfaces through the existing status probe.
    const extended: RegistryAuthStatus = {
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
    };
    expect(extended.registry_type).toBe('url');
    expect(extended.auth_config?.client_id).toBe('registry-app');
    // Additive: the historical shape keeps compiling and reading identically.
    const legacy: RegistryAuthStatus = { auth_status: 'none', auth_type: '' };
    expect(legacy.auth_status).toBe('none');
    expect(legacy.registry_type).toBeUndefined();
    expect(legacy.auth_config).toBeUndefined();
    // auth_config is the same public OAuth shape the update request writes.
    expectTypeOf<RegistryAuthStatus['auth_config']>().toEqualTypeOf<RegistryOAuthConfig | undefined>();
  });

  test('redesign API signatures match the spike-documented shapes and stay additive', () => {
    expectTypeOf<ToolHiveRedesignApi>().toExtend<ToolHiveApi>();
    expectTypeOf<ToolHiveRedesignApi['bulkStartWorkloads']>().toEqualTypeOf<
      (names: string[]) => Promise<BulkStartResult[]>
    >();
    // RG: PUT /registry/default — resolution is a fast answer {type} or the kick-off ack
    // (type 'pending'); getRegistryAuthStatus is the poll surface.
    expectTypeOf<ToolHiveRedesignApi['updateRegistryConfig']>().toEqualTypeOf<
      (request: UpdateRegistryAuthConfig) => Promise<{ type: string }>
    >();
    // H1-A: edit is kick-off — the RPC proves the edit was queued, never acceptance; the REST
    // {name, port} acceptance is observed by the background task and surfaces via edits[]/poll.
    expectTypeOf<ToolHiveRedesignApi['updateWorkload']>().toEqualTypeOf<
      (name: string, request: UpdateWorkloadRequest) => Promise<{ name: string }>
    >();
    expectTypeOf<ToolHiveRedesignApi['dismissEdit']>().toEqualTypeOf<(name: string) => Promise<void>>();
    expectTypeOf<ToolHiveRedesignApi['getWorkloadConfig']>().toEqualTypeOf<(name: string) => Promise<WorkloadConfig>>();
    expectTypeOf<ToolHiveRedesignApi['exportWorkload']>().toEqualTypeOf<(name: string) => Promise<unknown>>();
    expectTypeOf<ToolHiveRedesignApi['listGroups']>().toEqualTypeOf<() => Promise<RegistryGroup[]>>();
    expectTypeOf<ToolHiveRedesignApi['createGroup']>().toEqualTypeOf<(name: string) => Promise<{ name: string }>>();
    expectTypeOf<ToolHiveRedesignApi['deleteGroup']>().toEqualTypeOf<
      (name: string, withWorkloads: boolean) => Promise<void>
    >();
    expectTypeOf<ToolHiveRedesignApi['getRegistryAuthStatus']>().toEqualTypeOf<() => Promise<RegistryAuthStatus>>();
    expectTypeOf<ToolHiveRedesignApi['registryLogin']>().toEqualTypeOf<() => Promise<{ status: 'authenticated' }>>();
    expectTypeOf<ToolHiveRedesignApi['registryLogout']>().toEqualTypeOf<() => Promise<{ status: 'logged_out' }>>();
    expectTypeOf<ToolHiveRedesignApi['updateRegistryConfig']>().toEqualTypeOf<
      (request: UpdateRegistryAuthConfig) => Promise<{ type: string }>
    >();
    expectTypeOf<ToolHiveRedesignApi['openContainerView']>().toEqualTypeOf<
      (name: string, view: ContainerView) => Promise<void>
    >();
    // VP-B: secrets write surface. Upstream v0.80.0 (pkg/api/v1/secrets.go) has NO single
    // upsert endpoint — POST /secrets/default/keys rejects 409 on an existing key, PUT
    // /secrets/default/keys/{key} rejects 404 on a missing one — so create-or-replace
    // composes both under one RPC. DELETE /secrets/default/keys/{key} exists at v0.80.0.
    expectTypeOf<ToolHiveRedesignApi['createOrUpdateSecret']>().toEqualTypeOf<
      (key: string, value: string) => Promise<void>
    >();
    expectTypeOf<ToolHiveRedesignApi['deleteSecret']>().toEqualTypeOf<(key: string) => Promise<void>>();
    // Raw secret values cross only as the transient write argument of createOrUpdateSecret;
    // the read surface stays listSecretKeys (names only).
    expectTypeOf<Parameters<ToolHiveRedesignApi['createOrUpdateSecret']>>().toEqualTypeOf<
      [key: string, value: string]
    >();
    // Existing surface is untouched: the base interface still satisfies its historical contract.
    expectTypeOf<ToolHiveApi['getWorkloads']>().toEqualTypeOf<() => Promise<Workload[]>>();
    expectTypeOf<ToolHiveApi['startWorkload']>().toEqualTypeOf<(name: string) => Promise<void>>();
    expectTypeOf<ToolHiveApi['createWorkload']>().toEqualTypeOf<
      (request: CreateWorkloadRequest) => Promise<{ name: string }>
    >();
    // Transitional, on purpose: the new surface lives on the sub-interface until api-impl adopts it,
    // so the backend's `implements ToolHiveApi` keeps compiling without backend changes.
    expectTypeOf<
      Extract<
        keyof ToolHiveApi,
        | 'bulkStartWorkloads'
        | 'updateWorkload'
        | 'dismissEdit'
        | 'getWorkloadConfig'
        | 'exportWorkload'
        | 'listGroups'
        | 'createGroup'
        | 'deleteGroup'
        | 'getRegistryAuthStatus'
        | 'registryLogin'
        | 'registryLogout'
        | 'updateRegistryConfig'
        | 'openContainerView'
        | 'createOrUpdateSecret'
        | 'deleteSecret'
      >
    >().toEqualTypeOf<never>();
  });

  test('reverse-engineered enums stay in sync with CONTRACTS provenance', () => {
    expectTypeOf<WorkloadStatus>().toEqualTypeOf<(typeof CONTRACTS.workloadStatuses)[number]>();
    expectTypeOf<RegistryErrorCode>().toEqualTypeOf<(typeof CONTRACTS.registryErrorCodes)[number]>();
    expectTypeOf<RegistryAuthStatus['auth_status']>().toEqualTypeOf<(typeof CONTRACTS.registryAuthStatuses)[number]>();
    expectTypeOf<NonNullable<RegistryAuthStatus['registry_type']>>().toEqualTypeOf<
      (typeof CONTRACTS.registryTypes)[number]
    >();
    expectTypeOf<RegistryServer['tier']>().toEqualTypeOf<'Official' | 'Community' | undefined>();
    expectTypeOf<RegistryServer['status']>().toEqualTypeOf<'Active' | 'Deprecated' | undefined>();
  });
});

describe('error classes', () => {
  test('ToolHiveApiError', () => {
    const e = new ToolHiveApiError(409, 'dup', 'POST', '/workloads');
    expect(e.name).toBe('ToolHiveApiError');
    expect(e.status).toBe(409);
    expect(e.message).toBe('POST /workloads failed: 409 dup');
    expect(e).toBeInstanceOf(Error);
  });
  test('ToolHiveConnectionError', () => {
    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value, never written to disk.
    const e = new ToolHiveConnectionError('/tmp/s.sock', 'GET', '/workloads', 'ECONNREFUSED');
    expect(e.name).toBe('ToolHiveConnectionError');
    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value, never written to disk.
    expect(e.socketPath).toBe('/tmp/s.sock');
    expect(e.message).toBe('GET /workloads on unix:/tmp/s.sock failed: ECONNREFUSED');
    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value, never written to disk.
    expect(e.toJSON()).toMatchObject({ name: 'ToolHiveConnectionError', socketPath: '/tmp/s.sock' });
  });
  test('ToolHiveNoServerError', () => {
    const e = new ToolHiveNoServerError();
    expect(e.name).toBe('ToolHiveNoServerError');
  });
  test('ToolHiveDeleteTimeoutError', () => {
    const e = new ToolHiveDeleteTimeoutError('x');
    expect(e.name).toBe('ToolHiveDeleteTimeoutError');
    expect(e.message).toBe(
      'workload x did not reach stopped within 30s — stop was already issued; verify with getWorkloadStatus before retrying delete',
    );
  });
  test('ToolHiveRegistryError serializes the structured registry 503 body', () => {
    const e = new ToolHiveRegistryError(
      'registry_auth_required',
      503,
      'registry authentication required: POST to /api/v1beta/registry/auth/login',
    );
    expect(e.name).toBe('ToolHiveRegistryError');
    expect(e.code).toBe('registry_auth_required');
    expect(e.status).toBe(503);
    expect(e).toBeInstanceOf(Error);
    const serialized: SerializedToolHiveError = e.toJSON();
    expect(serialized).toEqual({
      name: 'ToolHiveRegistryError',
      message: 'registry authentication required: POST to /api/v1beta/registry/auth/login',
      status: 503,
      code: 'registry_auth_required',
    });
  });
  test('isRegistryErrorCode accepts exactly the three v0.80.0 codes', () => {
    const codes: RegistryErrorCode[] = [...CONTRACTS.registryErrorCodes];
    expect(codes).toEqual(['registry_auth_required', 'registry_unavailable', 'registry_legacy_format']);
    for (const code of codes) expect(isRegistryErrorCode(code)).toBe(true);
    expect(isRegistryErrorCode('auth_required')).toBe(false);
    expect(isRegistryErrorCode(503)).toBe(false);
    expect(isRegistryErrorCode(undefined)).toBe(false);
  });
});
