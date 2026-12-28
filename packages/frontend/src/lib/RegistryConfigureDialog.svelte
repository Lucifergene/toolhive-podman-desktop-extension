<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { Button, Input } from '@podman-desktop/ui-svelte';
import { dialogFocus } from './dialogFocus';
import { focusHeading } from './focusHeading';
import { registryWorkloadName } from './registryWorkloadName';
import { toolhiveClient } from '../api/client';
import {
  ToolHiveConnectionError,
  ToolHiveNoServerError,
  type CreateWorkloadRequest,
  type RequestedTransportType,
  type RegistryServer,
  type ToolHiveCapabilities,
} from '/@shared/src/types';

/**
 * Configure flow for one registry entry (locked mockup: configureRegistry → reviewRegistry):
 * required fields (workload name; group optional) → review summary → install.
 *
 * Install reuses the existing create pipeline's semantics (the same kick-off RunForm uses:
 * createWorkload resolves once queued; progress and failures surface via
 * getServerInfo().creates on MCP Servers). The entry's reference is prefilled — image for
 * local (image-backed) entries, url for remote (URL-backed) entries.
 *
 * Remote entries (RI): install submits a url-based create — name + url + transport only.
 * The request needs no image and carries no OAuth material: upstream layers registry
 * oauth_config and resolves remote authentication server-side from the url
 * (B3-01 §1.2/§3.2 — buildRemoteAuthConfigFromMetadata runs in thv, not here).
 */
let {
  server,
  onClose,
  onInstalled,
}: {
  server: RegistryServer;
  onClose: () => void;
  onInstalled: (name: string) => void;
} = $props();

/**
 * Registry entries declare sse/streamable-http; container entries default to stdio. A remote
 * entry without a declared transport can never be stdio — remote MCP servers are direct
 * transports — so it defaults to streamable-http instead of the container fallback.
 */
function registryTransport(entry: RegistryServer): RequestedTransportType {
  if (entry.transport === 'sse' || entry.transport === 'streamable-http') return entry.transport;
  if (entry.url !== undefined) return 'streamable-http';
  return 'stdio';
}

const title = $derived(server.title ?? server.name);
const reference = $derived(server.image ?? server.url ?? '');
/** Every entry with a reference installs: image-backed via image, remote via url (RI). */
const installable = $derived(server.image !== undefined || server.url !== undefined);
const transport = $derived<RequestedTransportType>(registryTransport(server));

let step = $state<'configure' | 'review'>('configure');
// svelte-ignore state_referenced_locally
let name = $state(registryWorkloadName(server.name));
let group = $state('');
let capabilities = $state<ToolHiveCapabilities | undefined>();
let capabilityVersion = $state('');
let capabilityLoadFailed = $state(false);
let capabilityLoading = $state(true);
let pending = $state(false);
let unavailable = $state(false);
let fieldError = $state<string>();
let fieldErrors = $state<Record<string, string>>({});
let dialogElement: HTMLDivElement;
let closed = false;

// Focus restore: the trigger that opened this dialog gets focus back on close (Escape,
// Cancel and the install handoff all unmount it in the parent). Captured before the
// {@attach focusHeading} effect moves focus into the dialog.
const focus = dialogFocus();
focus.capture();

const maxErrorLength = 300;
const subtleText = 'text-sm opacity-75';

const available = () => capabilities?.packages ?? (capabilityLoadFailed && !capabilityLoading);

onMount(() => {
  void loadCapabilities();
});

onDestroy(() => {
  closed = true;
  focus.restore();
});

async function loadCapabilities(): Promise<void> {
  try {
    const info = await toolhiveClient.getServerInfo();
    if (closed) return;
    capabilities = info.capabilities;
    capabilityVersion = info.thvVersion ?? '';
    capabilityLoadFailed = !info.capabilities;
  } catch {
    if (!closed) capabilityLoadFailed = true;
  } finally {
    if (!closed) capabilityLoading = false;
  }
}

function validate(): boolean {
  const errors: Record<string, string> = {};
  if (!name.trim()) errors.name = 'Enter a server name.';
  fieldErrors = errors;
  if (Object.keys(errors).length) {
    dialogElement?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    return false;
  }
  return true;
}

function review(event: Event): void {
  event.preventDefault();
  if (pending || capabilityLoading || !available() || !validate()) return;
  fieldError = undefined;
  unavailable = false;
  step = 'review';
  dialogElement?.querySelector<HTMLElement>('#registry-configure-title')?.focus();
}

function backToConfigure(): void {
  step = 'configure';
  dialogElement?.querySelector<HTMLElement>('#registry-configure-title')?.focus();
}

function buildRequest(): CreateWorkloadRequest {
  // Image-backed entries keep the exact historical request; remote entries submit the
  // url-based create contract (RI): name + url + transport, no image, no proxy_mode.
  const request: CreateWorkloadRequest =
    server.image !== undefined
      ? {
          name: name.trim(),
          image: server.image,
          transport,
          proxy_mode: transport === 'stdio' ? 'streamable-http' : transport,
        }
      : { name: name.trim(), url: server.url ?? '', transport };
  if (group.trim()) request.group = group.trim();
  return request;
}

function sanitize(message: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = message.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return clean.length > maxErrorLength ? clean.slice(0, maxErrorLength) + '…' : clean;
}

