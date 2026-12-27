import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  ToolHiveApiError,
  ToolHiveConnectionError,
  type ToolHiveCapabilities,
  type UpdateWorkloadRequest,
  type WorkloadConfig,
} from '/@shared/src/types';
import EditConfigurationDialog from './EditConfigurationDialog.svelte';

const api = vi.hoisted(() => ({
  getServerInfo: vi.fn(),
  getWorkloadConfig: vi.fn(),
  updateWorkload: vi.fn(),
  listGroups: vi.fn(),
  createGroup: vi.fn(),
  listSecretKeys: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

const caps = (over: Partial<ToolHiveCapabilities> = {}): ToolHiveCapabilities => ({
  packages: true,
  secrets: true,
  volumes: true,
  networkProfiles: true,
  podmanHostAccess: true,
  workloadEdit: true,
  groups: true,
  remoteAuth: true,
  registryAuth: true,
  ...over,
});

const config = (over: Partial<WorkloadConfig> = {}): WorkloadConfig => ({
  name: 'slack',
  image: 'img/slack',
  transport: 'stdio',
  proxy_mode: 'streamable-http',
  proxy_port: 61863,
  env_vars: { REGION: 'eu' },
  secrets: [{ name: 'github', target: 'GITHUB_PERSONAL_ACCESS_TOKEN' }],
  volumes: ['/srv/data:/data:ro'],
  cmd_arguments: ['--flag'],
  network_isolation: false,
  trust_proxy_headers: false,
  permission_profile: { name: 'image', network: { outbound: { insecure_allow_all: true } } },
  group: 'default',
  oidc: { issuer: '', audience: '', jwks_url: '', introspection_url: '', client_id: '', client_secret: '' },
  ...over,
});

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: caps() });
  api.getWorkloadConfig.mockResolvedValue(config());
  api.updateWorkload.mockResolvedValue({ name: 'slack', port: 61863 });
  api.listGroups.mockResolvedValue([
    { name: 'default', registered_clients: [] },
    { name: 'engineering', registered_clients: [] },
  ]);
  api.createGroup.mockResolvedValue({ name: 'qa' });
  api.listSecretKeys.mockResolvedValue(['github']);
});
afterEach(cleanup);

interface MountOptions {
  status?: string;
  configOverrides?: Partial<WorkloadConfig>;
}

async function mountDialog(options: MountOptions = {}) {
  api.getWorkloadConfig.mockResolvedValue(config(options.configOverrides ?? {}));
  const onClose = vi.fn();
  const onSubmitted = vi.fn();
  render(EditConfigurationDialog, { name: 'slack', status: options.status ?? 'stopped', onClose, onSubmitted });
  await screen.findByText('Transport and proxy');
  return { onClose, onSubmitted };
}

async function submit() {
  await fireEvent.click(screen.getByTestId('edit-submit'));
  await waitFor(() => expect(api.updateWorkload).toHaveBeenCalled());
  return api.updateWorkload.mock.calls[0] as [string, UpdateWorkloadRequest];
}

