import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import RunForm from './RunForm.svelte';
import { ToolHiveConnectionError } from '/@shared/src/types';

const api = vi.hoisted(() => ({
  createWorkload: vi.fn(),
  getServerInfo: vi.fn(),
  listSecretKeys: vi.fn(),
  beginVolumePathSelection: vi.fn(),
  getVolumePathSelection: vi.fn(),
  abandonVolumePathSelection: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

beforeEach(() => {
  for (const call of Object.values(api)) call.mockReset();
  api.getServerInfo.mockResolvedValue({
    mode: 'spawned',
    thvVersion: '0.80.0',
    capabilities: {
      packages: true,
      secrets: true,
      volumes: true,
      networkProfiles: true,
      podmanHostAccess: true,
    },
  });
  api.listSecretKeys.mockResolvedValue(['stored-token']);
  api.abandonVolumePathSelection.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
});

async function fill(name = 'test') {
  await fireEvent.input(screen.getByLabelText(/^name/i), { target: { value: name } });
}

async function install() {
  const button = screen.getByRole('button', { name: /^install$/i });
  await waitFor(() => expect(button).toBeEnabled());
  await fireEvent.click(button);
}

async function openConfiguration() {
  render(RunForm, { image: 'mcp/fetch:latest', onClose: vi.fn(), onSubmitted: vi.fn() });
  await screen.findByRole('dialog', { name: /add local mcp server/i });
}

describe('RunForm', () => {
  test('submits createWorkload with form values', async () => {
    api.createWorkload.mockResolvedValue({ name: 'test' });
    render(RunForm, { image: 'mcp/fetch:latest', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill();
    await fireEvent.click(screen.getByRole('button', { name: /add env/i }));
    await fireEvent.input(screen.getByLabelText('Env key 1'), { target: { value: 'FOO' } });
    await fireEvent.input(screen.getByLabelText('Env value 1'), { target: { value: 'bar' } });
    await install();
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledWith({
        name: 'test',
        image: 'mcp/fetch:latest',
        env_vars: { FOO: 'bar' },
        transport: 'stdio',
        proxy_mode: 'streamable-http',
        networkAccess: { mode: 'proxy', destinations: 'anywhere', hosts: [], ports: [], allowHostAccess: false },
      }),
    );
  });

  test('blocks submission until capability results resolve and preserves network access', async () => {
    let resolveServerInfo!: (info: {
      mode: string;
      thvVersion: string;
      capabilities: {
        packages: boolean;
        secrets: boolean;
        volumes: boolean;
        networkProfiles: boolean;
        podmanHostAccess: boolean;
      };
    }) => void;
    api.getServerInfo.mockReturnValue(new Promise(resolve => (resolveServerInfo = resolve)));
    api.createWorkload.mockResolvedValue({ name: 'test' });
    render(RunForm, { image: 'mcp/fetch:latest', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill();

    const installButton = screen.getByRole('button', { name: /^install$/i });
    expect(installButton).toBeDisabled();
    await fireEvent.submit(screen.getByRole('dialog').querySelector('form')!);
    expect(api.createWorkload).not.toHaveBeenCalled();

    resolveServerInfo({
      mode: 'spawned',
      thvVersion: '0.80.0',
      capabilities: {
        packages: true,
        secrets: true,
        volumes: true,
        networkProfiles: true,
        podmanHostAccess: true,
      },
    });
    await waitFor(() => expect(installButton).toBeEnabled());
    await install();
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledWith(
        expect.objectContaining({
          networkAccess: { mode: 'proxy', destinations: 'anywhere', hosts: [], ports: [], allowHostAccess: false },
        }),
      ),
    );
  });

  test('blocks Docker create below v0.79.0 and explains the minimum version', async () => {
    api.getServerInfo.mockResolvedValue({
      mode: 'spawned',
      thvVersion: '0.78.9',
      capabilities: {
        packages: false,
        secrets: false,
        volumes: false,
        networkProfiles: false,
        podmanHostAccess: false,
      },
    });
    render(RunForm, { image: 'mcp/fetch:latest', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill();

    await waitFor(() => expect(screen.getAllByText(/requires toolhive v0\.79\.0 or newer/i).length).toBeGreaterThan(0));
    expect(screen.getByRole('button', { name: /^install$/i })).toBeDisabled();
    await fireEvent.submit(screen.getByRole('dialog').querySelector('form')!);
    expect(api.createWorkload).not.toHaveBeenCalled();
  });

  test('shows error when create rejects (Review Focus 4)', async () => {
    api.createWorkload.mockImplementation(async () => {
      throw new Error('name already exists');
    });
    render(RunForm, { image: 'mcp/fetch:latest', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill();
    await install();
    expect(await screen.findByText(/name already exists/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveValue('test');
  });

  test('truncates long error bodies', async () => {
    api.createWorkload.mockImplementation(async () => {
      throw new Error('x'.repeat(1000));
    });
    render(RunForm, { image: 'i', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill();
    await install();
    const el = await screen.findByTestId('field-error');
    expect(el.textContent!.length).toBeLessThanOrEqual(301);
  });

  test('submit disabled while pending', async () => {
    let resolve!: (v: { name: string }) => void;
    api.createWorkload.mockReturnValue(new Promise(r => (resolve = r)));
    render(RunForm, { image: 'mcp/fetch:latest', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill();
    const btn = screen.getByRole('button', { name: /^install$/i });
    await waitFor(() => expect(btn).toBeEnabled());
    await fireEvent.click(btn);
    await waitFor(() => expect(btn).toBeDisabled());
    await fireEvent.click(btn);
    expect(api.createWorkload).toHaveBeenCalledTimes(1);
    resolve({ name: 'test' });
    await waitFor(() => expect(api.createWorkload).toHaveBeenCalledTimes(1));
  });

  test('distinguishes connection errors from 4xx', async () => {
    api.createWorkload.mockRejectedValue(new ToolHiveConnectionError('/s.sock', 'POST', '/workloads', 'ECONNREFUSED'));
    render(RunForm, { image: 'mcp/fetch:latest', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill();
    await install();
    expect(await screen.findByText(/server unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    expect(screen.queryByTestId('field-error')).toBeNull();
    api.createWorkload.mockResolvedValue({ name: 'test' });
    await fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(api.createWorkload).toHaveBeenCalledTimes(2));
  });

  test('builds Docker and package-manager image references with selected configuration', async () => {
    const onSubmitted = vi.fn();
    render(RunForm, { onClose: vi.fn(), onSubmitted });
    await fill('clock');
    await fireEvent.input(screen.getByLabelText(/^image$/i), {
      target: { value: 'ghcr.io/example/clock:latest' },
    });
    await fireEvent.input(screen.getByLabelText(/^group$/i), { target: { value: 'personal' } });
    await fireEvent.click(screen.getByRole('button', { name: /add command argument/i }));
    await fireEvent.input(screen.getByLabelText('Command argument 1'), { target: { value: '--format=json' } });
    await fireEvent.click(screen.getByRole('button', { name: /add command argument/i }));
    await fireEvent.input(screen.getByLabelText('Command argument 2'), { target: { value: '--verbose' } });
    await fireEvent.click(screen.getByRole('button', { name: /add env var/i }));
    await fireEvent.input(screen.getByLabelText('Env key 1'), { target: { value: 'TZ' } });
    await fireEvent.input(screen.getByLabelText('Env value 1'), { target: { value: 'UTC' } });
    await install();
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'clock',
          image: 'ghcr.io/example/clock:latest',
          group: 'personal',
          cmd_arguments: ['--format=json', '--verbose'],
          env_vars: { TZ: 'UTC' },
          networkAccess: { mode: 'proxy', destinations: 'anywhere', hosts: [], ports: [], allowHostAccess: false },
        }),
      ),
    );
    expect(onSubmitted).toHaveBeenCalledWith('clock');

    for (const [protocol, image] of [
      ['npx', 'npx://mcp-clock'],
      ['uvx', 'uvx://mcp-clock'],
      ['go', 'go://mcp-clock'],
    ]) {
      api.createWorkload.mockClear();
      await fireEvent.click(screen.getByLabelText(/package manager/i));
      await fireEvent.change(screen.getByLabelText(/package protocol/i), { target: { value: protocol } });
      await fireEvent.input(screen.getByLabelText(/^package$/i), { target: { value: 'mcp-clock' } });
      await install();
      await waitFor(() => expect(api.createWorkload).toHaveBeenCalledWith(expect.objectContaining({ image })));
      await fireEvent.click(screen.getByLabelText(/docker image/i));
    }
  });

  test('maps transport-dependent ports and proxy modes', async () => {
    render(RunForm, { image: 'mcp/http', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill('http-server');
    await fireEvent.change(screen.getByLabelText(/transport/i), { target: { value: 'sse' } });
    expect(screen.getByLabelText(/target port/i)).toBeInTheDocument();
    await fireEvent.input(screen.getByLabelText(/target port/i), { target: { value: '8080' } });
    await fireEvent.change(screen.getByLabelText(/proxy mode/i), { target: { value: 'sse' } });
    await fireEvent.input(screen.getByLabelText(/proxy port/i), { target: { value: '1234' } });
    await install();
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledWith(
        expect.objectContaining({
          transport: 'sse',
          target_port: 8080,
          proxy_mode: 'sse',
          proxy_port: 1234,
        }),
      ),
    );
  });

  test('requires name, image, and a package name before dispatch', async () => {
    render(RunForm, { onClose: vi.fn(), onSubmitted: vi.fn() });
    await install();
    expect(await screen.findByText(/enter a server name/i)).toBeInTheDocument();
    expect(screen.getByText(/enter a docker image/i)).toBeInTheDocument();
    expect(api.createWorkload).not.toHaveBeenCalled();

    await fireEvent.input(screen.getByLabelText(/^name/i), { target: { value: 'required' } });
    await fireEvent.click(screen.getByLabelText(/package manager/i));
    await install();
    expect(await screen.findByText(/enter a package name/i)).toBeInTheDocument();
    expect(api.createWorkload).not.toHaveBeenCalled();
  });

  test('maps new and reused secrets and read-only/read-write volumes', async () => {
    render(RunForm, { image: 'mcp/secrets', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill('secrets');
    await fireEvent.click(screen.getByRole('button', { name: /add secret/i }));
    await fireEvent.input(screen.getByLabelText('New secret name 1'), { target: { value: 'api-token' } });
    await fireEvent.input(screen.getByLabelText('Secret target 1'), { target: { value: 'API_TOKEN' } });
    await fireEvent.input(screen.getByLabelText('New secret value 1'), { target: { value: 'sensitive' } });
    await fireEvent.click(screen.getByRole('button', { name: /add volume/i }));
    await fireEvent.input(screen.getByLabelText('Host path 1'), { target: { value: '/host/data' } });
    await fireEvent.input(screen.getByLabelText('Container path 1'), { target: { value: '/data' } });
    await fireEvent.change(screen.getByLabelText('Access mode 1'), { target: { value: 'ro' } });
    await fireEvent.click(screen.getByRole('button', { name: /add volume/i }));
    await fireEvent.input(screen.getByLabelText('Host path 2'), { target: { value: '/host/cache' } });
    await fireEvent.input(screen.getByLabelText('Container path 2'), { target: { value: '/cache' } });
    await fireEvent.change(screen.getByLabelText('Access mode 2'), { target: { value: 'rw' } });
    await fireEvent.click(screen.getByRole('button', { name: /use existing secret/i }));
    await fireEvent.change(screen.getByLabelText(/stored secret 2/i), { target: { value: 'stored-token' } });
    await fireEvent.input(screen.getByLabelText('Secret target 2'), { target: { value: 'STORED_TOKEN' } });
    await install();
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledWith(
        expect.objectContaining({
          newSecrets: [{ name: 'api-token', target: 'API_TOKEN', value: 'sensitive' }],
          secrets: [{ name: 'stored-token', target: 'STORED_TOKEN' }],
          volumes: [
            { host: '/host/data', container: '/data', accessMode: 'ro' },
            { host: '/host/cache', container: '/cache', accessMode: 'rw' },
          ],
        }),
      ),
    );
  });

  test.each([
    ['Anywhere', { mode: 'proxy', destinations: 'anywhere', hosts: [], ports: [], allowHostAccess: false }],
    ['No isolation', { mode: 'none', destinations: 'anywhere', hosts: [], ports: [], allowHostAccess: false }],
    ['Host networking', { mode: 'host', destinations: 'anywhere', hosts: [], ports: [], allowHostAccess: false }],
  ])('maps network mode %s', async (label, networkAccess) => {
    render(RunForm, { image: 'mcp/network', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill('network');
    await fireEvent.click(screen.getByRole('tab', { name: /network access/i }));
    await fireEvent.click(screen.getByLabelText(label));
    if (label === 'Host networking') expect(screen.getByText(/bypasses outbound filtering/i)).toBeInTheDocument();
    await install();
    await waitFor(() => expect(api.createWorkload).toHaveBeenCalledWith(expect.objectContaining({ networkAccess })));
  });

  test('maps selected network destinations, ports, and host access', async () => {
    render(RunForm, { image: 'mcp/network', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill('network');
    await fireEvent.click(screen.getByRole('tab', { name: /network access/i }));
    await fireEvent.click(screen.getByLabelText(/selected destinations/i));
    await fireEvent.click(screen.getByRole('button', { name: /add allowed host/i }));
    await fireEvent.input(screen.getByLabelText('Allowed host 1'), { target: { value: 'api.example.com' } });
    await fireEvent.click(screen.getByRole('button', { name: /add allowed port/i }));
    await fireEvent.input(screen.getByLabelText('Allowed port 1'), { target: { value: '443' } });
    await fireEvent.click(screen.getByLabelText(/allow host machine access/i));
    await install();
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledWith(
        expect.objectContaining({
          networkAccess: {
            mode: 'proxy',
            destinations: 'selected',
            hosts: ['api.example.com'],
            ports: [443],
            allowHostAccess: true,
          },
        }),
      ),
    );
  });

  test('warns that an empty selected-destination allowlist blocks outbound traffic', async () => {
    render(RunForm, { image: 'mcp/network', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill('network');
    await fireEvent.click(screen.getByRole('tab', { name: /network access/i }));
    await fireEvent.click(screen.getByLabelText(/selected destinations/i));
    expect(screen.getByText(/empty selected allowlist blocks outbound traffic/i)).toBeInTheDocument();
    await install();
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledWith(
        expect.objectContaining({
          networkAccess: { mode: 'proxy', destinations: 'selected', hosts: [], ports: [], allowHostAccess: false },
        }),
      ),
    );
  });

  test('blocks duplicate env/secret targets and malformed ports without losing input', async () => {
    render(RunForm, { image: 'mcp/invalid', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill('invalid');
    await fireEvent.input(screen.getByLabelText(/proxy port/i), { target: { value: 'bad' } });
    await fireEvent.click(screen.getByRole('button', { name: /add env var/i }));
    await fireEvent.input(screen.getByLabelText('Env key 1'), { target: { value: 'DUP' } });
    await fireEvent.input(screen.getByLabelText('Env value 1'), { target: { value: 'first' } });
    await fireEvent.click(screen.getByRole('button', { name: /add env var/i }));
    await fireEvent.input(screen.getByLabelText('Env key 2'), { target: { value: 'DUP' } });
    await fireEvent.input(screen.getByLabelText('Env value 2'), { target: { value: 'second' } });
    await install();
    expect(await screen.findByText(/proxy port must be a whole number/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Env value 2')).toHaveValue('second');
    expect(api.createWorkload).not.toHaveBeenCalled();
  });

  test('disables only capabilities unavailable on the connected ToolHive version', async () => {
    api.getServerInfo.mockResolvedValue({
      mode: 'spawned',
      thvVersion: '0.78.9',
      capabilities: {
        packages: false,
        secrets: false,
        volumes: false,
        networkProfiles: false,
        podmanHostAccess: false,
      },
    });
    await openConfiguration();
    expect(screen.getByLabelText(/package manager/i)).toBeDisabled();
    expect(screen.getByRole('button', { name: /add secret/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /add volume/i })).toBeDisabled();
    await fireEvent.click(screen.getByRole('tab', { name: /network access/i }));
    expect(screen.getByLabelText(/no isolation/i)).toBeDisabled();
    expect(screen.getAllByText(/requires toolhive v0\.79\.0/i).length).toBeGreaterThan(0);
    await fireEvent.click(screen.getByRole('tab', { name: /configuration/i }));
    expect(screen.getByLabelText(/^name/i)).toBeEnabled();
    expect(screen.getByLabelText(/^image$/i)).toBeEnabled();
  });

  test('keeps v0.79 create options enabled but gates Podman host access until v0.80', async () => {
    api.getServerInfo.mockResolvedValue({
      mode: 'spawned',
      thvVersion: '0.79.0',
      capabilities: { packages: true, secrets: true, volumes: true, networkProfiles: true, podmanHostAccess: false },
    });
    render(RunForm, { image: 'mcp/server', onClose: vi.fn(), onSubmitted: vi.fn() });
    await screen.findByRole('dialog', { name: /add local mcp server/i });
    expect(screen.getByLabelText(/package manager/i)).toBeEnabled();
    expect(screen.getByRole('button', { name: /add secret/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /add volume/i })).toBeEnabled();
    await fireEvent.click(screen.getByRole('tab', { name: /network access/i }));
    expect(screen.getByLabelText(/allow host machine access/i)).toBeDisabled();
    expect(screen.getByText(/requires toolhive v0\.80\.0/i)).toBeInTheDocument();
  });

  test('rejects duplicate secret environment targets and preserves masked input', async () => {
    render(RunForm, { image: 'mcp/invalid', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill('invalid');
    await fireEvent.click(screen.getByRole('button', { name: /add secret/i }));
    await fireEvent.input(screen.getByLabelText('New secret name 1'), { target: { value: 'first' } });
    await fireEvent.input(screen.getByLabelText('Secret target 1'), { target: { value: 'TOKEN' } });
    await fireEvent.input(screen.getByLabelText('New secret value 1'), { target: { value: 'one' } });
    await fireEvent.click(screen.getByRole('button', { name: /add secret/i }));
    await fireEvent.input(screen.getByLabelText('New secret name 2'), { target: { value: 'second' } });
    await fireEvent.input(screen.getByLabelText('Secret target 2'), { target: { value: 'TOKEN' } });
    await fireEvent.input(screen.getByLabelText('New secret value 2'), { target: { value: 'two' } });
    await install();
    await waitFor(() =>
      expect(screen.getAllByText(/environment and secret targets must be unique/i).length).toBeGreaterThan(0),
    );
    expect(screen.getByLabelText('New secret value 2')).toHaveValue('two');
    expect(api.createWorkload).not.toHaveBeenCalled();
  });

  test('clears raw secret values at successful kickoff', async () => {
    const onSubmitted = vi.fn();
    api.createWorkload.mockResolvedValue({ name: 'secret-server' });
    render(RunForm, { image: 'mcp/secrets', onClose: vi.fn(), onSubmitted });
    await fill('secret-server');
    await fireEvent.click(screen.getByRole('button', { name: /add secret/i }));
    await fireEvent.input(screen.getByLabelText('New secret name 1'), { target: { value: 'token' } });
    await fireEvent.input(screen.getByLabelText('Secret target 1'), { target: { value: 'TOKEN' } });
    await fireEvent.input(screen.getByLabelText('New secret value 1'), { target: { value: 'private-value' } });
    await install();
    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith('secret-server'));
    expect(screen.queryByLabelText('New secret value 1')).not.toBeInTheDocument();
    expect(JSON.stringify(api.createWorkload.mock.calls)).toContain('private-value');
  });

  test('redacts the submitted secret snapshot if the form changes while create is pending', async () => {
    let rejectCreate!: (error: Error) => void;
    api.createWorkload.mockReturnValue(new Promise((_, reject) => (rejectCreate = reject)));
    render(RunForm, { image: 'mcp/secrets', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill('secret-server');
    await fireEvent.click(screen.getByRole('button', { name: /add secret/i }));
    await fireEvent.input(screen.getByLabelText('New secret name 1'), { target: { value: 'token' } });
    await fireEvent.input(screen.getByLabelText('Secret target 1'), { target: { value: 'TOKEN' } });
    await fireEvent.input(screen.getByLabelText('New secret value 1'), { target: { value: 'original-secret' } });
    await install();
    await fireEvent.input(screen.getByLabelText('New secret value 1'), { target: { value: 'edited-secret' } });
    rejectCreate(new Error('upstream echoed original-secret'));
    const error = await screen.findByTestId('field-error');
    expect(error).toHaveTextContent('[redacted]');
    expect(error).not.toHaveTextContent('original-secret');
  });

  test('supports keyboard tab navigation and Escape dismissal', async () => {
    const onClose = vi.fn();
    render(RunForm, { image: 'mcp/keyboard', onClose, onSubmitted: vi.fn() });
    await screen.findByRole('dialog', { name: /add local mcp server/i });
    const configurationTab = screen.getByRole('tab', { name: /configuration/i });
    const networkTab = screen.getByRole('tab', { name: /network access/i });
    configurationTab.focus();
    await fireEvent.keyDown(configurationTab, { key: 'ArrowRight' });
    expect(networkTab).toHaveFocus();
    expect(networkTab).toHaveAttribute('aria-selected', 'true');
    await fireEvent.keyDown(networkTab, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  test('cancelling the native picker preserves the manually typed host path', async () => {
    api.beginVolumePathSelection.mockResolvedValue({ operationId: 'picker-1' });
    api.getVolumePathSelection.mockResolvedValue({ state: 'cancelled' });
    render(RunForm, { image: 'mcp/volume', onClose: vi.fn(), onSubmitted: vi.fn() });
    await fill('volume');
    await fireEvent.click(screen.getByRole('button', { name: /add volume/i }));
    const path = screen.getByLabelText('Host path 1');
    await fireEvent.input(path, { target: { value: '/typed/path' } });
    await fireEvent.click(screen.getByRole('button', { name: /browse host path 1/i }));
    await waitFor(() => expect(api.getVolumePathSelection).toHaveBeenCalledWith('picker-1'));
    expect(path).toHaveValue('/typed/path');
  });

  test('abandoning the form discards a late picker result', async () => {
    let resolvePoll!: (value: { state: 'selected'; path: string }) => void;
    api.beginVolumePathSelection.mockResolvedValue({ operationId: 'picker-late' });
    api.getVolumePathSelection.mockReturnValue(new Promise(resolve => (resolvePoll = resolve)));
    const onClose = vi.fn();
    render(RunForm, { image: 'mcp/volume', onClose, onSubmitted: vi.fn() });
    await fill('volume');
    await fireEvent.click(screen.getByRole('button', { name: /add volume/i }));
    const path = screen.getByLabelText('Host path 1');
    await fireEvent.input(path, { target: { value: '/typed/path' } });
    await fireEvent.click(screen.getByRole('button', { name: /browse host path 1/i }));
    await waitFor(() => expect(api.getVolumePathSelection).toHaveBeenCalledWith('picker-late'));
    await fireEvent.click(screen.getByRole('button', { name: /close dialog/i }));
    expect(onClose).toHaveBeenCalled();
    expect(api.abandonVolumePathSelection).toHaveBeenCalledWith('picker-late');
    resolvePoll({ state: 'selected', path: '/late/selection' });
    await waitFor(() => expect(path).toHaveValue('/typed/path'));
  });
});
