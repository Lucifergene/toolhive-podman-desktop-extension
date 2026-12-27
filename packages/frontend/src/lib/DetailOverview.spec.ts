import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Workload } from '/@shared/src/types';
import DetailOverview from './DetailOverview.svelte';

const local = (overrides: Partial<Workload> = {}): Workload => ({
  name: 'atlassian',
  package: 'ghcr.io/sooperset/mcp-atlassian:0.24.8',
  status: 'running',
  url: 'http://127.0.0.1:18907/mcp',
  port: 18907,
  group: 'default',
  transport_type: 'stdio',
  proxy_mode: 'streamable-http',
  created_at: '2026-12-01T13:47:12.645811+05:30',
  started_at: '0001-01-01T00:00:00Z',
  ...overrides,
});

const remote = (overrides: Partial<Workload> = {}): Workload =>
  local({
    name: 'github',
    package: 'remote',
    status: 'unauthenticated',
    remote: true,
    url: 'http://127.0.0.1:13700/mcp',
    transport_type: 'streamable-http',
    status_context: 'Remote server rejected authentication; update credentials.',
    ...overrides,
  });

function mount(
  workload: Workload,
  props: {
    upstream?: { state: 'pending' } | { state: 'ready'; url: string } | { state: 'unavailable' };
    onReviewAuthentication?: () => void;
    onReviewConfiguration?: () => void;
  } = {},
) {
  return render(DetailOverview, {
    props: {
      workload,
      status: workload.status,
      onViewLogs: vi.fn(),
      ...props,
    },
  });
}

afterEach(cleanup);

