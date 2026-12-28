<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { router } from 'tinro';
import { Button, NavPage, Spinner } from '@podman-desktop/ui-svelte';
import { toolhiveClient } from '../api/client';
import ErrorBanner from '../lib/ErrorBanner.svelte';
import RegistryAuthBanner from '../lib/RegistryAuthBanner.svelte';
import RegistryCard from '../lib/RegistryCard.svelte';
import RegistryFilterBar, { type RegistryTypeFilter, type RegistryView } from '../lib/RegistryFilterBar.svelte';
import RegistryDetailsDialog from '../lib/RegistryDetailsDialog.svelte';
import RegistryConfigureDialog from '../lib/RegistryConfigureDialog.svelte';
import { AUTH_POLL_ATTEMPTS, AUTH_POLL_INTERVAL_MS, type RegistryAuthUi } from '../lib/registryAuthFlow';
import {
  ToolHiveRegistryError,
  type RegistryAuthStatus,
  type RegistryServer,
  type ServerInfo,
} from '/@shared/src/types';

const DEBOUNCE_MS = 300;

let { onAddServer = () => undefined }: { onAddServer?: (prefill?: { image?: string; name?: string }) => void } =
  $props();

let servers = $state<RegistryServer[]>([]);
let query = $state('');
let typeFilter = $state<RegistryTypeFilter>('all');
let view = $state<RegistryView>('grid');
let loading = $state(true);
let refreshing = $state(false);
let error = $state<{ name?: string; message: string }>();
let dialog = $state<{ mode: 'details' | 'configure'; server: RegistryServer }>();
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;

// --- registry auth (F6-02) -----------------------------------------------------------------
let serverInfo = $state<ServerInfo | undefined>();
let authStatus = $state<RegistryAuthStatus | undefined>();
let authUi = $state<RegistryAuthUi>({ mode: 'hidden' });
let signingOut = false;
let destroyed = false;
let authPollSeq = 0;

/** B3 capability gate: every registry-auth affordance is absent unless advertised. */
const registryAuthSupported = $derived(serverInfo?.capabilities?.registryAuth === true);
/** The typed 503 { code: 'registry_auth_required' } envelope F3 surfaces (branch on `code`). */
const authRequiredError = $derived(
  registryAuthSupported && error instanceof ToolHiveRegistryError && error.code === 'registry_auth_required'
    ? error
    : undefined,
);
/**
 * Banner precedence: an active flow step (pending / login-error / timeout) wins, then the
 * derived auth-required state, then the session confirmations (signed-in / signed-out).
 * Undefined means no auth chrome at all — the honest default when nothing is actionable.
 */
const authBanner = $derived.by(() => {
  if (!registryAuthSupported) return undefined;
  if (authUi.mode === 'pending' || authUi.mode === 'login-error' || authUi.mode === 'timeout') return authUi;
  if (authRequiredError) return { mode: 'required' as const, message: authRequiredError.message };
  if (authUi.mode === 'signed-in' || authUi.mode === 'signed-out') return authUi;
  return undefined;
});
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/** Remote entries are URL-backed (`remote_servers`); everything else is image-backed (`servers`). */
const isRemote = (server: RegistryServer): boolean => server.url !== undefined;
const visible = $derived(
  servers.filter(server => typeFilter === 'all' || (typeFilter === 'remote') === isRemote(server)),
);
const filtering = $derived(Boolean(query.trim()) || typeFilter !== 'all');

async function load(q: string): Promise<void> {
  const mine = ++seq;
  loading = true;
  try {
    const result = q ? await toolhiveClient.searchRegistry(q) : await toolhiveClient.listRegistry();
    if (mine !== seq) return;
    servers = result;
    error = undefined;
  } catch (err) {
    if (mine !== seq) return;
    error = err instanceof Error ? err : { message: String(err) };
  } finally {
    if (mine === seq) loading = false;
  }
}

