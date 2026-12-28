<script lang="ts">
import { onDestroy } from 'svelte';
import { router } from 'tinro';
import { Button, Dropdown, Input } from '@podman-desktop/ui-svelte';
import { focusHeading } from './focusHeading';
import { toolhiveClient } from '../api/client';

/**
 * Unified "Add server ▾" dialog (locked mockup: servers heading → add modal).
 * One shared workflow across the three sources:
 * - Local container image → the existing RunForm flow, prefilled with the reference.
 * - Package (npx / uvx / go) → the same RunForm flow with the scheme-prefixed reference as
 *   the image field — the create pipeline accepts npx:// uvx:// go:// schemes (B3 §1.2).
 * - Remote URL → a url-based create submitted straight from this dialog (RI): the workload
 *   name is derived from the URL's host and transport defaults to streamable-http; remote
 *   authentication resolves server-side (the request carries only name + url + transport).
 */
let {
  onClose,
  onContinue,
}: {
  onClose: () => void;
  onContinue: (image: string) => void;
} = $props();

type Source = 'local' | 'package' | 'remote';
let source = $state<Source>('local');
let reference = $state('');
let fieldError = $state<string>();
let pending = $state(false);
let dialogElement: HTMLDivElement;
let closed = false;
// Captured at instantiation — before the dialog's focus heading moves focus — so closing
// restores focus to the "Add server ▾" trigger (App.svelte's openRunForm returnFocus pattern).
let returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;

const PACKAGE_SCHEMES = ['npx://', 'uvx://', 'go://'];
const maxErrorLength = 300;
const subtleText = 'text-sm opacity-75';
/** Source options for the library Dropdown (replaces the native source-type select). */
const SOURCE_OPTIONS: { value: Source; label: string }[] = [
  { value: 'local', label: 'Local container image' },
  { value: 'package', label: 'Package (npx / uvx / go)' },
  { value: 'remote', label: 'Remote URL' },
];

onDestroy(() => {
  closed = true;
});

function onSourceChange(): void {
  fieldError = undefined;
}

/** The Dropdown reports selections through onChange; narrow the string back to the Source union. */
function selectSource(value: string): void {
  if (value === 'local' || value === 'package' || value === 'remote') source = value;
  onSourceChange();
}

/** Workload name derived from a remote URL's host — the same safe-char set as registryWorkloadName. */
function remoteWorkloadName(value: string): string {
  try {
    const safe = new URL(value).hostname.toLowerCase().replaceAll(/[^a-z0-9_-]/g, '-');
    let start = 0;
    let end = safe.length;
    while (start < end && safe[start] === '-') start++;
    while (end > start && safe[end - 1] === '-') end--;
    return safe.slice(start, end) || 'remote-server';
  } catch {
    return 'remote-server';
  }
}

/** Remote references must be http(s) URLs; a remote MCP server cannot be anything else. */
function remoteReferenceError(value: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return 'Enter the remote server URL (for example https://mcp.example.com/mcp).';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'The remote server URL must start with http:// or https://.';
  }
  if (!parsed.hostname) {
    return 'The remote server URL must include a host.';
  }
  return undefined;
}

function validate(): boolean {
  const value = reference.trim();
  if (source === 'remote') {
    fieldError = value ? remoteReferenceError(value) : 'Enter the remote server URL.';
    return fieldError === undefined;
  }
  if (!value) {
    fieldError = source === 'local' ? 'Enter a container image reference.' : 'Enter a package reference.';
    return false;
  }
  if (source === 'package' && !PACKAGE_SCHEMES.some(scheme => value.startsWith(scheme))) {
    fieldError = 'Prefix the package with npx://, uvx:// or go://.';
    return false;
  }
  fieldError = undefined;
  return true;
}

function close(): void {
  if (closed) return;
  closed = true;
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  onClose();
}

function sanitize(message: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = message.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return clean.length > maxErrorLength ? clean.slice(0, maxErrorLength) + '…' : clean;
}

/**
 * Local/package (mockup "Review configuration"): hand the reference to the RunForm flow.
 * Remote (RI): submit the url-based create here — remote installs have no further
 * configuration step, so the shared button is the submit.
 */
function reviewConfiguration(event: Event): void {
  event.preventDefault();
  if (closed || !validate()) return;
  if (source === 'remote') {
    void submitRemoteCreate();
    return;
  }
  const image = reference.trim();
  // Restore focus to the trigger first so the RunForm that opens next chains focus back to it.
  close();
  onContinue(image);
}

