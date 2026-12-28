import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import RegistryConfigureDialog from './RegistryConfigureDialog.svelte';
import { ToolHiveApiError, ToolHiveConnectionError, type RegistryServer } from '/@shared/src/types';

const api = vi.hoisted(() => ({
  getServerInfo: vi.fn(),
  createWorkload: vi.fn(),
}));
vi.mock('../api/client', () => ({ toolhiveClient: api }));

const local: RegistryServer = {
  name: 'io.github.stacklok/filesystem',
  title: 'Filesystem',
  image: 'ghcr.io/stacklok/dockyard/npx/server-filesystem:2.4.0',
  transport: 'stdio',
};

const remote: RegistryServer = {
  name: 'io.github.stacklok/buildkite-remote',
  title: 'Buildkite',
  url: 'https://mcp.buildkite.com/mcp',
  transport: 'streamable-http',
};

function renderDialog(server: RegistryServer, onInstalled = vi.fn()) {
  const onClose = vi.fn();
  render(RegistryConfigureDialog, { server, onClose, onInstalled });
  return { onClose, onInstalled };
}

async function openReview(server: RegistryServer) {
  const handles = renderDialog(server);
  const review = screen.getByRole('button', { name: 'Review installation' });
  await waitFor(() => expect(review).toBeEnabled());
  await fireEvent.click(review);
  return handles;
}

beforeEach(() => {
  api.getServerInfo.mockReset();
  api.createWorkload.mockReset();
  api.getServerInfo.mockResolvedValue({
    mode: 'spawned',
    thvVersion: 'v0.80.0',
    capabilities: { packages: true, secrets: true, volumes: true, networkProfiles: true, podmanHostAccess: true },
  });
  api.createWorkload.mockResolvedValue({ name: 'filesystem' });
});
afterEach(cleanup);

