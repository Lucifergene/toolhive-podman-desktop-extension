<style>
.groups-dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 24px;
  background: color-mix(in srgb, var(--pd-modal-fade, #ffffff) 60%, transparent);
}

.groups-dialog {
  width: 620px;
  max-width: 100%;
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  padding: 20px;
  border: 1px solid var(--pd-modal-border, #c8c8c8);
  border-radius: 0.75rem;
  background: var(--pd-modal-bg, #f9fafb);
  color: var(--pd-default-text, inherit);
}

.groups-dialog h2 {
  margin: 0 0 8px;
  font-size: 14px;
  color: var(--pd-default-text, inherit);
}

.groups-dialog-intro {
  margin: 0 0 14px;
  color: var(--pd-content-card-text, #535051);
}

.group-create {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--pd-content-table-border, #e4e4e4);
}

.group-create input {
  width: 240px;
  max-width: 100%;
  border: 1px solid var(--pd-content-table-border, #e4e4e4);
  border-radius: 4px;
  padding: 6px 9px;
  background: var(--pd-content-bg, transparent);
  color: var(--pd-default-text, inherit);
}

.group-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.group-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--pd-content-table-border, #e4e4e4);
}

.group-row:last-child {
  border-bottom: 0;
}

.group-name {
  font-weight: 550;
}

.group-count {
  flex: 1;
  color: var(--pd-content-card-text, #535051);
  font-size: 11px;
}

.delete-confirm {
  margin-top: 14px;
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--pd-state-error, #b1380b) 45%, transparent);
  border-radius: 7px;
  background: color-mix(in srgb, var(--pd-state-error, #b1380b) 6%, var(--pd-modal-bg, #f9fafb));
}

.delete-confirm h3 {
  margin: 0 0 8px;
  font-size: 13px;
}

.delete-confirm label {
  display: flex;
  gap: 8px;
  align-items: baseline;
  margin: 6px 0;
}

.dialog-error {
  margin-top: 12px;
}

/* Mockup .dialog-foot: right-aligned action row of the modal. */
.dialog-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}
</style>

<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { Button, Spinner } from '@podman-desktop/ui-svelte';
import { CONTRACTS, type RegistryGroup, type Workload } from '/@shared/src/types';
import { toolhiveClient } from '../api/client';
import { formatStatus } from './serverTable';

/**
 * The "Manage groups" modal (F5-02, opened from the Workloads toolbar when
 * `capabilities.groups` is on). Lists groups from `listGroups`; member counts are
 * DERIVED from the live workloads list (the group object never lists its members,
 * spike §2.1), each row naming exactly what membership means. Creating is immediate;
 * deletion asks once with the `with-workloads` choice made EXPLICIT — move members to
 * `default`, or delete them with the group — and a confirm that states exactly what
 * will happen. The `default` group is gated off client-side per
 * `CONTRACTS.protectedGroupName` (upstream DELETE always rejects it with 400): its
 * Delete control is disabled with a tooltip, so no destructive confirmation is
 * reachable; the typed 400 remains the API-side backstop.
 */
let {
  workloads,
  onClose,
  onChanged = () => undefined,
}: {
  /** Live workload list; the source of every member count. */
  workloads: Workload[];
  onClose: () => void;
  /** Notifies the parent to refresh its live list after a create/delete. */
  onChanged?: () => void;
} = $props();

let groups = $state<RegistryGroup[]>([]);
let loading = $state(true);
let loadError = $state(false);
let newGroupName = $state('');
let creating = $state(false);
let createError = $state<string>();
let confirmTarget = $state<string | undefined>();
let deleteMembers = $state(false);
let deleting = $state(false);
let deleteError = $state<string>();
let dialogEl = $state<HTMLDivElement | undefined>();
let previouslyFocused: Element | undefined;
let closed = false;

const confirmCount = $derived(
  confirmTarget === undefined ? 0 : workloads.filter(w => w.group === confirmTarget).length,
);

function memberSummary(name: string): string {
  const count = workloads.filter(w => w.group === name).length;
  if (count === 0) return 'No MCP servers';
  return `${count} MCP server${count === 1 ? '' : 's'}`;
}

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  return String((e as { message?: string } | undefined)?.message ?? e);
}

onMount(() => {
  previouslyFocused = document.activeElement ?? undefined;
  dialogEl?.focus();
  void load();
});

onDestroy(() => {
  closed = true;
  if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
});

async function load(): Promise<void> {
  loading = true;
  loadError = false;
  try {
    const list = await toolhiveClient.listGroups();
    if (closed) return;
    groups = [...(list ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    if (!closed) loadError = true;
  } finally {
    if (!closed) loading = false;
  }
}

async function createGroup(): Promise<void> {
  const name = newGroupName.trim();
  if (!name || creating) return;
  creating = true;
  createError = undefined;
  try {
    await toolhiveClient.createGroup(name);
    if (closed) return;
    groups = [...groups, { name, registered_clients: [] }].sort((a, b) => a.name.localeCompare(b.name));
    newGroupName = '';
    onChanged?.();
  } catch (e) {
    if (!closed) createError = errMsg(e);
  } finally {
    if (!closed) creating = false;
  }
}

function requestDelete(name: string): void {
  confirmTarget = name;
  deleteMembers = false; // the non-destructive path is the explicit default
  deleteError = undefined;
}

function cancelDelete(): void {
  confirmTarget = undefined;
  deleteError = undefined;
}

async function confirmDelete(): Promise<void> {
  const name = confirmTarget;
  if (name === undefined || deleting) return;
  deleting = true;
  deleteError = undefined;
  try {
    await toolhiveClient.deleteGroup(name, deleteMembers);
    if (closed) return;
    groups = groups.filter(g => g.name !== name);
    confirmTarget = undefined;
    onChanged?.();
  } catch (e) {
    if (!closed) deleteError = errMsg(e); // typed 400 for `default`, 404 when vanished
  } finally {
    if (!closed) deleting = false;
  }
}

function onWindowKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    // Escape cancels an open delete confirmation first; only then closes the modal.
    if (confirmTarget !== undefined) cancelDelete();
    else onClose();
    return;
  }
  if (e.key !== 'Tab' || !dialogEl) return;
  const focusables = [
    ...(dialogEl?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea') ?? []),
  ].filter(el => !(el as HTMLButtonElement).disabled);
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (!first || !last) return;
  const active = document.activeElement;
  if (!dialogEl.contains(active)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey && active === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div class="groups-dialog-overlay">
  <div
    class="groups-dialog"
    role="dialog"
    aria-modal="true"
    aria-labelledby="groups-dialog-title"
    tabindex="-1"
    data-testid="groups-dialog"
    bind:this={dialogEl}>
    <h2 id="groups-dialog-title">Manage groups</h2>
    <p class="groups-dialog-intro">
      A group's MCP servers are set when creating or editing a server. Deleting a group either moves its servers to the
      default group or deletes them — you choose.
    </p>

    {#if confirmTarget !== undefined}
      <div class="delete-confirm" data-testid="group-delete-confirm">
        <h3>Delete group {confirmTarget}?</h3>
        <p class="group-count" data-testid="group-delete-members">
          {#if confirmCount === 0}
            This group has no member MCP servers.
          {:else}
            This group has {confirmCount} member MCP server{confirmCount === 1 ? '' : 's'}:
            {workloads
              .filter(w => w.group === confirmTarget)
              .map(w => `${w.name} (${formatStatus(w.status)})`)
              .join(', ')}.
          {/if}
        </p>
        <label>
          <input
            type="radio"
            name="delete-mode"
            data-testid="delete-mode-move"
            checked={!deleteMembers}
            onchange={() => (deleteMembers = false)} />
          <span
            >Keep the servers — move {confirmCount} member MCP server{confirmCount === 1 ? '' : 's'} to the
            <strong>default</strong> group.</span>
        </label>
        <label>
          <input
            type="radio"
            name="delete-mode"
            data-testid="delete-mode-delete"
            checked={deleteMembers}
            onchange={() => (deleteMembers = true)} />
          <span
            >Delete the servers — permanently delete {confirmCount} member MCP server{confirmCount === 1 ? '' : 's'}
            in this group.</span>
        </label>
        {#if deleteError}
          <div role="alert" class="dialog-error thv-error-text" data-testid="group-delete-error">{deleteError}</div>
        {/if}
        <div class="dialog-foot">
          <Button type="secondary" onclick={cancelDelete}>Cancel</Button>
          <button
            type="button"
            class="thv-button thv-button-danger"
            data-testid="confirm-delete-group"
            disabled={deleting}
            aria-busy={deleting}
            onclick={() => void confirmDelete()}>{deleting ? 'Deleting…' : 'Delete group'}</button>
        </div>
      </div>
    {:else if loading}
      <div role="status" class="flex items-center gap-2">
        <Spinner size="1em" label="Loading groups" />Loading groups…
      </div>
    {:else if loadError}
      <div role="alert" class="dialog-error thv-error-text" data-testid="groups-load-error">
        Groups could not be loaded from ToolHive.
        <button type="button" class="thv-link" onclick={() => void load()}>Retry</button>
      </div>
    {:else}
      <div class="group-create">
        <label class="small" for="new-group-name">Group name</label>
        <input
          id="new-group-name"
          aria-label="Group name"
          placeholder="new-group"
          bind:value={newGroupName}
          onkeydown={e => e.key === 'Enter' && void createGroup()} />
        <button
          type="button"
          class="thv-button thv-button-primary"
          data-testid="create-group"
          disabled={creating || !newGroupName.trim()}
          onclick={() => void createGroup()}>Create group</button>
      </div>
      {#if createError}
        <div role="alert" class="dialog-error thv-error-text" data-testid="group-create-error">{createError}</div>
      {/if}
      <ul class="group-list" data-testid="group-list">
        {#each groups as g (g.name)}
          <li class="group-row" data-testid="group-row" data-name={g.name}>
            <span class="group-name">{g.name}</span>
            <span class="group-count" data-testid="group-member-count">{memberSummary(g.name)}</span>
            <button
              type="button"
              class="thv-button thv-button-danger"
              aria-label="Delete group {g.name}"
              data-testid="delete-group"
              disabled={g.name === CONTRACTS.protectedGroupName}
              title={g.name === CONTRACTS.protectedGroupName ? 'The default group is protected' : undefined}
              onclick={() => requestDelete(g.name)}>Delete…</button>
          </li>
        {/each}
      </ul>
    {/if}

    <div class="dialog-foot">
      <Button type="secondary" onclick={onClose}>Close</Button>
    </div>
  </div>
</div>