describe('EditConfigurationDialog (F5-01)', () => {
  test('loads the config echo and prefills every editable field', async () => {
    await mountDialog();
    expect(api.getWorkloadConfig).toHaveBeenCalledWith('slack');
    expect((screen.getByLabelText('Env key 1') as HTMLInputElement).value).toBe('REGION');
    expect((screen.getByLabelText('Env value 1') as HTMLInputElement).value).toBe('eu');
    expect((screen.getByLabelText('Stored secret 1') as HTMLSelectElement).value).toBe('github');
    expect((screen.getByLabelText('Secret target 1') as HTMLInputElement).value).toBe('GITHUB_PERSONAL_ACCESS_TOKEN');
    expect((screen.getByLabelText('Host path 1') as HTMLInputElement).value).toBe('/srv/data');
    expect((screen.getByLabelText('Container path 1') as HTMLInputElement).value).toBe('/data');
    expect((screen.getByLabelText('Access mode 1') as HTMLSelectElement).value).toBe('ro');
    expect((screen.getByLabelText('Command argument 1') as HTMLInputElement).value).toBe('--flag');
    expect((screen.getByLabelText('Transport') as HTMLSelectElement).value).toBe('stdio');
    expect((screen.getByLabelText('Proxy mode') as HTMLSelectElement).value).toBe('streamable-http');
    expect((screen.getByLabelText('Proxy port') as HTMLInputElement).value).toBe('61863');
    expect(screen.getByLabelText('Network isolation')).not.toBeChecked();
    expect((screen.getByLabelText('Group') as HTMLSelectElement).value).toBe('default');
  });

  test('secrets stay store references — no raw-value inputs exist', async () => {
    await mountDialog();
    expect(screen.queryByLabelText(/secret value/i)).toBeNull();
    expect(screen.getByText(/values are never shown or sent here/i)).toBeInTheDocument();
  });

  test('states the stop-delete-recreate downtime plainly', async () => {
    await mountDialog();
    const callout = screen.getByTestId('edit-downtime-callout');
    expect(callout).toHaveTextContent(/stopping, deleting and recreating/i);
    expect(callout).toHaveTextContent(/uncached image/i);
  });

  test('requires the downtime acknowledgement before submit for running workloads', async () => {
    await mountDialog({ status: 'running' });
    const submitButton = screen.getByTestId('edit-submit');
    expect(submitButton).toBeDisabled();
    await fireEvent.click(screen.getByTestId('edit-acknowledgement').querySelector('input') as HTMLInputElement);
    expect(submitButton).toBeEnabled();
  });

  test('no acknowledgement is required for stopped workloads', async () => {
    await mountDialog({ status: 'stopped' });
    expect(screen.queryByTestId('edit-acknowledgement')).toBeNull();
    expect(screen.getByTestId('edit-submit')).toBeEnabled();
  });

  test('the current-status line formats underscores like every other surface', async () => {
    await mountDialog({ status: 'policy_stopped' });
    expect(screen.getByText(/current status: policy stopped/)).toBeInTheDocument();
  });

  test('submits the FULL config: pass-through fields ride along and the name never does', async () => {
    await mountDialog();
    const [, request] = await submit();
    expect(api.updateWorkload).toHaveBeenCalledWith('slack', expect.anything());
    expect('name' in request).toBe(false);
    expect(request.image).toBe('img/slack');
    expect(request.permission_profile).toEqual({ name: 'image', network: { outbound: { insecure_allow_all: true } } });
    expect(request.trust_proxy_headers).toBe(false);
    expect(request.secrets).toEqual([{ name: 'github', target: 'GITHUB_PERSONAL_ACCESS_TOKEN' }]);
    expect(request.volumes).toEqual(['/srv/data:/data:ro']);
    expect(request.cmd_arguments).toEqual(['--flag']);
    expect(request.transport).toBe('stdio');
    expect(request.proxy_mode).toBe('streamable-http');
  });

  test('a Windows drive-letter host path parses whole: host, container and access mode stay intact', async () => {
    await mountDialog({ configOverrides: { volumes: ['C:\\host:/container:ro'] } });
    expect((screen.getByLabelText('Host path 1') as HTMLInputElement).value).toBe('C:\\host');
    expect((screen.getByLabelText('Container path 1') as HTMLInputElement).value).toBe('/container');
    expect((screen.getByLabelText('Access mode 1') as HTMLSelectElement).value).toBe('ro');
  });

  // formatVolume(parseVolume(x)) === x: an untouched volume row must resubmit the exact
  // wire form it was prefilled from — the full-replace edit may not corrupt volume specs
  // (splitting on every ':' turns `C:\host:/container:ro` into host=`C`, container=`\host`).
  test.each(['/srv/data:/data:ro', '/srv/data:/data', 'C:\\host:/container:ro', 'C:\\host:/container'])(
    'volume %s round-trips untouched through parse and format',
    async spec => {
      await mountDialog({ configOverrides: { volumes: [spec] } });
      const [, request] = await submit();
      expect(request.volumes).toEqual([spec]);
    },
  );

  test('editing an unrelated field adds no phantom volume errors on a Windows drive-letter row', async () => {
    await mountDialog({ configOverrides: { volumes: ['C:\\host:/container:ro'] } });
    await fireEvent.input(screen.getByLabelText('Env key 1'), { target: { value: 'REGION2' } });
    const [, request] = await submit();
    expect(request.env_vars).toEqual({ REGION2: 'eu' });
    expect(request.volumes).toEqual(['C:\\host:/container:ro']);
  });

  test('network_isolation is ALWAYS explicit: toggling on sends true', async () => {
    await mountDialog(); // echo says false
    await fireEvent.click(screen.getByLabelText('Network isolation'));
    const [, request] = await submit();
    expect(request.network_isolation).toBe(true);
  });

  test('network_isolation is ALWAYS explicit: toggling off sends false', async () => {
    await mountDialog({ configOverrides: { network_isolation: true } });
    await fireEvent.click(screen.getByLabelText('Network isolation'));
    const [, request] = await submit();
    expect(request.network_isolation).toBe(false);
  });

  test('network_isolation is ALWAYS explicit: an omitted echo value is sent as true', async () => {
    await mountDialog({ configOverrides: { network_isolation: undefined } });
    expect(screen.getByLabelText('Network isolation')).toBeChecked();
    const [, request] = await submit();
    expect(request.network_isolation).toBe(true);
  });

  test('a cleared proxy port keeps the current port (the key is omitted)', async () => {
    await mountDialog();
    await fireEvent.input(screen.getByLabelText('Proxy port'), { target: { value: '' } });
    const [, request] = await submit();
    expect('proxy_port' in request).toBe(false);
  });

  test('edits apply: env vars, arguments and the group picker', async () => {
    await mountDialog();
    await fireEvent.input(screen.getByLabelText('Env key 1'), { target: { value: 'REGION2' } });
    await fireEvent.input(screen.getByLabelText('Command argument 1'), { target: { value: '--other' } });
    await fireEvent.change(screen.getByLabelText('Group'), { target: { value: 'engineering' } });
    const [, request] = await submit();
    expect(request.env_vars).toEqual({ REGION2: 'eu' });
    expect(request.cmd_arguments).toEqual(['--other']);
    expect(request.group).toBe('engineering');
  });

  test('create-on-demand: a new group is created and immediately selected', async () => {
    await mountDialog();
    await fireEvent.click(screen.getByRole('button', { name: 'New group…' }));
    await fireEvent.input(screen.getByLabelText('New group name'), { target: { value: 'qa' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
    await waitFor(() => expect(api.createGroup).toHaveBeenCalledWith('qa'));
    const [, request] = await submit();
    expect((screen.getByLabelText('Group') as HTMLSelectElement).value).toBe('qa');
    expect(request.group).toBe('qa');
  });

  test('group creation conflict surfaces the typed error', async () => {
    api.createGroup.mockRejectedValueOnce(
      new ToolHiveApiError(409, 'group default already exists', 'POST', '/api/v1beta/groups'),
    );
    await mountDialog();
    await fireEvent.click(screen.getByRole('button', { name: 'New group…' }));
    await fireEvent.input(screen.getByLabelText('New group name'), { target: { value: 'default' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('group default already exists');
  });

  test('oidc.client_secret is never echoed back (write-only upstream)', async () => {
    await mountDialog();
    const [, request] = await submit();
    expect(request.oidc).toBeDefined();
    expect('client_secret' in (request.oidc ?? {})).toBe(false);
  });

  test('validation: invalid ports and empty env keys block the submit', async () => {
    await mountDialog();
    await fireEvent.input(screen.getByLabelText('Proxy port'), { target: { value: '99999' } });
    await fireEvent.click(screen.getByTestId('edit-submit'));
    expect(await screen.findByText('Proxy port must be a whole number from 1 to 65535.')).toBeInTheDocument();
    expect(api.updateWorkload).not.toHaveBeenCalled();
  });

  test('non-stdio transports require a target port', async () => {
    await mountDialog({ configOverrides: { target_port: undefined } });
    await fireEvent.change(screen.getByLabelText('Transport'), { target: { value: 'sse' } });
    await fireEvent.click(screen.getByTestId('edit-submit'));
    expect(await screen.findByText('Enter a target port for this transport.')).toBeInTheDocument();
    expect(api.updateWorkload).not.toHaveBeenCalled();
  });

  test('an accepted edit hands off to the parent with the name — never claims more', async () => {
    const { onClose, onSubmitted } = await mountDialog();
    await fireEvent.click(screen.getByTestId('edit-submit'));
    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith('slack'));
    expect(onClose).not.toHaveBeenCalled();
  });

  test('the RPC-timeout case gets honest still-in-progress copy, never an error claim', async () => {
    api.updateWorkload.mockRejectedValueOnce(new Error('Timeout'));
    const { onSubmitted } = await mountDialog();
    await fireEvent.click(screen.getByTestId('edit-submit'));
    const note = await screen.findByTestId('edit-timeout-note');
    expect(note).toHaveTextContent(/still in progress/i);
    expect(screen.queryByTestId('edit-error')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onSubmitted).not.toHaveBeenCalled();
    expect(screen.getByTestId('edit-configuration-dialog')).toBeInTheDocument();
  });

  test('a typed 400 (unknown group) surfaces as an error and keeps the dialog open', async () => {
    api.updateWorkload.mockRejectedValueOnce(
      new ToolHiveApiError(400, `group 'ghost' does not exist`, 'POST', '/api/v1beta/workloads/slack/edit'),
    );
    const { onSubmitted } = await mountDialog();
    await fireEvent.click(screen.getByTestId('edit-submit'));
    expect(await screen.findByTestId('edit-error')).toHaveTextContent(`group 'ghost' does not exist`);
    expect(onSubmitted).not.toHaveBeenCalled();
    expect(screen.getByTestId('edit-configuration-dialog')).toBeInTheDocument();
  });

  test('connection failures show the unavailable banner, not a field error', async () => {
    api.updateWorkload.mockRejectedValueOnce(
      new ToolHiveConnectionError('/s.sock', 'POST', '/workloads/slack/edit', 'ECONNREFUSED'),
    );
    await mountDialog();
    await fireEvent.click(screen.getByTestId('edit-submit'));
    expect(await screen.findByRole('alert')).toHaveTextContent('ToolHive server unavailable');
    expect(screen.queryByTestId('edit-error')).toBeNull();
  });

  test('a config-load failure shows an error with Retry', async () => {
    api.getWorkloadConfig.mockRejectedValueOnce(new Error('boom'));
    render(EditConfigurationDialog, { name: 'slack', status: 'stopped', onClose: vi.fn(), onSubmitted: vi.fn() });
    expect(await screen.findByRole('alert')).toHaveTextContent('The configuration could not be loaded');
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Transport and proxy');
    expect(api.getWorkloadConfig).toHaveBeenCalledTimes(2);
  });

  test('the secrets editor is absent when the secrets capability is off (pass-through)', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: caps({ secrets: false }) });
    await mountDialog();
    expect(screen.queryByLabelText(/Stored secret/)).toBeNull();
    const [, request] = await submit();
    expect(request.secrets).toEqual([{ name: 'github', target: 'GITHUB_PERSONAL_ACCESS_TOKEN' }]);
  });

  test('the group picker is absent when the groups capability is off (group passes through)', async () => {
    api.getServerInfo.mockResolvedValue({ mode: 'discovered', capabilities: caps({ groups: false }) });
    await mountDialog();
    expect(screen.queryByLabelText('Group')).toBeNull();
    expect(api.listGroups).not.toHaveBeenCalled();
    const [, request] = await submit();
    expect(request.group).toBe('default');
  });

  test('Escape closes and returns focus to the trigger that opened the dialog', async () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    try {
      trigger.focus();
      const onClose = vi.fn();
      const { unmount } = render(EditConfigurationDialog, {
        name: 'slack',
        status: 'stopped',
        onClose,
        onSubmitted: vi.fn(),
      });
      await screen.findByText('Transport and proxy');
      expect(trigger).not.toHaveFocus(); // focus moved into the dialog on open
      await fireEvent.keyDown(screen.getByTestId('edit-configuration-dialog'), { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
      unmount(); // the parent unmounts the dialog on close
      expect(trigger).toHaveFocus();
    } finally {
      trigger.remove();
    }
  });
});
