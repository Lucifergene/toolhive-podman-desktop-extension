import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { CONTRACTS } from '/@shared/src/types';

import { REQUEST_TIMEOUT_MS, ToolHiveRestClient } from './toolhive-rest-client';

export type DiscoveredServer = { socketPath: string; pid: number; nonce: string };

function expand(path: string): string {
  return path
    .replace(/^~(?=\/|$)/, homedir())
    .replace(/%LOCALAPPDATA%/g, process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'));
}

/** Default candidate dirs, in priority order. Contract paths are expanded here (they are stored unexpanded). */
function defaultStateDirs(): string[] {
  const dirs: string[] = [];
  if (process.env.XDG_STATE_HOME) {
    dirs.push(join(process.env.XDG_STATE_HOME, 'toolhive', 'server'));
  }
  dirs.push(...CONTRACTS.serverJsonCandidatePaths.map(p => dirname(expand(p))));
  // Capitalised layout observed on thv v0.79 (macOS), and the XDG state default.
  dirs.push(join(homedir(), 'Library', 'Application Support', 'ToolHive', 'server'));
  dirs.push(join(homedir(), '.local', 'state', 'toolhive', 'server'));
  return dirs;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM means the process exists but belongs to someone else.
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

async function tryCandidate(file: string, deadlineAt?: number): Promise<DiscoveredServer | undefined> {
  const reject = (reason: string): undefined => {
    console.debug(`[toolhive] discovery: rejected ${file}: ${reason}`);
    return undefined;
  };

  let raw: string;
  try {
    raw = await readFile(file, 'utf-8');
  } catch (err) {
    return reject(`unreadable (${(err as NodeJS.ErrnoException).code ?? String(err)})`);
  }

  let parsed: { url?: unknown; pid?: unknown; nonce?: unknown };
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return reject(`parse error (${String(err)})`);
  }
  const { url, pid, nonce } = parsed;
  if (typeof url !== 'string' || typeof pid !== 'number' || typeof nonce !== 'string') {
    return reject('parse error (missing url/pid/nonce)');
  }
  if (!isAlive(pid)) {
    return reject(`dead pid ${pid}`);
  }
  if (!url.startsWith('unix://')) {
    return reject(`unsupported url scheme (${url})`);
  }
  const socketPath = url.slice('unix://'.length);

  try {
    const remaining = deadlineAt === undefined ? undefined : deadlineAt - Date.now();
    if (remaining !== undefined && remaining <= 0) return reject('discovery deadline exceeded');
    const health = await new ToolHiveRestClient(socketPath).getHealth(
      remaining === undefined ? undefined : Math.min(REQUEST_TIMEOUT_MS, remaining),
    );
    if (health.nonce !== nonce) {
      return reject('nonce mismatch');
    }
  } catch (err) {
    return reject(`health failure (${String(err)})`);
  }
  return { socketPath, pid, nonce };
}

export async function discoverServer(options?: {
  stateDirs?: string[];
  deadlineAt?: number;
}): Promise<DiscoveredServer | undefined> {
  for (const dir of options?.stateDirs ?? defaultStateDirs()) {
    if (options?.deadlineAt !== undefined && Date.now() >= options.deadlineAt) return undefined;
    const found = await tryCandidate(join(dir, 'server.json'), options?.deadlineAt);
    if (found) {
      return found;
    }
    if (options?.deadlineAt !== undefined && Date.now() >= options.deadlineAt) return undefined;
  }
  return undefined;
}
