import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { discoverServer } from './server-discovery';
import { findThvBinary } from './thv-locator';
import { ServerManager, defaultSocketPath, isVersionBelowFloor } from './server-manager';
import { ToolHiveRestClient } from './toolhive-rest-client';

vi.mock('./server-discovery', () => ({ discoverServer: vi.fn() }));
vi.mock('./thv-locator', () => ({ findThvBinary: vi.fn() }));

const FAKE_THV = `
const http = require('node:http');
if (process.env.FAKE_EXIT) { process.stderr.write(process.env.FAKE_STDERR || 'boom\\n'); process.exit(Number(process.env.FAKE_EXIT)); }
const i = process.argv.indexOf('--socket');
const sock = process.argv[i + 1];
http.createServer((req, res) => {
  res.setHeader('X-Toolhive-Nonce', 'n1');
  if (req.url.endsWith('/version')) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ version: process.env.FAKE_VERSION || 'v0.79.0' })); }
  else res.end('ok');
}).listen(sock);
`;

let tmp: string;
let script: string;
let sockPath: string;
const children: ChildProcess[] = [];
const servers: http.Server[] = [];

function realSpawn(env: Record<string, string> = {}) {
  return vi.fn((_cmd: string, args: string[], opts: object) => {
    const c = spawn(process.execPath, [script, ...args], {
      ...opts,
      env: { ...process.env, ...env },
    } as object);
    children.push(c);
    return c;
  });
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function controlledChild(): ChildProcess {
  return Object.assign(new EventEmitter(), {
    pid: undefined,
    stderr: new EventEmitter(),
    kill: vi.fn(() => true),
  }) as unknown as ChildProcess;
}

async function listenFake(path: string): Promise<http.Server> {
  const s = http.createServer((_q, r) => {
    r.setHeader('X-Toolhive-Nonce', 'n1');
    r.end('ok');
  });
  await new Promise<void>(res => s.listen(path, res));
  servers.push(s);
  return s;
}

function make(opts: { connectOnly?: boolean; spawnFn?: ReturnType<typeof realSpawn> } = {}) {
  return new ServerManager({
    storageDir: tmp,
    socketPath: sockPath,
    connectOnly: opts.connectOnly ?? false,
    spawnFn: opts.spawnFn ?? realSpawn(),
    pollIntervalMs: 50,
    healthTimeoutMs: 5000,
  });
}

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'tsm-'));
  script = join(tmp, 'fake-thv.js');
  sockPath = join(tmp, 'toolhive.sock');
  await writeFile(script, FAKE_THV);
  await chmod(script, 0o755);
  vi.mocked(discoverServer).mockReset().mockResolvedValue(undefined);
  vi.mocked(findThvBinary).mockReset().mockResolvedValue('/fake/thv');
});

afterEach(async () => {
  for (const c of children.splice(0)) {
    if (c.pid && isAlive(c.pid)) c.kill('SIGKILL');
  }
  await Promise.all(servers.splice(0).map(s => new Promise<void>(r => s.close(() => r()))));
  await rm(tmp, { recursive: true, force: true });
});

