import {
  ToolHiveApiError,
  ToolHiveConnectionError,
  ToolHiveDeleteTimeoutError,
  ToolHiveNoServerError,
  ToolHiveRegistryError,
  isRegistryErrorCode,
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
    case 'ToolHiveRegistryError':
      // Envelope `code` is only trusted after the runtime guard; an unknown value falls back to
      // the generic unavailable code so the class invariant (code: RegistryErrorCode) holds.
      out = new ToolHiveRegistryError(
        isRegistryErrorCode(o.code) ? o.code : 'registry_unavailable',
        typeof o.status === 'number' ? o.status : 0,
        message,
      );
      break;
  }
  if (!out) return err;
  out.message = message;
  // Preserve every other envelope field (reason, method, path, body, errno, cause, ...).
  for (const [k, v] of Object.entries(o)) {
    if (k !== 'name' && k !== 'message') (out as unknown as Record<string, unknown>)[k] = v;
  }
  // The copy loop above restores envelope values verbatim; re-assert the typed-code invariant.
  if (out instanceof ToolHiveRegistryError && !isRegistryErrorCode(out.code)) {
    out.code = 'registry_unavailable';
  }
  return out;
}

/** Wrap an RPC proxy so every rejection is hydrated before it reaches callers. */
export function withHydratedErrors<T extends object>(proxy: T): T {
  return new Proxy(proxy, {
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
