import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import DeleteConfirmDialog from './DeleteConfirmDialog.svelte';

afterEach(cleanup);

function mount(name = 'alpha') {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const rendered = render(DeleteConfirmDialog, { props: { name, onConfirm, onCancel } });
  return { ...rendered, onConfirm, onCancel };
}

describe('DeleteConfirmDialog', () => {
  test('renders the mockup modal: heading-named, danger Confirm plus Cancel', () => {
    mount('alpha');

    const dialog = screen.getByRole('dialog', { name: 'Delete alpha?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText('Remove this MCP server through ToolHive?')).toBeInTheDocument();

    const buttons = within(dialog).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    // Library Button: the danger styling rides on the danger token classes.
    expect(within(dialog).getByRole('button', { name: 'Confirm delete alpha' })).toHaveClass(
      'bg-[var(--pd-button-danger-bg)]',
    );
    expect(within(dialog).getByRole('button', { name: 'Cancel delete alpha' })).toBeInTheDocument();
  });

  test('Confirm confirms once; Cancel cancels; neither triggers the other', async () => {
    const { onConfirm, onCancel } = mount('alpha');

    await fireEvent.click(screen.getByRole('button', { name: 'Confirm delete alpha' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel delete alpha' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  test('Escape cancels', async () => {
    const { onCancel, onConfirm } = mount('alpha');

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  test('focus moves into the modal on open and back to the trigger on close', async () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    try {
      trigger.focus();
      const { unmount } = mount('alpha');

      // Open: focus moves into the modal — never to <body> (H1-C).
      expect(screen.getByRole('dialog', { name: 'Delete alpha?' })).toHaveFocus();
      expect(trigger).not.toHaveFocus();

      await fireEvent.keyDown(window, { key: 'Escape' });
      unmount(); // the parent unmounts the modal on cancel
      expect(trigger).toHaveFocus();
    } finally {
      trigger.remove();
    }
  });

  test('Tab wraps inside the modal (focus trap like the mockup native dialog)', async () => {
    mount('alpha');

    const cancel = screen.getByRole('button', { name: 'Cancel delete alpha' });
    const confirm = screen.getByRole('button', { name: 'Confirm delete alpha' });
    confirm.focus();
    await fireEvent.keyDown(window, { key: 'Tab' });
    expect(cancel).toHaveFocus();
    await fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(confirm).toHaveFocus();
  });
});
