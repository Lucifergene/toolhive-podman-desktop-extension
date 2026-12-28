import { describe, expect, test } from 'vitest';
import {
  LIVE_WORKLOADS,
  LIVE_WORKLOAD_CONFIGS,
  LIVE_WORKLOAD_EXPORTS,
  MOCK_GROUPS,
  MOCK_LOGS,
  MOCK_PROXY_LOGS,
  MOCK_REGISTRY_AUTH_STATUS,
  MOCK_REGISTRY_AUTH_CONFIGURED,
  MOCK_REGISTRY_SERVERS,
  MOCK_SECRET_KEYS,
  MOCK_SERVER_INFO,
  MOCKUP_REMOTE_UPSTREAM_URLS,
  MOCKUP_WORKLOADS,
  mockWorkloads,
} from './fixtures';
import { MOCKUP_WORKLOAD_CONFIGS } from './fixtures/workload-configs';
import { CONTRACTS, isTransitioningStatus, isZeroTimestamp, needsAttentionStatus } from '/@shared/src/types';

/** sonarjs-friendly alphabetical sort for expectation comparisons. */
const alphabetical = (values: string[]): string[] => [...values].sort((a, b) => a.localeCompare(b));

/** RFC 3339 with a non-UTC local offset, as thv marshals created_at on the file-status path. */
const hasLocalOffset = (value: string | undefined): boolean =>
  typeof value === 'string' && /[+-]\d{2}:\d{2}$/.test(value) && !value.endsWith('Z');

