import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';

import { ThvInstaller } from './thv-installer';

function makeTarball(content: string): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'thv-src-'));
  writeFileSync(join(dir, 'thv'), content);
  const out = join(mkdtempSync(join(tmpdir(), 'thv-tar-')), 'a.tar.gz');
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- test helper invokes the fixed system `tar` binary, not attacker-controlled PATH input.
  execFileSync('tar', ['-czf', out, '-C', dir, 'thv']);
  return readFileSync(out);
}

const goos = process.platform === 'win32' ? 'windows' : process.platform;
const goarch = process.arch === 'x64' ? 'amd64' : process.arch;
const ext = process.platform === 'win32' ? 'zip' : 'tar.gz';

function release(v: string) {
  const base = `https://dl.example/v${v}`;
  return {
    tag_name: `v${v}`,
    assets: [
      {
        name: `toolhive_${v}_${goos}_${goarch}.${ext}`,
        browser_download_url: `${base}/toolhive_${v}_${goos}_${goarch}.${ext}`,
      },
      { name: `toolhive_${v}_checksums.txt`, browser_download_url: `${base}/toolhive_${v}_checksums.txt` },
    ],
  };
}

function mockFetch(releases: unknown[], tarball: Buffer, sumOverride?: string) {
  return vi.fn(async (url: string | URL) => {
    const u = String(url);
    if (u.includes('api.github.com')) return new Response(JSON.stringify(releases));
    if (u.endsWith('checksums.txt')) {
      const name = `toolhive_0.79.1_${goos}_${goarch}.${ext}`;
      const sum = sumOverride ?? createHash('sha256').update(tarball).digest('hex');
      return new Response(`${sum}  ${name}\n`);
    }
    return new Response(new Uint8Array(tarball));
  }) as unknown as typeof fetch;
}

describe('ThvInstaller', () => {
  test('installs latest eligible release', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'thv-store-'));
    const fetchImpl = mockFetch([release('0.79.1'), release('0.79.0'), release('0.70.0')], makeTarball('BIN'));
    const path = await new ThvInstaller({ fetchImpl, storageDir: dir }).install();
    expect(path).toBe(join(dir, 'bin', process.platform === 'win32' ? 'thv.exe' : 'thv'));
    expect(readFileSync(path, 'utf8')).toBe('BIN');
    expect(statSync(path).mode & 0o777).toBe(0o755);
    const urls = (fetchImpl as any).mock.calls.map((c: unknown[]) => String(c[0]));
    expect(urls.some((u: string) => u.includes(`v0.79.1`) && u.includes(goos) && u.includes(goarch))).toBe(true);
    expect(readdirSync(join(dir, 'bin'))).toEqual([process.platform === 'win32' ? 'thv.exe' : 'thv']);
  });

  test('rejects on checksum mismatch', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'thv-store-'));
    const fetchImpl = mockFetch([release('0.79.1')], makeTarball('BIN'), 'deadbeef');
    await expect(new ThvInstaller({ fetchImpl, storageDir: dir }).install()).rejects.toThrow(
      /download of https:\/\/dl\.example\/v0\.79\.1\/\S+ failed: expected deadbeef, got [0-9a-f]{64}/,
    );
    expect(existsSync(join(dir, 'bin', 'thv'))).toBe(false);
    expect(readdirSync(join(dir, 'bin'))).toEqual([]);
  });

  test('rejects when no release meets the floor', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'thv-store-'));
    mkdirSync(dir, { recursive: true });
    const fetchImpl = mockFetch([release('0.70.0')], makeTarball('BIN'));
    await expect(new ThvInstaller({ fetchImpl, storageDir: dir }).install()).rejects.toThrow(/no thv release/);
  });

  test('stalled download times out, cleans up, and a retry can succeed', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'thv-store-'));
    const tarball = makeTarball('BIN');
    const good = mockFetch([release('0.79.1')], tarball);
    let stall = true;
    const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
      if (stall && String(url).endsWith(ext)) {
        // Never resolves on its own; only the abort signal ends it.
        return new Promise<Response>((_res, rej) =>
          init?.signal?.addEventListener('abort', () => rej(init.signal!.reason)),
        );
      }
      return (good as unknown as (u: string | URL, i?: RequestInit) => Promise<Response>)(url, init);
    }) as unknown as typeof fetch;
    const installer = new ThvInstaller({ fetchImpl, storageDir: dir, archiveTimeoutMs: 100 });
    await expect(installer.install()).rejects.toThrow(/timed out/);
    expect(readdirSync(join(dir, 'bin'))).toEqual([]);
    stall = false;
    expect(readFileSync(await installer.install(), 'utf8')).toBe('BIN');
  });
});
