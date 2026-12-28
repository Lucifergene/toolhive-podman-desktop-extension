import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { RPC_TIMEOUT_MS } from '/@shared/src/messages/MessageProxy';
import {
  CONTRACTS,
  ToolHiveApiError,
  ToolHiveConnectionError,
  ToolHiveRegistryError,
  type CreateWorkloadRequest,
  type UpdateRegistryAuthConfig,
  type UpdateWorkloadRequest,
  type Workload,
} from '/@shared/src/types';

import {
  CREATE_TIMEOUT_MS,
  EDIT_TIMEOUT_MS,
  REGISTRY_LOGIN_TIMEOUT_MS,
  REGISTRY_UPDATE_TIMEOUT_MS,
  REQUEST_TIMEOUT_MS,
  ToolHiveRestClient,
  toToolHiveCreateWorkloadRequest,
} from './toolhive-rest-client';

interface Recorded {
  method?: string;
  url?: string;
  body: string;
}

let dir: string;
let sock: string;
let server: http.Server;
let sockets: Set<Socket>;
let recorded: Recorded[];
let respond: (req: http.IncomingMessage, res: http.ServerResponse) => void;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'thv-rest-'));
  sock = join(dir, 's.sock');
  recorded = [];
  sockets = new Set();
  respond = (_req, res): void => {
    res.statusCode = 200;
    res.end('{}');
  };
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => (body += c));
    req.on('end', () => {
      recorded.push({ method: req.method, url: req.url, body });
      respond(req, res);
    });
  });
  server.on('connection', s => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  await new Promise<void>(r => server.listen(sock, r));
});

afterEach(async () => {
  for (const s of sockets) s.destroy();
  await new Promise<void>(r => server.close(() => r()));
  rmSync(dir, { recursive: true, force: true });
});

function reply(status: number, body: string, headers: Record<string, string> = {}): void {
  respond = (_req, res): void => {
    res.writeHead(status, headers);
    res.end(body);
  };
}

