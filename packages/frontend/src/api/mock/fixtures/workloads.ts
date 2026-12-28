import type { Workload } from '/@shared/src/types';

/**
 * Fixture workloads for the fixture-backed mock API client.
 *
 * Two datasets, both realistic per the payload spike
 * (docs/research/2026-12-27-thv-workload-payload-spike.md, verified 2026-12-27 on thv v0.80.0,
 * commit 66e87580bdb6f09567284c303f450b1ac643016f):
 *
 * - `MOCKUP_WORKLOADS` mirrors the locked mockup's 12 lifecycle/attention examples
 *   (docs/design/toolhive-ui/index.html) — names, statuses, status contexts, sources and groups
 *   follow the mockup, while every payload field follows the spike's captured shapes:
 *   `started_at` is always the zero-time sentinel, `created_at` carries a local offset (+05:30),
 *   remote rows have `package: "remote"`, `remote: true` and RAW `toolhive*` bookkeeping labels
 *   (never user metadata), and container rows carry filtered OCI image labels.
 *   The seven statuses the read-only spike could not observe live (starting, stopping, removing,
 *   unknown, unauthenticated, auth_retrying, policy_stopped — spike §9) are synthesized from the
 *   enum, not from live captures.
 *
 * - `LIVE_WORKLOADS` reproduces the 9 workloads the spike captured verbatim from
 *   GET /api/v1beta/workloads?all=true (§2), for UI work against realistic data.
 */

/** The Go zero-time sentinel thv v0.80.0 always emits in list responses. */
const ZERO_STARTED_AT = '0001-01-01T00:00:00Z';

/** Raw `toolhive*` bookkeeping labels the unfiltered remote path carries (spike §3, labels row). */
const remoteLabels = (name: string, port: number): Record<string, string> => ({
  toolhive: 'true',
  'toolhive-basename': name,
  'toolhive-name': name,
  'toolhive-port': String(port),
  'toolhive-transport': 'streamable-http',
});

const local = (
  name: string,
  image: string,
  status: Workload['status'],
  port: number,
  created_at: string,
  labels: Record<string, string>,
  group: string,
  status_context?: string,
): Workload => ({
  name,
  package: image,
  url: `http://127.0.0.1:${port}/mcp`,
  port,
  transport_type: 'stdio',
  proxy_mode: 'streamable-http',
  status,
  status_context,
  created_at,
  labels,
  group,
  started_at: ZERO_STARTED_AT,
});

const remote = (
  name: string,
  status: Workload['status'],
  port: number,
  created_at: string,
  group: string,
  status_context?: string,
): Workload => ({
  name,
  package: 'remote',
  url: `http://127.0.0.1:${port}/mcp`,
  port,
  transport_type: 'streamable-http',
  proxy_mode: 'streamable-http',
  status,
  status_context,
  created_at,
  labels: remoteLabels(name, port),
  group,
  remote: true,
  started_at: ZERO_STARTED_AT,
});

/**
 * The locked mockup's 12 lifecycle/attention examples (11 distinct statuses; Unhealthy appears
 * twice — one local, one remote). Upstream remote URLs are NOT in the list payload (spike D1);
 * the illustrative mockup URLs live in MOCKUP_REMOTE_UPSTREAM_URLS for the config echo instead.
 */
