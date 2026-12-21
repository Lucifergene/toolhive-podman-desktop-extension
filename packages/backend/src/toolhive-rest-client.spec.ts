import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { RPC_TIMEOUT_MS } from '/@shared/src/messages/MessageProxy';
import { ToolHiveApiError, ToolHiveConnectionError, type CreateWorkloadRequest } from '/@shared/src/types';

import {
  CREATE_TIMEOUT_MS,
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

  test('listRegistry maps the registries response', async () => {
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
          },
        ],
        remote_servers: [
          {
            name: 'io.example/remote',
            title: 'Remote server',
            description: 'Hosted elsewhere',
            repository_url: 'https://github.com/example/remote',
            url: 'https://mcp.example.com',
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
      },
      {
        name: 'io.example/remote',
        title: 'Remote server',
        description: 'Hosted elsewhere',
        repository: 'https://github.com/example/remote',
      },
    ]);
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
});
