import type { RegistryAuthStatus, RegistryGroup, RegistryServer } from '/@shared/src/types';

/**
 * Registry fixtures modeled on the live v0.80.0 catalog capture
 * (docs/research/2026-12-27-thv-registry-collections-spike.md: 60 container + 49 remote servers;
 * tier ∈ {Official, Community}, status ∈ {Active, Deprecated}, flat free-form tags).
 * This is a 9-entry sample matching the locked mockup's catalog count; the
 * documentation remote below is captured verbatim from the live default registry
 * (2026-12-28 re-probe). The mockup's count is reached WITHOUT its collection
 * entry — there is NO collections concept; F3-01 proved it unreachable at
 * v0.80.0; never synthesize groupings.
 */
export const MOCK_REGISTRY_SERVERS: RegistryServer[] = [
  {
    name: 'io.github.stacklok/filesystem',
    title: 'Filesystem',
    description:
      'Allows you to do filesystem operations. This server provides tools for reading, writing and managing files.',
    image: 'ghcr.io/stacklok/dockyard/npx/server-filesystem:2.4.0',
    repository: 'https://github.com/modelcontextprotocol/servers',
    tier: 'Community',
    status: 'Active',
    transport: 'stdio',
    tags: ['create_directory', 'edit_file', 'filesystem', 'read_file', 'write_file'],
    metadata: { stars: 89916, last_updated: '2026-08-28T04:52:41Z' },
    overview: '## Filesystem MCP Server\n\nA Model Context Protocol server providing filesystem access.',
  },
  {
    name: 'io.github.stacklok/git',
    title: 'Git',
    description: 'Model Context Protocol server for Git repository operations.',
    image: 'ghcr.io/stacklok/dockyard/npx/server-git:1.0.0',
    repository: 'https://github.com/modelcontextprotocol/servers',
    tier: 'Community',
    status: 'Active',
    transport: 'stdio',
    tags: ['git', 'commit', 'branch', 'diff'],
    metadata: { stars: 89916, last_updated: '2026-08-28T04:52:41Z' },
  },
  {
    name: 'io.github.stacklok/buildkite-remote',
    title: 'Buildkite',
    description: 'Interact with Buildkite CI/ pipelines remotely.',
    url: 'https://mcp.buildkite.com/mcp',
    tier: 'Official',
    status: 'Active',
    transport: 'streamable-http',
    tags: ['buildkite', 'pipeline', 'ci'],
    metadata: { stars: 482, last_updated: '2026-10-02T11:15:00Z' },
  },
  {
    name: 'io.github.stacklok/slack-remote',
    title: 'Slack',
    description: 'Interact with Slack workspaces remotely.',
    url: 'https://mcp.slack.com/mcp',
    tier: 'Official',
    status: 'Active',
    transport: 'streamable-http',
    tags: ['slack', 'chat', 'channels'],
    metadata: { stars: 3121, last_updated: '2026-09-14T08:30:00Z' },
  },
  {
    name: 'io.github.stacklok/context7-remote',
    title: 'Context7',
    description: 'Up-to-date code documentation for any library, served remotely.',
    url: 'https://mcp.context7.com/mcp',
    tier: 'Community',
    status: 'Active',
    transport: 'streamable-http',
    tags: ['docs', 'documentation'],
    metadata: { stars: 12450, last_updated: '2026-11-01T17:22:00Z' },
  },
  {
    name: 'io.github.stacklok/exa-remote',
    title: 'Exa',
    description: 'Web search and crawling for AI, served remotely.',
    url: 'https://mcp.exa.ai/mcp',
    tier: 'Official',
    status: 'Active',
    transport: 'streamable-http',
    tags: ['search', 'web', 'crawl'],
    metadata: { stars: 2711, last_updated: '2026-10-19T09:05:00Z' },
  },
  {
    name: 'io.github.stacklok/kubernetes',
    title: 'Kubernetes',
    description: 'Manage Kubernetes clusters: pods, deployments, services.',
    image: 'ghcr.io/containers/kubernetes-mcp-server:latest',
    repository: 'https://github.com/containers/kubernetes-mcp-server',
    tier: 'Community',
    status: 'Active',
    transport: 'streamable-http',
    tags: ['kubernetes', 'k8s', 'cluster'],
    metadata: { stars: 689, last_updated: '2026-07-22T14:41:00Z' },
  },
  {
    // The live catalog has exactly one Deprecated entry; this sample mirrors that shape.
    name: 'io.github.stacklok/legacy-example',
    title: 'Legacy Example',
    description: 'Deprecated example server kept for reference; prefer the filesystem server.',
    image: 'ghcr.io/stacklok/dockyard/npx/server-legacy-example:0.9.0',
    repository: 'https://github.com/modelcontextprotocol/servers',
    tier: 'Community',
    status: 'Deprecated',
    transport: 'stdio',
    tags: ['legacy'],
    metadata: { stars: 42, last_updated: '2025-03-03T10:00:00Z' },
  },
  {
    // The mockup's "Documentation (remote)" entry as the live registry actually
    // serves it (captured verbatim from the default registry's remote_servers).
    name: 'io.github.stacklok/toolhive-doc-mcp-remote',
    title: 'ToolHive Docs (Remote)',
    description: 'Search ToolHive docs for help with using and contributing to the project (hosted version)',
    url: 'https://toolhive-doc-mcp.stacklok.com/mcp',
    tier: 'Official',
    status: 'Active',
    transport: 'streamable-http',
    tags: ['remote', 'docs', 'documentation', 'help', 'search', 'stacklok', 'support', 'toolhive'],
    metadata: { stars: 3, last_updated: '2026-11-20T10:36:26Z' },
  },
];

/**
 * Groups from the live probe (default: 4 registered clients) plus the mockup's illustrative
 * `engineering` group. plugins/skills are omitted-when-empty upstream; engineering carries
 * illustrative values to exercise those optional fields.
 */
export const MOCK_GROUPS: RegistryGroup[] = [
  { name: 'default', registered_clients: ['claude-code', 'codex', 'vscode', 'opencode'] },
  { name: 'engineering', registered_clients: ['vscode'], plugins: ['policy-checker'], skills: ['compliance-skill'] },
];

/**
 * Registry auth state + source fields as the live GET /registry envelope reports them
 * (no registry OAuth configured on the probed machine): the built-in default registry
 * (empty source) with `auth_status: 'none'`. The name/type/source fields mirror upstream
 * registryInfo, which always carries them (no omitempty); `auth_config` is omitempty —
 * absent means "not configured", never "configured but hidden".
 */
export const MOCK_REGISTRY_AUTH_STATUS: RegistryAuthStatus = {
  auth_status: 'none',
  auth_type: '',
  registry_name: 'default',
  registry_type: 'default',
  registry_source: '',
};

/** A configured registry OAuth state (the envelope after PUT /registry/default with `auth`). */
export const MOCK_REGISTRY_AUTH_CONFIGURED: RegistryAuthStatus = {
  auth_status: 'configured',
  auth_type: 'oauth',
  registry_name: 'default',
  registry_type: 'default',
  registry_source: '',
  auth_config: {
    client_id: 'registry-app',
    issuer: 'https://accounts.example.test',
    scopes: ['openid'],
    audience: 'registry',
  },
};
