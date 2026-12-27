import { describe, expect, test } from 'vitest';
import {
  CONTRACTS,
  WARNING_STATUSES,
  isStoppedStatus,
  isTransitioningStatus,
  isZeroTimestamp,
  needsAttentionStatus,
} from './types';

const ALL_STATUSES = [...CONTRACTS.workloadStatuses];

describe('status taxonomy helpers', () => {
  test('transitioning is exactly starting/stopping/removing', () => {
    for (const status of ALL_STATUSES) {
      expect(isTransitioningStatus(status)).toBe(
        status === 'starting' || status === 'stopping' || status === 'removing',
      );
    }
  });

  test('needsAttention is exactly the six attention statuses', () => {
    const attention = ['error', 'unhealthy', 'unknown', 'unauthenticated', 'auth_retrying', 'policy_stopped'];
    for (const status of ALL_STATUSES) {
      expect(needsAttentionStatus(status)).toBe(attention.includes(status));
    }
  });

  test('warning-tone statuses are the single source: exactly the attention set minus auth_retrying', () => {
    for (const status of ALL_STATUSES) {
      expect(WARNING_STATUSES.has(status)).toBe(needsAttentionStatus(status) && status !== 'auth_retrying');
    }
    // Deliberate exclusions (mockup fidelity): auto-recovery stays muted, ordinary stop is not a warning.
    expect(WARNING_STATUSES.has('auth_retrying')).toBe(false);
    expect(WARNING_STATUSES.has('stopped')).toBe(false);
  });

  test('ordinary stopped excludes policy_stopped', () => {
    expect(isStoppedStatus('stopped')).toBe(true);
    expect(isStoppedStatus('policy_stopped')).toBe(false);
    for (const status of ALL_STATUSES) {
      if (status !== 'stopped') expect(isStoppedStatus(status)).toBe(false);
    }
  });

  test('every enum value lands in exactly one primary bucket (running/transitioning/stopped/attention)', () => {
    for (const status of ALL_STATUSES) {
      const buckets = [
        status === 'running',
        isTransitioningStatus(status),
        isStoppedStatus(status),
        needsAttentionStatus(status),
      ].filter(Boolean);
      expect(buckets).toHaveLength(1);
    }
  });

  test('classifies exact backend status only: no inference, no case folding', () => {
    expect(isTransitioningStatus('Running')).toBe(false);
    expect(isTransitioningStatus(' startING ')).toBe(false);
    expect(needsAttentionStatus('RUNNING')).toBe(false);
    expect(isStoppedStatus('Stopped')).toBe(false);
    expect(isTransitioningStatus('')).toBe(false);
    expect(needsAttentionStatus('stopped-with-error-context')).toBe(false);
  });
});

describe('isZeroTimestamp', () => {
  test('treats the thv zero-time sentinel as null', () => {
    expect(isZeroTimestamp(CONTRACTS.zeroTimestampSentinel)).toBe(true);
    expect(isZeroTimestamp('0001-01-01T00:00:00Z')).toBe(true);
  });

  test('does not hide real timestamps or absent values', () => {
    expect(isZeroTimestamp('2026-12-27T04:20:48.643487Z')).toBe(false);
    expect(isZeroTimestamp('2026-12-23T00:59:12.361299+05:30')).toBe(false);
    expect(isZeroTimestamp(undefined)).toBe(false);
    expect(isZeroTimestamp('')).toBe(false);
  });

  test('sentinel is the exact Go zero-time encoding (offset variants are not the sentinel)', () => {
    // Go marshals time.Time{} as the UTC form; a same-instant non-UTC spelling is not what thv emits.
    expect(isZeroTimestamp('0001-01-01T00:00:00+05:30')).toBe(false);
    expect(isZeroTimestamp('0001-01-01T05:30:00+05:30')).toBe(false);
  });
});
