import { describe, expect, test } from 'vitest';
import {
  NO_STATUS_CONTEXT,
  UPSTREAM_UNAVAILABLE,
  filterLogLines,
  formatCreatedAt,
  recoveryGuidance,
  statusTone,
  transportLabel,
} from './detailRecovery';

describe('recoveryGuidance', () => {
  test('unauthenticated: status-context-forward guidance with the F6 re-auth seam action', () => {
    expect(recoveryGuidance('unauthenticated', true)).toEqual({
      message:
        'Review remote authentication settings and replace expired credentials before retrying. A restart alone may not fix authentication.',
      action: { label: 'Review authentication', kind: 'review-auth' },
    });
  });

  test('auth_retrying: transient auto-retry guidance pointing at proxy logs', () => {
    expect(recoveryGuidance('auth_retrying', true)).toEqual({
      message:
        'ToolHive is retrying token refresh automatically. Check proxy logs if this persists; it may later become Unauthenticated.',
      action: { label: 'View proxy logs', kind: 'proxy-logs' },
    });
  });

  test('unhealthy remote: wait guidance — health checks continue automatically, proxy-logs action only', () => {
    expect(recoveryGuidance('unhealthy', true)).toEqual({
      message: 'Remote health checks continue automatically. Check proxy logs if the server does not recover.',
      action: { label: 'View proxy logs', kind: 'proxy-logs' },
    });
  });

  test('unhealthy local: restart action guidance pointing at logs before retrying', () => {
    expect(recoveryGuidance('unhealthy', false)).toEqual({
      message: 'Local health checks failed and this server needs a restart. Review logs before retrying.',
      action: { label: 'View logs', kind: 'logs' },
    });
  });

  test('unhealthy local and remote get DISTINCT guidance (never inferred from the status alone)', () => {
    const local = recoveryGuidance('unhealthy', false);
    const remote = recoveryGuidance('unhealthy', true);
    expect(local.message).not.toEqual(remote.message);
    expect(local.action?.kind).toBe('logs');
    expect(remote.action?.kind).toBe('proxy-logs');
  });

  test.each(['error', 'unknown'])('%s: context-forward guidance pointing at logs', status => {
    expect(recoveryGuidance(status, false)).toEqual({
      message: 'Inspect the workload logs and configuration before retrying.',
      action: { label: 'View logs', kind: 'logs' },
    });
  });

  test('unknown status is NOT treated as running (no inference)', () => {
    const guidance = recoveryGuidance('unknown', false);
    expect(guidance.message).not.toContain('running');
  });

  test('policy_stopped: policy-forward guidance with the F5 configuration-review seam action', () => {
    expect(recoveryGuidance('policy_stopped', true)).toEqual({
      message:
        'Policy enforcement stopped this server. Review the policy reason and configuration; restarting without resolving policy may fail again.',
      action: { label: 'Review configuration', kind: 'review-configuration' },
    });
  });

  test.each(['starting', 'stopping', 'removing'])('%s: wait guidance with NO action button', status => {
    expect(recoveryGuidance(status, false)).toEqual({
      message: 'This operation is still in progress. Refresh status before taking another action.',
    });
  });

  test('ordinary stopped: neutral guidance with NO action button', () => {
    expect(recoveryGuidance('stopped', false)).toEqual({
      message: 'This server is stopped. Use Start from the Servers list when ready.',
    });
  });

  test('the stopped / policy_stopped split: policy_stopped never renders the ordinary-stop guidance', () => {
    const stopped = recoveryGuidance('stopped', false);
    const policy = recoveryGuidance('policy_stopped', false);
    expect(stopped.message).not.toContain('Policy');
    expect(policy.message).toContain('Policy enforcement stopped this server');
    expect(stopped.action).toBeUndefined();
    expect(policy.action?.kind).toBe('review-configuration');
  });

  test('running: neutral guidance pointing at logs', () => {
    expect(recoveryGuidance('running', true)).toEqual({
      message: 'Server is running. If connectivity fails, inspect MCP and proxy logs.',
      action: { label: 'View logs', kind: 'logs' },
    });
  });

  test('a status outside the v0.80.0 enum never claims the server is running', () => {
    const guidance = recoveryGuidance('hibernating', false);
    expect(guidance.message).not.toContain('running');
    expect(guidance.action?.kind).toBe('logs');
  });
});

describe('statusTone', () => {
  test('running is the only ok tone', () => {
    expect(statusTone('running')).toBe('ok');
  });

  test('the hard error status takes the distinct error tone (R01)', () => {
    expect(statusTone('error')).toBe('error');
  });

  test('the advisory attention statuses render the warning tone, never the error tone', () => {
    for (const status of ['unhealthy', 'unknown', 'unauthenticated', 'policy_stopped']) {
      expect(statusTone(status)).toBe('warning');
    }
  });

  test('ordinary stopped, transitioning and auth_retrying stay muted', () => {
    for (const status of ['stopped', 'starting', 'stopping', 'removing', 'auth_retrying']) {
      expect(statusTone(status)).toBe('');
    }
  });

  test('the stopped / policy_stopped tone split', () => {
    expect(statusTone('stopped')).toBe('');
    expect(statusTone('policy_stopped')).toBe('warning');
  });
});

