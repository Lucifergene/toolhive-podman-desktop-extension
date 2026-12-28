import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { router } from 'tinro';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import AddServerDialog from './AddServerDialog.svelte';
import { ToolHiveApiError } from '/@shared/src/types';

const api = vi.hoisted(() => ({ createWorkload: vi.fn() }));
vi.mock('../api/client', () => ({ toolhiveClient: api }));

function renderDialog() {
  const onClose = vi.fn();
  const onContinue = vi.fn();
  render(AddServerDialog, { props: { onClose, onContinue } });
  return { onClose, onContinue };
}

function currentRoutePath(): string {
  let path = '';
  router.subscribe(route => (path = route.path))();
  return path;
}

beforeEach(() => {
  api.createWorkload.mockReset();
  api.createWorkload.mockResolvedValue({ name: 'created' });
});
afterEach(cleanup);

describe('AddServerDialog', () => {
  test('renders the mockup shell: named modal, shared-workflow copy, source select, reference field', () => {
    renderDialog();

    const dialog = screen.getByRole('dialog', { name: 'Add MCP server' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveTextContent('One shared workflow: Registry, Local image/package, or Remote URL.');
    // The library Dropdown replaces the native <select>: its trigger (labelled "Server type"
    // through the wrapping label) shows the selected option's label instead of a select value.
    expect(within(dialog).getByLabelText('Server type')).toHaveTextContent('Local container image');
    expect(within(dialog).getByRole('button', { name: 'Review configuration' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/image, package, or upstream url/i)).toBeInTheDocument();
  });

  test('Escape, × and Cancel close without continuing', async () => {
    const first = renderDialog();
    await fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(first.onClose).toHaveBeenCalledExactlyOnceWith();
    expect(first.onContinue).not.toHaveBeenCalled();
    first.onClose.mockClear();
    cleanup();

    const second = renderDialog();
    await fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(second.onClose).toHaveBeenCalledExactlyOnceWith();
    expect(second.onContinue).not.toHaveBeenCalled();
    cleanup();

    const third = renderDialog();
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(third.onClose).toHaveBeenCalledExactlyOnceWith();
    expect(third.onContinue).not.toHaveBeenCalled();
  });

  test('Tab wraps inside the modal (focus trap) and focus returns to the trigger on close', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    renderDialog();

    const dialog = screen.getByRole('dialog');
    const close = screen.getByRole('button', { name: 'Close dialog' });
    const review = screen.getByRole('button', { name: 'Review configuration' });
    review.focus();
    await fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(close).toHaveFocus();
    await fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(review).toHaveFocus();

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(trigger).toHaveFocus();
    trigger.remove();
  });

  test('local container image: the reference continues into the run flow as the image prefill', async () => {
    const { onClose, onContinue } = renderDialog();
    await fireEvent.input(screen.getByLabelText(/image, package, or upstream url/i), {
      target: { value: '  mcp/fetch  ' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    expect(onContinue).toHaveBeenCalledExactlyOnceWith('mcp/fetch');
    expect(onClose).toHaveBeenCalledExactlyOnceWith();
  });

  test('local: an empty reference is rejected with guidance; nothing continues', async () => {
    const { onClose, onContinue } = renderDialog();
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a container image reference.');
    expect(onContinue).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test('package: hint shows the three schemes; a scheme-prefixed reference continues as the image', async () => {
    const { onContinue } = renderDialog();
    // The library Dropdown is a button/popup widget: open it via the labelled trigger and
    // click the option (fireEvent.change on a <select> can no longer reach it).
    await fireEvent.click(screen.getByLabelText('Server type'));
    await fireEvent.click(screen.getByRole('button', { name: 'Package (npx / uvx / go)' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('npx://package');
    expect(dialog).toHaveTextContent('uvx://package');
    expect(dialog).toHaveTextContent('go://package');
    await fireEvent.input(screen.getByLabelText(/image, package, or upstream url/i), {
      target: { value: 'uvx://mcp-server-fetch' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    expect(onContinue).toHaveBeenCalledExactlyOnceWith('uvx://mcp-server-fetch');
  });

  test('package: a bare reference is rejected with scheme guidance; nothing continues', async () => {
    const { onContinue } = renderDialog();
    await fireEvent.click(screen.getByLabelText('Server type'));
    await fireEvent.click(screen.getByRole('button', { name: 'Package (npx / uvx / go)' }));
    await fireEvent.input(screen.getByLabelText(/image, package, or upstream url/i), {
      target: { value: 'mcp-server-fetch' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Prefix the package with npx://, uvx:// or go://.');
    expect(onContinue).not.toHaveBeenCalled();
  });

  test('remote URL: reference input + Review configuration submits a url-based create (RI)', async () => {
    const { onClose, onContinue } = renderDialog();
    // The library Dropdown is a button/popup widget: open it via the labelled trigger and
    // click the option (fireEvent.change on a <select> can no longer reach it).
    await fireEvent.click(screen.getByLabelText('Server type'));
    await fireEvent.click(screen.getByRole('button', { name: 'Remote URL' }));

    const dialog = screen.getByRole('dialog');
    // The shared reference input and submit action replace the deferred callout + registry redirect.
    expect(within(dialog).getByLabelText(/image, package, or upstream url/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Review configuration' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Browse the registry' })).toBeNull();
    expect(dialog).not.toHaveTextContent(/deferred/i);

    await fireEvent.input(screen.getByLabelText(/image, package, or upstream url/i), {
      target: { value: 'https://mcp.buildkite.com/mcp' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));

    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledExactlyOnceWith({
        name: 'mcp-buildkite-com',
        url: 'https://mcp.buildkite.com/mcp',
        transport: 'streamable-http',
      }),
    );
    // Post-submit matches the other install paths: the create-pending banner lives on MCP Servers.
    expect(currentRoutePath()).toBe('/');
    expect(onClose).toHaveBeenCalledExactlyOnceWith();
    expect(onContinue).not.toHaveBeenCalled();
  });

  test('remote URL: an empty reference is rejected with guidance; nothing is created', async () => {
    const { onClose, onContinue } = renderDialog();
    // The library Dropdown is a button/popup widget: open it via the labelled trigger and
    // click the option (fireEvent.change on a <select> can no longer reach it).
    await fireEvent.click(screen.getByLabelText('Server type'));
    await fireEvent.click(screen.getByRole('button', { name: 'Remote URL' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the remote server URL.');
    expect(api.createWorkload).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(onContinue).not.toHaveBeenCalled();
  });

  test('remote URL: references without a scheme or a non-http scheme are rejected', async () => {
    renderDialog();
    // The library Dropdown is a button/popup widget: open it via the labelled trigger and
    // click the option (fireEvent.change on a <select> can no longer reach it).
    await fireEvent.click(screen.getByLabelText('Server type'));
    await fireEvent.click(screen.getByRole('button', { name: 'Remote URL' }));
    await fireEvent.input(screen.getByLabelText(/image, package, or upstream url/i), {
      target: { value: 'mcp.example.test/mcp' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter the remote server URL (for example https://mcp.example.com/mcp).',
    );
    expect(api.createWorkload).not.toHaveBeenCalled();

    await fireEvent.input(screen.getByLabelText(/image, package, or upstream url/i), {
      target: { value: 'ftp://mcp.example.test/mcp' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    expect(screen.getByRole('alert')).toHaveTextContent('The remote server URL must start with http:// or https://.');
    expect(api.createWorkload).not.toHaveBeenCalled();
  });

  test('remote URL: a failed create surfaces the error and keeps the dialog open', async () => {
    const { onClose } = renderDialog();
    api.createWorkload.mockRejectedValue(new ToolHiveApiError(400, 'invalid name', 'POST', '/workloads'));
    // The library Dropdown is a button/popup widget: open it via the labelled trigger and
    // click the option (fireEvent.change on a <select> can no longer reach it).
    await fireEvent.click(screen.getByLabelText('Server type'));
    await fireEvent.click(screen.getByRole('button', { name: 'Remote URL' }));
    await fireEvent.input(screen.getByLabelText(/image, package, or upstream url/i), {
      target: { value: 'https://mcp.example.test/mcp' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/400/));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    // The failed create is retryable from the same dialog.
    api.createWorkload.mockResolvedValue({ name: 'created' });
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    await waitFor(() => expect(api.createWorkload).toHaveBeenCalledTimes(2));
  });
});
