import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { existsSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ToolHiveApiError, ToolHiveConnectionError, type ServerInfo } from '/@shared/src/types';

import { discoverServer, type DiscoveredServer } from './server-discovery';
import { findThvBinary } from './thv-locator';
import { REQUEST_TIMEOUT_MS, ToolHiveRestClient } from './toolhive-rest-client';

const VERSION_FLOOR = [0, 79, 0];

/** Connect failures that prove nothing is listening on the path. */
const STALE_ERRNOS = new Set(['ECONNREFUSED', 'ENOENT', 'ENOTSOCK']);
const RUNTIME_UNAVAILABLE_PATTERN = /no container runtime available/i;
const RUNTIME_RETRY_MAX_DELAY_MS = 4_000;
const STDERR_TAIL_BYTES = 1024;
const KILL_GRACE_MS = 2000;

export interface ServerManagerOptions {
  storageDir: string;
  connectOnly: boolean;
  /** Test seam; defaults to defaultSocketPath(). */
  socketPath?: string;
  spawnFn?: (cmd: string, args: string[], opts: SpawnOptions) => ChildProcess;
  /** Test seams; defaults are 500ms / 15s. */
  pollIntervalMs?: number;
  healthTimeoutMs?: number;
  runtimeRetryBudgetMs?: number;
  runtimeRetryDelayMs?: number;
}

/**
 * Short, deterministic socket path for a server this extension spawns.
 * macOS caps `sun_path` at 104 bytes (103 usable); `<storageDir>/toolhive.sock` under PD's
 * extensions-storage is $HOME + 88 chars, which overflows for usernames longer than 8 characters.
 * `/tmp/toolhive-ext-<uid>.sock` is at most ~35 bytes. Permissions: thv creates the socket itself
 * (net.Listen, umask-default, typically srwxr-xr-x); connecting requires write permission, so only
 * the owning user can connect, and /tmp's sticky bit stops other users from unlinking it. The uid
 * suffix keeps multiple local users apart. Windows (unverified) uses the per-user temp dir.
 */
export function defaultSocketPath(): string {
  if (process.platform === 'win32') return join(tmpdir(), 'toolhive-ext.sock');
  return `/tmp/toolhive-ext-${process.getuid?.() ?? 0}.sock`;
}

