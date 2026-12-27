import type { Workload } from '/@shared/src/types';
import { isZeroTimestamp } from '/@shared/src/types';

/**
 * Pure logic of the server detail Overview (F4, locked mockup:
 * docs/design/toolhive-ui/index.html).
 *
 * Recovery guidance reuses the mockup's `recoveryFor` copy verbatim, keyed by EXACT backend
 * status only — never inferred from auth, health, labels or any other field. Two guidance
 * actions are deliberate seams for later epics: 'review-auth' (F6 remote re-auth) and
 * 'review-configuration' (F5 configuration review). The Overview renders those buttons only
 * when the caller wires the matching callback; F4 itself implements neither.
 */

/** What the Recovery callout's action button does. */
export type RecoveryActionKind = 'logs' | 'proxy-logs' | 'review-auth' | 'review-configuration';

export interface RecoveryAction {
  label: string;
  kind: RecoveryActionKind;
}

export interface RecoveryGuidance {
  message: string;
  action?: RecoveryAction;
}

/** Reason-field fallback when the backend sent no `status_context` (mockup copy). */
export const NO_STATUS_CONTEXT = 'No additional status context available.';

/** Upstream-row copy when a remote's run-config echo could not be loaded. */
export const UPSTREAM_UNAVAILABLE = 'Unavailable';

/**
 * Per-class recovery guidance (mockup copy). Ordinary `stopped` and the in-progress states
 * deliberately carry NO action button; `policy_stopped` is a distinct attention class and must
 * never render the ordinary-stopped guidance.
 */
export function recoveryGuidance(status: string, remote: boolean): RecoveryGuidance {
  if (status === 'unauthenticated') {
    return {
      message:
        'Review remote authentication settings and replace expired credentials before retrying. A restart alone may not fix authentication.',
      action: { label: 'Review authentication', kind: 'review-auth' },
    };
  }
  if (status === 'auth_retrying') {
    return {
      message:
        'ToolHive is retrying token refresh automatically. Check proxy logs if this persists; it may later become Unauthenticated.',
      action: { label: 'View proxy logs', kind: 'proxy-logs' },
    };
  }
  if (status === 'unhealthy') {
    return remote
      ? {
          message: 'Remote health checks continue automatically. Check proxy logs if the server does not recover.',
          action: { label: 'View proxy logs', kind: 'proxy-logs' },
        }
      : {
          message: 'Local health checks failed and this server needs a restart. Review logs before retrying.',
          action: { label: 'View logs', kind: 'logs' },
        };
  }
  if (status === 'error' || status === 'unknown') {
    return {
      message: 'Inspect the workload logs and configuration before retrying.',
      action: { label: 'View logs', kind: 'logs' },
    };
  }
  if (status === 'policy_stopped') {
    return {
      message:
        'Policy enforcement stopped this server. Review the policy reason and configuration; restarting without resolving policy may fail again.',
      action: { label: 'Review configuration', kind: 'review-configuration' },
    };
  }
  if (status === 'starting' || status === 'stopping' || status === 'removing') {
    return { message: 'This operation is still in progress. Refresh status before taking another action.' };
  }
  if (status === 'stopped') {
    return { message: 'This server is stopped. Use Start from the Servers list when ready.' };
  }
  if (status === 'running') {
    return {
      message: 'Server is running. If connectivity fails, inspect MCP and proxy logs.',
      action: { label: 'View logs', kind: 'logs' },
    };
  }
  // A status outside the v0.80.0 enum (forward compatibility): make no claim about the state,
  // just point at the logs.
  return {
    message: 'Inspect the workload logs and configuration before retrying.',
    action: { label: 'View logs', kind: 'logs' },
  };
}

/**
 * Status tone of the detail meta line. Mirrors the Servers table (F1): exactly the attention
 * statuses that render in the warning tone; `auth_retrying` (automatic recovery in progress)
 * and ordinary `stopped` deliberately stay muted, and only `running` is green.
 */
const WARNING_STATUSES: ReadonlySet<string> = new Set([
  'error',
  'unhealthy',
  'unknown',
  'unauthenticated',
  'policy_stopped',
]);

export function statusTone(status: string): 'ok' | 'warning' | '' {
  if (status === 'running') return 'ok';
  if (WARNING_STATUSES.has(status)) return 'warning';
  return '';
}

/**
 * Transport row: the configured `transport_type`, plus the effective `proxy_mode` when it
 * differs (containers run stdio behind a streamable-http proxy; direct transports report the
 * same value twice — spike §3).
 */
export function transportLabel(w: Pick<Workload, 'transport_type' | 'proxy_mode'>): string {
  const transport = w.transport_type?.trim() ?? '';
  const proxy = w.proxy_mode?.trim() ?? '';
  if (transport && proxy && transport !== proxy) return `${transport} · proxy ${proxy}`;
  return transport || proxy;
}

const RFC3339 = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(\.\d+)?(?:([Zz])|([+-])(\d{2}):(\d{2}))$/;

/**
 * Render `created_at` (RFC 3339 with a LOCAL offset, e.g. "+05:30" — spike §4) from a real
 * parse, preserving the captured wall-clock time AND its offset: the value is what ToolHive
 * wrote in the server's own zone, so assuming UTC or converting silently would misrepresent
 * it. The display digits are re-derived from the parsed instant (so impossible dates like
 * Feb 30 are rejected instead of normalized) and verified against the captured wall clock.
 * Returns undefined when the value is absent, the zero-time sentinel, or not a valid RFC 3339
 * timestamp with an explicit offset.
 */
export function formatCreatedAt(iso: string | undefined): string | undefined {
  if (!iso || isZeroTimestamp(iso)) return undefined;
  const match = RFC3339.exec(iso.trim());
  if (!match) return undefined;
  const [, y, mo, d, h, mi, s, fraction, z, sign, oh, om] = match;
  // Rebuild in canonical case for the Date parse (js engines reject lowercase 't'/'z').
  const zone = z ? 'Z' : sign + oh + ':' + om;
  const canonical = `${y}-${mo}-${d}T${h}:${mi}:${s}${fraction ?? ''}${zone}`;
  const parsed = new Date(canonical);
  if (Number.isNaN(parsed.getTime())) return undefined;
  // Wall clock in the captured offset, recomputed FROM the parsed instant.
  let offsetMinutes = 0;
  if (!z) {
    const magnitude = Number(oh) * 60 + Number(om);
    offsetMinutes = sign === '-' ? -magnitude : magnitude;
  }
  const shifted = new Date(parsed.getTime() + offsetMinutes * 60_000);
  const wall = {
    y: shifted.getUTCFullYear(),
    mo: shifted.getUTCMonth() + 1,
    d: shifted.getUTCDate(),
    h: shifted.getUTCHours(),
    mi: shifted.getUTCMinutes(),
    s: shifted.getUTCSeconds(),
  };
  // Any drift means the input encoded an impossible date (e.g. Feb 30) or the engine
  // normalized it; refuse to display a made-up value.
  if (
    wall.y !== Number(y) ||
    wall.mo !== Number(mo) ||
    wall.d !== Number(d) ||
    wall.h !== Number(h) ||
    wall.mi !== Number(mi) ||
    wall.s !== Number(s)
  ) {
    return undefined;
  }
  const offset = z ? 'UTC' : `${sign}${oh}:${om}`;
  return `${y}-${mo}-${d} ${h}:${mi}:${s} ${offset}`;
}
