import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { RPC_TIMEOUT_MS } from '/@shared/src/messages/MessageProxy';
import { ToolHiveApiError, ToolHiveConnectionError } from '/@shared/src/types';

import { CREATE_TIMEOUT_MS, REQUEST_TIMEOUT_MS, ToolHiveRestClient } from './toolhive-rest-client';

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
        remote_servers: [{ name: 'ignored' }],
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
    ]);
  });
});
