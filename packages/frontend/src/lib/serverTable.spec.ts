import { describe, expect, test } from 'vitest';
import type { Workload } from '/@shared/src/types';
import {
  STATUS_FILTER_EMPTY_LABELS,
  STATUS_FILTER_LABELS,
  bulkStartEligible,
  filterWorkloads,
  formatStatus,
  parseServerQuery,
  searchValueForStatus,
  sortWorkloads,
  workloadImage,
  workloadType,
} from './serverTable';

const w = (name: string, status = 'running', extra: Partial<Workload> = {}): Workload => ({
  name,
  package: `img/${name}`,
  status,
  url: `http://127.0.0.1:1/${name}`,
  group: 'default',
  ...extra,
});

const remote = (name: string, status = 'running', extra: Partial<Workload> = {}): Workload =>
  w(name, status, { remote: true, package: 'remote', url: `http://127.0.0.1:2/${name}`, ...extra });

const allQuery = { status: 'all' as const, type: 'all' as const, group: 'all', text: '' };

describe('parseServerQuery', () => {
  test('empty and plain text parse to the All tab with text preserved', () => {
    expect(parseServerQuery('')).toEqual({ text: '', status: 'all', statusCount: 0 });
    expect(parseServerQuery('kube')).toEqual({ text: 'kube', status: 'all', statusCount: 0 });
  });

  test('extracts a recognized token and strips it from the text', () => {
    expect(parseServerQuery('is:stopped')).toEqual({ text: '', status: 'stopped', statusCount: 1 });
    expect(parseServerQuery('kube is:running')).toEqual({ text: 'kube', status: 'running', statusCount: 1 });
    expect(parseServerQuery('is:attention kube')).toEqual({ text: 'kube', status: 'attention', statusCount: 1 });
  });

  test('recognizes uppercase tokens case-insensitively', () => {
    expect(parseServerQuery('IS:Running').status).toBe('running');
  });

  test('does not treat partial or unknown tokens as status tokens', () => {
    expect(parseServerQuery('is:runnin').status).toBe('all');
    expect(parseServerQuery('is:paused').status).toBe('all');
    expect(parseServerQuery('is:runnin').text).toBe('is:runnin');
  });

  test('contradictory tokens keep only the last as status and count all of them', () => {
    expect(parseServerQuery('is:running is:stopped')).toEqual({
      text: '',
      status: 'stopped',
      statusCount: 2,
    });
    expect(parseServerQuery('a is:running b is:attention c')).toEqual({
      text: 'a b c',
      status: 'attention',
      statusCount: 2,
    });
  });

  test('token only matches on word boundaries, not inside longer words', () => {
    expect(parseServerQuery('xis:running').status).toBe('all');
  });
});

describe('searchValueForStatus', () => {
  test('selecting a tab adds its token while preserving ordinary text', () => {
    expect(searchValueForStatus('', 'running')).toBe('is:running');
    expect(searchValueForStatus('kube', 'running')).toBe('kube is:running');
    expect(searchValueForStatus('kube is:stopped', 'attention')).toBe('kube is:attention');
  });

  test('selecting All removes the token but keeps ordinary text', () => {
    expect(searchValueForStatus('kube is:running', 'all')).toBe('kube');
    expect(searchValueForStatus('is:running', 'all')).toBe('');
  });
});

describe('taxonomy via filterWorkloads', () => {
  const rows = [
    w('run', 'running'),
    w('start', 'starting'),
    w('stop', 'stopping'),
    w('remove', 'removing'),
    w('stopped', 'stopped'),
    w('err', 'error'),
    w('unhealthy', 'unhealthy'),
    w('unknown', 'unknown'),
    w('unauth', 'unauthenticated'),
    w('retry', 'auth_retrying'),
    w('policy', 'policy_stopped'),
  ];

  test('running tab matches exactly running', () => {
    expect(filterWorkloads(rows, { ...allQuery, status: 'running' }).map(r => r.name)).toEqual(['run']);
  });

  test('transitioning tab covers starting, stopping and removing', () => {
    expect(filterWorkloads(rows, { ...allQuery, status: 'transitioning' }).map(r => r.name)).toEqual([
      'start',
      'stop',
      'remove',
    ]);
  });

  test('stopped tab is exactly stopped — policy_stopped is excluded', () => {
    expect(filterWorkloads(rows, { ...allQuery, status: 'stopped' }).map(r => r.name)).toEqual(['stopped']);
  });

  test('attention tab covers error, unhealthy, unknown, unauthenticated, auth_retrying and policy_stopped', () => {
    expect(filterWorkloads(rows, { ...allQuery, status: 'attention' }).map(r => r.name)).toEqual([
      'err',
      'unhealthy',
      'unknown',
      'unauth',
      'retry',
      'policy',
    ]);
  });

  test('type filter uses the remote flag only', () => {
    const rows2 = [w('local'), remote('far')];
    expect(filterWorkloads(rows2, { ...allQuery, type: 'local' }).map(r => r.name)).toEqual(['local']);
    expect(filterWorkloads(rows2, { ...allQuery, type: 'remote' }).map(r => r.name)).toEqual(['far']);
  });

  test('group filter matches the exact group name', () => {
    const rows2 = [w('a'), w('b', 'running', { group: 'engineering' })];
    expect(filterWorkloads(rows2, { ...allQuery, group: 'engineering' }).map(r => r.name)).toEqual(['b']);
  });

  test('text search matches name, group, type and image/upstream and ignores status tokens', () => {
    const rows2 = [w('kubernetes-server'), remote('docs-remote'), w('other', 'running', { group: 'engineering' })];
    expect(filterWorkloads(rows2, { ...allQuery, text: 'kube' }).map(r => r.name)).toEqual(['kubernetes-server']);
    expect(filterWorkloads(rows2, { ...allQuery, text: 'remote' }).map(r => r.name)).toEqual(['docs-remote']);
    expect(filterWorkloads(rows2, { ...allQuery, text: 'engineering' }).map(r => r.name)).toEqual(['other']);
    expect(filterWorkloads(rows2, { ...allQuery, text: 'img/kubernetes-server' }).map(r => r.name)).toEqual([
      'kubernetes-server',
    ]);
  });
});