export const MOCKUP_WORKLOADS: Workload[] = [
  local(
    'atlassian',
    'ghcr.io/sooperset/mcp-atlassian:0.24.8',
    'unhealthy',
    18907,
    '2026-12-01T13:47:12.645811+05:30',
    {
      'org.opencontainers.image.description': 'MCP server for Atlassian tools (Confluence, Jira)',
      'org.opencontainers.image.licenses': 'MIT',
      'org.opencontainers.image.source': 'https://github.com/sooperset/mcp-atlassian',
      'org.opencontainers.image.title': 'mcp-atlassian',
      'org.opencontainers.image.url': 'https://github.com/sooperset/mcp-atlassian',
      'org.opencontainers.image.version': '0.24.8',
    },
    'default',
    'Local workload health check failed; restart required.',
  ),
  remote(
    'github',
    'unauthenticated',
    13700,
    '2026-12-27T22:20:12.522020+05:30',
    'engineering',
    'Remote server rejected authentication; update credentials.',
  ),
  local(
    'kubernetes-server',
    'ghcr.io/containers/kubernetes-mcp-server:latest',
    'running',
    64397,
    '2026-12-01T16:47:49.260058+05:30',
    {
      'io.modelcontextprotocol.server.name': 'io.github.containers/kubernetes-mcp-server',
      'org.opencontainers.image.description':
        'The Universal Base Image Minimal is a stripped down image that uses microdnf as a package manager.',
      'org.opencontainers.image.title': 'kubernetes-mcp-server',
      'org.opencontainers.image.vendor': 'Red Hat, Inc.',
    },
    'engineering',
  ),
  local(
    'playwright',
    'mcr.microsoft.com/playwright/mcp:latest',
    'stopped',
    60045,
    '2026-12-01T14:48:56.230607+05:30',
    { 'org.opencontainers.image.version': '24.04' },
    'default',
  ),
  remote(
    'docs-remote',
    'auth_retrying',
    43127,
    '2026-12-20T10:02:41.396311+05:30',
    'engineering',
    'Token refresh is retrying automatically.',
  ),
  remote(
    'metrics-remote',
    'unhealthy',
    39821,
    '2026-12-18T08:15:03.511940+05:30',
    'default',
    'Remote server failed health checks; retrying health checks.',
  ),
  local(
    'new-server',
    'ghcr.io/example/new-server:latest',
    'starting',
    35291,
    '2026-12-27T23:31:02.712305+05:30',
    { 'org.opencontainers.image.title': 'new-server' },
    'default',
    'Workload is starting.',
  ),
  local(
    'stopping-server',
    'ghcr.io/example/worker:latest',
    'stopping',
    41288,
    '2026-12-14T19:44:37.018262+05:30',
    { 'org.opencontainers.image.title': 'worker' },
    'engineering',
    'Stop operation is in progress.',
  ),
  remote(
    'removing-server',
    'removing',
    37540,
    '2026-12-05T12:26:09.840517+05:30',
    'default',
    'Removal is in progress.',
  ),
  local(
    'legacy-server',
    'ghcr.io/example/legacy-server:1.0',
    'error',
    28814,
    '2026-12-02T09:12:55.407381+05:30',
    { 'org.opencontainers.image.title': 'legacy-server', 'org.opencontainers.image.version': '1.0' },
    'default',
    'Workload operation failed; inspect details or logs.',
  ),
  remote(
    'policy-server',
    'policy_stopped',
    33466,
    '2026-12-09T15:58:21.209944+05:30',
    'engineering',
    'Stopped by policy enforcement.',
  ),
  remote(
    'mystery-server',
    'unknown',
    30917,
    '2026-12-11T21:07:48.633072+05:30',
    'default',
    'ToolHive could not determine the current workload state.',
  ),
];

/**
 * The mockup's illustrative upstream URLs for the remote rows. The list payload cannot carry
 * them (package is the literal "remote"); the config echo (GET /workloads/{name}) is where the
 * upstream URL appears — spike D1. Used only for synthesized config echoes.
 */
export const MOCKUP_REMOTE_UPSTREAM_URLS: Record<string, string> = {
  github: 'https://mcp.example.test/github',
  'docs-remote': 'https://mcp.example.test/docs',
  'metrics-remote': 'https://mcp.example.test/metrics',
  'removing-server': 'https://mcp.example.test/retiring',
  'policy-server': 'https://mcp.example.test/policy',
  'mystery-server': 'https://mcp.example.test/mystery',
};

