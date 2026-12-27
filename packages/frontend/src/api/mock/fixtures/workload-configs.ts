import type { WorkloadConfig } from '/@shared/src/types';

/**
 * Run-config echo fixtures (GET /workloads/{name}) captured live by the spikes, verbatim:
 * the exa remote echo from the payload spike §6 and the github container echo from the
 * B3 edit/groups spike §1.4. Secrets appear as store references only — never raw values.
 * Workloads without a fixture get a synthesized echo from their list entry (see mock-client).
 */
export const LIVE_WORKLOAD_CONFIGS: Record<string, WorkloadConfig> = {
  exa: {
    name: 'exa',
    image: 'https://mcp.exa.ai/mcp',
    url: 'https://mcp.exa.ai/mcp',
    host: '127.0.0.1',
    cmd_arguments: [],
    target_port: 44838,
    proxy_port: 12544,
    env_vars: {
      FASTMCP_PORT: '44838',
      MCP_PORT: '44838',
      MCP_TRANSPORT: 'streamable-http',
    },
    secrets: [],
    volumes: [],
    transport: 'streamable-http',
    authz_config: '',
    oidc: { issuer: '', audience: '', jwks_url: '', introspection_url: '', client_id: '', client_secret: '' },
    permission_profile: {
      name: 'network',
      network: { outbound: { insecure_allow_all: true }, inbound: {} },
    },
    proxy_mode: 'streamable-http',
    network_isolation: true,
    trust_proxy_headers: false,
    // eslint-disable-next-line no-null/no-null -- the live v0.80.0 echo serializes tools as JSON null.
    tools: null,
    // eslint-disable-next-line no-null/no-null -- the live v0.80.0 echo serializes tools_override as JSON null.
    tools_override: null,
    group: 'default',
    oauth_config: { callback_port: 8666 },
  },
  github: {
    name: 'github',
    image: 'ghcr.io/github/github-mcp-server:v2.2.0',
    host: '127.0.0.1',
    cmd_arguments: [],
    target_port: 13700,
    proxy_port: 13700,
    env_vars: { GITHUB_API_URL: 'https://api.github.com' },
    secrets: [{ name: 'github', target: 'GITHUB_PERSONAL_ACCESS_TOKEN' }],
    volumes: [],
    transport: 'stdio',
    authz_config: '',
    oidc: { issuer: '', audience: '', jwks_url: '', introspection_url: '', client_id: '', client_secret: '' },
    proxy_mode: 'streamable-http',
    network_isolation: true,
    trust_proxy_headers: false,
    // eslint-disable-next-line no-null/no-null -- the live v0.80.0 echo serializes tools as JSON null.
    tools: null,
    // eslint-disable-next-line no-null/no-null -- the live v0.80.0 echo serializes tools_override as JSON null.
    tools_override: null,
    group: 'default',
    permission_profile: {
      name: 'image',
      network: { outbound: { insecure_allow_all: true }, inbound: {} },
    },
  },
};

/**
 * Redacted full-RunConfig exports (GET /workloads/{name}/export). Opaque display blobs
 * (`unknown` on the contract); the exa entry extends its echo with run-level fields.
 */
export const LIVE_WORKLOAD_EXPORTS: Record<string, unknown> = {
  exa: {
    ...LIVE_WORKLOAD_CONFIGS.exa,
    runtime: 'remote',
    remote_auth_config: { token_source: 'secret-manager' },
  },
};