describe('DetailOverview', () => {
  describe('meta fields (F4-01)', () => {
    test('renders the full context for a local workload', () => {
      mount(local({ status_context: 'Local workload health check failed; restart required.', status: 'unhealthy' }));
      expect(screen.getByText('Endpoint')).toBeInTheDocument();
      expect(screen.getByLabelText('Workload URL')).toHaveValue('http://127.0.0.1:18907/mcp');
      expect(screen.getByText('Local container')).toBeInTheDocument();
      expect(screen.getByText('stdio · proxy streamable-http')).toBeInTheDocument();
      expect(screen.getByText('default')).toBeInTheDocument();
      expect(screen.getByTestId('overview-status')).toHaveTextContent('unhealthy');
      expect(screen.getByTestId('overview-reason')).toHaveTextContent(
        'Local workload health check failed; restart required.',
      );
      expect(screen.getByTestId('overview-created')).toHaveTextContent('2026-12-01 13:47:12 +05:30');
    });

    test('renders the Reason fallback copy when status_context is absent', () => {
      mount(local());
      expect(screen.getByTestId('overview-reason')).toHaveTextContent('No additional status context available.');
    });

    test('renders muted placeholders for absent optional fields instead of inventing values', () => {
      mount(local({ url: undefined, group: undefined, created_at: undefined, transport_type: undefined }));
      expect(screen.getByTestId('detail-overview')).toHaveTextContent('—');
      expect(screen.queryByText('default')).toBeNull();
      expect(screen.getByTestId('overview-created')).toHaveTextContent('—');
    });

    test('never displays started_at (zero-time sentinel)', () => {
      const { container } = mount(local());
      expect(container.textContent).not.toContain('0001');
      expect(container.textContent).not.toMatch(/started/i);
    });

    test('renders no Upstream row for local workloads', () => {
      mount(local());
      expect(screen.queryByText('Upstream')).toBeNull();
    });

    test('shows the upstream URL from the config echo for remotes', () => {
      mount(remote({ status: 'running' }), { upstream: { state: 'ready', url: 'https://mcp.example.test/github' } });
      expect(screen.getByText('Upstream')).toBeInTheDocument();
      expect(screen.getByTestId('upstream-value')).toHaveTextContent('https://mcp.example.test/github');
      expect(screen.getByText('Remote')).toBeInTheDocument();
      expect(screen.getByTestId('overview-transport')).toHaveTextContent('streamable-http');
    });

    test('shows Unavailable for a remote whose config echo failed', () => {
      mount(remote({ status: 'running' }), { upstream: { state: 'unavailable' } });
      expect(screen.getByTestId('upstream-value')).toHaveTextContent('Unavailable');
    });

    test('collapses the transport row when proxy_mode equals transport_type', () => {
      mount(remote({ status: 'running' }));
      expect(screen.getByTestId('overview-transport')).toHaveTextContent('streamable-http');
    });
  });

  describe('recovery callouts (F4-02)', () => {
    test('unhealthy local: restart action guidance with a View logs button', () => {
      mount(local({ status: 'unhealthy' }));
      expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
        'Local health checks failed and this server needs a restart. Review logs before retrying.',
      );
      expect(screen.getByRole('button', { name: 'View logs' })).toBeInTheDocument();
    });

    test('unhealthy remote: wait guidance (self-recovery) with a proxy-logs pointer, no restart nudge', () => {
      mount(remote({ status: 'unhealthy', status_context: 'Remote server failed health checks.' }), {
        upstream: { state: 'ready', url: 'https://mcp.example.test/metrics' },
      });
      expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
        'Remote health checks continue automatically. Check proxy logs if the server does not recover.',
      );
      expect(screen.getByRole('button', { name: 'View proxy logs' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Restart' })).toBeNull();
    });

    test('unauthenticated: guidance plus status_context; the re-auth action stays a seam', () => {
      mount(remote());
      expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
        'Review remote authentication settings and replace expired credentials before retrying. A restart alone may not fix authentication.',
      );
      expect(screen.getByTestId('overview-reason')).toHaveTextContent(
        'Remote server rejected authentication; update credentials.',
      );
      // F6 seam: without the callback the action button is absent, never dead.
      expect(screen.queryByRole('button', { name: 'Review authentication' })).toBeNull();
    });

    test('unauthenticated: renders the Review authentication action when F6 wires the seam', async () => {
      const onReviewAuthentication = vi.fn();
      mount(remote(), { onReviewAuthentication });
      await fireEvent.click(screen.getByRole('button', { name: 'Review authentication' }));
      expect(onReviewAuthentication).toHaveBeenCalledTimes(1);
    });

    test('auth_retrying: transient auto-retry guidance pointing at proxy logs', () => {
      mount(remote({ status: 'auth_retrying', status_context: 'Token refresh is retrying automatically.' }));
      expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
        'ToolHive is retrying token refresh automatically. Check proxy logs if this persists; it may later become Unauthenticated.',
      );
      expect(screen.getByRole('button', { name: 'View proxy logs' })).toBeInTheDocument();
    });

    test.each(['error', 'unknown'])('%s: context-forward guidance pointing at logs', status => {
      mount(local({ status, status_context: 'Context from the backend.' }));
      expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
        'Inspect the workload logs and configuration before retrying.',
      );
      expect(screen.getByRole('button', { name: 'View logs' })).toBeInTheDocument();
    });

    test('policy_stopped: policy guidance; the Review configuration action stays a seam', () => {
      mount(remote({ status: 'policy_stopped', status_context: 'Stopped by policy enforcement.' }));
      expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
        'Policy enforcement stopped this server. Review the policy reason and configuration; restarting without resolving policy may fail again.',
      );
      expect(screen.queryByRole('button', { name: 'Review configuration' })).toBeNull();
    });

    test('policy_stopped: renders the Review configuration action when F5 wires the seam', async () => {
      const onReviewConfiguration = vi.fn();
      mount(remote({ status: 'policy_stopped' }), { onReviewConfiguration });
      await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
      expect(onReviewConfiguration).toHaveBeenCalledTimes(1);
    });

    test.each(['starting', 'stopping', 'removing'])('%s: wait guidance with NO action button', status => {
      mount(remote({ status }));
      expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
        'This operation is still in progress. Refresh status before taking another action.',
      );
      expect(screen.queryByRole('button', { name: 'View logs' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'View proxy logs' })).toBeNull();
    });

    test('ordinary stopped: neutral guidance with NO action button and NO policy copy', () => {
      mount(local({ status: 'stopped' }));
      expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
        'This server is stopped. Use Start from the Servers list when ready.',
      );
      expect(screen.getByTestId('recovery-callout')).not.toHaveTextContent(/policy/i);
      expect(screen.queryByRole('button', { name: 'View logs' })).toBeNull();
    });

    test('running: neutral guidance with a logs pointer', () => {
      mount(local());
      expect(screen.getByTestId('recovery-callout')).toHaveTextContent(
        'Server is running. If connectivity fails, inspect MCP and proxy logs.',
      );
      expect(screen.getByRole('button', { name: 'View logs' })).toBeInTheDocument();
    });
  });

  describe('callout actions navigate the page', () => {
    test('View logs asks the page to show MCP logs', async () => {
      const onViewLogs = vi.fn();
      render(DetailOverview, {
        props: { workload: local({ status: 'error' }), status: 'error', onViewLogs },
      });
      await fireEvent.click(screen.getByRole('button', { name: 'View logs' }));
      expect(onViewLogs).toHaveBeenCalledWith('logs');
    });

    test('View proxy logs asks the page to show proxy logs', async () => {
      const onViewLogs = vi.fn();
      render(DetailOverview, {
        props: {
          workload: remote({ status: 'auth_retrying' }),
          status: 'auth_retrying',
          upstream: { state: 'ready', url: 'https://mcp.example.test/docs' },
          onViewLogs,
        },
      });
      await fireEvent.click(screen.getByRole('button', { name: 'View proxy logs' }));
      expect(onViewLogs).toHaveBeenCalledWith('proxy');
    });
  });

  describe('endpoint copy affordance (research release gate)', () => {
    test('renders the URL in a selectable readonly input with a Copy button', () => {
      mount(local());
      const input = screen.getByLabelText('Workload URL');
      expect(input).toHaveValue('http://127.0.0.1:18907/mcp');
      expect(input).toHaveAttribute('readonly');
      expect(screen.getByRole('button', { name: 'Copy URL' })).toBeInTheDocument();
    });

    test('Copy uses the async clipboard API and flashes Copied', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      mount(local());
      await fireEvent.click(screen.getByRole('button', { name: 'Copy URL' }));
      expect(writeText).toHaveBeenCalledWith('http://127.0.0.1:18907/mcp');
      expect(await screen.findByText('Copied')).toBeInTheDocument();
    });

    test('falls back to select-and-copy when the clipboard API is unavailable', async () => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
      const exec = vi.fn().mockReturnValue(true);
      (document as unknown as { execCommand: unknown }).execCommand = exec;
      mount(local());
      await fireEvent.click(screen.getByRole('button', { name: 'Copy URL' }));
      expect(exec).toHaveBeenCalledWith('copy');
      expect(screen.getByLabelText('Workload URL')).toHaveFocus();
      expect(await screen.findByText('Copied')).toBeInTheDocument();
    });

    test('when even the fallback fails, the URL stays selected with a Ctrl/Cmd+C hint', async () => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
      const exec = vi.fn().mockReturnValue(false);
      (document as unknown as { execCommand: unknown }).execCommand = exec;
      mount(local());
      await fireEvent.click(screen.getByRole('button', { name: 'Copy URL' }));
      expect(await screen.findByText('Press Ctrl/Cmd+C to copy the selected URL')).toBeInTheDocument();
      expect(screen.getByLabelText('Workload URL')).toHaveFocus();
      expect(screen.queryByText('Copied')).toBeNull();
    });
  });
});