describe('transportLabel', () => {
  test('shows both when the proxy mode differs from the configured transport (containers)', () => {
    expect(transportLabel({ transport_type: 'stdio', proxy_mode: 'streamable-http' })).toBe(
      'stdio · proxy streamable-http',
    );
  });

  test('collapses when the proxy mode equals the transport (remotes, direct transports)', () => {
    expect(transportLabel({ transport_type: 'streamable-http', proxy_mode: 'streamable-http' })).toBe(
      'streamable-http',
    );
  });

  test('shows whichever field is present when the other is missing', () => {
    expect(transportLabel({ transport_type: 'stdio' })).toBe('stdio');
    expect(transportLabel({ proxy_mode: 'streamable-http' })).toBe('streamable-http');
  });

  test('empty when both fields are missing', () => {
    expect(transportLabel({})).toBe('');
  });
});

describe('formatCreatedAt', () => {
  test('renders the captured wall clock with its local offset (fraction dropped)', () => {
    expect(formatCreatedAt('2026-12-01T13:47:12.645811+05:30')).toBe('2026-12-01 13:47:12 +05:30');
  });

  test('renders a negative offset as captured', () => {
    expect(formatCreatedAt('2026-12-01T08:47:12-08:00')).toBe('2026-12-01 08:47:12 -08:00');
  });

  test('renders Z as UTC', () => {
    expect(formatCreatedAt('2026-12-01T13:47:12Z')).toBe('2026-12-01 13:47:12 UTC');
  });

  test('accepts lowercase t/z separators (RFC 3339 allows them)', () => {
    expect(formatCreatedAt('2026-12-01t13:47:12z')).toBe('2026-12-01 13:47:12 UTC');
  });

  test('the offset is respected: same wall clock, different offsets render differently', () => {
    expect(formatCreatedAt('2026-12-01T13:47:12+05:30')).not.toBe(formatCreatedAt('2026-12-01T13:47:12Z'));
  });

  test('the offset is respected: the same instant renders the same parsed wall clock regardless of representation', () => {
    // 13:47:12+05:30 and 08:17:12Z are the same instant.
    const fromOffset = formatCreatedAt('2026-12-01T13:47:12+05:30');
    const fromUtc = formatCreatedAt('2026-12-01T08:17:12Z');
    expect(fromOffset).toBe('2026-12-01 13:47:12 +05:30');
    expect(fromUtc).toBe('2026-12-01 08:17:12 UTC');
  });

  test('renders from a real parse: an impossible date is rejected, not normalized', () => {
    expect(formatCreatedAt('2026-02-30T10:00:00Z')).toBeUndefined();
    expect(formatCreatedAt('2026-13-01T10:00:00Z')).toBeUndefined();
    expect(formatCreatedAt('2026-12-01T25:00:00Z')).toBeUndefined();
  });

  test('rejects timestamps without an explicit offset (never assumes UTC)', () => {
    expect(formatCreatedAt('2026-12-01T13:47:12')).toBeUndefined();
    expect(formatCreatedAt('2026-12-01 13:47:12')).toBeUndefined();
  });

  test('treats the Go zero-time sentinel as absent (never a real creation date)', () => {
    expect(formatCreatedAt('0001-01-01T00:00:00Z')).toBeUndefined();
  });

  test('undefined/empty input yields undefined', () => {
    expect(formatCreatedAt(undefined)).toBeUndefined();
    expect(formatCreatedAt('')).toBeUndefined();
    expect(formatCreatedAt('  ')).toBeUndefined();
  });
});

describe('filterLogLines', () => {
  test('a blank query passes every line through, order preserved', () => {
    expect(filterLogLines('INFO starting\nWARN timeout\nINFO ready', '')).toEqual({
      text: 'INFO starting\nWARN timeout\nINFO ready',
      matchCount: 3,
      lineCount: 3,
    });
  });

  test('matching is a case-insensitive substring per line, preserving order', () => {
    expect(filterLogLines('INFO starting\nWARN timeout\ninfo ready', 'InFo')).toEqual({
      text: 'INFO starting\ninfo ready',
      matchCount: 2,
      lineCount: 3,
    });
  });

  test('a query that matches nothing yields empty text but keeps the full line count', () => {
    expect(filterLogLines('alpha\nbeta\ngamma', 'zzz')).toEqual({ text: '', matchCount: 0, lineCount: 3 });
  });

  test('whitespace-only queries are treated as blank (no filtering)', () => {
    expect(filterLogLines('alpha\nbeta', '   ')).toEqual({ text: 'alpha\nbeta', matchCount: 2, lineCount: 2 });
  });

  test('empty logs yield empty text and zero lines for any query', () => {
    expect(filterLogLines('', 'x')).toEqual({ text: '', matchCount: 0, lineCount: 0 });
    expect(filterLogLines('', '')).toEqual({ text: '', matchCount: 0, lineCount: 0 });
  });

  test('a trailing newline does not count as an extra line', () => {
    expect(filterLogLines('alpha\nbeta\n', '')).toEqual({ text: 'alpha\nbeta', matchCount: 2, lineCount: 2 });
  });

  test('interior blank lines count as lines and never match a non-blank query', () => {
    expect(filterLogLines('alpha\n\nbeta', 'alpha')).toEqual({ text: 'alpha', matchCount: 1, lineCount: 3 });
  });
});

describe('detail copy constants', () => {
  test('matches the locked mockup wording', () => {
    expect(NO_STATUS_CONTEXT).toBe('No additional status context available.');
    expect(UPSTREAM_UNAVAILABLE).toBe('Unavailable');
  });
});
