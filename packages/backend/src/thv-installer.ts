import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { isVersionBelowFloor } from './server-manager';

const execFileAsync = promisify(execFile);

const RELEASES_URL = 'https://api.github.com/repos/stacklok/toolhive/releases';
const isWindows = process.platform === 'win32';

export type InstallPhase = 'downloading' | 'verifying';

/** Per-request wall-clock limits (body included): a stalled fetch must fail so installState leaves 'downloading'. */
const METADATA_TIMEOUT_MS = 30_000;
const ARCHIVE_TIMEOUT_MS = 5 * 60_000;

export interface ThvInstallerOptions {
  fetchImpl?: typeof fetch;
  storageDir: string;
  /** Test seams. */
  metadataTimeoutMs?: number;
  archiveTimeoutMs?: number;
}

interface ReleaseAsset {
  name: string;
  browser_download_url: string;
}
interface Release {
  tag_name: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: ReleaseAsset[];
}

function osName(): string {
  return process.platform; // darwin -> darwin, linux -> linux, win32 -> windows
}

function assetOs(): string {
  return process.platform === 'win32' ? 'windows' : osName();
}

function assetArch(): string {
  return process.arch === 'x64' ? 'amd64' : process.arch;
}

/** Downloads, verifies and installs the thv binary into `<storageDir>/bin`. */
export class ThvInstaller {
  private readonly fetchImpl: typeof fetch;
  private readonly storageDir: string;
  private readonly metadataTimeoutMs: number;
  private readonly archiveTimeoutMs: number;

  constructor(options: ThvInstallerOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.storageDir = options.storageDir;
    this.metadataTimeoutMs = options.metadataTimeoutMs ?? METADATA_TIMEOUT_MS;
    this.archiveTimeoutMs = options.archiveTimeoutMs ?? ARCHIVE_TIMEOUT_MS;
  }

  async install(onPhase?: (phase: InstallPhase) => void): Promise<string> {
    onPhase?.('downloading');
    const release = await this.findRelease();
    const version = release.tag_name.replace(/^v/, '');
    const ext = isWindows ? 'zip' : 'tar.gz';
    const archiveName = `toolhive_${version}_${assetOs()}_${assetArch()}.${ext}`;
    const checksumsName = `toolhive_${version}_checksums.txt`;
    const archive = release.assets?.find(a => a.name === archiveName);
    const checksums = release.assets?.find(a => a.name === checksumsName);
    if (!archive) throw new Error(`release ${release.tag_name} has no asset ${archiveName}`);
    if (!checksums) throw new Error(`release ${release.tag_name} has no asset ${checksumsName}`);

    const binDir = join(this.storageDir, 'bin');
    const tmpArchive = join(binDir, '.thv.download.tmp');
    const tmpExtract = join(binDir, '.thv.extract.tmp');
    const finalPath = join(binDir, isWindows ? 'thv.exe' : 'thv');
    await mkdir(binDir, { recursive: true });
    try {
      const bytes = await this.getBytes(archive.browser_download_url, this.archiveTimeoutMs);
      onPhase?.('verifying');
      const sumsText = Buffer.from(
        await this.getBytes(checksums.browser_download_url, this.metadataTimeoutMs),
      ).toString('utf8');
      const expected = sumsText
        .split('\n')
        .map(l => l.trim().split(/\s+/))
        .find(p => p[1]?.replace(/^\*/, '') === archiveName)?.[0];
      const actual = createHash('sha256').update(bytes).digest('hex');
      if (expected?.toLowerCase() !== actual) {
        throw new Error(
          `download of ${archive.browser_download_url} failed: expected ${expected ?? '(none listed)'}, got ${actual}`,
        );
      }
      await writeFile(tmpArchive, bytes);
      await rm(tmpExtract, { recursive: true, force: true });
      await mkdir(tmpExtract, { recursive: true });
      await execFileAsync('tar', ['-xf', tmpArchive, '-C', tmpExtract]);
      const entries = await readdir(tmpExtract);
      const binary = entries.find(e => e === (isWindows ? 'thv.exe' : 'thv'));
      if (!binary) throw new Error(`archive ${archiveName} does not contain a thv binary`);
      await chmod(join(tmpExtract, binary), 0o755);
      await rename(join(tmpExtract, binary), finalPath);
      return finalPath;
    } finally {
      await rm(tmpArchive, { force: true });
      await rm(tmpExtract, { recursive: true, force: true });
    }
  }

  private async findRelease(): Promise<Release> {
    const releases = await this.withTimeout(RELEASES_URL, this.metadataTimeoutMs, async signal => {
      const res = await this.fetchImpl(RELEASES_URL, {
        headers: { Accept: 'application/vnd.github+json' },
        signal,
      });
      if (!res.ok) throw new Error(`failed to list releases: HTTP ${res.status}`);
      return (await res.json()) as Release[];
    });
    const eligible = releases.find(r => !r.draft && !r.prerelease && !isVersionBelowFloor(r.tag_name));
    if (!eligible) throw new Error('no thv release at or above v0.79.0 is available');
    return eligible;
  }

  private async getBytes(url: string, timeoutMs: number): Promise<Buffer> {
    return this.withTimeout(url, timeoutMs, async signal => {
      const res = await this.fetchImpl(url, { signal });
      if (!res.ok) throw new Error(`download of ${url} failed: HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    });
  }

  /** The signal covers headers and body; a timeout/abort becomes a readable error (install() cleans up). */
  private async withTimeout<T>(url: string, timeoutMs: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      return await fn(signal);
    } catch (err) {
      if (signal.aborted) {
        // The backend tsconfig lib predates ErrorOptions; attach the cause manually.
        throw Object.assign(new Error(`request to ${url} timed out after ${Math.round(timeoutMs / 1000)}s`), {
          cause: err,
        });
      }
      throw err;
    }
  }
}
