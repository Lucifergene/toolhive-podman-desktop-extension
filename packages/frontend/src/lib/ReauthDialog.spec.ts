import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ToolHiveApiError, ToolHiveConnectionError } from '/@shared/src/types';
import ReauthDialog from './ReauthDialog.svelte';

const api = vi.hoisted(() => ({
  restartWorkload: vi.fn(),
}));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
}));

beforeEach(() => {
  api.restartWorkload.mockReset();
  api.restartWorkload.mockResolvedValue(undefined);
});
afterEach(cleanup);

function mount(props: { name?: string; statusContext?: string } = {}) {
  const onClose = vi.fn();
  const onAccepted = vi.fn();
  render(ReauthDialog, {
    props: { name: props.name ?? 'github', statusContext: props.statusContext, onClose, onAccepted },
  });
  return { onClose, onAccepted };
}

describe('ReauthDialog', () => {
  test('renders the restart semantics honestly and never claims authentication', () => {
    mount({ name: 'github', statusContext: 'Remote server rejected authentication; update credentials.' });
    const dialog = screen.getByTestId('reauth-dialog');
    expect(dialog).toHaveTextContent('Re-authenticate github');
    expect(dialog).toHaveTextContent('ToolHive reports this server as unauthenticated.');
    expect(dialog).toHaveTextContent(/restarts this server/);
    // Exact-backend-status honesty: success is only ToolHive reporting Running again.
    expect(screen.getByTestId('reauth-honesty-note')).toHaveTextContent(/Running/);
    expect(screen.getByTestId('reauth-honesty-note')).toHaveTextContent(/source of truth/);
    expect(dialog).not.toHaveTextContent(/authenticated successfully/i);
    expect(screen.getByRole('button', { name: 'Restart and re-authenticate' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  test('shows the backend status_context verbatim when present, and omits the box otherwise', () => {
    mount({ statusContext: 'Bearer token authentication failed. Please restart the server with a new token.' });
    expect(screen.getByTestId('reauth-context')).toHaveTextContent(
      'Bearer token authentication failed. Please restart the server with a new token.',
    );
    cleanup();
    mount({});
    expect(screen.queryByTestId('reauth-context')).toBeNull();
  });

  test('points at editing for expired credentials (edit is the credential-change surface)', () => {
    mount({});
    expect(screen.getByTestId('reauth-dialog')).toHaveTextContent(/replacing them requires editing this server/);
  });

  test('Cancel closes without issuing a restart', async () => {
    const { onClose, onAccepted } = mount({});
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAccepted).not.toHaveBeenCalled();
    expect(api.restartWorkload).not.toHaveBeenCalled();
  });

  test('Escape closes the dialog', async () => {
    const { onClose } = mount({});
    await fireEvent.keyDown(screen.getByTestId('reauth-dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('Escape closes and returns focus to the trigger that opened the dialog', async () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    try {
      trigger.focus();
      const onClose = vi.fn();
      const { unmount } = render(ReauthDialog, {
        props: { name: 'github', statusContext: undefined, onClose, onAccepted: vi.fn() },
      });
      expect(trigger).not.toHaveFocus(); // focus moved into the dialog on open
      await fireEvent.keyDown(screen.getByTestId('reauth-dialog'), { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
      unmount(); // the parent unmounts the dialog on close
      expect(trigger).toHaveFocus();
    } finally {
      trigger.remove();
    }
  });

  test('an accepted restart issues restartWorkload and hands off (ACCEPTED ≠ authenticated)', async () => {
    const { onAccepted } = mount({ name: 'github' });
    await fireEvent.click(screen.getByTestId('reauth-submit'));
    expect(api.restartWorkload).toHaveBeenCalledExactlyOnceWith('github');
    expect(onAccepted).toHaveBeenCalledTimes(1);
  });

  test('a rejected restart keeps the dialog open with the typed error and no handoff', async () => {
    api.restartWorkload.mockRejectedValueOnce(
      new ToolHiveApiError(400, 'workload github not found', 'POST', '/api/v1beta/workloads/github/restart'),
    );
    const { onAccepted } = mount({});
    await fireEvent.click(screen.getByTestId('reauth-submit'));
    expect(await screen.findByTestId('reauth-error')).toBeInTheDocument();
    expect(screen.getByTestId('reauth-error')).toHaveTextContent(/workload github not found/);
    expect(screen.getByTestId('reauth-dialog')).toBeInTheDocument();
    expect(onAccepted).not.toHaveBeenCalled();
  });

  test('an RPC timeout answers with honest still-in-progress copy, never a success claim', async () => {
    api.restartWorkload.mockRejectedValueOnce(new Error('Timeout'));
    const { onAccepted } = mount({});
    await fireEvent.click(screen.getByTestId('reauth-submit'));
    expect(await screen.findByTestId('reauth-timeout-note')).toBeInTheDocument();
    expect(screen.getByTestId('reauth-timeout-note')).toHaveTextContent(/still in progress/);
    expect(onAccepted).not.toHaveBeenCalled();
    expect(screen.getByTestId('reauth-dialog')).toBeInTheDocument();
  });

  test('a connection failure shows the unavailable banner with Retry', async () => {
    api.restartWorkload.mockRejectedValueOnce(
      new ToolHiveConnectionError('/s.sock', 'POST', '/workloads/github/restart', 'ECONNREFUSED'),
    );
    const { onAccepted } = mount({});
    await fireEvent.click(screen.getByTestId('reauth-submit'));
    expect(await screen.findByTestId('reauth-unavailable')).toBeInTheDocument();
    expect(onAccepted).not.toHaveBeenCalled();
    // Retry re-issues the restart and this time it is accepted.
    api.restartWorkload.mockResolvedValueOnce(undefined);
    await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await vi.waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1));
    expect(api.restartWorkload).toHaveBeenCalledTimes(2);
  });
});