describe('RegistryConfigureDialog', () => {
  test('prefills the sanitized workload name and shows the entry source', async () => {
    renderDialog(local);
    const dialog = screen.getByRole('dialog', { name: 'Configure Filesystem' });
    expect(screen.getByLabelText('Workload name')).toHaveValue('filesystem');
    expect(dialog).toHaveTextContent('ghcr.io/stacklok/dockyard/npx/server-filesystem:2.4.0');
    expect(dialog).toHaveTextContent(/Source: ghcr\.io\/stacklok\/dockyard\/npx\/server-filesystem:2\.4\.0 · stdio\./);
  });

  test('requires a workload name before reviewing', async () => {
    renderDialog(local);
    const review = screen.getByRole('button', { name: 'Review installation' });
    await waitFor(() => expect(review).toBeEnabled());
    await fireEvent.input(screen.getByLabelText('Workload name'), { target: { value: '' } });
    await fireEvent.click(review);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a server name.');
    expect(screen.queryByText('Review the configuration before installing.')).not.toBeInTheDocument();
    await fireEvent.input(screen.getByLabelText('Workload name'), { target: { value: 'my-server' } });
    await fireEvent.click(review);
    expect(await screen.findByText('Review the configuration before installing.')).toBeInTheDocument();
  });

  test('review summarizes the configuration, then installs through the create pipeline', async () => {
    const { onInstalled, onClose } = await openReview(local);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Review filesystem');
    expect(dialog).toHaveTextContent('Registry entry');
    expect(dialog).toHaveTextContent('Filesystem');
    expect(dialog).toHaveTextContent('Transport');
    expect(dialog).toHaveTextContent('stdio');
    expect(dialog).toHaveTextContent('default');
    // The form is replaced by the review summary — no live inputs remain.
    expect(screen.queryByLabelText('Workload name')).not.toBeInTheDocument();

    api.createWorkload.mockResolvedValue({ name: 'filesystem' });
    await fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() => expect(onInstalled).toHaveBeenCalledExactlyOnceWith('filesystem'));
    expect(api.createWorkload).toHaveBeenCalledExactlyOnceWith({
      name: 'filesystem',
      image: 'ghcr.io/stacklok/dockyard/npx/server-filesystem:2.4.0',
      transport: 'stdio',
      proxy_mode: 'streamable-http',
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  test('sends the group only when set; Back returns to the form', async () => {
    renderDialog(local);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Review installation' })).toBeEnabled());
    await fireEvent.input(screen.getByLabelText('Group'), { target: { value: 'engineering' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Review installation' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('engineering');

    await fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('Workload name')).toHaveValue('filesystem');
    expect(screen.getByLabelText('Group')).toHaveValue('engineering');

    await fireEvent.click(screen.getByRole('button', { name: 'Review installation' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledExactlyOnceWith({
        name: 'filesystem',
        image: 'ghcr.io/stacklok/dockyard/npx/server-filesystem:2.4.0',
        transport: 'stdio',
        proxy_mode: 'streamable-http',
        group: 'engineering',
      }),
    );
  });

  test('maps a streamable-http entry onto the create request transport', async () => {
    const http: RegistryServer = { ...local, transport: 'streamable-http' };
    renderDialog(http);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Review installation' })).toBeEnabled());
    await fireEvent.click(screen.getByRole('button', { name: 'Review installation' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledExactlyOnceWith({
        name: 'filesystem',
        image: 'ghcr.io/stacklok/dockyard/npx/server-filesystem:2.4.0',
        transport: 'streamable-http',
        proxy_mode: 'streamable-http',
      }),
    );
  });

  test('create failures surface the typed error and stay in the dialog', async () => {
    await openReview(local);
    api.createWorkload.mockRejectedValue(new ToolHiveApiError(400, 'invalid name', 'POST', '/workloads'));
    await fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() => expect(screen.getByTestId('field-error')).toHaveTextContent(/400/));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  test('connection failures show the unavailable state with a retry', async () => {
    await openReview(local);
    api.createWorkload.mockRejectedValue(new ToolHiveConnectionError('/s.sock', 'POST', '/workloads', 'ECONNREFUSED'));
    await fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() => expect(screen.getByText('Server unavailable')).toBeInTheDocument());
    api.createWorkload.mockResolvedValue({ name: 'filesystem' });
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.createWorkload).toHaveBeenCalledTimes(2));
  });

  test('blocks review until the packages capability resolves', async () => {
    api.getServerInfo.mockResolvedValue({
      mode: 'spawned',
      thvVersion: 'v0.78.0',
      capabilities: { packages: false, secrets: true, volumes: true, networkProfiles: true, podmanHostAccess: false },
    });
    renderDialog(local);
    const review = screen.getByRole('button', { name: 'Review installation' });
    await waitFor(() => expect(review).toBeDisabled());
    expect(screen.getByRole('alert')).toHaveTextContent(/requires ToolHive v0\.79\.0 or newer/i);
    expect(screen.getByRole('alert')).toHaveTextContent('v0.78.0');
  });

  test('remote entries: prefill the URL and install through a url-based create (RI)', async () => {
    const { onInstalled, onClose } = await openReview(remote);
    const dialog = screen.getByRole('dialog');
    expect(screen.getByText('https://mcp.buildkite.com/mcp')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Install creates the remote workload at its upstream URL.');
    // The no-install callout is gone: the Install action exists for URL-backed entries.
    expect(dialog).not.toHaveTextContent('no installation is sent for this entry');

    await fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() => expect(onInstalled).toHaveBeenCalledExactlyOnceWith('buildkite-remote'));
    expect(api.createWorkload).toHaveBeenCalledExactlyOnceWith({
      name: 'buildkite-remote',
      url: 'https://mcp.buildkite.com/mcp',
      transport: 'streamable-http',
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  test('remote entries without a declared transport default to streamable-http', async () => {
    const bare: RegistryServer = { name: 'io.example/bare', title: 'Bare', url: 'https://mcp.example.test/bare' };
    await openReview(bare);
    await fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledExactlyOnceWith({
        name: 'bare',
        url: 'https://mcp.example.test/bare',
        transport: 'streamable-http',
      }),
    );
  });

  test('entries with no reference at all stay uninstallable: Close instead of Install', async () => {
    const broken: RegistryServer = { name: 'io.example/broken', title: 'Broken' };
    await openReview(broken);
    expect(screen.getByRole('dialog')).toHaveTextContent('no image or URL reference');
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument();
    expect(api.createWorkload).not.toHaveBeenCalled();
  });

  test('Escape and Cancel close the dialog without creating anything', async () => {
    const first = renderDialog(local);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Review installation' })).toBeEnabled());
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(first.onClose).toHaveBeenCalledExactlyOnceWith();
    expect(api.createWorkload).not.toHaveBeenCalled();
    first.onClose.mockClear();
    cleanup();

    const second = renderDialog(local);
    await fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(second.onClose).toHaveBeenCalledExactlyOnceWith();
    expect(api.createWorkload).not.toHaveBeenCalled();
  });

  test('no longer self-defines --pd-* aliases (app.css owns them since the ui-svelte Stage 1 token layer)', () => {
    renderDialog(local);
    // --pd-border and friends are not host registry tokens on any Podman Desktop release;
    // app.css :root centralizes the aliases, so the dialog must not carry an inline shim.
    expect(screen.getByRole('presentation').getAttribute('style')).toBeNull();
  });

  test('Escape closes and returns focus to the trigger that opened the dialog', async () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    try {
      trigger.focus();
      const onClose = vi.fn();
      const { unmount } = render(RegistryConfigureDialog, {
        server: local,
        onClose,
        onInstalled: vi.fn(),
      });
      expect(trigger).not.toHaveFocus(); // focus moved into the dialog on open
      await fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(onClose).toHaveBeenCalledExactlyOnceWith();
      unmount(); // the parent unmounts the dialog on close
      expect(trigger).toHaveFocus();
    } finally {
      trigger.remove();
    }
  });
});
