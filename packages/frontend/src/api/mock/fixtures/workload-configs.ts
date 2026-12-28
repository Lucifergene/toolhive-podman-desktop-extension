import type { Workload, WorkloadConfig } from '/@shared/src/types';
import { MOCKUP_REMOTE_UPSTREAM_URLS, MOCKUP_WORKLOADS } from './workloads';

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

/**
 * SYNTHETIC run-config echoes for the MOCKUP dataset's 12 workloads (VP-A) — unlike
 * LIVE_WORKLOAD_CONFIGS above, these are NOT live captures. Each entry is DERIVED from
 * its MOCKUP_WORKLOADS row (name, image/upstream URL, ports, transport, proxy mode,
 * group), so the echo can never drift from the list fixture it belongs to; the per-workload
 * enrichment below only fills collections (env keys, secret REFERENCES, volumes, network
 * profile) so the read-only Configuration tab has meaningful data to render, while the
 * un-enriched workloads keep honest empty collections. Secrets are store references only —
 * raw values never appear, same rule as the live echoes.
 *
 * Wiring these into the mock client (state.configs for the mockup dataset) is owned by the
 * fixtures/mock-client sibling; until then the mock client's synthesizeConfig fallback
 * still serves these workloads.
 */
const emptyOidc = (): WorkloadConfig['oidc'] => ({
  issuer: '',
  audience: '',
  jwks_url: '',
  introspection_url: '',
  client_id: '',
  client_secret: '',
});

/** Container echo: image reference, stdio behind the streamable-http proxy, isolated by default. */
const mockupContainerConfig = (workload: Workload, extra: Partial<WorkloadConfig> = {}): WorkloadConfig => ({
  name: workload.name,
  image: workload.package,
  host: '127.0.0.1',
  cmd_arguments: [],
  target_port: workload.port,
  proxy_port: workload.port,
  env_vars: {},
  secrets: [],
  volumes: [],
  transport: 'stdio',
  authz_config: '',
  oidc: emptyOidc(),
  permission_profile: {
    name: 'image',
    network: { outbound: { insecure_allow_all: true }, inbound: {} },
  },
  proxy_mode: workload.proxy_mode ?? 'streamable-http',
  network_isolation: true,
  trust_proxy_headers: false,
  group: workload.group ?? 'default',
  ...extra,
});

/** Remote echo: the mockup's upstream URL as `url` (the list payload cannot carry it — spike D1). */
const mockupRemoteConfig = (workload: Workload, extra: Partial<WorkloadConfig> = {}): WorkloadConfig => {
  const upstream = MOCKUP_REMOTE_UPSTREAM_URLS[workload.name] ?? `https://mcp.example.test/${workload.name}`;
  return mockupContainerConfig(workload, {
    // Mirrors the live remote echo shape (exa): `image` reflects the upstream reference.
    image: upstream,
    url: upstream,
    transport: 'streamable-http',
    ...extra,
  });
};

/** Per-workload enrichment for the container echoes (absent names keep the honest defaults). */
const containerEnrichment: Record<string, Partial<WorkloadConfig>> = {
  atlassian: {
    env_vars: { ATLASSIAN_SITE_URL: 'https://example.atlassian.net' },
    secrets: [{ name: 'atlassian', target: 'ATLASSIAN_API_TOKEN' }],
  },
  'kubernetes-server': {
    env_vars: { KUBECONFIG: '/home/user/.kube/config' },
    volumes: ['/home/user/.kube:/home/user/.kube:ro'],
    permission_profile: {
      name: 'network',
      network: { outbound: { insecure_allow_all: true }, inbound: {} },
    },
  },
  'legacy-server': {
    env_vars: { LEGACY_LOG_LEVEL: 'debug' },
    volumes: ['/var/log/legacy:/var/log/legacy:rw'],
    // A legacy workload that predates isolation-by-default: exercises the "Off" rendering.
    network_isolation: false,
  },
};

/** Per-workload enrichment for the remote echoes. */
const remoteEnrichment: Record<string, Partial<WorkloadConfig>> = {
  github: {
    secrets: [{ name: 'github', target: 'GITHUB_PERSONAL_ACCESS_TOKEN' }],
    oauth_config: { callback_port: 8666 },
  },
};

export const MOCKUP_WORKLOAD_CONFIGS: Record<string, WorkloadConfig> = Object.fromEntries(
  MOCKUP_WORKLOADS.map(workload => [
    workload.name,
    workload.remote === true
      ? mockupRemoteConfig(workload, remoteEnrichment[workload.name] ?? {})
      : mockupContainerConfig(workload, containerEnrichment[workload.name] ?? {}),
  ]),
);
