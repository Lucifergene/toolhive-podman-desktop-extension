import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import RegistryCard from './RegistryCard.svelte';
import type { RegistryServer } from '/@shared/src/types';

const local: RegistryServer = {
  name: 'io.github.stacklok/filesystem',
  title: 'Filesystem',
  description: 'Allows you to do filesystem operations.',
  image: 'ghcr.io/stacklok/dockyard/npx/server-filesystem:2.4.0',
  tier: 'Community',
  status: 'Active',
  transport: 'stdio',
};

const remote: RegistryServer = {
  name: 'io.github.stacklok/buildkite-remote',
  title: 'Buildkite',
  description: 'Interact with Buildkite CI pipelines remotely.',
  url: 'https://mcp.buildkite.com/mcp',
  tier: 'Official',
  status: 'Active',
  transport: 'streamable-http',
};

afterEach(cleanup);

describe('RegistryCard', () => {
  test('renders a local card: title, description, Local badge, configure and details actions', () => {
    render(RegistryCard, { server: local, onConfigure: vi.fn(), onDetails: vi.fn() });
    expect(screen.getByText('Filesystem')).toBeInTheDocument();
    expect(screen.getByText('Allows you to do filesystem operations.')).toBeInTheDocument();
    expect(screen.getByTestId('registry-kind-badge')).toHaveTextContent('Local');
    expect(screen.getByRole('button', { name: 'Configure Filesystem' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More details →' })).toBeInTheDocument();
    // Unsupported badges (source/version) are never invented; tier stays in the details view.
    expect(screen.queryByText('Community')).not.toBeInTheDocument();
  });

  test('renders a remote card: Remote badge and the remote symbol', () => {
    render(RegistryCard, { server: remote, onConfigure: vi.fn(), onDetails: vi.fn() });
    expect(screen.getByText('Buildkite')).toBeInTheDocument();
    expect(screen.getByTestId('registry-kind-badge')).toHaveTextContent('Remote');
    expect(screen.getByText('◌')).toBeInTheDocument();
  });

  test('falls back to the entry name when no title is present', () => {
    render(RegistryCard, {
      server: { name: 'io.github.stacklok/untitled', image: 'x:1' },
      onConfigure: vi.fn(),
      onDetails: vi.fn(),
    });
    expect(screen.getByText('io.github.stacklok/untitled')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Configure io.github.stacklok/untitled' })).toBeInTheDocument();
  });

  test('flags a Deprecated entry with a badge; Active entries get none', () => {
    const onConfigure = vi.fn();
    const onDetails = vi.fn();
    const { unmount } = render(RegistryCard, {
      server: { ...local, status: 'Deprecated' },
      onConfigure,
      onDetails,
    });
    expect(screen.getByTestId('registry-status-badge')).toHaveTextContent('Deprecated');
    unmount();

    render(RegistryCard, { server: local, onConfigure, onDetails });
    expect(screen.queryByTestId('registry-status-badge')).not.toBeInTheDocument();
  });

  test('invokes the configure and details callbacks with the entry', async () => {
    const onConfigure = vi.fn();
    const onDetails = vi.fn();
    render(RegistryCard, { server: local, onConfigure, onDetails });
    await fireEvent.click(screen.getByRole('button', { name: 'Configure Filesystem' }));
    expect(onConfigure).toHaveBeenCalledExactlyOnceWith(local);
    await fireEvent.click(screen.getByRole('button', { name: 'More details →' }));
    expect(onDetails).toHaveBeenCalledExactlyOnceWith(local);
  });
});
