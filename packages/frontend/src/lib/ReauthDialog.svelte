<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { Button } from '@podman-desktop/ui-svelte';
import { dialogFocus } from './dialogFocus';
import { toolhiveClient } from '../api/client';
import { ToolHiveConnectionError, ToolHiveNoServerError } from '/@shared/src/types';

/**
 * The remote re-authentication dialog (F6-01). ToolHive has NO per-workload re-auth
 * endpoint (spike §3.4): the supported remediation is RESTART, which reloads the persisted
 * config and re-runs the server-side authentication — a valid cached token refreshes
 * silently, otherwise the OAuth flow opens in a browser on the host.
 *
 * `restartWorkload` resolving only proves the request was ACCEPTED — it never proves
 * authentication. Success is only reported when ToolHive shows the server as Running
 * again, which the MCP Servers poll observes; that is why an accepted restart closes
 * this dialog and returns to the table instead of claiming success here. Credential
 * CHANGES are edit territory (F5), never this dialog.
 */
let {
  name,
  statusContext = undefined,
  onClose,
  onAccepted,
}: {
  /** Immutable workload name (upstream: the name comes from the URL path, never the body). */
  name: string;
  /** Exact backend status_context snapshot at open time; shown verbatim when present. */
  statusContext?: string;
  onClose: () => void;
  /** Called once the restart is ACCEPTED; the parent closes and returns to the polling table. */
  onAccepted: () => void;
} = $props();

let pending = $state(false);
let unavailable = $state(false);
let timeoutNote = $state(false);
let fieldError = $state<string>();
let dialogElement = $state<HTMLDivElement | undefined>();
let closed = false;

// Focus restore: the trigger that opened this dialog gets focus back on close (Escape,
// Cancel and the accepted-restart handoff all unmount it in the parent).
const focus = dialogFocus();
focus.capture();

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  return String((e as { message?: string } | undefined)?.message ?? e);
}

/** The RPC layer's own 10s-window rejection — a plain Error('Timeout'), never a typed class. */
function isRpcTimeout(e: unknown): boolean {
  return (
    errMsg(e) === 'Timeout' &&
    !(e instanceof ToolHiveConnectionError) &&
    !(e instanceof ToolHiveNoServerError) &&
    (e as { name?: string })?.name !== 'ToolHiveApiError'
  );
}

onMount(() => {
  dialogElement?.focus();
});
onDestroy(() => {
  closed = true;
  focus.restore();
});

async function submit(): Promise<void> {
  if (pending || closed) return;
  pending = true;
  fieldError = undefined;
  unavailable = false;
  timeoutNote = false;
  try {
    await toolhiveClient.restartWorkload(name);
    if (closed) return;
    // ACCEPTED only: the restart re-runs authentication asynchronously; never claim more.
    onAccepted();
  } catch (e) {
    if (closed) return;
    if (isRpcTimeout(e)) {
      // The restart still proceeds server-side; the promise alone is not the outcome.
      timeoutNote = true;
    } else if (e instanceof ToolHiveConnectionError || e instanceof ToolHiveNoServerError) {
      unavailable = true;
    } else {
      fieldError = errMsg(e);
    }
  } finally {
    if (!closed) pending = false;
  }
}

function close(): void {
  if (closed) return;
  closed = true;
  onClose();
}

function onDialogKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    close();
    return;
  }
  if (event.key !== 'Tab' || !dialogElement) return;
  const focusable = [
    ...(dialogElement?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]',
    ) ?? []),
  ].filter(element => !element.hidden);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (
    event.shiftKey &&
    (document.activeElement === first ||
      document.activeElement === dialogElement ||
      document.activeElement?.id === 'reauth-dialog-title')
  ) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
}
</script>

<div
  class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
  role="presentation"
  onclick={event => event.target === event.currentTarget && close()}>
  <div
    bind:this={dialogElement}
    role="dialog"
    aria-modal="true"
    aria-labelledby="reauth-dialog-title"
    tabindex="-1"
    data-testid="reauth-dialog"
    class="flex max-h-[min(92vh,900px)] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-[var(--pd-content-table-border,#e4e4e4)] bg-[var(--pd-content-bg)] text-[var(--pd-default-text,inherit)] shadow-xl"
    onkeydown={onDialogKeydown}>
    <header
      class="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--pd-content-table-border,#e4e4e4)] p-5">
      <div>
        <h1 id="reauth-dialog-title" class="text-xl font-semibold">Re-authenticate {name}</h1>
        <p class="text-sm opacity-75">ToolHive reports this server as unauthenticated.</p>
      </div>
      <button type="button" class="rounded px-2 py-1 hover:bg-black/10" aria-label="Close dialog" onclick={close}
        >×</button>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto p-5">
      {#if statusContext}
        <div class="mb-4 rounded border border-amber-600 bg-amber-600/10 p-3" data-testid="reauth-context">
          <p>{statusContext}</p>
        </div>
      {/if}

      <p class="mb-3">
        ToolHive has no per-workload sign-in. Re-authenticating restarts this server: ToolHive reloads its saved
        configuration and runs authentication again — a valid cached token refreshes silently, otherwise the OAuth flow
        opens in a browser.
      </p>
      <p class="mb-3" data-testid="reauth-honesty-note">
        The restart request alone proves nothing. Success is only reported when ToolHive shows this server as
        <strong>Running</strong> again — you will return to MCP Servers, where the live status is the source of truth.
      </p>
      <p class="text-sm opacity-75">
        If the credentials have expired, replacing them requires editing this server first — a restart re-runs
        authentication with the stored credentials.
      </p>

      {#if timeoutNote}
        <div
          role="status"
          data-testid="reauth-timeout-note"
          class="mt-4 rounded border border-amber-600 bg-amber-600/10 p-3">
          The restart is still in progress — this request exceeded the extension's response window, but ToolHive
          continues restarting {name}. Close this dialog and watch the status on MCP Servers.
        </div>
      {/if}
      {#if unavailable}
        <div
          role="alert"
          data-testid="reauth-unavailable"
          class="mt-4 flex items-center gap-3 rounded border border-red-600 bg-red-600/10 p-3">
          <span class="flex-1">ToolHive server unavailable</span>
          <Button type="secondary" disabled={pending} onclick={() => void submit()}>Retry</Button>
        </div>
      {/if}
      {#if fieldError}
        <div role="alert" data-testid="reauth-error" class="mt-4 rounded border border-red-600 bg-red-600/10 p-3">
          {fieldError}
        </div>
      {/if}
    </div>

    <footer class="flex shrink-0 justify-end gap-3 border-t border-[var(--pd-content-table-border,#e4e4e4)] p-4">
      <Button type="secondary" onclick={close}>Cancel</Button>
      <button
        type="button"
        data-testid="reauth-submit"
        class="rounded-[6px] border border-[var(--pd-button-primary-border,transparent)] bg-[var(--pd-button-primary-bg,#8e51ff)] px-4 py-2 font-semibold text-[var(--pd-button-primary-text,#ffffff)] shadow-[0px_1px_4px_0px_var(--pd-shadow-color,rgba(0,0,0,0.14))] hover:bg-[var(--pd-button-primary-hover-bg,#9f78ff)] disabled:opacity-50"
        disabled={pending}
        aria-busy={pending}
        onclick={() => void submit()}>{pending ? 'Restarting…' : 'Restart and re-authenticate'}</button>
    </footer>
  </div>
</div>