describe('ToolHiveRestClient', () => {
  test('listSecretKeys returns only key names from the default store', async () => {
    reply(200, '{"keys":[{"key":"token","description":"API token"},{"key":"other"}],"ignored":true}');
    expect(await new ToolHiveRestClient(sock).listSecretKeys()).toEqual(['token', 'other']);
    expect(recorded).toEqual([{ method: 'GET', url: '/api/v1beta/secrets/default/keys', body: '' }]);
  });

  test('listSecretKeys accepts an empty store', async () => {
    reply(200, '{"keys":[]}');
    expect(await new ToolHiveRestClient(sock).listSecretKeys()).toEqual([]);
  });

  test('createSecretKey posts key and value and returns the stored key only', async () => {
    reply(201, '{"key":"stored-token","message":"created"}');
    expect(await new ToolHiveRestClient(sock).createSecretKey('token', 'test-secret-value')).toBe('stored-token');
    expect(recorded).toEqual([
      { method: 'POST', url: '/api/v1beta/secrets/default/keys', body: '{"key":"token","value":"test-secret-value"}' },
    ]);
  });

  test('createSecretKey propagates a typed conflict without overwriting the key', async () => {
    reply(409, 'key already exists');
    await expect(new ToolHiveRestClient(sock).createSecretKey('token', 'test-secret-value')).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 409,
      body: 'key already exists',
    });
    expect(recorded).toHaveLength(1);
    expect(recorded[0].method).toBe('POST');
  });

  test('updateSecretKey puts the value under the key path with no key in the body', async () => {
    reply(200, '{"key":"stored-token","message":"Secret updated successfully"}');
    await expect(new ToolHiveRestClient(sock).updateSecretKey('token', 'test-secret-value')).resolves.toBeUndefined();
    expect(recorded).toEqual([
      { method: 'PUT', url: '/api/v1beta/secrets/default/keys/token', body: '{"value":"test-secret-value"}' },
    ]);
  });

  test('updateSecretKey propagates a typed not-found without writing', async () => {
    reply(404, 'secret not found');
    await expect(new ToolHiveRestClient(sock).updateSecretKey('ghost', 'test-secret-value')).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 404,
    });
    expect(recorded).toHaveLength(1);
  });

  test('deleteSecretKey deletes the encoded key path and accepts no-content', async () => {
    reply(204, '');
    await expect(new ToolHiveRestClient(sock).deleteSecretKey('key with space')).resolves.toBeUndefined();
    expect(recorded).toEqual([
      { method: 'DELETE', url: '/api/v1beta/secrets/default/keys/key%20with%20space', body: '' },
    ]);
  });

  test('deleteSecretKey propagates a typed not-found', async () => {
    reply(404, 'secret not found');
    await expect(new ToolHiveRestClient(sock).deleteSecretKey('ghost')).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 404,
    });
    expect(recorded).toHaveLength(1);
  });

  test('refreshRegistry posts to the default registry and accepts empty success', async () => {
    reply(204, '');
    await expect(new ToolHiveRestClient(sock).refreshRegistry()).resolves.toBeUndefined();
    expect(recorded).toEqual([{ method: 'POST', url: '/api/v1beta/registry/default/refresh', body: '' }]);
  });

  test('refreshRegistry propagates typed HTTP errors', async () => {
    reply(503, 'registry unavailable');
    await expect(new ToolHiveRestClient(sock).refreshRegistry()).rejects.toBeInstanceOf(ToolHiveApiError);
  });

  test.each(['ghcr.io/example/server:1', 'npx://@example/server', 'uvx://mcp-server-time', 'go://example.com/mcp'])(
    'posts the exact mapped create body for %s including target_port',
    async image => {
      reply(201, '{"name":"custom","port":8080}');
      const input: CreateWorkloadRequest = {
        name: 'custom',
        image,
        group: 'dev',
        env_vars: { REGION: ' eu ' },
        transport: 'sse',
        target_port: 3000,
        proxy_port: 8080,
        cmd_arguments: ['--flag', 'two words'],
        secrets: [{ name: 'stored-token', target: 'TOKEN' }],
        newSecrets: [{ name: 'pending', target: 'PENDING', value: 'never-on-the-workload-wire' }],
        volumes: [
          { host: '/Users/test/read only', container: '/data', accessMode: 'ro' },
          { host: '/Users/test/write', container: '/output', accessMode: 'rw' },
        ],
        networkAccess: {
          mode: 'proxy',
          destinations: 'selected',
          hosts: ['api.example.com'],
          ports: [443],
          allowHostAccess: true,
        },
      };
      const before = JSON.stringify(input);
      expect(await new ToolHiveRestClient(sock).createWorkload(toToolHiveCreateWorkloadRequest(input))).toEqual({
        name: 'custom',
        port: 8080,
      });
      expect(recorded[0].method).toBe('POST');
      expect(recorded[0].url).toBe('/api/v1beta/workloads');
      expect(JSON.parse(recorded[0].body)).toEqual({
        name: 'custom',
        image,
        group: 'dev',
        env_vars: { REGION: ' eu ' },
        transport: 'sse',
        target_port: 3000,
        proxy_port: 8080,
        cmd_arguments: ['--flag', 'two words'],
        secrets: [{ name: 'stored-token', target: 'TOKEN' }],
        volumes: ['/Users/test/read only:/data:ro', '/Users/test/write:/output'],
        network_isolation: true,
        permission_profile: {
          network: { outbound: { allow_host: ['api.example.com'], allow_port: [443], insecure_allow_all: false } },
        },
        allow_docker_gateway: true,
      });
      expect(recorded[0].body).not.toContain('never-on-the-workload-wire');
      expect(recorded[0].body).not.toContain('newSecrets');
      expect(JSON.stringify(input)).toBe(before);
    },
  );

  // Verified live against thv v0.80.0: GET /workloads returns only running
  // workloads, so stopped ones never reach the list and the Start action in
  // Workloads.svelte is unreachable. all=true returns every status.
  test('listWorkloads asks for every workload, not just the running ones', async () => {
    reply(200, JSON.stringify({ workloads: [{ name: 'slack', package: 'p', status: 'stopped' }] }));
    const result = await new ToolHiveRestClient(sock).listWorkloads();
    expect(recorded[0].method).toBe('GET');
    expect(recorded[0].url).toBe('/api/v1beta/workloads?all=true');
    expect(result).toEqual([{ name: 'slack', package: 'p', status: 'stopped' }]);
  });

  // RI: remote (url) create posts the B3-01 documented createRequest fields for a remote
  // workload — url + transport, NO image (the "image" on the exa echo is a GET-echo quirk).
  test('createWorkload posts the exact url-based body for a remote create', async () => {
    reply(201, '{"name":"exa","port":12544}');
    const result = await new ToolHiveRestClient(sock).createWorkload(
      toToolHiveCreateWorkloadRequest({
        name: 'exa',
        url: 'https://mcp.exa.ai/mcp',
        transport: 'streamable-http',
      }),
    );
    expect(result).toEqual({ name: 'exa', port: 12544 });
    expect(recorded[0].method).toBe('POST');
    expect(recorded[0].url).toBe('/api/v1beta/workloads');
    expect(JSON.parse(recorded[0].body)).toEqual({
      name: 'exa',
      url: 'https://mcp.exa.ai/mcp',
      transport: 'streamable-http',
    });
    expect(recorded[0].body).not.toContain('image');
  });

  test('stopWorkload posts to the stop endpoint', async () => {
    reply(202, '');
    await expect(new ToolHiveRestClient(sock).stopWorkload('slack')).resolves.toBeUndefined();
    expect(recorded[0].method).toBe('POST');
    expect(recorded[0].url).toBe('/api/v1beta/workloads/slack/stop');
  });

  test('restartWorkload posts to the restart endpoint', async () => {
    reply(202, '');
    await expect(new ToolHiveRestClient(sock).restartWorkload('slack')).resolves.toBeUndefined();
    expect(recorded[0].method).toBe('POST');
    expect(recorded[0].url).toBe('/api/v1beta/workloads/slack/restart');
  });

  test('deleteWorkload issues DELETE', async () => {
    reply(202, '');
    await expect(new ToolHiveRestClient(sock).deleteWorkload('slack')).resolves.toBeUndefined();
    expect(recorded).toHaveLength(1);
    expect(recorded[0].method).toBe('DELETE');
    expect(recorded[0].url).toBe('/api/v1beta/workloads/slack');
  });

  test('createWorkload posts body', async () => {
    reply(201, '{"name":"x","port":12345}', { 'content-type': 'application/json' });
    const result = await new ToolHiveRestClient(sock).createWorkload({ name: 'x', image: 'mcp/fetch:latest' });
    expect(recorded[0].method).toBe('POST');
    expect(recorded[0].url).toBe('/api/v1beta/workloads');
    expect(recorded[0].body).toBe('{"name":"x","image":"mcp/fetch:latest"}');
    expect(result).toEqual({ name: 'x', port: 12345 });
  });

  test('getHealth returns nonce header', async () => {
    reply(204, '', { 'X-Toolhive-Nonce': 'abc' });
    const result = await new ToolHiveRestClient(sock).getHealth();
    expect(recorded[0].method).toBe('GET');
    expect(recorded[0].url).toBe('/health');
    expect(result).toEqual({ nonce: 'abc' });
  });

  test('non-2xx rejects with ToolHiveApiError', async () => {
    reply(404, 'workload not found');
    const err = await new ToolHiveRestClient(sock).stopWorkload('nope').catch(e => e);
    expect(err).toBeInstanceOf(ToolHiveApiError);
    expect(err.status).toBe(404);
    expect(err.body).toBe('workload not found');
  });

  test('connection failure rejects (Review Focus 2)', async () => {
    const err = await new ToolHiveRestClient(join(dir, 'missing.sock')).listWorkloads().catch(e => e);
    expect(err).toBeInstanceOf(ToolHiveConnectionError);
    expect(err.errno).toBe('ENOENT');
  });

  test('hung server rejects with a typed ETIMEDOUT at the deadline', async () => {
    respond = (): void => {
      /* never respond */
    };
    const start = Date.now();
    const err = await new ToolHiveRestClient(sock, 300).listWorkloads().catch(e => e);
    expect(err).toBeInstanceOf(ToolHiveConnectionError);
    expect(err.errno).toBe('ETIMEDOUT');
    expect(Date.now() - start).toBeLessThan(2_000);
  });

  test('deadline is total, not socket-idle: a trickling server still times out', async () => {
    let iv: ReturnType<typeof setInterval> | undefined;
    respond = (_req, res): void => {
      res.writeHead(200);
      iv = setInterval(() => res.write(' '), 50);
      res.on('close', () => clearInterval(iv));
    };
    const start = Date.now();
    const err = await new ToolHiveRestClient(sock, 400).listWorkloads().catch(e => e);
    clearInterval(iv);
    expect(err).toBeInstanceOf(ToolHiveConnectionError);
    expect(err.errno).toBe('ETIMEDOUT');
    expect(Date.now() - start).toBeLessThan(2_000);
  });

  test('REST deadline leaves headroom under the RPC timeout so typed errors win', () => {
    // The backend's typed rejection must reach the webview before RpcBrowser's own untyped Error('Timeout').
    expect(REQUEST_TIMEOUT_MS).toBeLessThanOrEqual(RPC_TIMEOUT_MS - 2_000);
    expect(CREATE_TIMEOUT_MS).toBeGreaterThanOrEqual(6 * 60_000);
  });

  test('hostile workload name is URL-encoded', async () => {
    reply(200, 'hi');
    await new ToolHiveRestClient(sock).getLogs('a/b?c');
    expect(recorded).toHaveLength(1);
    expect(recorded[0].url).toBe('/api/v1beta/workloads/a%2Fb%3Fc/logs');
  });

  test('getLogs and getProxyLogs GET their endpoints', async () => {
    reply(200, 'line1\nline2');
    const c = new ToolHiveRestClient(sock);
    expect(await c.getLogs('slack')).toEqual({ name: 'slack', logs: 'line1\nline2' });
    expect(await c.getProxyLogs('slack')).toEqual({ name: 'slack', logs: 'line1\nline2' });
    expect(recorded.map(r => `${r.method} ${r.url}`)).toEqual([
      'GET /api/v1beta/workloads/slack/logs',
      'GET /api/v1beta/workloads/slack/proxy-logs',
    ]);
  });

  test('getWorkloadStatus and getVersion GET their endpoints', async () => {
    const c = new ToolHiveRestClient(sock);
    reply(200, '{"status":"running"}');
    expect(await c.getWorkloadStatus('slack')).toEqual({ status: 'running' });
    reply(200, '{"version":"v0.80.0"}');
    expect(await c.getVersion()).toEqual({ version: 'v0.80.0' });
    expect(recorded.map(r => `${r.method} ${r.url}`)).toEqual([
      'GET /api/v1beta/workloads/slack/status',
      'GET /api/v1beta/version',
    ]);
  });

  test('listRegistry maps the registries response with the full E0 projection (H1-A blocker fix)', async () => {
    reply(
      200,
      JSON.stringify({
        servers: [
          {
            name: 'io.github.stacklok/time',
            title: 'Time',
            description: 'Time server',
            image: 'ghcr.io/stacklok/dockyard/uvx/mcp-server-time:2026.11.18',
            repository_url: 'https://github.com/x/time',
            tier: 'Official',
            status: 'Active',
            tags: ['time'],
            metadata: { stars: 12, last_updated: '2026-11-23T18:12:42Z' },
            overview: '## Time MCP Server',
            transport: 'stdio',
          },
        ],
        remote_servers: [
          {
            name: 'io.example/remote',
            title: 'Remote server',
            description: 'Hosted elsewhere',
            repository_url: 'https://github.com/example/remote',
            url: 'https://mcp.example.com',
            tier: 'Community',
            status: 'Deprecated',
            transport: 'streamable-http',
            headers: [{ name: 'Authorization', default: 'must-not-be-exposed' }],
          },
        ],
      }),
    );
    const result = await new ToolHiveRestClient(sock).listRegistry();
    expect(recorded[0].method).toBe('GET');
    expect(recorded[0].url).toBe('/api/v1beta/registry/default/servers');
    expect(result).toEqual([
      {
        name: 'io.github.stacklok/time',
        title: 'Time',
        description: 'Time server',
        image: 'ghcr.io/stacklok/dockyard/uvx/mcp-server-time:2026.11.18',
        repository: 'https://github.com/x/time',
        tier: 'Official',
        status: 'Active',
        tags: ['time'],
        metadata: { stars: 12, last_updated: '2026-11-23T18:12:42Z' },
        overview: '## Time MCP Server',
        transport: 'stdio',
      },
      {
        name: 'io.example/remote',
        title: 'Remote server',
        description: 'Hosted elsewhere',
        repository: 'https://github.com/example/remote',
        tier: 'Community',
        status: 'Deprecated',
        transport: 'streamable-http',
        url: 'https://mcp.example.com',
      },
    ]);
    // Sensitive header defaults from the raw payload never cross the projection.
    expect(JSON.stringify(result)).not.toContain('must-not-be-exposed');
  });

  // -------------------------------------------------------------------------
  // B3-03 workload edit surface — fixtures and semantics from the B3-01 spike:
  // docs/research/2026-12-27-thv-edit-groups-remote-auth-spike.md §1
  // -------------------------------------------------------------------------

  test('updateWorkload posts the full-replace body to the edit endpoint and resolves the acceptance', async () => {
    reply(200, '{"name":"exa","port":12544}');
    const request: UpdateWorkloadRequest = {
      image: 'https://mcp.exa.ai/mcp',
      url: 'https://mcp.exa.ai/mcp',
      transport: 'streamable-http',
      proxy_port: 0, // 0 preserves the existing port upstream
      env_vars: { FASTMCP_PORT: '44838' },
      secrets: [],
      network_isolation: false, // MUST be explicit: omitted means ON upstream (spike §1.2)
      group: 'default',
    };
    expect(await new ToolHiveRestClient(sock).updateWorkload('exa', request)).toEqual({ name: 'exa', port: 12544 });
    // Full-replace: the wire body IS the request — byte-exact passthrough, no dropping, no merging.
    expect(recorded).toEqual([
      { method: 'POST', url: '/api/v1beta/workloads/exa/edit', body: JSON.stringify(request) },
    ]);
  });

  test('updateWorkload maps 400 (unknown group / invalid config) and 404 to ToolHiveApiError', async () => {
    reply(400, `group 'nope' does not exist`);
    await expect(new ToolHiveRestClient(sock).updateWorkload('exa', {})).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 400,
      body: `group 'nope' does not exist`,
    });
    reply(404, 'workload not found');
    await expect(new ToolHiveRestClient(sock).updateWorkload('ghost', {})).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 404,
    });
  });

  test('updateWorkload URL-encodes the workload name', async () => {
    reply(200, '{"name":"a/b?c","port":1}');
    await new ToolHiveRestClient(sock).updateWorkload('a/b?c', {});
    expect(recorded[0].url).toBe('/api/v1beta/workloads/a%2Fb%3Fc/edit');
  });

  test('getWorkloadConfig returns the run-config echo verbatim (edit round-trip source)', async () => {
    // Spike §1.4: the live GET /workloads/exa echo — a createRequest, NOT the list Workload schema.
    const exaEcho = {
      image: 'https://mcp.exa.ai/mcp',
      url: 'https://mcp.exa.ai/mcp',
      transport: 'streamable-http',
      proxy_port: 12544,
      env_vars: { FASTMCP_PORT: '44838', MCP_PORT: '44838', MCP_TRANSPORT: 'streamable-http' },
      secrets: [],
      network_isolation: true,
      permission_profile: { name: 'network', network: { outbound: { insecure_allow_all: true }, inbound: {} } },
      group: 'default',
      oauth_config: { callback_port: 8666 },
      oidc: { issuer: '', audience: '', jwks_url: '', introspection_url: '', client_id: '', client_secret: '' },
      name: 'exa',
    };
    reply(200, JSON.stringify(exaEcho));
    expect(await new ToolHiveRestClient(sock).getWorkloadConfig('exa')).toEqual(exaEcho);
    expect(recorded).toEqual([{ method: 'GET', url: '/api/v1beta/workloads/exa', body: '' }]);
  });

  test('getWorkloadConfig surfaces a typed 404 for unknown workloads', async () => {
    reply(404, 'workload not found');
    await expect(new ToolHiveRestClient(sock).getWorkloadConfig('ghost')).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 404,
    });
  });

  test('getWorkloadConfig returns secret references only, never raw values', async () => {
    // Spike §1.4: GET /workloads/github carries {name, target} store references — values never appear.
    reply(
      200,
      JSON.stringify({
        name: 'github',
        image: 'ghcr.io/stacklok/mcp-github:latest',
        secrets: [{ name: 'github', target: 'GITHUB_PERSONAL_ACCESS_TOKEN' }],
      }),
    );
    const config = await new ToolHiveRestClient(sock).getWorkloadConfig('github');
    expect(config.secrets).toEqual([{ name: 'github', target: 'GITHUB_PERSONAL_ACCESS_TOKEN' }]);
    expect(recorded[0].url).toBe('/api/v1beta/workloads/github');
  });

  test('exportWorkload returns the redacted opaque RunConfig', async () => {
    const exported = { name: 'exa', image: 'https://mcp.exa.ai/mcp', cmd_arguments: [], oidc: { client_secret: '' } };
    reply(200, JSON.stringify(exported));
    expect(await new ToolHiveRestClient(sock).exportWorkload('exa')).toEqual(exported);
    expect(recorded).toEqual([{ method: 'GET', url: '/api/v1beta/workloads/exa/export', body: '' }]);
  });

  test('exportWorkload surfaces a typed 404', async () => {
    reply(404, 'workload not found');
    await expect(new ToolHiveRestClient(sock).exportWorkload('ghost')).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 404,
    });
  });

  test('edit and registry-login REST deadlines mirror the upstream long-running route classes', () => {
    // Edit shares create's long-running semantics (validation may pull the image, spike §1.1);
    // registry login blocks on a human browser dance. Neither may use the 8s hot-path deadline.
    expect(EDIT_TIMEOUT_MS).toBeGreaterThanOrEqual(6 * 60_000);
    expect(REGISTRY_LOGIN_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000);
    // The registry update runs under the registry router's 60s middleware timeout upstream
    // (server.go middlewareTimeout) — the client deadline mirrors that bound, never the 8s
    // hot path; api-impl never waits for it on the RPC path (kick-off + poll).
    expect(REGISTRY_UPDATE_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000);
  });

  // -------------------------------------------------------------------------
  // B3-04 groups surface — spike §2.1 (live-probed shapes)
  // -------------------------------------------------------------------------

  test('listGroups unwraps the {groups} envelope (live-probed shape)', async () => {
    reply(200, '{"groups":[{"name":"default","registered_clients":["claude-code","codex","vscode","opencode"]}]}');
    expect(await new ToolHiveRestClient(sock).listGroups()).toEqual([
      { name: 'default', registered_clients: ['claude-code', 'codex', 'vscode', 'opencode'] },
    ]);
    expect(recorded).toEqual([{ method: 'GET', url: '/api/v1beta/groups', body: '' }]);
  });

  test('listGroups keeps optional fields as sent and normalizes a missing registered_clients', async () => {
    // plugins/skills are omitempty upstream; registered_clients is normalized defensively in case
    // a future build omits it too (v0.80.0 always sent it).
    reply(200, '{"groups":[{"name":"dev","plugins":["p"],"skills":[]},{"name":"bare"}]}');
    expect(await new ToolHiveRestClient(sock).listGroups()).toEqual([
      { name: 'dev', plugins: ['p'], skills: [], registered_clients: [] },
      { name: 'bare', registered_clients: [] },
    ]);
  });

  test('listGroups accepts an empty envelope', async () => {
    reply(200, '{"groups":[]}');
    expect(await new ToolHiveRestClient(sock).listGroups()).toEqual([]);
  });

  test('createGroup posts the name and resolves the 201 body', async () => {
    reply(201, '{"name":"dev"}');
    expect(await new ToolHiveRestClient(sock).createGroup('dev')).toEqual({ name: 'dev' });
    expect(recorded).toEqual([{ method: 'POST', url: '/api/v1beta/groups', body: '{"name":"dev"}' }]);
  });

  test('createGroup propagates a typed 409 conflict', async () => {
    reply(409, 'group dev already exists');
    await expect(new ToolHiveRestClient(sock).createGroup('dev')).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 409,
      body: 'group dev already exists',
    });
  });

  test('deleteGroup issues DELETE with the explicit with-workloads flag', async () => {
    reply(204, '');
    await expect(new ToolHiveRestClient(sock).deleteGroup('dev', true)).resolves.toBeUndefined();
    reply(204, '');
    await expect(new ToolHiveRestClient(sock).deleteGroup('team', false)).resolves.toBeUndefined();
    expect(recorded.map(r => `${r.method} ${r.url}`)).toEqual([
      'DELETE /api/v1beta/groups/dev?with-workloads=true',
      'DELETE /api/v1beta/groups/team?with-workloads=false',
    ]);
  });

  test('deleteGroup surfaces the typed 400 for the protected default group', async () => {
    // Spike §2.1: deleting `default` is rejected upstream with 400 — the UI must gate it off.
    reply(400, 'cannot delete group default');
    await expect(new ToolHiveRestClient(sock).deleteGroup('default', false)).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 400,
      body: 'cannot delete group default',
    });
  });

  // -------------------------------------------------------------------------
  // B3-05 registry auth surface — spike §3.1 (live-probed shapes, structured errors)
  // -------------------------------------------------------------------------

  test('getRegistryAuthStatus maps registries[0] (live-probed none with empty auth_type)', async () => {
    reply(200, '{"registries":[{"name":"default","auth_status":"none","auth_type":""}]}');
    expect(await new ToolHiveRestClient(sock).getRegistryAuthStatus()).toEqual({
      auth_status: 'none',
      auth_type: '',
      registry_name: 'default',
    });
    expect(recorded).toEqual([{ method: 'GET', url: '/api/v1beta/registry', body: '' }]);
  });

  test('getRegistryAuthStatus maps the configured and authenticated transitions', async () => {
    reply(200, '{"registries":[{"name":"default","auth_status":"configured","auth_type":"oauth"}]}');
    expect(await new ToolHiveRestClient(sock).getRegistryAuthStatus()).toEqual({
      auth_status: 'configured',
      auth_type: 'oauth',
      registry_name: 'default',
    });
    reply(200, '{"registries":[{"name":"default","auth_status":"authenticated","auth_type":"oauth"}]}');
    expect(await new ToolHiveRestClient(sock).getRegistryAuthStatus()).toEqual({
      auth_status: 'authenticated',
      auth_type: 'oauth',
      registry_name: 'default',
    });
  });

  test('getRegistryAuthStatus reads a missing envelope entry as no auth', async () => {
    reply(200, '{"registries":[]}');
    expect(await new ToolHiveRestClient(sock).getRegistryAuthStatus()).toEqual({ auth_status: 'none', auth_type: '' });
  });

  test('registryLogin posts to the login endpoint and resolves the 200 body', async () => {
    reply(200, '{"status":"authenticated"}');
    expect(await new ToolHiveRestClient(sock).registryLogin()).toEqual({ status: 'authenticated' });
    expect(recorded).toEqual([{ method: 'POST', url: '/api/v1beta/registry/auth/login', body: '' }]);
  });

  test('registryLogin surfaces the typed 400 when OAuth is not configured', async () => {
    reply(400, 'oauth is not configured for this registry: PUT /api/v1beta/registry/default');
    await expect(new ToolHiveRestClient(sock).registryLogin()).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 400,
    });
  });

  test('registryLogout posts to the logout endpoint and resolves the 200 body', async () => {
    reply(200, '{"status":"logged_out"}');
    expect(await new ToolHiveRestClient(sock).registryLogout()).toEqual({ status: 'logged_out' });
    expect(recorded).toEqual([{ method: 'POST', url: '/api/v1beta/registry/auth/logout', body: '' }]);
  });

  // -------------------------------------------------------------------------
  // RG registry configure surface — PUT /registry/default (spike §3.1; upstream
  // UpdateRegistryRequest/registryInfo shapes verified against v0.80.0 source)
  // -------------------------------------------------------------------------

  test('getRegistryAuthStatus maps the registry source fields and auth_config from the envelope', async () => {
    // Full registryInfo shape: name/version/last_updated/server_count are always present
    // upstream (no omitempty), source is '' for the built-in default, auth_config only when
    // auth is configured (omitempty — nil when auth_status is 'none').
    reply(
      200,
      '{"registries":[{"name":"default","version":"v0.1","last_updated":"2026-12-27T10:00:00Z","server_count":109,' +
        '"type":"url","source":"https://registry.example.test/catalog.json","auth_status":"configured","auth_type":"oauth",' +
        '"auth_config":{"issuer":"https://accounts.example.test","client_id":"registry-app","scopes":["openid"],"audience":"registry"}}]}',
    );
    expect(await new ToolHiveRestClient(sock).getRegistryAuthStatus()).toEqual({
      auth_status: 'configured',
      auth_type: 'oauth',
      registry_name: 'default',
      registry_type: 'url',
      registry_source: 'https://registry.example.test/catalog.json',
      auth_config: {
        issuer: 'https://accounts.example.test',
        client_id: 'registry-app',
        scopes: ['openid'],
        audience: 'registry',
      },
    });
  });

  test('updateRegistryConfig issues PUT /registry/default with the full wire body and resolves {type}', async () => {
    reply(200, '{"type":"url"}');
    const request: UpdateRegistryAuthConfig = {
      url: 'https://registry.example.test/catalog.json',
      allow_private_ip: false,
      auth: {
        client_id: 'registry-app',
        issuer: 'https://accounts.example.test',
        scopes: ['openid'],
        audience: 'registry',
      },
    };
    expect(await new ToolHiveRestClient(sock).updateRegistryConfig(request)).toEqual({ type: 'url' });
    expect(recorded).toHaveLength(1);
    expect(recorded[0].method).toBe('PUT');
    expect(recorded[0].url).toBe('/api/v1beta/registry/default');
    expect(JSON.parse(recorded[0].body)).toEqual(request);
  });

  test('updateRegistryConfig sends the auth-only subset verbatim (sparse pointer semantics)', async () => {
    // Only the set fields cross the wire: an absent source field is ABSENT in the body (upstream
    // reads pointer presence — no source fields means reset-to-default, no auth means clear).
    reply(200, '{"type":"default"}');
    const request: UpdateRegistryAuthConfig = {
      auth: { client_id: 'registry-app', issuer: 'https://accounts.example.test' },
    };
    expect(await new ToolHiveRestClient(sock).updateRegistryConfig(request)).toEqual({ type: 'default' });
    expect(JSON.parse(recorded[0].body)).toEqual(request);
  });

  test('updateRegistryConfig sends an empty body for the reset-to-default request', async () => {
    reply(200, '{"type":"default"}');
    expect(await new ToolHiveRestClient(sock).updateRegistryConfig({})).toEqual({ type: 'default' });
    expect(JSON.parse(recorded[0].body)).toEqual({});
  });

  test('updateRegistryConfig surfaces the typed plain-text failures of the update handler', async () => {
    // The upstream update handler answers http.Error (plain text): 400 invalid body / missing
    // auth.issuer or auth.client_id, 502 invalid registry JSON, 504 unreachable registry.
    reply(400, 'auth.issuer and auth.client_id are required');
    await expect(new ToolHiveRestClient(sock).updateRegistryConfig({ auth: {} })).rejects.toMatchObject({
      name: 'ToolHiveApiError',
      status: 400,
    });
    reply(502, 'registry at https://registry.example.test/catalog.json is not a valid registry');
    await expect(
      new ToolHiveRestClient(sock).updateRegistryConfig({ url: 'https://registry.example.test/catalog.json' }),
    ).rejects.toMatchObject({ name: 'ToolHiveApiError', status: 502 });
    reply(504, 'registry at https://down.example.test/catalog.json is unreachable');
    await expect(
      new ToolHiveRestClient(sock).updateRegistryConfig({ url: 'https://down.example.test/catalog.json' }),
    ).rejects.toMatchObject({ name: 'ToolHiveApiError', status: 504 });
  });

  test('updateRegistryConfig keeps the registry-scoped structured error hydration', async () => {
    // errorFromResponse scopes structured {code,message} parsing to /registry paths: a body
    // carrying a known code hydrates to ToolHiveRegistryError, anything else stays ApiError.
    reply(503, JSON.stringify({ code: 'registry_unavailable', message: 'registry unavailable' }));
    const err = await new ToolHiveRestClient(sock).updateRegistryConfig({}).catch(e => e);
    expect(err).toBeInstanceOf(ToolHiveRegistryError);
    expect(err.code).toBe('registry_unavailable');
    reply(500, JSON.stringify({ code: 'brand_new_code', message: 'not in the v0.80.0 set' }));
    const unknown = await new ToolHiveRestClient(sock).updateRegistryConfig({}).catch(e => e);
    expect(unknown).toBeInstanceOf(ToolHiveApiError);
    expect(unknown).not.toBeInstanceOf(ToolHiveRegistryError);
  });

  test('structured registry 503 registry_auth_required hydrates to ToolHiveRegistryError with the code', async () => {
    // Spike §3.1: registry data endpoints answer STRUCTURED JSON {code, message} (unlike the
    // workload API's plain text); desktop clients are expected to branch on code.
    reply(
      503,
      JSON.stringify({
        code: 'registry_auth_required',
        message: 'registry requires authentication: POST to /api/v1beta/registry/auth/login',
      }),
    );
    const err = await new ToolHiveRestClient(sock).listRegistry().catch(e => e);
    expect(err).toBeInstanceOf(ToolHiveRegistryError);
    expect(err.code).toBe('registry_auth_required');
    expect(err.status).toBe(503);
    expect(err.message).toContain('/api/v1beta/registry/auth/login');
  });

  test.each([
    ['registry_unavailable', 503],
    ['registry_legacy_format', 502],
  ] as const)('structured %s (%i) hydrates to ToolHiveRegistryError', async (code, status) => {
    reply(status, JSON.stringify({ code, message: `registry error: ${code}` }));
    const err = await new ToolHiveRestClient(sock).refreshRegistry().catch(e => e);
    expect(err).toBeInstanceOf(ToolHiveRegistryError);
    expect(err.code).toBe(code);
    expect(err.status).toBe(status);
  });

  test('registry errors with an unknown code keep the plain ToolHiveApiError contract', async () => {
    reply(500, JSON.stringify({ code: 'brand_new_code', message: 'not in the v0.80.0 set' }));
    const err = await new ToolHiveRestClient(sock).listRegistry().catch(e => e);
    expect(err).toBeInstanceOf(ToolHiveApiError);
    expect(err).not.toBeInstanceOf(ToolHiveRegistryError);
    expect(err.status).toBe(500);
  });

  test('malformed JSON on a registry error keeps the plain ToolHiveApiError contract', async () => {
    reply(503, 'not json at all');
    await expect(new ToolHiveRestClient(sock).getRegistryAuthStatus()).rejects.toBeInstanceOf(ToolHiveApiError);
  });

  test('structured-looking errors on non-registry endpoints stay ToolHiveApiError', async () => {
    reply(503, JSON.stringify({ code: 'registry_auth_required', message: 'wrong endpoint family' }));
    await expect(new ToolHiveRestClient(sock).stopWorkload('x')).rejects.toBeInstanceOf(ToolHiveApiError);
  });
});