describe('display helpers', () => {
  test('workloadType derives Local container vs Remote from the remote flag only', () => {
    expect(workloadType(w('a'))).toBe('Local container');
    expect(workloadType(remote('b'))).toBe('Remote');
    // Never infer remote-ness from package or labels.
    expect(workloadType(w('c', 'running', { package: 'remote' }))).toBe('Local container');
  });

  test('workloadImage shows package for containers and the proxy url for remotes', () => {
    expect(workloadImage(w('a'))).toBe('img/a');
    expect(workloadImage(remote('b'))).toBe('http://127.0.0.1:2/b');
  });

  test('formatStatus only replaces underscores; it never remaps values', () => {
    expect(formatStatus('auth_retrying')).toBe('auth retrying');
    expect(formatStatus('policy_stopped')).toBe('policy stopped');
    expect(formatStatus('running')).toBe('running');
    expect(formatStatus('weird_new_status')).toBe('weird new status');
  });

  test('status filter labels match the mockup copy', () => {
    expect(STATUS_FILTER_LABELS).toEqual({
      all: 'All',
      running: 'Running',
      transitioning: 'Starting / stopping',
      stopped: 'Stopped',
      attention: 'Needs attention',
    });
    expect(STATUS_FILTER_EMPTY_LABELS).toEqual({
      running: 'running',
      transitioning: 'starting or stopping',
      stopped: 'stopped',
      attention: 'servers needing attention',
    });
  });
});

describe('sortWorkloads', () => {
  const rows = [
    w('beta', 'running', { group: 'default' }),
    w('Alpha', 'running', { group: 'engineering' }),
    remote('gamma-remote'),
  ];

  test('sorts by name ascending by default and is case-insensitive', () => {
    expect(sortWorkloads(rows, 'name', 'asc').map(r => r.name)).toEqual(['Alpha', 'beta', 'gamma-remote']);
  });

  test('descending reverses the order', () => {
    expect(sortWorkloads(rows, 'name', 'desc').map(r => r.name)).toEqual(['gamma-remote', 'beta', 'Alpha']);
  });

  test('sorts by type, group and image columns', () => {
    // beta and Alpha share the type value, so the stable sort keeps their original order.
    expect(sortWorkloads(rows, 'source', 'asc').map(r => r.name)).toEqual(['beta', 'Alpha', 'gamma-remote']);
    expect(sortWorkloads(rows, 'source', 'desc').map(r => r.name)).toEqual(['gamma-remote', 'beta', 'Alpha']);
    expect(sortWorkloads(rows, 'group', 'desc').map(r => r.name)).toEqual(['Alpha', 'beta', 'gamma-remote']);
    // The remote's proxy URL sorts before the img/* packages.
    expect(sortWorkloads(rows, 'image', 'asc').map(r => r.name)).toEqual(['gamma-remote', 'Alpha', 'beta']);
  });

  test('does not mutate the input list', () => {
    const copy = [...rows];
    sortWorkloads(rows, 'name', 'desc');
    expect(rows.map(r => r.name)).toEqual(copy.map(r => r.name));
  });
});

describe('bulkStartEligible', () => {
  const rows = [
    w('running'),
    w('starting', 'starting'),
    w('stopped', 'stopped'),
    w('unhealthy', 'unhealthy'),
    remote('unauth', 'unauthenticated'),
    w('policy', 'policy_stopped'),
  ];

  test('selects every workload except Running and Starting, including Unhealthy and Unauthenticated', () => {
    const selected = rows.map(r => r.name);
    expect(bulkStartEligible(rows, selected).map(r => r.name)).toEqual(['stopped', 'unhealthy', 'unauth', 'policy']);
  });

  test('only counts workloads that are actually selected', () => {
    expect(bulkStartEligible(rows, ['stopped', 'unhealthy']).map(r => r.name)).toEqual(['stopped', 'unhealthy']);
    expect(bulkStartEligible(rows, [])).toEqual([]);
  });

  test('ignores selected names that no longer exist', () => {
    expect(bulkStartEligible(rows, ['ghost', 'stopped']).map(r => r.name)).toEqual(['stopped']);
  });
});
