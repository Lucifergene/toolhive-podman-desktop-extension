import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import RegistryDetailsDialog from './RegistryDetailsDialog.svelte';
import type { RegistryServer } from '/@shared/src/types';

const full: RegistryServer = {
  name: 'io.github.stacklok/filesystem',
  title: 'Filesystem',
  description: 'Allows you to do filesystem operations.',
  image: 'ghcr.io/stacklok/dockyard/npx/server-filesystem:2.4.0',
  repository: 'https://github.com/modelcontextprotocol/servers',
  tier: 'Community',
  status: 'Active',
  transport: 'stdio',
  tags: ['create_directory', 'edit_file', 'filesystem'],
  metadata: { stars: 89916, last_updated: '2026-08-28T04:52:41Z' },
  overview: '## Filesystem MCP Server\n\nProvides filesystem access.',
};

const remote: RegistryServer = {
  name: 'io.github.stacklok/buildkite-remote',
  title: 'Buildkite',
  description: 'Interact with Buildkite CI pipelines remotely.',
  url: 'https://mcp.buildkite.com/mcp',
  transport: 'streamable-http',
};

afterEach(cleanup);

describe('RegistryDetailsDialog', () => {
  test('shows every real payload field of a local entry', () => {
    render(RegistryDetailsDialog, { server: full, onClose: vi.fn(), onConfigure: vi.fn() });
    const dialog = screen.getByRole('dialog', { name: 'Filesystem' });
    expect(dialog).toHaveTextContent('io.github.stacklok/filesystem');
    expect(dialog).toHaveTextContent('Allows you to do filesystem operations.');
    expect(dialog).toHaveTextContent('Local');
    expect(dialog).toHaveTextContent('ghcr.io/stacklok/dockyard/npx/server-filesystem:2.4.0');
    expect(dialog).toHaveTextContent('stdio');
    expect(dialog).toHaveTextContent('Community');
    expect(dialog).toHaveTextContent('Active');
    expect(dialog).toHaveTextContent('★ 89916');
    expect(dialog).toHaveTextContent('2026-08-28');
    expect(screen.getByRole('link', { name: 'https://github.com/modelcontextprotocol/servers' })).toHaveAttribute(
      'href',
      'https://github.com/modelcontextprotocol/servers',
    );
    for (const tag of full.tags ?? []) expect(screen.getByText(tag)).toBeInTheDocument();
    expect(dialog).toHaveTextContent('## Filesystem MCP Server');
    // The mockup's illustrative "Required inputs" row has no payload backing.
    expect(screen.queryByText('Required inputs')).not.toBeInTheDocument();
  });

  test('shows a remote entry with its URL reference and omits absent fields', () => {
    render(RegistryDetailsDialog, { server: remote, onClose: vi.fn(), onConfigure: vi.fn() });
    const dialog = screen.getByRole('dialog', { name: 'Buildkite' });
    expect(dialog).toHaveTextContent('Remote');
    expect(dialog).toHaveTextContent('https://mcp.buildkite.com/mcp');
    expect(dialog).toHaveTextContent('streamable-http');
    // No tier/status/tags/metadata/overview/repository on this entry: no invented values.
    expect(screen.queryByText('Tier')).not.toBeInTheDocument();
    expect(screen.queryByText('Status')).not.toBeInTheDocument();
    expect(screen.queryByText('Stars')).not.toBeInTheDocument();
    expect(screen.queryByText('Tags')).not.toBeInTheDocument();
    expect(screen.queryByText('Overview')).not.toBeInTheDocument();
    expect(screen.queryByText('Repository')).not.toBeInTheDocument();
  });

  test('Configure installation hands the entry to the configure flow; Close and Escape close the dialog', async () => {
    const onClose = vi.fn();
    const onConfigure = vi.fn();
    const { unmount } = render(RegistryDetailsDialog, { server: full, onClose, onConfigure });
    await fireEvent.click(screen.getByRole('button', { name: 'Configure installation' }));
    expect(onConfigure).toHaveBeenCalledExactlyOnceWith(full);
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledExactlyOnceWith();
    unmount();

    render(RegistryDetailsDialog, { server: remote, onClose, onConfigure });
    await fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test('Escape closes and returns focus to the trigger that opened the dialog', async () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    try {
      trigger.focus();
      const onClose = vi.fn();
      const { unmount } = render(RegistryDetailsDialog, { server: full, onClose, onConfigure: vi.fn() });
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