/**
 * Verbatim capture of `GET /api/v1beta/workloads?all=true` on thv v0.80.0
 * (2026-12-27, payload spike §2): 9 workloads with every field value and the
 * key order exactly as the server emitted them. Running: slack, atlassian,
 * google-workspace, github, exa; stopped: playwright, context7; unhealthy:
 * plotting; error: kubernetes-server. Every `started_at` is the Go zero-time
 * sentinel (spike §4), every `created_at` carries the server's local offset
 * (+05:30), and the remote rows carry `package: 'remote'` plus raw `toolhive*`
 * bookkeeping labels (spike §2/§6). No secret values appear in this payload.
 */
const LIVE_LIST_PAYLOAD: { workloads: Workload[] } = {
  workloads: [
    {
      name: 'plotting',
      package: 'ghcr.io/stackloklabs/plotting-mcp:v0.0.2',
      url: 'http://127.0.0.1:47730/mcp',
      port: 47730,
      transport_type: 'stdio',
      proxy_mode: 'streamable-http',
      status: 'unhealthy',
      status_context: 'workload status mismatch: file indicates running, but runtime shows stopped',
      created_at: '2026-12-23T00:59:12.361299+05:30',
      labels: {
        'org.opencontainers.image.created': '2025-08-04T15:12:46.469Z',
        'org.opencontainers.image.description': 'MCP for creating plots from CSV data and returning them as images',
        'org.opencontainers.image.licenses': 'Apache-2.0',
        'org.opencontainers.image.revision': 'f7f68905d53ff28956508a18d129ac7e5a37899a',
        'org.opencontainers.image.source': 'https://github.com/StacklokLabs/plotting-mcp',
        'org.opencontainers.image.title': 'plotting-mcp',
        'org.opencontainers.image.url': 'https://github.com/StacklokLabs/plotting-mcp',
        'org.opencontainers.image.version': 'v0.0.2',
      },
      group: 'default',
      started_at: '0001-01-01T00:00:00Z',
    },
    {
      name: 'slack',
      package: 'quay.io/redhat-ai-tools/slack-mcp:latest',
      url: 'http://127.0.0.1:61863/mcp',
      port: 61863,
      transport_type: 'stdio',
      proxy_mode: 'streamable-http',
      status: 'running',
      created_at: '2026-12-01T14:37:41.399785+05:30',
      labels: {
        architecture: 'x86_64',
        'build-date': '2026-11-13T18:28:57',
        'com.redhat.component': 'python-311-container',
        'com.redhat.license_terms': 'https://www.redhat.com/en/about/red-hat-end-user-license-agreements#UBI',
        cpe: 'cpe:/a:redhat:enterprise_linux:9::appstream',
        description: `Python 3.11 available as container is a base platform for building and running various Python 3.11 applications and frameworks. Python 3.11 is an easy to learn, powerful programming language. It has efficient high-level data structures and a simple but effective approach to object-oriented programming. Python's elegant syntax and dynamic typing, together with its interpreted nature, make it an ideal language for rapid application development and integration in many areas on most platforms.`,
        'distribution-scope': 'public',
        'io.buildah.version': '1.39.0-dev',
        'io.buildpacks.stack.id': 'com.redhat.stacks.ubi9-python-311',
        'io.k8s.description': `Python 3.11 available as container is a base platform for building and running various Python 3.11 applications and frameworks. Python 3.11 is an easy to learn, powerful programming language. It has efficient high-level data structures and a simple but effective approach to object-oriented programming. Python's elegant syntax and dynamic typing, together with its interpreted nature, make it an ideal language for rapid application development and integration in many areas on most platforms.`,
        'io.k8s.display-name': 'Python 3.11',
        'io.openshift.expose-services': '8080:http',
        'io.openshift.s2i.scripts-url': 'image:///usr/libexec/s2i',
        'io.openshift.tags': 'builder,python,python311,python-311,rh-python311',
        'io.s2i.scripts-url': 'image:///usr/libexec/s2i',
        maintainer: 'SoftwareCollections.org <sclorg@redhat.com>',
        name: 'ubi9/python-311',
        'org.opencontainers.image.created': '2026-05-13T08:46:44Z',
        'org.opencontainers.image.revision': '0ebcd3987eb51d7dc6a87c90c31d10ada5fe8e4f',
        release: '1778661941',
        summary: 'Platform for building and running Python 3.11 applications',
        url: 'https://catalog.redhat.com/en/search?searchType=containers',
        usage:
          's2i build https://github.com/sclorg/s2i-python-container.git --context-dir=3.11/test/setup-test-app/ ubi9/python-311 python-sample-app',
        'vcs-ref': '7d0d26357ba973b131914922f7cf1defb5e39a9f',
        'vcs-type': 'git',
        vendor: 'Red Hat, Inc.',
        version: '1',
      },
      group: 'default',
      started_at: '0001-01-01T00:00:00Z',
    },
    {
      name: 'atlassian',
      package: 'ghcr.io/sooperset/mcp-atlassian:0.24.8',
      url: 'http://127.0.0.1:18907/mcp',
      port: 18907,
      transport_type: 'stdio',
      proxy_mode: 'streamable-http',
      status: 'running',
      created_at: '2026-12-01T13:47:12.645811+05:30',
      labels: {
        'org.opencontainers.image.created': '2026-11-23T01:41:30.445Z',
        'org.opencontainers.image.description': 'MCP server for Atlassian tools (Confluence, Jira)',
        'org.opencontainers.image.licenses': 'MIT',
        'org.opencontainers.image.revision': '29518e3a438c1f92ad71bd78e7f02bdd0d3ee06c',
        'org.opencontainers.image.source': 'https://github.com/sooperset/mcp-atlassian',
        'org.opencontainers.image.title': 'mcp-atlassian',
        'org.opencontainers.image.url': 'https://github.com/sooperset/mcp-atlassian',
        'org.opencontainers.image.version': '0.24.8',
      },
      group: 'default',
      started_at: '0001-01-01T00:00:00Z',
    },
    {
      name: 'google-workspace',
      package: 'localhost/toolhive-google-workspace:4c7c87df0f1b',
      url: 'http://127.0.0.1:25494/mcp',
      port: 25494,
      transport_type: 'stdio',
      proxy_mode: 'streamable-http',
      status: 'running',
      created_at: '2026-12-01T16:48:20.037966+05:30',
      labels: {
        'io.buildah.version': '1.44.0',
        'org.opencontainers.image.revision': '4c7c87df0f1b733b6b10e09b3c7286cef59d88f9',
        'org.opencontainers.image.source': 'https://github.com/conorbronsdon/gws-mcp-server',
      },
      group: 'default',
      started_at: '0001-01-01T00:00:00Z',
    },
    {
      name: 'github',
      package: 'ghcr.io/github/github-mcp-server:v2.2.0',
      url: 'http://127.0.0.1:13700/mcp',
      port: 13700,
      transport_type: 'stdio',
      proxy_mode: 'streamable-http',
      status: 'running',
      created_at: '2026-12-27T22:20:12.52202+05:30',
      labels: {
        'io.modelcontextprotocol.server.name': 'io.github.github/github-mcp-server',
        'org.opencontainers.image.created': '2026-11-16T23:14:17.343Z',
        'org.opencontainers.image.description': `GitHub's official MCP Server`,
        'org.opencontainers.image.licenses': 'MIT',
        'org.opencontainers.image.revision': '67d4dc489700ec955ad255d098396dd86c729523',
        'org.opencontainers.image.source': 'https://github.com/github/github-mcp-server',
        'org.opencontainers.image.title': 'github-mcp-server',
        'org.opencontainers.image.url': 'https://github.com/github/github-mcp-server',
        'org.opencontainers.image.version': '2.2.0',
      },
      group: 'default',
      started_at: '0001-01-01T00:00:00Z',
    },
    {
      name: 'playwright',
      package: 'mcr.microsoft.com/playwright/mcp:latest',
      url: 'http://127.0.0.1:60045/mcp',
      port: 60045,
      transport_type: 'stdio',
      proxy_mode: 'streamable-http',
      status: 'stopped',
      created_at: '2026-12-01T14:48:56.230607+05:30',
      labels: {
        'org.opencontainers.image.version': '24.04',
      },
      group: 'default',
      started_at: '0001-01-01T00:00:00Z',
    },
    {
      name: 'kubernetes-server',
      package: 'ghcr.io/containers/kubernetes-mcp-server:latest',
      url: 'http://127.0.0.1:64397/mcp',
      port: 64397,
      transport_type: 'streamable-http',
      proxy_mode: 'streamable-http',
      status: 'error',
      status_context:
        'failed to set up workload: failed to create container: failed to create external networks: failed to list networks: Cannot connect to the Docker daemon at unix:///Users/akundu/.local/share/containers/podman/machine/podman.sock. Is the docker daemon running?',
      created_at: '2026-12-01T16:47:49.260058+05:30',
      labels: {
        architecture: 'aarch64',
        'build-date': '2026-11-20T18:12:15Z',
        'com.redhat.component': 'ubi9-minimal-container',
        'com.redhat.license_terms': 'https://www.redhat.com/en/about/red-hat-end-user-license-agreements#UBI',
        cpe: 'cpe:/a:redhat:enterprise_linux:9::appstream',
        description:
          'The Universal Base Image Minimal is a stripped down image that uses microdnf as a package manager. This base image is freely redistributable, but Red Hat only supports Red Hat technologies through subscriptions for Red Hat products. This image is maintained by Red Hat and updated regularly.',
        'distribution-scope': 'public',
        'io.buildah.version': '1.33.7',
        'io.k8s.description':
          'The Universal Base Image Minimal is a stripped down image that uses microdnf as a package manager. This base image is freely redistributable, but Red Hat only supports Red Hat technologies through subscriptions for Red Hat products. This image is maintained by Red Hat and updated regularly.',
        'io.k8s.display-name': 'Red Hat Universal Base Image 9 Minimal',
        'io.modelcontextprotocol.server.name': 'io.github.containers/kubernetes-mcp-server',
        'io.openshift.expose-services': '',
        'io.openshift.tags': 'minimal rhel9',
        maintainer: 'Red Hat, Inc.',
        name: 'ubi9/ubi-minimal',
        'org.opencontainers.image.created': '2026-11-20T18:12:15Z',
        'org.opencontainers.image.revision': '8a43e4168bacb15fdb64420d59822ce86c32934d',
        release: '1795198179',
        summary: 'Provides the latest release of the minimal Universal Base Image 9.',
        url: 'https://catalog.redhat.com/en/search?searchType=containers',
        'vcs-ref': '8a43e4168bacb15fdb64420d59822ce86c32934d',
        'vcs-type': 'git',
        vendor: 'Red Hat, Inc.',
        version: '9.9',
      },
      group: 'default',
      started_at: '0001-01-01T00:00:00Z',
    },
    {
      name: 'context7',
      package: 'remote',
      url: 'http://127.0.0.1:46460/mcp',
      port: 46460,
      transport_type: 'streamable-http',
      proxy_mode: 'streamable-http',
      status: 'stopped',
      created_at: '2026-12-01T14:54:23.636479+05:30',
      labels: {
        toolhive: 'true',
        'toolhive-basename': 'context7',
        'toolhive-name': 'context7',
        'toolhive-port': '46460',
        'toolhive-transport': 'streamable-http',
      },
      group: 'default',
      remote: true,
      started_at: '0001-01-01T00:00:00Z',
    },
    {
      name: 'exa',
      package: 'remote',
      url: 'http://127.0.0.1:12544/mcp',
      port: 12544,
      transport_type: 'streamable-http',
      proxy_mode: 'streamable-http',
      status: 'running',
      created_at: '2026-12-16T21:53:02.539647+05:30',
      labels: {
        toolhive: 'true',
        'toolhive-basename': 'exa',
        'toolhive-name': 'exa',
        'toolhive-port': '12544',
        'toolhive-transport': 'streamable-http',
      },
      group: 'default',
      remote: true,
      started_at: '0001-01-01T00:00:00Z',
    },
  ],
};