async function refresh(): Promise<void> {
  if (refreshing) return;
  clearTimeout(timer);
  timer = undefined;
  const mine = ++seq;
  const activeQuery = query.trim();
  refreshing = true;
  loading = false;
  error = undefined;
  try {
    await toolhiveClient.refreshRegistry();
    const all = await toolhiveClient.listRegistry();
    const results = activeQuery ? await toolhiveClient.searchRegistry(activeQuery) : all;
    if (mine !== seq || activeQuery !== query.trim()) return;
    servers = results;
  } catch (err) {
    if (mine === seq) error = err instanceof Error ? err : { message: String(err) };
  } finally {
    refreshing = false;
  }
}

function handleSearchInput(next: string): void {
  query = next;
  clearTimeout(timer);
  timer = setTimeout(() => {
    load(query.trim()).catch(() => undefined);
  }, DEBOUNCE_MS);
}

function openConfigure(server: RegistryServer): void {
  dialog = { mode: 'configure', server };
}

/**
 * The restored mockup heading affordance: registry source + OAuth configuration
 * live in the Settings → Registry section (RG). The same registryAuth capability
 * gates that Settings tab, so the button appears only when a tab to land on
 * exists — never as a dead end.
 */
function goSettings(): void {
  // Deep link: the Registry section, not just the page (VP-C follow-up).
  router.goto('/settings?section=registry');
}

function openDetails(server: RegistryServer): void {
  dialog = { mode: 'details', server };
}

function closeDialog(): void {
  dialog = undefined;
}

/** Install kick-off accepted: follow the create pipeline's progress on MCP Servers. */
function handleInstalled(): void {
  dialog = undefined;
  router.goto('/');
}

// --- registry auth flow (F6-02) -------------------------------------------------------------

/** Capability + auth-status probe on mount; any failure just keeps the auth UI absent. */
async function loadAuthContext(): Promise<void> {
  try {
    const info = await toolhiveClient.getServerInfo();
    if (destroyed) return;
    serverInfo = info;
  } catch {
    if (destroyed) return;
    serverInfo = undefined;
    return;
  }
  if (serverInfo?.capabilities?.registryAuth !== true) return;
  try {
    const status = await toolhiveClient.getRegistryAuthStatus();
    if (destroyed) return;
    authStatus = status;
  } catch {
    // No status reported yet: the banner still works, and sign-in polling re-probes.
  }
}

async function refreshAuthStatus(): Promise<void> {
  try {
    const status = await toolhiveClient.getRegistryAuthStatus();
    if (destroyed) return;
    authStatus = status;
  } catch {
    // The last reported state stays; the next successful probe updates it.
  }
}

/**
 * Kick-off semantics (B3-05): registryLogin resolving means the login was kicked off (or a
 * cached token answered fast) — NEVER proof of authentication. A typed rejection (400
 * OAuth-not-configured) surfaces immediately; otherwise the poll below is the only proof.
 */
async function signIn(): Promise<void> {
  if (authUi.mode === 'pending') return;
  const pollId = ++authPollSeq;
  authUi = { mode: 'pending' };
  try {
    await toolhiveClient.registryLogin();
  } catch (err) {
    if (destroyed || pollId !== authPollSeq) return;
    authUi = { mode: 'login-error', message: err instanceof Error ? err.message : String(err) };
    return;
  }
  if (destroyed || pollId !== authPollSeq) return;
  await waitForRegistryAuthenticated(pollId);
}

/** Polls ToolHive's reported auth_status until authenticated, or an honest timeout. */
async function waitForRegistryAuthenticated(pollId: number): Promise<void> {
  for (let attempt = 0; attempt < AUTH_POLL_ATTEMPTS; attempt++) {
    await sleep(AUTH_POLL_INTERVAL_MS);
    if (destroyed || pollId !== authPollSeq) return;
    try {
      const status = await toolhiveClient.getRegistryAuthStatus();
      if (destroyed || pollId !== authPollSeq) return;
      authStatus = status;
      if (status.auth_status === 'authenticated') {
        // ToolHive reported it — the only proof this UI accepts. Reload the blocked catalog.
        authUi = { mode: 'signed-in' };
        void load(query.trim());
        return;
      }
    } catch {
      // A transient probe failure must not end the wait; the attempt budget decides.
    }
  }
  if (!destroyed && pollId === authPollSeq) authUi = { mode: 'timeout' };
}

