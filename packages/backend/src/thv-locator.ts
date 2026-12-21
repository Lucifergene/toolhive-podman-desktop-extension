import { access, constants } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

export interface FindThvOptions {
  env?: NodeJS.ProcessEnv;
  storageDir?: string;
}

const isWindows = process.platform === 'win32';
const BINARY = isWindows ? 'thv.exe' : 'thv';

async function isExecutable(path: string): Promise<boolean> {
  try {
    await access(path, isWindows ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function searchPath(env: NodeJS.ProcessEnv): Promise<string | undefined> {
  for (const dir of (env.PATH ?? env.Path ?? '').split(delimiter)) {
    if (dir && (await isExecutable(join(dir, BINARY)))) {
      return join(dir, BINARY);
    }
  }
  return undefined;
}

/**
 * Resolution order: $HOME/.toolhive/bin/thv, <storageDir>/bin/thv, thv on PATH.
 */
export async function findThvBinary(options: FindThvOptions = {}): Promise<string | undefined> {
  const env = options.env ?? process.env;
  const home = env.HOME ?? env.USERPROFILE ?? homedir();

  const candidates = [join(home, '.toolhive', 'bin', BINARY)];
  if (options.storageDir) {
    candidates.push(join(options.storageDir, 'bin', BINARY));
  }
  for (const candidate of candidates) {
    if (await isExecutable(candidate)) {
      return candidate;
    }
  }
  return searchPath(env);
}