async function install(): Promise<void> {
  if (pending || closed || capabilityLoading || !available()) return;
  pending = true;
  fieldError = undefined;
  unavailable = false;
  try {
    const request = buildRequest();
    await toolhiveClient.createWorkload(request);
    if (!closed) onInstalled(request.name);
  } catch (error) {
    if (closed) return;
    if (error instanceof ToolHiveConnectionError || error instanceof ToolHiveNoServerError) {
      unavailable = true;
    } else {
      fieldError = sanitize(error instanceof Error ? error.message : String(error));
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
    aria-labelledby="registry-configure-title"
    tabindex="-1"
    class="registry-dialog flex max-h-[min(92vh,900px)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--pd-modal-border,#c8c8c8)] bg-[var(--pd-modal-bg,#f9fafb)] text-[var(--pd-default-text,inherit)]"
    onkeydown={onKeydown}>
    <header
      class="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--pd-content-table-border,#e4e4e4)] p-5">
      <div>
        <h2 id="registry-configure-title" class="text-xl font-semibold outline-none" {@attach focusHeading}>
          {step === 'configure' ? `Configure ${title}` : `Review ${name.trim()}`}
        </h2>
        <p class={subtleText}>
          {step === 'configure'
            ? `Registry entry ${title} · ${reference}`
            : 'Review the configuration before installing.'}
        </p>
      </div>
      <button type="button" class="rounded px-2 py-1 hover:bg-black/10" aria-label="Close dialog" onclick={close}
        >×</button>
    </header>

    <form class="flex min-h-0 flex-1 flex-col" onsubmit={review}>
      <div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
        {#if step === 'configure'}
          {#if !capabilityLoading && capabilities && !capabilities.packages}
            <div role="alert" class="rounded border border-amber-600 bg-amber-600/10 p-3">
              Installing registry servers requires ToolHive v0.79.0 or newer. {capabilityVersion
                ? `(connected: ${capabilityVersion})`
                : ''}
            </div>
          {/if}
          <label class="flex flex-col gap-1">
            Workload name *
            <Input
              aria-label="Workload name"
              bind:value={name}
              placeholder="my-server"
              aria-invalid={!!fieldErrors.name}
              aria-describedby={fieldErrors.name ? 'registry-name-error' : undefined} />
            {#if fieldErrors.name}<span id="registry-name-error" role="alert" class="text-sm text-red-600"
                >{fieldErrors.name}</span
              >{/if}
          </label>
          <label class="flex flex-col gap-1">
            Group
            <Input aria-label="Group" bind:value={group} />
            <span class={subtleText}>Optional; an unknown group is rejected by ToolHive when installing.</span>
          </label>
          <p class={subtleText}>Source: {reference} · {transport}.</p>
        {:else}
          <dl class="registry-meta">
            <dt>Registry entry</dt>
            <dd>{title}</dd>
            <dt>Source</dt>
            <dd class="font-mono text-xs">{reference}</dd>
            <dt>Transport</dt>
            <dd>{transport}</dd>
            <dt>Group</dt>
            <dd>{group.trim() || 'default'}</dd>
          </dl>
          {#if server.image !== undefined}
            <div class="registry-callout" role="note">
              Install queues the workload and pulls the image in the background — an uncached image can take a few
              minutes. Progress and failures appear on MCP Servers.
            </div>
          {:else if server.url !== undefined}
            <div class="registry-callout" role="note">
              Install creates the remote workload at its upstream URL. ToolHive resolves remote authentication
              server-side; progress and failures appear on MCP Servers.
            </div>
          {:else}
            <div class="registry-callout" role="note">
              This registry entry carries no image or URL reference, so there is nothing to install.
            </div>
          {/if}
        {/if}

        {#if unavailable}
          <div role="alert" class="flex items-center gap-3 rounded border border-red-600 bg-red-600/10 p-3">
            <span class="flex-1">Server unavailable</span>
            <Button type="secondary" disabled={pending} onclick={() => install()}>Retry</Button>
          </div>
        {/if}
        {#if fieldError}<div
            role="alert"
            data-testid="field-error"
            class="rounded border border-red-600 bg-red-600/10 p-3">
            {fieldError}
          </div>{/if}
      </div>

      <footer class="flex shrink-0 justify-end gap-3 border-t border-[var(--pd-content-table-border,#e4e4e4)] p-4">
        {#if step === 'configure'}
          <Button type="secondary" onclick={close}>Cancel</Button>
          <button
            type="submit"
            class="rounded-[6px] border border-[var(--pd-button-primary-border,transparent)] bg-[var(--pd-button-primary-bg,#8e51ff)] px-4 py-2 font-semibold text-[var(--pd-button-primary-text,#ffffff)] shadow-[0px_1px_4px_0px_var(--pd-shadow-color,rgba(0,0,0,0.14))] hover:bg-[var(--pd-button-primary-hover-bg,#9f78ff)] disabled:opacity-50"
            disabled={pending || capabilityLoading || !available()}
            aria-busy={pending}>Review installation</button>
        {:else}
          <Button type="secondary" onclick={backToConfigure}>Back</Button>
          {#if installable}
            <Button
              type="primary"
              disabled={pending || capabilityLoading || !available()}
              inProgress={pending}
              onclick={() => install()}>{pending ? 'Installing…' : 'Install'}</Button>
          {:else}
            <Button type="secondary" onclick={close}>Close</Button>
          {/if}
        {/if}
      </footer>
    </form>
  </div>
</div>
