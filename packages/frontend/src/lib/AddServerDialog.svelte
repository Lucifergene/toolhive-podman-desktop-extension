<script lang="ts">
import { onDestroy } from 'svelte';
import { router } from 'tinro';
import { focusHeading } from './focusHeading';

/**
 * Unified "Add server ▾" dialog (locked mockup: servers heading → add modal).
 * One shared workflow across the three sources:
 * - Local container image → the existing RunForm flow, prefilled with the reference.
 * - Package (npx / uvx / go) → the same RunForm flow with the scheme-prefixed reference as
 *   the image field — the create pipeline accepts npx:// uvx:// go:// schemes (B3 §1.2).
 * - Remote URL → honest deferred state: remote creation arrives with registry remote install
 *   support (deferred); until then the registry reviews remote (URL-backed) entries without
 *   installing. No create call is invented for a URL.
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
let dialogElement: HTMLDivElement;
let closed = false;
// Captured at instantiation — before the dialog's focus heading moves focus — so closing
// restores focus to the "Add server ▾" trigger (App.svelte's openRunForm returnFocus pattern).
let returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;

const PACKAGE_SCHEMES = ['npx://', 'uvx://', 'go://'];
const inputClass =
  'w-full rounded border border-[var(--pd-border)] bg-[var(--pd-content-bg)] px-2 py-1.5 text-[var(--pd-default-text)]';
const subtleText = 'text-sm text-[var(--thv-muted)]';

onDestroy(() => {
  closed = true;
});

function onSourceChange(): void {
  fieldError = undefined;
}

function validate(): boolean {
  const value = reference.trim();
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

/** Local/package (mockup "Review configuration"): hand the reference to the RunForm flow. */
function reviewConfiguration(event: Event): void {
  event.preventDefault();
  // Remote has no reference field and no submit action — its primary action is the registry link.
  if (source === 'remote' || closed || !validate()) return;
  const image = reference.trim();
  // Restore focus to the trigger first so the RunForm that opens next chains focus back to it.
  close();
  onContinue(image);
}

/** Remote: deferred — point at the registry, where remote entries are reviewed without install. */
function browseRegistry(): void {
  close();
  router.goto('/registry');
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
  class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
  role="presentation"
  onclick={event => event.target === event.currentTarget && close()}>
  <div
    bind:this={dialogElement}
    role="dialog"
    aria-modal="true"
    aria-labelledby="add-server-title"
    tabindex="-1"
    class="flex max-h-[min(92vh,900px)] w-full max-w-[620px] flex-col overflow-hidden rounded-lg border border-[var(--thv-border)] bg-[var(--pd-content-bg)] text-[var(--pd-default-text,inherit)] shadow-xl"
    onkeydown={onKeydown}>
    <header class="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--thv-border)] p-5">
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
          <select class={inputClass} aria-label="Server type" bind:value={source} onchange={onSourceChange}>
            <option value="local">Local container image</option>
            <option value="package">Package (npx / uvx / go)</option>
            <option value="remote">Remote URL</option>
          </select>
        </label>

        {#if source === 'remote'}
          <div class="registry-callout" role="note">
            Remote server creation is deferred — it arrives together with remote install support for registry entries.
            Until then, browse the registry to review remote (URL-backed) entries and their configuration.
          </div>
        {:else}
          <label class="flex flex-col gap-1">
            Image, package, or upstream URL
            <input
              class={inputClass}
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
            {#if fieldError}
              <span id="add-server-reference-error" role="alert" class="text-sm text-red-600">{fieldError}</span>
            {/if}
          </label>
          <p class={subtleText}>
            Name, transport, secrets, volumes and network access are configured on the next step.
          </p>
        {/if}
      </div>

      <footer class="flex shrink-0 justify-end gap-3 border-t border-[var(--thv-border)] p-4">
        <button type="button" class="thv-button" onclick={close}>Cancel</button>
        {#if source === 'remote'}
          <button type="button" class="thv-button thv-button-primary" onclick={browseRegistry}
            >Browse the registry</button>
        {:else}
          <button type="submit" class="thv-button thv-button-primary">Review configuration</button>
        {/if}
      </footer>
    </form>
  </div>
</div>
