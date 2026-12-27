import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { router } from 'tinro';
import { afterEach, describe, expect, test, vi } from 'vitest';
import AddServerDialog from './AddServerDialog.svelte';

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

afterEach(cleanup);

describe('AddServerDialog', () => {
  test('renders the mockup shell: named modal, shared-workflow copy, source select, reference field', () => {
    renderDialog();

    const dialog = screen.getByRole('dialog', { name: 'Add MCP server' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveTextContent('One shared workflow: Registry, Local image/package, or Remote URL.');
    expect(within(dialog).getByLabelText('Server type')).toHaveValue('local');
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
    await fireEvent.change(screen.getByLabelText('Server type'), { target: { value: 'package' } });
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
    await fireEvent.change(screen.getByLabelText('Server type'), { target: { value: 'package' } });
    await fireEvent.input(screen.getByLabelText(/image, package, or upstream url/i), {
      target: { value: 'mcp-server-fetch' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Review configuration' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Prefix the package with npx://, uvx:// or go://.');
    expect(onContinue).not.toHaveBeenCalled();
  });

  test('remote URL: honest deferred state; Browse the registry navigates and invents no create', async () => {
    const { onClose, onContinue } = renderDialog();
    await fireEvent.change(screen.getByLabelText('Server type'), { target: { value: 'remote' } });

    const dialog = screen.getByRole('dialog');
    // The unsupported surface is absent, never disabled-and-confusing.
    expect(within(dialog).queryByLabelText(/image, package, or upstream url/i)).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Review configuration' })).toBeNull();
    expect(dialog).toHaveTextContent(/deferred/i);
    expect(dialog).toHaveTextContent(/arrives together with remote install support for registry entries/i);
    expect(dialog).toHaveTextContent(/review remote \(URL-backed\) entries/i);

    // Even a stray form submission cannot continue a remote reference.
    await fireEvent.submit(within(dialog).getByText('Server type').closest('form') as HTMLFormElement);
    expect(onContinue).not.toHaveBeenCalled();

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Browse the registry' }));
    expect(currentRoutePath()).toBe('/registry');
    expect(onClose).toHaveBeenCalledExactlyOnceWith();
    expect(onContinue).not.toHaveBeenCalled();
  });
});