describe('listWorkloads full workload metadata projection (B1-01, B1-02)', () => {
  test('projects the live-captured v0.80.0 list payload field-for-field (spike §2)', async () => {
    reply(200, JSON.stringify(LIVE_LIST_PAYLOAD));
    const result = await new ToolHiveRestClient(sock).listWorkloads();
    expect(result).toEqual(LIVE_LIST_PAYLOAD.workloads);
    expect(result).toHaveLength(9);
  });

  test('issues only the ?all=true list request, never per-workload /status fetches', async () => {
    reply(200, JSON.stringify(LIVE_LIST_PAYLOAD));
    await new ToolHiveRestClient(sock).listWorkloads();
    expect(recorded).toEqual([{ method: 'GET', url: '/api/v1beta/workloads?all=true', body: '' }]);
  });

  test('passes all 11 WorkloadStatus values through unchanged (spike §2/§9)', async () => {
    // running/stopped/error/unhealthy were captured live (spike §2); starting, stopping,
    // removing, unknown, unauthenticated, auth_retrying and policy_stopped are source-confirmed
    // enum values with no live instance (spike §9) — synthesized from the contract enum.
    const synthesized: Workload[] = CONTRACTS.workloadStatuses.map(status => ({
      name: `synth-${status}`,
      package: 'ghcr.io/example/server:latest',
      status,
      url: 'http://127.0.0.1:41234/mcp',
      port: 41234,
      transport_type: 'stdio',
      proxy_mode: 'streamable-http',
      created_at: '2026-12-27T08:00:00.000000+05:30',
      group: 'default',
      started_at: CONTRACTS.zeroTimestampSentinel,
    }));
    reply(200, JSON.stringify({ workloads: synthesized }));
    const result = await new ToolHiveRestClient(sock).listWorkloads();
    expect(result).toHaveLength(11);
    expect(result.map(w => w.status)).toEqual([...CONTRACTS.workloadStatuses]);
    expect(result).toEqual(synthesized);
  });

  test('projects remote rows exactly as upstream emits them (spike §2 context7/exa)', async () => {
    const remoteRows = LIVE_LIST_PAYLOAD.workloads.filter(w => w.remote === true);
    expect(remoteRows.map(w => w.name)).toEqual(['context7', 'exa']);
    reply(200, JSON.stringify({ workloads: remoteRows }));
    const result = await new ToolHiveRestClient(sock).listWorkloads();
    const exa = result.find(w => w.name === 'exa');
    const context7 = result.find(w => w.name === 'context7');
    expect(exa?.remote).toBe(true);
    expect(exa?.package).toBe('remote'); // lossy marker: the upstream URL is NOT in the list payload (spike §6)
    expect(exa?.url).toBe('http://127.0.0.1:12544/mcp'); // LOCAL proxy URL even for remote workloads
    expect(exa?.labels).toEqual({
      toolhive: 'true',
      'toolhive-basename': 'exa',
      'toolhive-name': 'exa',
      'toolhive-port': '12544',
      'toolhive-transport': 'streamable-http',
    }); // RAW toolhive* bookkeeping keys survive unfiltered (spike §6)
    expect(exa?.transport_type).toBe('streamable-http');
    expect(exa?.proxy_mode).toBe('streamable-http');
    expect(context7?.remote).toBe(true);
    expect(context7?.status).toBe('stopped');
    expect(context7?.labels?.['toolhive-basename']).toBe('context7');
  });

  test('carries status_context on attention rows verbatim (spike §2)', async () => {
    const attentionRows = LIVE_LIST_PAYLOAD.workloads.filter(w => w.status_context !== undefined);
    expect(attentionRows.map(w => w.name)).toEqual(['plotting', 'kubernetes-server']);
    reply(200, JSON.stringify({ workloads: attentionRows }));
    const result = await new ToolHiveRestClient(sock).listWorkloads();
    expect(result.find(w => w.name === 'plotting')?.status).toBe('unhealthy');
    expect(result.find(w => w.name === 'plotting')?.status_context).toBe(
      'workload status mismatch: file indicates running, but runtime shows stopped',
    );
    expect(result.find(w => w.name === 'kubernetes-server')?.status).toBe('error');
    expect(result.find(w => w.name === 'kubernetes-server')?.status_context).toBe(
      'failed to set up workload: failed to create container: failed to create external networks: failed to list networks: Cannot connect to the Docker daemon at unix:///Users/akundu/.local/share/containers/podman/machine/podman.sock. Is the docker daemon running?',
    );
  });

  test('carries the started_at zero-time sentinel and offset-bearing created_at untouched (spike §4)', async () => {
    reply(200, JSON.stringify(LIVE_LIST_PAYLOAD));
    const result = await new ToolHiveRestClient(sock).listWorkloads();
    // started_at is present-but-empty on every row: the sentinel means "unknown", never "epoch".
    for (const w of result) expect(w.started_at).toBe('0001-01-01T00:00:00Z');
    // created_at is RFC 3339 WITH a local timezone offset — never assume UTC; github's capture
    // even has a 5-digit fractional-seconds part.
    expect(result.find(w => w.name === 'plotting')?.created_at).toBe('2026-12-23T00:59:12.361299+05:30');
    expect(result.find(w => w.name === 'github')?.created_at).toBe('2026-12-27T22:20:12.52202+05:30');
    expect(result.find(w => w.name === 'exa')?.created_at).toBe('2026-12-16T21:53:02.539647+05:30');
  });

  test('passes the optional tools filter through when present (shape from spike §3, absent on all live rows)', async () => {
    // `tools` is the configured ToolsFilter, never a discovered inventory; no live v0.80.0 row
    // carried it (spike §9), so this row is synthesized from the §3 field contract.
    const filtered: Workload = {
      name: 'filtered',
      package: 'ghcr.io/example/server:v1',
      status: 'running',
      url: 'http://127.0.0.1:41234/mcp',
      port: 41234,
      transport_type: 'stdio',
      proxy_mode: 'streamable-http',
      created_at: '2026-12-27T09:15:00.000000+05:30',
      labels: { 'org.opencontainers.image.title': 'example-server' },
      group: 'engineering', // groups are real upstream data (spike D6)
      tools: ['search', 'crawl'],
      started_at: '0001-01-01T00:00:00Z',
    };
    reply(200, JSON.stringify({ workloads: [filtered] }));
    const result = await new ToolHiveRestClient(sock).listWorkloads();
    expect(result).toEqual([filtered]);
    expect(result[0]?.tools).toEqual(['search', 'crawl']);
  });

  test('treats a missing workloads key in the envelope as an empty list', async () => {
    reply(200, '{}');
    await expect(new ToolHiveRestClient(sock).listWorkloads()).resolves.toEqual([]);
  });
});

