<style>
.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.icon-button:hover,
.icon-button[aria-expanded='true'] {
  background: color-mix(in srgb, var(--pd-default-text, #777) 10%, transparent);
}

.icon-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.row-menu {
  position: fixed;
  z-index: 40;
  min-width: 208px;
  padding: 4px;
  border: 1px solid var(--thv-border);
  border-radius: 5px;
  background: var(--pd-content-bg, #fff);
  box-shadow: 0 6px 18px rgb(0 0 0 / 0.4);
}

.row-menu button {
  display: block;
  width: 100%;
  padding: 7px 12px;
  border: 0;
  border-radius: 3px;
  background: none;
  color: inherit;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}

.row-menu button:hover,
.row-menu button:focus-visible {
  background: color-mix(in srgb, var(--pd-default-text, #777) 14%, transparent);
}

.row-menu hr {
  margin: 4px 0;
  border: 0;
  border-top: 1px solid var(--thv-border);
}

.row-menu .danger {
  color: var(--thv-danger-text);
}
</style>

<script lang="ts">
import { router } from 'tinro';

/**
 * The `⋮` overflow menu of a table row (F1-04). Holds the details link and the delete
 * action, which is last and separated by a divider (locked mockup). The delete trigger
 * just requests confirmation; the caller owns the confirm/execute flow.
 *
 * F5 adds the mockup's "Edit configuration…" entry as the FIRST item; it renders only
 * when the caller passes `onEdit` — the Workloads route passes it exactly when the
 * `workloadEdit` capability is on, so an unsupported edit surface is absent, never
 * disabled-and-confusing.
 *
 * CL adds the mockup's native "Open container" / "Container logs" entries behind a divider
 * after View logs: they navigate Podman Desktop to the workload's container via the
 * openContainerView RPC. They render only when the caller passes `onOpenContainer` — the
 * Workloads route passes it exactly when the workload is container-backed (not `remote`),
 * so a remote row never offers container links it cannot honor.
 */
let {
  name,
  onDelete,
  onEdit = undefined,
  onLogs = undefined,
  onOpenContainer = undefined,
}: {
  name: string;
  /** Ask the parent to open its delete confirmation for this row. */
  onDelete: () => void;
  /** Open the edit-configuration flow for this row (F5); absent ⇒ the menuitem is not rendered. */
  onEdit?: () => void;
  /** Override the View logs navigation (tests); defaults to the detail page's Logs section. */
  onLogs?: () => void;
  /** Open a native Podman Desktop view of this row's container (CL); absent ⇒ the menuitems are not rendered. */
  onOpenContainer?: (view: 'container' | 'logs') => void;
} = $props();

// aria-controls contract (PB): while the menu is open the trigger points at the menu
// element's id. $props.id() is unique per component instance, so two rows never share one.
const propsId = $props.id();
const menuId = `row-menu-${propsId}`;

let open = $state(false);
let trigger = $state<HTMLButtonElement>();
let menuEl = $state<HTMLDivElement | undefined>();

function toggle() {
  if (open) close();
  else open = true;
}

function close(focus = false) {
  open = false;
  if (focus) trigger?.focus();
}

function viewLogs() {
  close();
  if (onLogs) onLogs();
  else router.goto(`/workloads/${name}?section=logs`);
}

function editConfiguration() {
  close();
  onEdit?.();
}

function openContainer(view: 'container' | 'logs') {
  close();
  onOpenContainer?.(view);
}

function requestDelete() {
  close();
  onDelete();
}

function onMenuKeydown(e: KeyboardEvent) {
  if (!menuEl) return;
  const items = [...menuEl.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  if (e.key === 'Escape') {
    e.preventDefault();
    close(true);
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    if (items.length === 0) return;
    let next: number;
    if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    else if (e.key === 'ArrowDown') next = (index + 1) % items.length;
    else next = (index - 1 + items.length) % items.length;
    items[next]?.focus();
  } else if (e.key === 'Tab') {
    close(true);
  }
}

$effect(() => {
  if (!open) return;
  const onDocClick = (e: MouseEvent) => {
    const target = e.target as Node;
    if (trigger?.contains(target) || menuEl?.contains(target)) return;
    close();
  };
  const onDocKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    }
  };
  const onViewportChange = () => close();
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onDocKeydown);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('scroll', onViewportChange, true);
  return () => {
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onDocKeydown);
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('scroll', onViewportChange, true);
  };
});

// Once the menu renders: position it under the trigger (clamped to the viewport, mockup
// placement) and focus the first item (mockup keyboard behavior).
$effect(() => {
  if (!open || !menuEl) return;
  const rect = trigger?.getBoundingClientRect();
  if (rect) {
    const width = menuEl.offsetWidth || 208;
    const height = menuEl.offsetHeight || 120;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const top = Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - height - 8));
    menuEl.style.left = `${left}px`;
    menuEl.style.top = `${top}px`;
  }
  menuEl.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
});
</script>

<button
  type="button"
  class="icon-button"
  data-testid="row-menu-trigger"
  aria-label="More actions for {name}"
  title="More actions for {name}"
  aria-haspopup="menu"
  aria-expanded={open}
  aria-controls={open ? menuId : undefined}
  bind:this={trigger}
  onclick={toggle}>
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="10" cy="4" r="1"></circle>
    <circle cx="10" cy="10" r="1"></circle>
    <circle cx="10" cy="16" r="1"></circle>
  </svg>
</button>
{#if open}
  <div
    class="row-menu"
    id={menuId}
    role="menu"
    aria-label="Actions for {name}"
    tabindex="-1"
    bind:this={menuEl}
    onkeydown={onMenuKeydown}>
    {#if onEdit}
      <button type="button" role="menuitem" onclick={editConfiguration}>Edit configuration…</button>
    {/if}
    <button type="button" role="menuitem" onclick={viewLogs}>View logs</button>
    {#if onOpenContainer}
      <hr />
      <button type="button" role="menuitem" onclick={() => openContainer('container')}>Open container</button>
      <button type="button" role="menuitem" onclick={() => openContainer('logs')}>Container logs</button>
    {/if}
    <hr />
    <button type="button" role="menuitem" class="danger" aria-label="Delete {name}" onclick={requestDelete}
      >Delete server…</button>
  </div>
{/if}
