import {
  ToolHiveApiError,
  ToolHiveConnectionError,
  ToolHiveDeleteTimeoutError,
  ToolHiveNoServerError,
} from '/@shared/src/types';

/**
 * The backend rejects with a serialized plain object (MessageProxy flattens real Errors),
 * so rebuild the typed class instance the UI matches on. Anything else is returned untouched.
 */
export function hydrateError(err: unknown): unknown {
  if (typeof err !== 'object' || !err || err instanceof Error) return err;
  const o = err as Record<string, unknown>;
  if (typeof o.name !== 'string') return err;
  const message = typeof o.message === 'string' ? o.message : '';
  let out: Error | undefined;
  switch (o.name) {
    case 'ToolHiveApiError': {
      const e = new ToolHiveApiError(typeof o.status === 'number' ? o.status : 0, '', '', '');
      e.status = typeof o.status === 'number' ? o.status : 0;
      out = e;
      break;
    }
    case 'ToolHiveConnectionError':
      out = new ToolHiveConnectionError(typeof o.socketPath === 'string' ? o.socketPath : '', '', '', '');
      break;
    case 'ToolHiveNoServerError':
      out = new ToolHiveNoServerError(message);
      break;
    case 'ToolHiveDeleteTimeoutError':
      out = new ToolHiveDeleteTimeoutError('');
      break;
  }
  if (!out) return err;
  out.message = message;
  if (typeof o.reason === 'string') (out as Error & { reason?: string }).reason = o.reason;
  return out;
}

/** Wrap an RPC proxy so every rejection is hydrated before it reaches callers. */
export function withHydratedErrors<T extends object>(proxy: T): T {
  return new Proxy(proxy, {
    // eslint-disable-next-line sonarjs/function-return-type
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== 'function') return value as unknown;
      return async (...args: unknown[]) => {
        try {
          return await value.apply(target, args);
        } catch (err) {
          throw hydrateError(err);
        }
      };
    },
  });
}
