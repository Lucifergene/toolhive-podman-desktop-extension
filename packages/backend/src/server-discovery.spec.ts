import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { discoverServer } from './server-discovery';

let tmp: string;
let server: http.Server | undefined;
let socketPath: string;

async function startServer(nonce: string): Promise<void> {
  server = http.createServer((_req, res) => {
    res.setHeader('X-Toolhive-Nonce', nonce);
    res.end('ok');
  });
  await new Promise<void>(resolve => server!.listen(socketPath, resolve));
}

async function writeServerJson(dir: string, content: object | string): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'server.json'), typeof content === 'string' ? content : JSON.stringify(content));
}

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'thd-'));
  socketPath = join(tmp, 's.sock');
});

afterEach(async () => {
  await new Promise<void>(resolve => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
  await rm(tmp, { recursive: true, force: true });
});

describe('discoverServer', () => {
  test('discovers a healthy server', async () => {
    await startServer('abc');
    const dir = join(tmp, 'state');
    await writeServerJson(dir, { url: `unix://${socketPath}`, pid: process.pid, nonce: 'abc' });
    expect(await discoverServer({ stateDirs: [dir] })).toEqual({ socketPath, pid: process.pid, nonce: 'abc' });
  });

  test('discovers nothing when pid is dead (Review Focus 1)', async () => {
    await startServer('abc');
    const dir = join(tmp, 'state');
    await writeServerJson(dir, { url: `unix://${socketPath}`, pid: 999999999, nonce: 'abc' });
    expect(await discoverServer({ stateDirs: [dir] })).toBeUndefined();
  });

  test('rejects nonce mismatch', async () => {
    await startServer('other');
    const dir = join(tmp, 'state');
    await writeServerJson(dir, { url: `unix://${socketPath}`, pid: process.pid, nonce: 'abc' });
    expect(await discoverServer({ stateDirs: [dir] })).toBeUndefined();
  });

  test('skips missing files', async () => {
    expect(await discoverServer({ stateDirs: [join(tmp, 'empty')] })).toBeUndefined();
  });

  test('skips unparsable files and tries the next candidate', async () => {
    await startServer('abc');
    const bad = join(tmp, 'bad');
    const good = join(tmp, 'good');
    await writeServerJson(bad, '{not json');
    await writeServerJson(good, { url: `unix://${socketPath}`, pid: process.pid, nonce: 'abc' });
    expect(await discoverServer({ stateDirs: [bad, good] })).toEqual({ socketPath, pid: process.pid, nonce: 'abc' });
  });

  test('bounds each discovery request by the remaining absolute deadline', async () => {
    server = http.createServer((_req, res) => {
      setTimeout(() => {
        res.setHeader('X-Toolhive-Nonce', 'abc');
        res.end('ok');
      }, 500);
    });
    await new Promise<void>(resolve => server!.listen(socketPath, resolve));
    const dir = join(tmp, 'slow');
    await writeServerJson(dir, { url: `unix://${socketPath}`, pid: process.pid, nonce: 'abc' });
    const deadlineAt = Date.now() + 60;
    const startedAt = Date.now();

    expect(await discoverServer({ stateDirs: [dir], deadlineAt })).toBeUndefined();
    expect(Date.now() - startedAt).toBeLessThan(250);
  });
});