describe('MOCKUP_WORKLOADS (the 12 locked-mockup examples)', () => {
  test('has the 12 mockup rows with their exact names', () => {
    expect(MOCKUP_WORKLOADS.map(w => w.name)).toEqual([
      'atlassian',
      'github',
      'kubernetes-server',
      'playwright',
      'docs-remote',
      'metrics-remote',
      'new-server',
      'stopping-server',
      'removing-server',
      'legacy-server',
      'policy-server',
      'mystery-server',
    ]);
  });

  test('covers the full 11-value status enum', () => {
    const statuses = new Set(MOCKUP_WORKLOADS.map(w => w.status));
    expect(alphabetical([...statuses])).toEqual(alphabetical([...CONTRACTS.workloadStatuses]));
  });

  test('started_at is always the zero-time sentinel, including on running workloads', () => {
    for (const workload of MOCKUP_WORKLOADS) {
      expect(workload.started_at).toBe(CONTRACTS.zeroTimestampSentinel);
      expect(isZeroTimestamp(workload.started_at)).toBe(true);
    }
    expect(MOCKUP_WORKLOADS.find(w => w.status === 'running')?.started_at).toBe('0001-01-01T00:00:00Z');
  });

  test('created_at carries a local timezone offset, never UTC', () => {
    for (const workload of MOCKUP_WORKLOADS) {
      expect(hasLocalOffset(workload.created_at)).toBe(true);
    }
  });

  test('remote rows: package "remote", remote: true, raw toolhive labels', () => {
    const remotes = MOCKUP_WORKLOADS.filter(w => w.remote === true);
    expect(alphabetical(remotes.map(w => w.name))).toEqual(
      alphabetical(['github', 'docs-remote', 'metrics-remote', 'removing-server', 'policy-server', 'mystery-server']),
    );
    expect(remotes).toHaveLength(6);
    for (const workload of remotes) {
      expect(workload.package).toBe('remote');
      expect(workload.labels?.toolhive).toBe('true');
      expect(workload.labels?.['toolhive-name']).toBe(workload.name);
      expect(workload.labels?.['toolhive-port']).toBe(String(workload.port));
      expect(workload.transport_type).toBe('streamable-http');
    }
  });

  test('container rows carry filtered OCI labels with no toolhive* bookkeeping keys', () => {
    const containers = MOCKUP_WORKLOADS.filter(w => w.remote !== true);
    expect(containers).toHaveLength(6);
    for (const workload of containers) {
      expect(workload.transport_type).toBe('stdio');
      expect(Object.keys(workload.labels ?? {}).some(key => key.startsWith('toolhive'))).toBe(false);
    }
  });

  test('a group other than default is present', () => {
    const groups = new Set(MOCKUP_WORKLOADS.map(w => w.group));
    expect(groups.has('engineering')).toBe(true);
    expect(groups.has('default')).toBe(true);
  });

  test('attention and transitioning states carry status_context strings', () => {
    for (const workload of MOCKUP_WORKLOADS) {
      if (needsAttentionStatus(workload.status) || isTransitioningStatus(workload.status)) {
        expect(typeof workload.status_context).toBe('string');
      }
    }
  });

  test('status_context values match the locked mockup copy', () => {
    const byName = new Map(MOCKUP_WORKLOADS.map(w => [w.name, w]));
    expect(byName.get('atlassian')?.status_context).toBe('Local workload health check failed; restart required.');
    expect(byName.get('github')?.status_context).toBe('Remote server rejected authentication; update credentials.');
    expect(byName.get('docs-remote')?.status_context).toBe('Token refresh is retrying automatically.');
    expect(byName.get('policy-server')?.status_context).toBe('Stopped by policy enforcement.');
    expect(byName.get('mystery-server')?.status_context).toBe(
      'ToolHive could not determine the current workload state.',
    );
  });

  test('upstream remote URLs live in MOCKUP_REMOTE_UPSTREAM_URLS, not in the list rows', () => {
    expect(MOCKUP_REMOTE_UPSTREAM_URLS.github).toBe('https://mcp.example.test/github');
    for (const workload of MOCKUP_WORKLOADS) {
      if (workload.remote === true) {
        expect(workload.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
        expect(workload.url).not.toContain('example.test');
      }
    }
  });
});

describe('LIVE_WORKLOADS (the payload spike capture)', () => {
  test('reproduces the 9 captured workloads with their observed statuses', () => {
    expect(LIVE_WORKLOADS.map(w => [w.name, w.status])).toEqual([
      ['plotting', 'unhealthy'],
      ['slack', 'running'],
      ['atlassian', 'running'],
      ['google-workspace', 'running'],
      ['github', 'running'],
      ['playwright', 'stopped'],
      ['kubernetes-server', 'error'],
      ['context7', 'stopped'],
      ['exa', 'running'],
    ]);
  });

  test('attention examples carry the captured status_context strings', () => {
    const byName = new Map(LIVE_WORKLOADS.map(w => [w.name, w]));
    expect(byName.get('plotting')?.status_context).toBe(
      'workload status mismatch: file indicates running, but runtime shows stopped',
    );
    expect(byName.get('kubernetes-server')?.status_context).toContain('Cannot connect to the Docker daemon');
  });

  test('remotes context7 and exa: package "remote", remote true, raw toolhive labels', () => {
    const remotes = LIVE_WORKLOADS.filter(w => w.remote === true);
    expect(remotes.map(w => w.name)).toEqual(['context7', 'exa']);
    for (const workload of remotes) {
      expect(workload.package).toBe('remote');
      expect(workload.labels?.toolhive).toBe('true');
      expect(workload.labels?.['toolhive-basename']).toBe(workload.name);
    }
  });

  test('container labels are the filtered set: no toolhive* keys', () => {
    for (const workload of LIVE_WORKLOADS.filter(w => w.remote !== true)) {
      expect(Object.keys(workload.labels ?? {}).some(key => key.startsWith('toolhive'))).toBe(false);
    }
  });

  test('started_at is the zero sentinel on all 9; created_at uses the captured +05:30 offset', () => {
    for (const workload of LIVE_WORKLOADS) {
      expect(workload.started_at).toBe('0001-01-01T00:00:00Z');
      expect(workload.created_at).toMatch(/\+05:30$/);
    }
  });
});

describe('registry fixtures', () => {
  test('nine entries match the mockup catalog count, reached without any collection entry', () => {
    expect(MOCK_REGISTRY_SERVERS).toHaveLength(9);
    // F3-01: collections are unreachable at v0.80.0 — every entry is a real server
    // (exactly one of image / url), never a collection-like grouping.
    for (const server of MOCK_REGISTRY_SERVERS) {
      expect(server.image !== undefined).not.toBe(server.url !== undefined);
    }
  });

  test('the documentation remote mirrors the mockup concept with the live capture', () => {
    const docs = MOCK_REGISTRY_SERVERS.find(s => s.name === 'io.github.stacklok/toolhive-doc-mcp-remote');
    expect(docs).toMatchObject({
      title: 'ToolHive Docs (Remote)',
      description: expect.stringContaining('Search ToolHive docs'),
      url: 'https://toolhive-doc-mcp.stacklok.com/mcp',
      tier: 'Official',
      status: 'Active',
      transport: 'streamable-http',
    });
  });

  test('tiers and statuses stay within the live value domains', () => {
    for (const server of MOCK_REGISTRY_SERVERS) {
      expect(['Official', 'Community']).toContain(server.tier);
      expect(['Active', 'Deprecated']).toContain(server.status);
    }
    expect(MOCK_REGISTRY_SERVERS.some(s => s.tier === 'Official')).toBe(true);
    expect(MOCK_REGISTRY_SERVERS.some(s => s.status === 'Deprecated')).toBe(true);
  });

  test('remote entries carry the upstream URL; container entries carry an image', () => {
    for (const server of MOCK_REGISTRY_SERVERS) {
      if (server.url !== undefined) {
        expect(server.image).toBeUndefined();
        expect(server.url).toMatch(/^https:\/\//);
      } else {
        expect(server.image).toMatch(/^[a-z0-9./-]+:[\w.-]+$/);
      }
    }
  });

  test('metadata carries stars and last_updated only', () => {
    const filesystem = MOCK_REGISTRY_SERVERS.find(s => s.name === 'io.github.stacklok/filesystem');
    expect(filesystem?.metadata).toEqual({ stars: 89916, last_updated: '2026-08-28T04:52:41Z' });
    expect(filesystem?.tags).toContain('filesystem');
  });
});

describe('groups, server state and config fixtures', () => {
  test('default group carries the four live-registered clients; engineering exercises plugins/skills', () => {
    expect(MOCK_GROUPS).toEqual([
      { name: 'default', registered_clients: ['claude-code', 'codex', 'vscode', 'opencode'] },
      {
        name: 'engineering',
        registered_clients: ['vscode'],
        plugins: ['policy-checker'],
        skills: ['compliance-skill'],
      },
    ]);
  });

  test('server info is thv v0.80.0 with every capability advertised true', () => {
    expect(MOCK_SERVER_INFO.thvVersion).toBe('v0.80.0');
    expect(MOCK_SERVER_INFO.mode).toBe('spawned');
    // The captured spawn socket: Settings' Connection & startup renders its
    // conditional Socket path row from this value.
    // eslint-disable-next-line sonarjs/publicly-writable-directories -- literal fixture value asserted on, never written to disk.
    expect(MOCK_SERVER_INFO.socketPath).toBe('/tmp/toolhive-ext-501.sock');
    expect(MOCK_SERVER_INFO.capabilities).toEqual({
      packages: true,
      secrets: true,
      volumes: true,
      networkProfiles: true,
      podmanHostAccess: true,
      workloadEdit: true,
      groups: true,
      remoteAuth: true,
      registryAuth: true,
    });
  });

  test('exa config echo matches the captured run-config payload', () => {
    const exa = LIVE_WORKLOAD_CONFIGS.exa;
    expect(exa).toMatchObject({
      name: 'exa',
      image: 'https://mcp.exa.ai/mcp',
      url: 'https://mcp.exa.ai/mcp',
      proxy_port: 12544,
      transport: 'streamable-http',
      network_isolation: true,
      group: 'default',
      secrets: [],
      volumes: [],
    });
    expect(exa.oauth_config?.callback_port).toBe(8666);
    expect(exa.tools).toBeNull();
    expect(exa.tools_override).toBeNull();
    expect(exa.env_vars).toEqual({ FASTMCP_PORT: '44838', MCP_PORT: '44838', MCP_TRANSPORT: 'streamable-http' });
  });

  test('github config echo carries the secret REFERENCE, never a value', () => {
    const github = LIVE_WORKLOAD_CONFIGS.github;
    expect(github.secrets).toEqual([{ name: 'github', target: 'GITHUB_PERSONAL_ACCESS_TOKEN' }]);
    expect(JSON.stringify(github)).not.toContain('ghp_');
  });

  test('registry auth fixtures mirror the live envelope; secret keys match the live store', () => {
    // Live-probed none state, extended with the source fields upstream registryInfo always
    // carries (RG story): built-in default registry, empty source, no auth_config.
    expect(MOCK_REGISTRY_AUTH_STATUS).toEqual({
      auth_status: 'none',
      auth_type: '',
      registry_name: 'default',
      registry_type: 'default',
      registry_source: '',
    });
    expect(MOCK_REGISTRY_AUTH_CONFIGURED.auth_config).toMatchObject({
      client_id: 'registry-app',
      issuer: 'https://accounts.example.test',
    });
    expect(MOCK_REGISTRY_AUTH_CONFIGURED.auth_status).toBe('configured');
    expect(MOCK_SECRET_KEYS).toEqual(['github']);
  });

  test('log fixtures exist and exports are opaque blobs', () => {
    expect(MOCK_LOGS.github.name).toBe('github');
    expect(MOCK_LOGS.github.logs).toContain('GitHub MCP Server starting');
    expect(MOCK_PROXY_LOGS.github.logs).toContain('proxy listening');
    const exported = LIVE_WORKLOAD_EXPORTS.exa as Record<string, unknown>;
    expect(exported.name).toBe('exa');
  });

  test('mockWorkloads(dataset) selects the dataset', () => {
    expect(mockWorkloads('mockup')).toBe(MOCKUP_WORKLOADS);
    expect(mockWorkloads('live')).toBe(LIVE_WORKLOADS);
  });
});

describe('MOCKUP_WORKLOAD_CONFIGS (synthetic echoes for the mockup dataset, VP-A)', () => {
  test('covers every mockup workload by name', () => {
    expect(alphabetical(Object.keys(MOCKUP_WORKLOAD_CONFIGS))).toEqual(alphabetical(MOCKUP_WORKLOADS.map(w => w.name)));
  });

  test('entries stay consistent with their list rows: name, group, proxy port, transport', () => {
    for (const workload of MOCKUP_WORKLOADS) {
      const config = MOCKUP_WORKLOAD_CONFIGS[workload.name];
      expect(config.name).toBe(workload.name);
      expect(config.group).toBe(workload.group);
      expect(config.proxy_port).toBe(workload.port);
      expect(config.transport).toBe(workload.remote === true ? 'streamable-http' : 'stdio');
    }
  });

  test('remotes echo the mockup upstream URL; containers echo their image reference', () => {
    for (const workload of MOCKUP_WORKLOADS) {
      const config = MOCKUP_WORKLOAD_CONFIGS[workload.name];
      if (workload.remote === true) {
        expect(config.url).toBe(MOCKUP_REMOTE_UPSTREAM_URLS[workload.name]);
      } else {
        expect(config.image).toBe(workload.package);
      }
    }
  });

  test('secret entries are store references {name, target} only — never raw values', () => {
    for (const config of Object.values(MOCKUP_WORKLOAD_CONFIGS)) {
      for (const secret of config.secrets ?? []) {
        expect(alphabetical(Object.keys(secret))).toEqual(['name', 'target']);
      }
    }
    expect(JSON.stringify(MOCKUP_WORKLOAD_CONFIGS)).not.toMatch(/ghp_[0-9A-Za-z]+/);
  });

  test('exercises every rendered collection, and the honest None states stay reachable', () => {
    const all = Object.values(MOCKUP_WORKLOAD_CONFIGS);
    expect(all.some(c => Object.keys(c.env_vars ?? {}).length > 0)).toBe(true);
    expect(all.some(c => (c.secrets ?? []).length > 0)).toBe(true);
    expect(all.some(c => (c.volumes ?? []).length > 0)).toBe(true);
    expect(all.some(c => Object.keys(c.env_vars ?? {}).length === 0)).toBe(true);
    expect(all.some(c => (c.secrets ?? []).length === 0)).toBe(true);
    expect(all.some(c => (c.volumes ?? []).length === 0)).toBe(true);
  });
});