/**
 * The 9 workloads captured live by the payload spike (§2), verbatim: statuses, labels,
 * timestamps (created_at with the captured +05:30 offset; started_at always the zero sentinel).
 */
export const LIVE_WORKLOADS: Workload[] = [
  {
    name: 'plotting',
    package: 'ghcr.io/stackloklabs/plotting-mcp:v0.0.2',
    url: 'http://127.0.0.1:47730/mcp',
    port: 47730,
    transport_type: 'stdio',
    proxy_mode: 'streamable-http',
    status: 'unhealthy',
    status_context: 'workload status mismatch: file indicates running, but runtime shows stopped',
    created_at: '2026-12-23T00:59:12.361299+05:30',
    labels: {
      'org.opencontainers.image.description': 'MCP for creating plots from CSV data and returning them as images',
      'org.opencontainers.image.licenses': 'Apache-2.0',
      'org.opencontainers.image.source': 'https://github.com/StacklokLabs/plotting-mcp',
      'org.opencontainers.image.title': 'plotting-mcp',
      'org.opencontainers.image.url': 'https://github.com/StacklokLabs/plotting-mcp',
      'org.opencontainers.image.version': 'v0.0.2',
    },
    group: 'default',
    started_at: '0001-01-01T00:00:00Z',
  },
  {
    name: 'slack',
    package: 'quay.io/redhat-ai-tools/slack-mcp:latest',
    url: 'http://127.0.0.1:61863/mcp',
    port: 61863,
    transport_type: 'stdio',
    proxy_mode: 'streamable-http',
    status: 'running',
    created_at: '2026-12-01T14:37:41.399785+05:30',
    labels: {
      architecture: 'x86_64',
      'build-date': '2026-11-13T18:28:57',
      'com.redhat.component': 'python-311-container',
      description:
        'Python 3.11 available as container is a base platform for building and running many Python 3.11 applications and frameworks.',
      'io.buildah.version': '1.39.0-dev',
      'io.k8s.display-name': 'Python 3.11',
      name: 'ubi9/python-311',
      'org.opencontainers.image.created': '2026-05-13T08:46:44Z',
      'org.opencontainers.image.revision': '0ebcd3987eb51d7dc6a87c90c31d10ada5fe8e4f',
      release: '1778661941',
      summary: 'Platform for building and running Python 3.11',
      vendor: 'Red Hat, Inc.',
      version: '1',
    },
    group: 'default',
    started_at: '0001-01-01T00:00:00Z',
  },
  {
    name: 'atlassian',
    package: 'ghcr.io/sooperset/mcp-atlassian:0.24.8',
    url: 'http://127.0.0.1:18907/mcp',
    port: 18907,
    transport_type: 'stdio',
    proxy_mode: 'streamable-http',
    status: 'running',
    created_at: '2026-12-01T13:47:12.645811+05:30',
    tools: ['search_issues', 'get_issue', 'create_issue', 'get_confluence_page'],
    labels: {
      'org.opencontainers.image.description': 'MCP server for Atlassian tools (Confluence, Jira)',
      'org.opencontainers.image.licenses': 'MIT',
      'org.opencontainers.image.source': 'https://github.com/sooperset/mcp-atlassian',
      'org.opencontainers.image.title': 'mcp-atlassian',
      'org.opencontainers.image.url': 'https://github.com/sooperset/mcp-atlassian',
      'org.opencontainers.image.version': '0.24.8',
    },
    group: 'default',
    started_at: '0001-01-01T00:00:00Z',
  },
  {
    name: 'google-workspace',
    package: 'localhost/toolhive-google-workspace:4c7c87df0f1b',
    url: 'http://127.0.0.1:25494/mcp',
    port: 25494,
    transport_type: 'stdio',
    proxy_mode: 'streamable-http',
    status: 'running',
    created_at: '2026-12-01T16:48:20.037966+05:30',
    labels: {
      'io.buildah.version': '1.44.0',
      'org.opencontainers.image.revision': '4c7c87df0f1b733b6b10e09b3c7286cef59d88f9',
      'org.opencontainers.image.source': 'https://github.com/conorbronsdon/gws-mcp-server',
    },
    group: 'default',
    started_at: '0001-01-01T00:00:00Z',
  },
  {
    name: 'github',
    package: 'ghcr.io/github/github-mcp-server:v2.2.0',
    url: 'http://127.0.0.1:13700/mcp',
    port: 13700,
    transport_type: 'stdio',
    proxy_mode: 'streamable-http',
    status: 'running',
    created_at: '2026-12-27T22:20:12.522020+05:30',
    labels: {
      'io.modelcontextprotocol.server.name': 'io.github.github/github-mcp-server',
      'org.opencontainers.image.description': `GitHub's official MCP Server`,
      'org.opencontainers.image.licenses': 'MIT',
      'org.opencontainers.image.source': 'https://github.com/github/github-mcp-server',
      'org.opencontainers.image.title': 'github-mcp-server',
      'org.opencontainers.image.url': 'https://github.com/github/github-mcp-server',
      'org.opencontainers.image.version': '2.2.0',
    },
    group: 'default',
    started_at: '0001-01-01T00:00:00Z',
  },
  {
    name: 'playwright',
    package: 'mcr.microsoft.com/playwright/mcp:latest',
    url: 'http://127.0.0.1:60045/mcp',
    port: 60045,
    transport_type: 'stdio',
    proxy_mode: 'streamable-http',
    status: 'stopped',
    created_at: '2026-12-01T14:48:56.230607+05:30',
    labels: { 'org.opencontainers.image.version': '24.04' },
    group: 'default',
    started_at: '0001-01-01T00:00:00Z',
  },
  {
    name: 'kubernetes-server',
    package: 'ghcr.io/containers/kubernetes-mcp-server:latest',
    url: 'http://127.0.0.1:64397/mcp',
    port: 64397,
    transport_type: 'streamable-http',
    proxy_mode: 'streamable-http',
    status: 'error',
    status_context:
      'failed to set up workload: failed to create container: failed to create external networks: failed to list networks: Cannot connect to the Docker daemon at unix:///Users/akundu/.local/share/containers/podman/machine/podman.sock. Is the docker daemon running?',
    created_at: '2026-12-01T16:47:49.260058+05:30',
    labels: {
      architecture: 'aarch64',
      'com.redhat.component': 'ubi9-minimal-container',
      'io.buildah.version': '1.33.7',
      'io.modelcontextprotocol.server.name': 'io.github.containers/kubernetes-mcp-server',
      'io.k8s.display-name': 'Red Hat Universal Base Image 9 Minimal',
      name: 'ubi9/ubi-minimal',
      'org.opencontainers.image.created': '2026-11-20T18:12:15Z',
      vendor: 'Red Hat, Inc.',
      version: '9.9',
    },
    group: 'default',
    started_at: '0001-01-01T00:00:00Z',
  },
  {
    name: 'context7',
    package: 'remote',
    url: 'http://127.0.0.1:46460/mcp',
    port: 46460,
    transport_type: 'streamable-http',
    proxy_mode: 'streamable-http',
    status: 'stopped',
    created_at: '2026-12-01T14:54:23.636479+05:30',
    labels: remoteLabels('context7', 46460),
    group: 'default',
    remote: true,
    started_at: '0001-01-01T00:00:00Z',
  },
  {
    name: 'exa',
    package: 'remote',
    url: 'http://127.0.0.1:12544/mcp',
    port: 12544,
    transport_type: 'streamable-http',
    proxy_mode: 'streamable-http',
    status: 'running',
    created_at: '2026-12-16T21:53:02.539647+05:30',
    labels: remoteLabels('exa', 12544),
    group: 'default',
    remote: true,
    started_at: '0001-01-01T00:00:00Z',
  },
];