/** Numeric per-segment compare; tolerates a leading `v`. Unparseable versions are not flagged. */
export function isVersionBelowFloor(version: string): boolean {
  const m = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(version.trim());
  if (!m) return false;
  const parts = [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
  for (let i = 0; i < 3; i++) {
    if (parts[i] !== VERSION_FLOOR[i]) return parts[i] < VERSION_FLOOR[i];
  }
  return false;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

export class ServerManager {
  private readonly socketPath: string;
  private readonly spawnFn: NonNullable<ServerManagerOptions['spawnFn']>;
  private readonly pollIntervalMs: number;
  private readonly healthTimeoutMs: number;
  private readonly runtimeRetryBudgetMs: number;
  private readonly runtimeRetryDelayMs: number;
  private client: ToolHiveRestClient | undefined;
  private ownedPid: number | undefined;
  private ownedChild: ChildProcess | undefined;
  private inFlight: Promise<ServerInfo> | undefined;
  private lastInfo: ServerInfo | undefined;
  private readonly versionRefreshClients = new WeakSet<ToolHiveRestClient>();
  private pendingVersionInfo: { client: ToolHiveRestClient; info: Partial<ServerInfo> } | undefined;

  constructor(private readonly options: ServerManagerOptions) {
    this.socketPath = options.socketPath ?? defaultSocketPath();
    this.spawnFn = options.spawnFn ?? ((cmd, args, opts) => spawn(cmd, args, opts));
    this.pollIntervalMs = options.pollIntervalMs ?? 500;
    this.healthTimeoutMs = options.healthTimeoutMs ?? 15_000;
    this.runtimeRetryBudgetMs = options.runtimeRetryBudgetMs ?? 20_000;
    this.runtimeRetryDelayMs = options.runtimeRetryDelayMs ?? 500;
  }

  getClient(): ToolHiveRestClient | undefined {
    return this.client;
  }

  /** Last resolved ServerInfo; transitional `{mode:'none', starting:true}` while an attempt is in flight. */
  getInfo(): ServerInfo {
    return this.lastInfo ? { ...this.lastInfo } : { mode: 'none' };
  }

  /** Only in-flight calls dedupe; results (including failures) are never cached. */
  ensureServer(options?: { manual?: boolean }): Promise<ServerInfo> {
    if (!this.inFlight) {
      this.lastInfo = { mode: 'none', starting: true };
      this.inFlight = this.doEnsure(options)
        .then(info => {
          const pendingVersion = this.pendingVersionInfo;
          this.pendingVersionInfo = undefined;
          if (pendingVersion && pendingVersion.client === this.client && info.mode !== 'none') {
            info = { ...info, ...pendingVersion.info };
          }
          this.lastInfo = info;
          return info;
        })
        .catch(err => {
          this.lastInfo = { mode: 'none', lastError: err instanceof Error ? err.message : String(err) };
          throw err;
        })
        .finally(() => {
          this.inFlight = undefined;
        });
    }
    return this.inFlight;
  }

  private async doEnsure(options?: { manual?: boolean }): Promise<ServerInfo> {
    const found = await discoverServer();
    if (found) {
      return this.adopt(found);
    }
    if (this.options.connectOnly && !options?.manual) {
      return { mode: 'none' };
    }
    const binary = await findThvBinary({ storageDir: this.options.storageDir });
    if (!binary) {
      return { mode: 'none', lastError: 'thv binary not found', noBinary: true, reason: 'no-binary' };
    }
    return this.spawnWithRuntimeRetry(binary);
  }

  private async attemptSpawnOnce(binary: string, deadlineAt: number): Promise<ServerInfo> {
    const remaining = deadlineAt - Date.now();
    if (remaining <= 0) return this.failure('spawn-timeout', 'ToolHive startup exceeded the runtime retry budget.');

    const socketState = await this.probeOwnSocket(remaining);
    if (Date.now() >= deadlineAt) {
      return this.failure('spawn-timeout', 'ToolHive startup exceeded the runtime retry budget.');
    }
    if (socketState === 'live') {
      // Something is serving on our path but discovery could not verify it,
      // which is what a runtime outage looks like. Spawning a second server
      // over it would fail the same way and leak a process.
      return {
        mode: 'none',
        socketPath: this.socketPath,
        lastError:
          'A ToolHive server is listening but reports unhealthy. The container runtime is usually the cause - check that your Podman machine is running.',
        reason: 'unhealthy',
      };
    }
    if (socketState === 'stale') await unlink(this.socketPath).catch(() => undefined);
    return this.spawnServer(binary, deadlineAt);
  }

  private async spawnWithRuntimeRetry(binary: string): Promise<ServerInfo> {
    const deadlineAt = Date.now() + this.runtimeRetryBudgetMs;
    let attemptIndex = 0;
    let lastRuntimeFailure: ServerInfo | undefined;

    for (;;) {
      if (Date.now() >= deadlineAt) {
        return lastRuntimeFailure
          ? { ...lastRuntimeFailure, reason: 'runtime-unavailable' }
          : this.failure('runtime-unavailable', 'ToolHive startup exceeded the runtime retry budget.');
      }

      const info = await this.attemptSpawnOnce(binary, deadlineAt);
      if (info.mode !== 'none') return info;

      const isRuntimeFailure = info.reason === 'spawn-failed' && RUNTIME_UNAVAILABLE_PATTERN.test(info.lastError ?? '');
      if (!isRuntimeFailure) {
        if (lastRuntimeFailure && Date.now() >= deadlineAt) {
          return { ...lastRuntimeFailure, reason: 'runtime-unavailable' };
        }
        return info;
      }

      lastRuntimeFailure = info;
      const remaining = deadlineAt - Date.now();
      if (remaining <= 0) return { ...info, reason: 'runtime-unavailable' };
      const delay = Math.min(this.runtimeRetryDelayMs * 2 ** attemptIndex, RUNTIME_RETRY_MAX_DELAY_MS, remaining);
      await sleep(delay);
      attemptIndex++;
    }
  }

  private async adopt(found: DiscoveredServer, deadlineAt?: number): Promise<ServerInfo> {
    this.client = new ToolHiveRestClient(found.socketPath);
    const owned = found.socketPath === this.socketPath;
    if (owned) {
      this.ownedPid = found.pid;
      this.ownedChild = undefined;
    }
    return {
      mode: owned ? 'spawned' : 'discovered',
      socketPath: found.socketPath,
      pid: found.pid,
      ...(await this.versionInfo(this.client, deadlineAt)),
    };
  }

  private async versionInfo(client: ToolHiveRestClient, deadlineAt?: number): Promise<Partial<ServerInfo>> {
    try {
      const remaining = deadlineAt === undefined ? undefined : deadlineAt - Date.now();
      if (remaining !== undefined && remaining <= 0) {
        this.refreshVersionInfo(client);
        return {};
      }
      const { version } = await client.getVersion(
        remaining === undefined ? undefined : Math.min(REQUEST_TIMEOUT_MS, remaining),
      );
      return { thvVersion: version, versionBelowFloor: isVersionBelowFloor(version) };
    } catch {
      this.refreshVersionInfo(client);
      return {};
    }
  }

  private refreshVersionInfo(client: ToolHiveRestClient): void {
    if (this.versionRefreshClients.has(client)) return;
    this.versionRefreshClients.add(client);
    void client
      .getVersion()
      .then(({ version }) => {
        if (this.client !== client) return;
        const info = { thvVersion: version, versionBelowFloor: isVersionBelowFloor(version) };
        if (!this.lastInfo || this.lastInfo.starting) {
          this.pendingVersionInfo = { client, info };
          return;
        }
        this.lastInfo = { ...this.lastInfo, ...info };
      })
      .catch(() => undefined);
  }

  /**
   * Classify our own socket path before spawning over it.
   *
   * A health failure is NOT evidence that the socket is stale. thv's /health
   * probes the container runtime and answers 503 whenever it is unreachable
   * (a stopped podman machine, for instance), and discovery cannot read the
   * nonce from that response, so an entirely healthy server looks missing.
   * Unlinking then strands a live process on a path nothing can reach again.
   *
   * Only a refused connection proves nobody is bound: any HTTP status is an
   * answer from a live server, and a timeout says nothing either way.
   *
   * ECONNREFUSED - socket file left behind by a process that died.
   * ENOENT       - vanished between the existsSync check and the connect.
   * ENOTSOCK     - a plain file squatting the path; not a socket at all.
   */
  private async probeOwnSocket(timeoutMs: number = REQUEST_TIMEOUT_MS): Promise<'free' | 'live' | 'stale'> {
    if (!existsSync(this.socketPath)) return 'free';
    try {
      await new ToolHiveRestClient(this.socketPath).getHealth(Math.min(REQUEST_TIMEOUT_MS, timeoutMs));
      return 'live';
    } catch (err) {
      if (err instanceof ToolHiveApiError) return 'live';
      const errno = err instanceof ToolHiveConnectionError ? err.errno : 'UNKNOWN';
      return STALE_ERRNOS.has(errno) ? 'stale' : 'live';
    }
  }

  private async spawnServer(binary: string, deadlineAt: number): Promise<ServerInfo> {
    if (Date.now() >= deadlineAt) {
      return this.failure('spawn-timeout', 'ToolHive startup exceeded the runtime retry budget.');
    }

    let child: ChildProcess;
    let stderrTail = '';
    let exited: { code: number | null; signal: NodeJS.Signals | null } | undefined;
    let spawnError: Error | undefined;
    let wake: () => void = () => undefined;
    const exitSignal = new Promise<void>(resolve => (wake = resolve));

    try {
      child = this.spawnFn(binary, ['serve', '--socket', this.socketPath], {
        env: { ...process.env, TOOLHIVE_SKIP_DESKTOP_CHECK: 'true' },
        stdio: ['ignore', 'ignore', 'pipe'],
      });
    } catch (err) {
      return this.failure('spawn-failed', `thv serve failed to start: ${String(err)}`);
    }
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderrTail = (stderrTail + chunk.toString()).slice(-STDERR_TAIL_BYTES);
    });
    child.on('error', err => {
      spawnError = err;
      wake();
    });
    child.on('exit', (code, signal) => {
      exited = { code, signal };
      wake();
    });

    const client = new ToolHiveRestClient(this.socketPath);
    const deadline = Math.min(Date.now() + this.healthTimeoutMs, deadlineAt);
    const healthTimeoutForAttempt = Math.max(0, deadline - Date.now());
    for (;;) {
      if (spawnError || exited) break;
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      try {
        await client.getHealth(Math.min(REQUEST_TIMEOUT_MS, remaining));
        this.client = client;
        this.ownedPid = child.pid;
        this.ownedChild = child;
        return {
          mode: 'spawned',
          socketPath: this.socketPath,
          pid: child.pid,
          ...(await this.versionInfo(client, deadlineAt)),
        };
      } catch {
        // not up yet
      }
      if (Date.now() >= deadline) break;
      await Promise.race([sleep(Math.min(this.pollIntervalMs, deadline - Date.now())), exitSignal]);
    }

    let reason: 'spawn-failed' | 'spawn-timeout' | 'lock-race' = 'spawn-failed';
    let lastError: string;
    if (spawnError) {
      lastError = `thv serve failed to start: ${(spawnError as Error).message}`;
    } else if (exited) {
      const e = exited as { code: number | null; signal: NodeJS.Signals | null };
      lastError = `thv serve exited ${e.code ?? e.signal}: ${stderrTail.trim()}`;
    } else {
      reason = 'spawn-timeout';
      lastError = `thv serve did not become healthy within ${healthTimeoutForAttempt}ms: ${stderrTail.trim()}`;
      child.kill('SIGKILL');
    }

    // A concurrently-started ToolHive.app may have won the lock race.
    const raced = Date.now() < deadlineAt ? await discoverServer({ deadlineAt }) : undefined;
    if (raced && Date.now() < deadlineAt) {
      return this.adopt(raced, deadlineAt);
    }
    return this.failure(reason, lastError);
  }

  private failure(reason: NonNullable<ServerInfo['reason']>, lastError: string): ServerInfo {
    return { mode: 'none', reason, lastError };
  }

  /** Kills only a server this extension owns (spawned, or reclaimed from its own socket path). */
  async shutdown(): Promise<void> {
    // A deactivate during activation's spawn window must wait for it, or the child outlives PD unowned.
    if (this.inFlight) await this.inFlight.catch(() => undefined);
    const pid = this.ownedPid;
    const child = this.ownedChild;
    this.ownedPid = undefined;
    this.ownedChild = undefined;
    if (pid === undefined || !isAlive(pid)) return;

    const gone = child
      ? new Promise<void>(resolve =>
          // eslint-disable-next-line no-null/no-null -- Node's ChildProcess#exitCode is typed number | null; this is Node's own API contract.
          child.exitCode !== null || child.signalCode ? resolve() : child.once('exit', () => resolve()),
        )
      : (async () => {
          while (isAlive(pid)) await sleep(50);
        })();

    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      return;
    }
    const timedOut = await Promise.race([gone.then(() => false), sleep(KILL_GRACE_MS).then(() => true)]);
    if (timedOut) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // already gone
      }
      await Promise.race([gone, sleep(KILL_GRACE_MS)]);
    }
  }
}
