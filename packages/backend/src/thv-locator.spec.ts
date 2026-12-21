import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { findThvBinary } from './thv-locator';

let root: string;
let home: string;
let storageDir: string;
let emptyBin: string;

function touchThv(dir: string): string {
  mkdirSync(dir, { recursive: true });
  const p = join(dir, 'thv');
  writeFileSync(p, '#!/bin/sh\n', { mode: 0o755 });
  return p;
}

function envFor(): NodeJS.ProcessEnv {
  return { HOME: home, USERPROFILE: home, PATH: emptyBin };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'thv-locator-'));
  home = join(root, 'home');
  storageDir = join(root, 'storage');
  emptyBin = join(root, 'emptybin');
  mkdirSync(home);
  mkdirSync(storageDir);
  mkdirSync(emptyBin);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('findThvBinary', () => {
  test('finds thv in ~/.toolhive/bin', async () => {
    const expected = touchThv(join(home, '.toolhive', 'bin'));
    expect(await findThvBinary({ env: envFor() })).toBe(expected);
  });

  test('finds thv in extension storage dir', async () => {
    const expected = touchThv(join(storageDir, 'bin'));
    expect(await findThvBinary({ env: envFor(), storageDir })).toBe(expected);
  });

  test('returns undefined when nothing exists', async () => {
    expect(await findThvBinary({ env: envFor(), storageDir })).toBeUndefined();
  });

  test('prefers ~/.toolhive/bin over storage dir', async () => {
    const expected = touchThv(join(home, '.toolhive', 'bin'));
    touchThv(join(storageDir, 'bin'));
    expect(await findThvBinary({ env: envFor(), storageDir })).toBe(expected);
  });
});
