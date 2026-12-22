import { describe, expect, expectTypeOf, test } from 'vitest';
import {
  isWorkload,
  ToolHiveApiError,
  ToolHiveConnectionError,
  ToolHiveDeleteTimeoutError,
  ToolHiveNoServerError,
  type CreateWorkloadRequest,
  type LogsPayload,
  type RegistryServer,
  type ServerInfo,
  type ToolHiveCapabilities,
  type ToolHiveCreateWorkloadRequest,
  type Workload,
} from './types';
import type { ToolHiveApi } from './toolhive-api';

describe('isWorkload', () => {
  test('accepts a minimal workload', () => {
    expect(isWorkload({ name: 'fetch', package: 'ghcr.io/x/fetch:1', status: 'running' })).toBe(true);
  });
  test('rejects {} and non-objects', () => {
    expect(isWorkload({})).toBe(false);
    // eslint-disable-next-line no-null/no-null -- exercising isWorkload's own null branch requires passing a literal null.
    expect(isWorkload(null)).toBe(false);
    expect(isWorkload('x')).toBe(false);
  });
});

describe('types compile-time usage', () => {
  test('keeps transient create input separate from the ToolHive wire contract', () => {
    const request: CreateWorkloadRequest = {
      name: 'custom',
      image: 'npx://@example/server',
      transport: 'stdio',
      proxy_mode: 'streamable-http',
      target_port: 3000,
      cmd_arguments: ['--verbose'],
      secrets: [{ name: 'stored', target: 'TOKEN' }],
      newSecrets: [{ name: 'new', target: 'NEW_TOKEN', value: 'transient' }],
      volumes: [{ host: '/data', container: '/data', accessMode: 'ro' }],
      networkAccess: {
        mode: 'proxy',
        destinations: 'selected',
        hosts: ['example.com'],
        ports: [443],
        allowHostAccess: false,
      },
    };
    expect(request.newSecrets?.[0].value).toBe('transient');
    expectTypeOf<Extract<keyof ToolHiveCreateWorkloadRequest, 'newSecrets' | 'networkAccess'>>().toEqualTypeOf<never>();
    expectTypeOf<NonNullable<ToolHiveCreateWorkloadRequest['secrets']>[number]>().toEqualTypeOf<{
      name: string;
      target: string;
    }>();
    expectTypeOf<NonNullable<ToolHiveCreateWorkloadRequest['volumes']>>().toEqualTypeOf<string[]>();
    expectTypeOf<ToolHiveApi['listSecretKeys']>().toEqualTypeOf<() => Promise<string[]>>();
    expectTypeOf<ToolHiveApi['refreshRegistry']>().toEqualTypeOf<() => Promise<void>>();
    expectTypeOf<Parameters<ToolHiveApi['createWorkload']>[0]>().toEqualTypeOf<CreateWorkloadRequest>();
  });

  test('all types are usable', () => {
    const w: Workload = { name: 'a', package: 'p', status: 'starting', url: 'u', port: 1, group: 'g', created_at: 't' };
    const r: RegistryServer = { name: 'a', title: 'A', description: 'd', image: 'i', repository: 'r' };
    const c: CreateWorkloadRequest = { name: 'a', image: 'i', env_vars: { K: 'V' }, group: 'g', proxy_port: 1 };
    const s: ServerInfo = { mode: 'none', reason: 'no-binary', noBinary: true, installState: 'done' };
    const capabilities: ToolHiveCapabilities = {
      packages: true,
      secrets: true,
      volumes: true,
      networkProfiles: true,
      podmanHostAccess: false,
    };
    const l: LogsPayload = { name: 'a', logs: '' };
    const api: Partial<ToolHiveApi> = {
      deleteWorkload: async () => ({ stopIssued: true }),
      finalizeDelete: async () => {},
      startServer: async () => ({ starting: true }),
    };
    expect([w, r, c, s, capabilities, l, api]).toHaveLength(7);
  });
});

describe('error classes', () => {
  test('ToolHiveApiError', () => {
    const e = new ToolHiveApiError(409, 'dup', 'POST', '/workloads');
    expect(e.name).toBe('ToolHiveApiError');
    expect(e.status).toBe(409);
    expect(e.message).toBe('POST /workloads failed: 409 dup');
    expect(e).toBeInstanceOf(Error);
  });
  test('ToolHiveConnectionError', () => {
    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value, never written to disk.
    const e = new ToolHiveConnectionError('/tmp/s.sock', 'GET', '/workloads', 'ECONNREFUSED');
    expect(e.name).toBe('ToolHiveConnectionError');
    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value, never written to disk.
    expect(e.socketPath).toBe('/tmp/s.sock');
    expect(e.message).toBe('GET /workloads on unix:/tmp/s.sock failed: ECONNREFUSED');
    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value, never written to disk.
    expect(e.toJSON()).toMatchObject({ name: 'ToolHiveConnectionError', socketPath: '/tmp/s.sock' });
  });
  test('ToolHiveNoServerError', () => {
    const e = new ToolHiveNoServerError();
    expect(e.name).toBe('ToolHiveNoServerError');
  });
  test('ToolHiveDeleteTimeoutError', () => {
    const e = new ToolHiveDeleteTimeoutError('x');
    expect(e.name).toBe('ToolHiveDeleteTimeoutError');
    expect(e.message).toBe(
      'workload x did not reach stopped within 30s — stop was already issued; verify with getWorkloadStatus before retrying delete',
    );
  });
});