describe('ServerManager', () => {
  test('adopts a discovered server without spawning', async () => {
    const other = join(tmp, 'other.sock');
    await listenFake(other);
    vi.mocked(discoverServer).mockResolvedValue({ socketPath: other, pid: 999999, nonce: 'n1' });
    const spawnFn = realSpawn();
    const info = await make({ spawnFn }).ensureServer();
    expect(info.mode).toBe('discovered');
    expect(info.socketPath).toBe(other);
    expect(spawnFn).not.toHaveBeenCalled();
  });

  test('getInfo returns full adopted info, none before any ensure', async () => {
    const other = join(tmp, 'other.sock');
    const srv = http.createServer((_q, r) => {
      r.setHeader('X-Toolhive-Nonce', 'n1');
      r.setHeader('content-type', 'application/json');
      r.end(JSON.stringify({ version: 'v0.79.0' }));
    });
    await new Promise<void>(res => srv.listen(other, res));
    servers.push(srv);
    vi.mocked(discoverServer).mockResolvedValue({ socketPath: other, pid: 999999, nonce: 'n1' });
    const m = make();
    expect(m.getInfo()).toEqual({ mode: 'none' });
    await m.ensureServer();
    expect(m.getInfo()).toMatchObject({
      mode: 'discovered',
      socketPath: other,
      pid: 999999,
      thvVersion: 'v0.79.0',
      versionBelowFloor: expect.any(Boolean),
    });
  });

  test('getInfo carries failure details after a failed ensure', async () => {
    vi.mocked(findThvBinary).mockResolvedValue(undefined);
    const m = make();
    await m.ensureServer();
    expect(m.getInfo()).toMatchObject({
      mode: 'none',
      lastError: 'thv binary not found',
      noBinary: true,
      reason: 'no-binary',
    });
  });

  test('getInfo does not return the previous attempt stale error mid-flight', async () => {
    vi.mocked(findThvBinary).mockResolvedValueOnce(undefined);
    const m = make();
    await m.ensureServer();
    expect(m.getInfo().lastError).toBeDefined();
    let release!: (v: undefined) => void;
    vi.mocked(discoverServer).mockReturnValueOnce(new Promise(r => (release = r)));
    const p = m.ensureServer({ manual: true });
    expect(m.getInfo()).toEqual({ mode: 'none', starting: true });
    release(undefined);
    await p;
    expect(m.getInfo().mode).toBe('spawned');
    await m.shutdown();
  });

  test('spawns a server when none is discovered', async () => {
    const spawnFn = realSpawn();
    const m = make({ spawnFn });
    const info = await m.ensureServer();
    expect(info.mode).toBe('spawned');
    expect(spawnFn.mock.calls[0][0]).toBe('/fake/thv');
    expect(spawnFn.mock.calls[0][1]).toEqual(['serve', '--socket', sockPath]);
    const opts = spawnFn.mock.calls[0][2] as { env: Record<string, string>; stdio: unknown };
    expect(opts.env.TOOLHIVE_SKIP_DESKTOP_CHECK).toBe('true');
    expect(opts.stdio).toEqual(['ignore', 'ignore', 'pipe']);
    expect(m.getClient()).toBeDefined();
    await m.shutdown();
  });

  test('returns mode none in connect-only mode (Review Focus 5)', async () => {
    const spawnFn = realSpawn();
    const info = await make({ connectOnly: true, spawnFn }).ensureServer();
    expect(info).toEqual({ mode: 'none' });
    expect(spawnFn).not.toHaveBeenCalled();
  });

  test('returns mode none when no binary found', async () => {
    vi.mocked(findThvBinary).mockResolvedValue(undefined);
    const info = await make().ensureServer();
    expect(info).toMatchObject({
      mode: 'none',
      lastError: 'thv binary not found',
      noBinary: true,
      reason: 'no-binary',
    });
  });

  test('manual start spawns even when connectOnly is true', async () => {
    const spawnFn = realSpawn();
    const m = make({ connectOnly: true, spawnFn });
    const info = await m.ensureServer({ manual: true });
    expect(spawnFn).toHaveBeenCalled();
    expect(info.mode).toBe('spawned');
    await m.shutdown();
  });

  test('spawn failure sets lastError', async () => {
    const info = await make({ spawnFn: realSpawn({ FAKE_EXIT: '3', FAKE_STDERR: 'MARKER_LINE\n' }) }).ensureServer();
    expect(info.mode).toBe('none');
    expect(info.reason).toBe('spawn-failed');
    expect(info.lastError).toContain('exited 3');
    expect(info.lastError).toContain('MARKER_LINE');
  });

  test('auto-retries a transient container-runtime-unavailable failure and recovers', async () => {
    let calls = 0;
    const spawnFn = vi.fn((_cmd: string, args: string[], opts: object) => {
      calls++;
      const env = calls === 1 ? { FAKE_EXIT: '1', FAKE_STDERR: 'no container runtime available\n' } : {};
      const c = spawn(process.execPath, [script, ...args], { ...opts, env: { ...process.env, ...env } } as object);
      children.push(c);
      return c;
    });
    const m = new ServerManager({
      storageDir: tmp,
      socketPath: sockPath,
      connectOnly: false,
      spawnFn,
      pollIntervalMs: 50,
      healthTimeoutMs: 5000,
      runtimeRetryBudgetMs: 5000,
      runtimeRetryDelayMs: 20,
    });
    const info = await m.ensureServer();
    expect(info.mode).toBe('spawned');
    expect(calls).toBe(2);
    await m.shutdown();
  });

  test('gives up as runtime-unavailable once the retry budget is exhausted', async () => {
    vi.useFakeTimers();
    const getHealth = vi.spyOn(ToolHiveRestClient.prototype, 'getHealth').mockRejectedValue(new Error('not ready'));
    try {
      const spawnFn = vi.fn(() => {
        const child = controlledChild();
        queueMicrotask(() => {
          child.stderr?.emit('data', 'no container runtime available\n');
          child.emit('exit', 1, undefined);
        });
        return child;
      });
      const m = new ServerManager({
        storageDir: tmp,
        socketPath: sockPath,
        connectOnly: false,
        spawnFn,
        pollIntervalMs: 10,
        healthTimeoutMs: 5000,
        runtimeRetryBudgetMs: 120,
        runtimeRetryDelayMs: 20,
      });
      const ensuring = m.ensureServer();
      await vi.runAllTimersAsync();
      const info = await ensuring;
      expect(info.mode).toBe('none');
      expect(info.reason).toBe('runtime-unavailable');
      expect(info.lastError).toMatch(/no container runtime available/i);
      expect(spawnFn).toHaveBeenCalledTimes(3);
    } finally {
      getHealth.mockRestore();
      vi.useRealTimers();
    }
  });

  test('bounds a later startup attempt by the remaining runtime retry budget', async () => {
    vi.useFakeTimers();
    const getHealth = vi.spyOn(ToolHiveRestClient.prototype, 'getHealth').mockRejectedValue(new Error('not ready'));
    try {
      let calls = 0;
      let stalledChild: ChildProcess | undefined;
      const spawnFn = vi.fn(() => {
        calls++;
        const child = controlledChild();
        if (calls === 1) {
          queueMicrotask(() => {
            child.stderr?.emit('data', 'no container runtime available\n');
            child.emit('exit', 1, undefined);
          });
        } else {
          stalledChild = child;
        }
        return child;
      });
      const m = new ServerManager({
        storageDir: tmp,
        socketPath: sockPath,
        connectOnly: false,
        spawnFn,
        pollIntervalMs: 10,
        healthTimeoutMs: 500,
        runtimeRetryBudgetMs: 200,
        runtimeRetryDelayMs: 150,
      });

      const startedAt = Date.now();
      const ensuring = m.ensureServer();
      await vi.runAllTimersAsync();
      const info = await ensuring;

      expect(calls).toBe(2);
      expect(Date.now() - startedAt).toBe(200);
      expect(info.reason).toBe('runtime-unavailable');
      expect(stalledChild?.kill).toHaveBeenCalledWith('SIGKILL');
    } finally {
      getHealth.mockRestore();
      vi.useRealTimers();
    }
  });

  test('keeps a healthy server when its health response resumes after the startup deadline', async () => {
    vi.useFakeTimers();
    const getHealth = vi.spyOn(ToolHiveRestClient.prototype, 'getHealth').mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 100);
      return { nonce: 'n1' };
    });
    const getVersion = vi.spyOn(ToolHiveRestClient.prototype, 'getVersion').mockResolvedValue({ version: 'v0.80.0' });
    try {
      const child = controlledChild();
      const m = new ServerManager({
        storageDir: tmp,
        socketPath: sockPath,
        connectOnly: false,
        spawnFn: vi.fn(() => child),
        healthTimeoutMs: 10,
        runtimeRetryBudgetMs: 10,
      });

      const info = await m.ensureServer();

      expect(info.mode).toBe('spawned');
      expect(child.kill).not.toHaveBeenCalled();
    } finally {
      getHealth.mockRestore();
      getVersion.mockRestore();
      vi.useRealTimers();
    }
  });

  // Value: protects=healthy startup completes within its budget despite a stalled version and retains owned-child cleanup;
  // fails_when=version lookup ignores the remaining deadline or shutdown loses ownership;
  // why_new=existing deadline tests stall health, not version after health succeeds;
  // seam=none; no_claim=real thv behavior (real child and Unix HTTP fixture).
  test('bounds a stalled version lookup after health success and retains child ownership for shutdown', async () => {
    await writeFile(
      script,
      `
      const http = require('node:http');
      const sock = process.argv[process.argv.indexOf('--socket') + 1];
      http.createServer((req, res) => {
        if (req.url.endsWith('/version')) {
          process.stderr.write('version requested\\n');
          return; // Healthy server, but version never responds.
        }
        res.end('ok');
      }).listen(sock);
    `,
    );
    let stderr = '';
    const spawnChild = realSpawn();
    const spawnFn = vi.fn((cmd: string, args: string[], opts: object) => {
      const child = spawnChild(cmd, args, opts);
      child.stderr!.on('data', chunk => (stderr += chunk.toString()));
      return child;
    });
    const m = new ServerManager({
      storageDir: tmp,
      socketPath: sockPath,
      connectOnly: false,
      spawnFn,
      pollIntervalMs: 10,
      healthTimeoutMs: 5000,
      runtimeRetryBudgetMs: 700,
    });
    const startedAt = Date.now();
    const info = await m.ensureServer();
    expect(spawnFn).toHaveBeenCalledTimes(1);
    const child = children[children.length - 1];

    expect(stderr).toContain('version requested');
    expect(Date.now() - startedAt).toBeLessThan(1500);
    expect(info).toMatchObject({ mode: 'spawned', pid: child.pid, socketPath: sockPath });
    expect(info.thvVersion).toBeUndefined();
    expect(m.getClient()).toBeDefined();
    expect(isAlive(child.pid!)).toBe(true);
    await m.shutdown();
    expect(isAlive(child.pid!)).toBe(false);
  });

  test('refreshes version metadata when health succeeds after the startup deadline', async () => {
    vi.useFakeTimers();
    const getHealth = vi.spyOn(ToolHiveRestClient.prototype, 'getHealth').mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 100);
      return { nonce: 'n1' };
    });
    const getVersion = vi.spyOn(ToolHiveRestClient.prototype, 'getVersion').mockResolvedValue({ version: 'v0.80.0' });
    try {
      const child = controlledChild();
      const m = new ServerManager({
        storageDir: tmp,
        socketPath: sockPath,
        connectOnly: false,
        spawnFn: vi.fn(() => child),
        healthTimeoutMs: 100,
        runtimeRetryBudgetMs: 10,
      });

      const info = await m.ensureServer();
      expect(info.mode).toBe('spawned');

      await vi.runAllTimersAsync();

      expect(getVersion).toHaveBeenCalledTimes(1);
      expect(getVersion).toHaveBeenCalledWith();
      expect(info.thvVersion).toBe('v0.80.0');
      expect(m.getInfo()).toMatchObject({ mode: 'spawned', thvVersion: 'v0.80.0', versionBelowFloor: false });
    } finally {
      getHealth.mockRestore();
      getVersion.mockRestore();
      vi.useRealTimers();
    }
  });

  test('ignores a deferred version refresh after a different server client is adopted', async () => {
    vi.useFakeTimers();
    let resolveOldVersion!: (value: { version: string }) => void;
    const oldVersion = new Promise<{ version: string }>(resolve => (resolveOldVersion = resolve));
    const getHealth = vi.spyOn(ToolHiveRestClient.prototype, 'getHealth').mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 100);
      return { nonce: 'n1' };
    });
    const getVersion = vi
      .spyOn(ToolHiveRestClient.prototype, 'getVersion')
      .mockImplementationOnce(() => oldVersion)
      .mockResolvedValueOnce({ version: 'v0.80.0' });
    vi.mocked(discoverServer)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ socketPath: join(tmp, 'replacement.sock'), pid: 999999, nonce: 'n2' });
    try {
      const child = controlledChild();
      const m = new ServerManager({
        storageDir: tmp,
        socketPath: sockPath,
        connectOnly: false,
        spawnFn: vi.fn(() => child),
        healthTimeoutMs: 100,
        runtimeRetryBudgetMs: 10,
      });

      expect((await m.ensureServer()).mode).toBe('spawned');
      const replacement = await m.ensureServer();
      expect(replacement).toMatchObject({ mode: 'discovered', thvVersion: 'v0.80.0' });

      resolveOldVersion({ version: 'v0.90.0' });
      await vi.runAllTimersAsync();

      expect(m.getInfo()).toMatchObject({ mode: 'discovered', thvVersion: 'v0.80.0' });
    } finally {
      getHealth.mockRestore();
      getVersion.mockRestore();
      vi.useRealTimers();
    }
  });

  test('does not retry a spawn failure unrelated to the container runtime', async () => {
    const spawnFn = realSpawn({ FAKE_EXIT: '3', FAKE_STDERR: 'MARKER_LINE\n' });
    const m = new ServerManager({
      storageDir: tmp,
      socketPath: sockPath,
      connectOnly: false,
      spawnFn,
      pollIntervalMs: 50,
      healthTimeoutMs: 5000,
      runtimeRetryBudgetMs: 5000,
      runtimeRetryDelayMs: 20,
    });
    const info = await m.ensureServer();
    expect(info.mode).toBe('none');
    expect(info.reason).toBe('spawn-failed');
    expect(spawnFn).toHaveBeenCalledTimes(1);
  });

  test('spawn failure retries discovery once', async () => {
    const other = join(tmp, 'other.sock');
    await listenFake(other);
    vi.mocked(discoverServer)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ socketPath: other, pid: 999999, nonce: 'n1' });
    const info = await make({ spawnFn: realSpawn({ FAKE_EXIT: '1' }) }).ensureServer();
    expect(info.mode).toBe('discovered');
    expect(info.socketPath).toBe(other);
  });

  test('warns on version below floor', async () => {
    const m = make({ spawnFn: realSpawn({ FAKE_VERSION: 'v0.70.0' }) });
    const info = await m.ensureServer();
    expect(info.thvVersion).toBe('v0.70.0');
    expect(info.versionBelowFloor).toBe(true);
    await m.shutdown();
  });

  test('version compare is numeric per segment', () => {
    expect(isVersionBelowFloor('v0.100.0')).toBe(false);
    expect(isVersionBelowFloor('v0.78.1')).toBe(true);
    expect(isVersionBelowFloor('0.79.0')).toBe(false);
    expect(isVersionBelowFloor('v0.70.0')).toBe(true);
  });

  test('manual start retries after a previous spawn failure', async () => {
    let fail = true;
    const spawnFn = vi.fn((_c: string, args: string[], opts: object) => {
      const c = spawn(process.execPath, [script, ...args], {
        ...opts,
        env: { ...process.env, ...(fail ? { FAKE_EXIT: '2' } : {}) },
      } as object);
      children.push(c);
      return c;
    });
    const m = new ServerManager({
      storageDir: tmp,
      socketPath: sockPath,
      connectOnly: true,
      spawnFn,
      pollIntervalMs: 50,
      healthTimeoutMs: 5000,
    });
    expect((await m.ensureServer({ manual: true })).mode).toBe('none');
    fail = false;
    expect((await m.ensureServer({ manual: true })).mode).toBe('spawned');
    expect(spawnFn).toHaveBeenCalledTimes(2);
    await m.shutdown();
  });

  test('concurrent ensureServer calls share one spawn', async () => {
    const spawnFn = realSpawn();
    const m = make({ spawnFn });
    const [a, b] = await Promise.all([m.ensureServer(), m.ensureServer()]);
    expect(spawnFn).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(a.mode).toBe('spawned');
    await m.shutdown();
  });

  test('stale storage socket is unlinked before spawn', async () => {
    // Create a socket file with nothing listening.
    const s = http.createServer();
    await new Promise<void>(r => s.listen(sockPath, r));
    // closing a net server unlinks; recreate a plain stale file instead.
    await new Promise<void>(r => s.close(() => r()));
    await writeFile(sockPath, '');
    expect(existsSync(sockPath)).toBe(true);
    const m = make();
    const info = await m.ensureServer();
    expect(info.mode).toBe('spawned');
    await m.shutdown();
  });

  // thv's /health probes the container runtime (HealthcheckRouter(containerRuntime))
  // and answers 503 when it is unreachable -- e.g. a stopped podman machine.
  // Treating that as a stale socket unlinks a live server's path: the process
  // keeps running, holding a socket nobody can ever reach again.
  test('socket of a live server answering 503 is not unlinked', async () => {
    const s = http.createServer((_q, r) => {
      r.statusCode = 503;
      r.end('podman runtime is not running');
    });
    await new Promise<void>(r => s.listen(sockPath, r));
    servers.push(s);

    // Spawn path: discovery fails (the 503 hides the nonce), so without the
    // guard clearStaleSocket unlinks this very socket before spawning.
    const spawnFn = realSpawn();
    const m = make({ spawnFn });
    const info = await m.ensureServer().catch(() => undefined);

    expect(existsSync(sockPath)).toBe(true);
    // And we must not pile a doomed second server onto an occupied path.
    expect(spawnFn).not.toHaveBeenCalled();
    expect(info?.lastError ?? '').toMatch(/unhealthy|not running|runtime/i);
    await m.shutdown();
  });

  test('orphaned own server is reclaimed as owned', async () => {
    const orphan = spawn(process.execPath, [script, 'serve', '--socket', sockPath], { stdio: 'ignore' });
    children.push(orphan);
    for (let i = 0; i < 100 && !existsSync(sockPath); i++) await new Promise(r => setTimeout(r, 50));
    vi.mocked(discoverServer).mockResolvedValue({ socketPath: sockPath, pid: orphan.pid!, nonce: 'n1' });
    const spawnFn = realSpawn();
    const m = make({ spawnFn });
    const info = await m.ensureServer();
    expect(info.mode).toBe('spawned');
    expect(spawnFn).not.toHaveBeenCalled();
    await m.shutdown();
    await new Promise(r => setTimeout(r, 100));
    expect(isAlive(orphan.pid!)).toBe(false);
  });

  test('default socket path is short and uid-scoped (macOS sun_path limit)', () => {
    const p = defaultSocketPath();
    expect(Buffer.byteLength(p)).toBeLessThan(104);
    if (process.platform !== 'win32') expect(p).toBe(`/tmp/toolhive-ext-${process.getuid!()}.sock`);
  });

  test('spawn uses the default short socket path when none is injected', async () => {
    const spawnFn = vi.fn(() => {
      throw new Error('no spawn in this test');
    });
    const m = new ServerManager({ storageDir: tmp, connectOnly: false, spawnFn });
    vi.spyOn(
      m as unknown as { probeOwnSocket: () => Promise<'free' | 'live' | 'stale'> },
      'probeOwnSocket',
    ).mockResolvedValue('free');
    await m.ensureServer();
    expect((spawnFn.mock.calls[0] as unknown[])[1]).toEqual(['serve', '--socket', defaultSocketPath()]);
  });

  test('orphan reclaim compares against the same default socket path', async () => {
    // A discovered server reporting the default path is ours (owned), not a foreign 'discovered' one.
    vi.mocked(discoverServer).mockResolvedValue({ socketPath: defaultSocketPath(), pid: 999999, nonce: 'n1' });
    const m = new ServerManager({ storageDir: tmp, connectOnly: false, spawnFn: realSpawn() });
    const info = await m.ensureServer();
    expect(info.mode).toBe('spawned');
  });

  test('shutdown during an in-flight spawn waits and kills the child (no orphan)', async () => {
    const spawnFn = realSpawn();
    const m = make({ spawnFn });
    const ensuring = m.ensureServer();
    expect(m.getInfo().starting).toBe(true);
    await m.shutdown();
    const info = await ensuring;
    expect(info.mode).toBe('spawned');
    expect(isAlive(info.pid!)).toBe(false);
  });

  test('shutdown kills only an owned server', async () => {
    const m = make();
    const info = await m.ensureServer();
    expect(isAlive(info.pid!)).toBe(true);
    await m.shutdown();
    expect(isAlive(info.pid!)).toBe(false);
  });

  test('shutdown on discovered server leaves it running', async () => {
    const other = join(tmp, 'other.sock');
    const s = await listenFake(other);
    vi.mocked(discoverServer).mockResolvedValue({ socketPath: other, pid: process.pid, nonce: 'n1' });
    const m = make();
    expect((await m.ensureServer()).mode).toBe('discovered');
    await m.shutdown();
    expect(isAlive(process.pid)).toBe(true);
    expect(s.listening).toBe(true);
  });
});