describe('toToolHiveCreateWorkloadRequest', () => {
  test('omits unused optional fields rather than supplying defaults', () => {
    expect(toToolHiveCreateWorkloadRequest({ name: 'custom', image: 'mcp/fetch' })).toEqual({
      name: 'custom',
      image: 'mcp/fetch',
    });
  });

  test('preserves explicitly supplied empty collections and zero target port', () => {
    expect(
      toToolHiveCreateWorkloadRequest({
        name: 'custom',
        image: 'mcp/fetch',
        cmd_arguments: [],
        secrets: [],
        volumes: [],
        env_vars: {},
        target_port: 0,
      }),
    ).toEqual({
      name: 'custom',
      image: 'mcp/fetch',
      cmd_arguments: [],
      secrets: [],
      volumes: [],
      env_vars: {},
      target_port: 0,
    });
  });

  test.each([
    {
      mode: 'proxy',
      destinations: 'anywhere',
      hosts: ['ignored.example'],
      ports: [80],
      allowHostAccess: false,
      wire: {
        network_isolation: true,
        permission_profile: { network: { outbound: { allow_host: [], allow_port: [], insecure_allow_all: true } } },
        allow_docker_gateway: false,
      },
    },
    {
      mode: 'proxy',
      destinations: 'selected',
      hosts: ['api.example.com'],
      ports: [443, 8443],
      allowHostAccess: true,
      wire: {
        network_isolation: true,
        permission_profile: {
          network: {
            outbound: { allow_host: ['api.example.com'], allow_port: [443, 8443], insecure_allow_all: false },
          },
        },
        allow_docker_gateway: true,
      },
    },
    {
      mode: 'proxy',
      destinations: 'selected',
      hosts: [],
      ports: [],
      allowHostAccess: false,
      wire: {
        network_isolation: true,
        permission_profile: { network: { outbound: { allow_host: [], allow_port: [], insecure_allow_all: false } } },
        allow_docker_gateway: false,
      },
    },
    {
      mode: 'none',
      destinations: 'selected',
      hosts: ['ignored.example'],
      ports: [80],
      allowHostAccess: true,
      wire: { network_isolation: false },
    },
    {
      mode: 'host',
      destinations: 'anywhere',
      hosts: [],
      ports: [],
      allowHostAccess: true,
      wire: { network_isolation: false, permission_profile: { network: { mode: 'host' } } },
    },
  ] as const)('maps $mode/$destinations networking exactly', ({ wire, ...networkAccess }) => {
    expect(
      toToolHiveCreateWorkloadRequest({
        name: 'custom',
        image: 'mcp/fetch',
        networkAccess: { ...networkAccess, hosts: [...networkAccess.hosts], ports: [...networkAccess.ports] },
      }),
    ).toEqual({ name: 'custom', image: 'mcp/fetch', ...wire });
  });

  test.each(['sse', 'streamable-http'] as const)('omits contradictory proxy mode for %s', transport => {
    expect(
      toToolHiveCreateWorkloadRequest({ name: 'custom', image: 'mcp/fetch', transport, proxy_mode: 'sse' }),
    ).toEqual({ name: 'custom', image: 'mcp/fetch', transport });
  });

  test.each(['sse', 'streamable-http'] as const)('includes %s proxy mode for stdio', proxy_mode => {
    expect(
      toToolHiveCreateWorkloadRequest({ name: 'custom', image: 'mcp/fetch', transport: 'stdio', proxy_mode }),
    ).toEqual({ name: 'custom', image: 'mcp/fetch', transport: 'stdio', proxy_mode });
  });

  test('maps a remote (url) create onto the B3-01 wire payload: url + transport, no image', () => {
    expect(
      toToolHiveCreateWorkloadRequest({
        name: 'exa',
        url: 'https://mcp.exa.ai/mcp',
        transport: 'streamable-http',
      }),
    ).toEqual({ name: 'exa', url: 'https://mcp.exa.ai/mcp', transport: 'streamable-http' });
  });

  test('remote creates carry group but never an image reference or contradictory proxy mode', () => {
    expect(
      toToolHiveCreateWorkloadRequest({
        name: 'slack',
        url: 'https://mcp.slack.com/mcp',
        transport: 'streamable-http',
        proxy_mode: 'sse',
        group: 'default',
      }),
    ).toEqual({ name: 'slack', url: 'https://mcp.slack.com/mcp', transport: 'streamable-http', group: 'default' });
  });
});
