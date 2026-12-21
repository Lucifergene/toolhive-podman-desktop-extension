import { describe, expect, test } from 'vitest';
import { hydrateError, withHydratedErrors } from './hydrate';
import {
  ToolHiveApiError,
  ToolHiveConnectionError,
  ToolHiveDeleteTimeoutError,
  ToolHiveNoServerError,
} from '/@shared/src/types';

describe('hydrateError', () => {
  test('rehydrates each typed class from its serialized envelope', () => {
    const api = hydrateError(new ToolHiveApiError(409, 'dup', 'POST', '/x').toJSON());
    expect(api).toBeInstanceOf(ToolHiveApiError);
    expect((api as ToolHiveApiError).status).toBe(409);
    expect((api as Error).message).toContain('409');
    const conn = hydrateError(new ToolHiveConnectionError('/s.sock', 'GET', '/x', 'ECONNREFUSED').toJSON());
    expect(conn).toBeInstanceOf(ToolHiveConnectionError);
    expect((conn as ToolHiveConnectionError).socketPath).toBe('/s.sock');
    expect(hydrateError(new ToolHiveNoServerError().toJSON())).toBeInstanceOf(ToolHiveNoServerError);
    const t = hydrateError(new ToolHiveDeleteTimeoutError('a').toJSON());
    expect(t).toBeInstanceOf(ToolHiveDeleteTimeoutError);
    expect((t as Error).message).toContain('30s');
  });
  test('preserves reason and passes through strings, Errors and unknown objects', () => {
    const e = hydrateError({ name: 'ToolHiveNoServerError', message: 'm', reason: 'no-binary' }) as Error & {
      reason?: string;
    };
    expect(e.reason).toBe('no-binary');
    const plain = new Error('x');
    expect(hydrateError(plain)).toBe(plain);
    expect(hydrateError('boom')).toBe('boom');
    const other = { name: 'Other', message: 'm' };
    expect(hydrateError(other)).toBe(other);
  });
  test('preserves extra envelope fields', () => {
    const e = hydrateError({
      name: 'ToolHiveApiError',
      message: 'm',
      status: 500,
      method: 'GET',
      path: '/x',
      cause: 'why',
    }) as ToolHiveApiError & { cause?: string };
    expect([e.status, e.method, e.path, e.cause]).toEqual([500, 'GET', '/x', 'why']);
  });
  test('wrapper hydrates rejections', async () => {
    const wrapped = withHydratedErrors({
      f: async () => {
        throw { name: 'ToolHiveNoServerError', message: 'none' };
      },
    });
    await expect(wrapped.f()).rejects.toBeInstanceOf(ToolHiveNoServerError);
  });
});
