/**
 * Live integration check against a real `thv` binary. Opt-in only:
 *   THV_INTEGRATION=1 npm run test:backend
 * Quit ToolHive.app (and any other `thv serve`) first: it holds the single-instance lock.
 * Skips cleanly when the flag is unset or no thv binary is found.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, test } from 'vitest';

import { discoverServer } from './server-discovery';
import { ServerManager } from './server-manager';
import { findThvBinary } from './thv-locator';

const enabled = process.env.THV_INTEGRATION === '1';
const binary = enabled ? await findThvBinary() : undefined;

describe.skipIf(!enabled || !binary)('live thv spawn', () => {
  const storageDir = mkdtempSync(join(tmpdir(), 'thv-it-'));
  const manager = new ServerManager({ storageDir, connectOnly: false });

  afterAll(async () => {
    await manager.shutdown();
    rmSync(storageDir, { recursive: true, force: true });
  });

  test('spawns thv serve, is healthy, writes server.json, and is discoverable', async () => {
    const info = await manager.ensureServer({ manual: true });
    expect(info.mode).toMatch(/spawned|discovered/);
    expect(info.socketPath).toBeTruthy();

    const health = await manager.getClient()!.getHealth();
    expect(health.nonce).toBeTruthy();

    const found = await discoverServer();
    expect(found?.socketPath).toBe(info.socketPath);
    expect(found?.nonce).toBe(health.nonce);
  }, 30_000);
});
