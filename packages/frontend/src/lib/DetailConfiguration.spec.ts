import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { WorkloadConfig } from '/@shared/src/types';
import DetailConfiguration from './DetailConfiguration.svelte';

/** A container echo close to the live B3 capture (github), with rich collections to render. */
const containerConfig = (overrides: Partial<WorkloadConfig> = {}): WorkloadConfig => ({
  name: 'github',
  image: 'ghcr.io/github/github-mcp-server:v2.2.0',
  host: '127.0.0.1',
  cmd_arguments: [],
  target_port: 13700,
  proxy_port: 13700,
  env_vars: { GITHUB_API_URL: 'https://api.github.com' },
  secrets: [{ name: 'github', target: 'GITHUB_PERSONAL_ACCESS_TOKEN' }],
  volumes: ['/home/user/.kube:/home/user/.kube:ro'],
  transport: 'stdio',
  proxy_mode: 'streamable-http',
  network_isolation: true,
  group: 'engineering',
  permission_profile: {
    name: 'network',
    network: { outbound: { insecure_allow_all: true }, inbound: {} },
  },
  ...overrides,
});

/** A remote echo close to the live payload-spike capture (exa). */
const remoteConfig = (overrides: Partial<WorkloadConfig> = {}): WorkloadConfig =>
  containerConfig({
    name: 'exa',
    image: undefined,
    url: 'https://mcp.exa.ai/mcp',
    transport: 'streamable-http',
    proxy_mode: 'streamable-http',
    target_port: 44838,
    proxy_port: 12544,
    env_vars: { FASTMCP_PORT: '44838', MCP_TRANSPORT: 'streamable-http' },
    secrets: [],
    volumes: [],
    oauth_config: { callback_port: 8666 },
    ...overrides,
  });

afterEach(cleanup);

describe('DetailConfiguration', () => {
  test('renders the container source, transport, proxy mode, ports and group', () => {
    render(DetailConfiguration, { props: { config: containerConfig() } });
    expect(screen.getByTestId('config-source')).toHaveTextContent('ghcr.io/github/github-mcp-server:v2.2.0');
    expect(screen.getByTestId('config-transport')).toHaveTextContent('stdio');
    expect(screen.getByTestId('config-proxy-mode')).toHaveTextContent('streamable-http');
    expect(screen.getByTestId('config-ports')).toHaveTextContent('13700');
    expect(screen.getByTestId('config-group')).toHaveTextContent('engineering');
  });

  test('renders the upstream URL as the source for remote echoes', () => {
    render(DetailConfiguration, { props: { config: remoteConfig() } });
    expect(screen.getByTestId('config-source')).toHaveTextContent('https://mcp.exa.ai/mcp');
  });

  test('renders BOTH ports for a remote echo where proxy and target differ', () => {
    render(DetailConfiguration, { props: { config: remoteConfig() } });
    const ports = screen.getByTestId('config-ports');
    expect(ports).toHaveTextContent('12544');
    expect(ports).toHaveTextContent('44838');
  });

  test('renders environment variable KEYS ONLY — never their values', () => {
    const { container } = render(DetailConfiguration, { props: { config: containerConfig() } });
    expect(screen.getByTestId('config-env-keys')).toHaveTextContent('GITHUB_API_URL');
    expect(container.textContent).not.toContain('https://api.github.com');
  });

  test('renders secret REFERENCES ONLY (store name and target) with the never-displayed note', () => {
    const { container } = render(DetailConfiguration, { props: { config: containerConfig() } });
    const refs = screen.getByTestId('config-secret-refs');
    expect(refs).toHaveTextContent('github');
    expect(refs).toHaveTextContent('GITHUB_PERSONAL_ACCESS_TOKEN');
    // The echo shape carries no values; the UI states the policy regardless.
    expect(screen.getByTestId('detail-configuration')).toHaveTextContent(/stored values are never displayed/i);
    expect(container.textContent).not.toMatch(/ghp_[0-9A-Za-z]+/);
  });

  test('renders volumes in the thv wire form', () => {
    render(DetailConfiguration, { props: { config: containerConfig() } });
    expect(screen.getByTestId('config-volumes')).toHaveTextContent('/home/user/.kube:/home/user/.kube:ro');
  });

  test('renders network isolation with the omitted-means-on upstream default, plus the profile', () => {
    render(DetailConfiguration, { props: { config: containerConfig({ network_isolation: undefined }) } });
    expect(screen.getByTestId('config-network')).toHaveTextContent('On');
    cleanup();
    render(DetailConfiguration, { props: { config: containerConfig({ network_isolation: false }) } });
    expect(screen.getByTestId('config-network')).toHaveTextContent('Off');
  });

  test('renders the permission profile name when present', () => {
    render(DetailConfiguration, { props: { config: containerConfig() } });
    expect(screen.getByTestId('config-network-profile')).toHaveTextContent('network');
  });

  test('renders honest None placeholders for empty collections instead of inventing entries', () => {
    render(DetailConfiguration, { props: { config: remoteConfig() } });
    expect(screen.getByTestId('config-secret-refs')).toHaveTextContent('None');
    expect(screen.getByTestId('config-volumes')).toHaveTextContent('None');
  });

  test('renders no Edit button without the gated action', () => {
    render(DetailConfiguration, { props: { config: containerConfig() } });
    expect(screen.queryByTestId('configuration-edit')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit configuration' })).toBeNull();
  });

  test('the gated Edit configuration action fires when provided', async () => {
    const onEdit = vi.fn();
    render(DetailConfiguration, { props: { config: containerConfig(), onEdit } });
    await fireEvent.click(screen.getByTestId('configuration-edit'));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  test('duplicate secret references and volumes render without crashing (keyed by position)', () => {
    const ref = { name: 'github', target: 'GITHUB_PERSONAL_ACCESS_TOKEN' };
    render(DetailConfiguration, {
      props: {
        config: containerConfig({
          secrets: [ref, { ...ref }],
          volumes: ['/a:/a:ro', '/a:/a:ro'],
        }),
      },
    });
    expect(screen.getAllByText('github → GITHUB_PERSONAL_ACCESS_TOKEN')).toHaveLength(2);
    expect(screen.getAllByText('/a:/a:ro')).toHaveLength(2);
  });
});