/** Remote (RI): kick off the url-based create; progress and failures surface on MCP Servers. */
async function submitRemoteCreate(): Promise<void> {
  if (pending || closed) return;
  pending = true;
  const url = reference.trim();
  try {
    await toolhiveClient.createWorkload({
      name: remoteWorkloadName(url),
      url,
      transport: 'streamable-http',
    });
  } catch (error) {
    if (!closed) {
      fieldError = sanitize(error instanceof Error ? error.message : String(error));
      pending = false;
    }
    return;
  }
  close();
  router.goto('/');
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    close();
    return;
  }
  if (event.key !== 'Tab') return;
  const focusable = [
    ...(dialogElement?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]',
    ) ?? []),
  ];
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogElement)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
</script>

<div
  class="fixed inset-0 z-50 flex items-center justify-center bg-[var(--pd-modal-fade,#ffffff)]/60 p-3 sm:p-6"
  role="presentation"
  onclick={event => event.target === event.currentTarget && close()}>
  <div
    bind:this={dialogElement}
    role="dialog"
    aria-modal="true"
    aria-labelledby="add-server-title"
    tabindex="-1"
    class="flex max-h-[min(92vh,900px)] w-full max-w-[620px] flex-col overflow-hidden rounded-xl border border-[var(--pd-modal-border,#c8c8c8)] bg-[var(--pd-modal-bg,#f9fafb)] text-[var(--pd-default-text,inherit)]"
    onkeydown={onKeydown}>
    <header
      class="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--pd-content-table-border,#e4e4e4)] p-5">
      <div>
        <h2 id="add-server-title" class="text-xl font-semibold outline-none" {@attach focusHeading}>Add MCP server</h2>
        <p class={subtleText}>One shared workflow: Registry, Local image/package, or Remote URL.</p>
      </div>
      <button type="button" class="rounded px-2 py-1 hover:bg-black/10" aria-label="Close dialog" onclick={close}
        >×</button>
    </header>

    <form class="flex min-h-0 flex-1 flex-col" onsubmit={reviewConfiguration}>
      <div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
        <label class="flex flex-col gap-1">
          Server type
          <Dropdown value={source} onChange={selectSource} options={SOURCE_OPTIONS} />
        </label>

        <label class="flex flex-col gap-1">
          Image, package, or upstream URL
          <Input
            aria-label="Image, package, or upstream URL"
            placeholder="Reference from the selected source"
            bind:value={reference}
            aria-invalid={!!fieldError}
            aria-describedby={fieldError ? 'add-server-reference-error' : undefined} />
          {#if source === 'package'}
            <span class={subtleText}>
              Prefix the package with its scheme: npx://package, uvx://package or go://package.
            </span>
          {/if}
          {#if source === 'remote'}
            <span class={subtleText}>
              Remote MCP server URL, e.g. https://mcp.example.com/mcp. The workload name is derived from the host.
            </span>
          {/if}
          {#if fieldError}
            <span id="add-server-reference-error" role="alert" class="text-sm text-red-600">{fieldError}</span>
          {/if}
        </label>
        {#if source === 'remote'}
          <p class={subtleText}>
            The create is queued in the background — progress and failures appear on MCP Servers. ToolHive resolves
            remote authentication server-side.
          </p>
        {:else}
          <p class={subtleText}>
            Name, transport, secrets, volumes and network access are configured on the next step.
          </p>
        {/if}
      </div>

      <footer class="flex shrink-0 justify-end gap-3 border-t border-[var(--pd-content-table-border,#e4e4e4)] p-4">
        <Button type="secondary" onclick={close}>Cancel</Button>
        <button
          type="submit"
          class="rounded-[6px] border border-[var(--pd-button-primary-border,transparent)] bg-[var(--pd-button-primary-bg,#8e51ff)] px-4 py-2 font-semibold text-[var(--pd-button-primary-text,#ffffff)] shadow-[0px_1px_4px_0px_var(--pd-shadow-color,rgba(0,0,0,0.14))] hover:bg-[var(--pd-button-primary-hover-bg,#9f78ff)] disabled:opacity-50"
          disabled={pending}
          aria-busy={pending}>Review configuration</button>
      </footer>
    </form>
  </div>
</div>