/** Clears the cached tokens, then refreshes the reported state and the catalog. */
async function signOut(): Promise<void> {
  if (signingOut) return;
  signingOut = true;
  try {
    await toolhiveClient.registryLogout();
    if (destroyed) return;
    authUi = { mode: 'signed-out' };
    await Promise.allSettled([refreshAuthStatus(), load(query.trim())]);
  } catch (err) {
    if (!destroyed) error = err instanceof Error ? err : { message: String(err) };
  } finally {
    signingOut = false;
  }
}

onMount(() => {
  load('');
  void loadAuthContext();
});
onDestroy(() => {
  destroyed = true;
  clearTimeout(timer);
});

/**
 * Move focus to the page heading when the route mounts (a11y baseline: focus
 * follows route changes). NavPage owns the h1 element, so this wrapper-level
 * attachment focuses the heading inside instead of attaching to it directly.
 */
function focusPageHeading(node: HTMLElement): void {
  const heading = node.querySelector('h1');
  if (heading instanceof HTMLElement) {
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}
</script>

<div {@attach focusPageHeading}>
  <NavPage title="Registry" searchEnabled={false}>
    {#snippet additionalActions()}
      {#if registryAuthSupported}
        <Button type="secondary" onclick={goSettings}>Configure source</Button>
      {/if}
      <Button type="primary" onclick={() => onAddServer()}>Add custom server</Button>
    {/snippet}

    {#snippet tabs()}
      <RegistryFilterBar
        query={query}
        bind:typeFilter={typeFilter}
        bind:view={view}
        disabled={refreshing}
        onSearchInput={handleSearchInput} />
    {/snippet}

    {#snippet content()}
      <div class="flex flex-col gap-4 px-5 pb-5">
        {#if authBanner}
          <RegistryAuthBanner
            state={authBanner}
            authStatus={authStatus}
            onSignIn={() => void signIn()}
            onRetryCatalog={() => load(query.trim())}
            onSignOut={() => void signOut()} />
        {/if}
        {#if error && authRequiredError === undefined}
          <ErrorBanner error={error} onRetry={() => load(query.trim())} pending={loading} />
        {/if}

        <div class="flex flex-wrap items-center justify-between gap-3">
          <strong class="registry-count" aria-live="polite"
            >{visible.length}
            {visible.length === 1 ? 'entry' : 'entries'}
            in catalog</strong>
          <button
            type="button"
            class="thv-link"
            disabled={refreshing}
            aria-label="Refresh catalog"
            aria-busy={refreshing}
            onclick={() => refresh()}>{refreshing ? 'Refreshing…' : 'Refresh catalog'}</button>
        </div>

        {#if loading && servers.length === 0}
          <div role="status" class="flex items-center gap-2">
            <Spinner size="1em" label="Loading catalog" />Loading…
          </div>
        {:else if visible.length === 0}
          <div class="registry-callout registry-empty" role="status" data-testid="registry-empty">
            {#if filtering}
              No catalog entries match your search and type filter.
            {:else}
              No catalog entries in the ToolHive registry.
            {/if}
          </div>
        {:else}
          <div class={view === 'grid' ? 'registry-grid' : 'registry-list'} data-testid="registry-results">
            {#each visible as server (server.name)}
              <RegistryCard server={server} onConfigure={openConfigure} onDetails={openDetails} />
            {/each}
          </div>
        {/if}

        <div class="registry-callout">
          Catalog metadata comes from the configured ToolHive registry. No publisher, version, installed, or featured
          badges are inferred.
        </div>
      </div>
    {/snippet}
  </NavPage>
</div>

{#if dialog}
  {#if dialog.mode === 'details'}
    <RegistryDetailsDialog server={dialog.server} onClose={closeDialog} onConfigure={openConfigure} />
  {:else}
    <RegistryConfigureDialog server={dialog.server} onClose={closeDialog} onInstalled={handleInstalled} />
  {/if}
{/if}
