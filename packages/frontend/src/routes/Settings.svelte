<style>
/* Mockup's settings-nav tabs, same styling as the WorkloadDetail section tabs. */
.settings-tabs {
  /* R06: the 4px reference rhythm — the divider-holding shell keeps the
     mockup's 16px breathing room below, the 5px custom gap is retired. */
  border-bottom: 1px solid var(--thv-border);
  margin-bottom: 16px;
}

/* R02: the scroll row is a separate layer so the tab focus ring (2px outline
   + 2px offset) paints inside the scroll box instead of being clipped by
   overflow:auto — the same clearance the detail-page tab row carries. The
   -4px margin keeps the tabs' visual position unchanged. */
.settings-tabs-scroll {
  display: flex;
  gap: 4px;
  overflow: auto;
  padding: 4px;
  margin: -4px;
}

.tab {
  border: 0;
  border-bottom: 3px solid transparent;
  background: none;
  color: var(--thv-muted);
  /* R06: 4px rhythm — the off-rhythm 13px horizontal padding becomes 12px. */
  padding: 8px 12px;
  white-space: nowrap;
  cursor: pointer;
}

.tab[aria-pressed='true'] {
  border-bottom-color: var(--thv-accent);
  color: var(--thv-accent);
}

/* Mockup .table + .callout, scoped to the Secrets section (the shared table adapter is
   workload-specific; secrets rows are a plain two-column table). */
.secrets-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0 8px;
  text-align: left;
  table-layout: fixed;
}

.secrets-table th {
  height: 28px;
  font-size: 11px;
  text-transform: uppercase;
  color: var(--thv-muted);
  font-weight: 600;
  padding: 0 12px;
}

.secrets-table td {
  height: 48px;
  background: var(--pd-content-card-bg, #fefefe);
  padding: 6px 12px;
  border-top: 1px solid var(--pd-content-table-border, #e4e4e4);
  border-bottom: 1px solid var(--pd-content-table-border, #e4e4e4);
  vertical-align: middle;
  overflow-wrap: anywhere;
}

.secrets-actions-col {
  width: min(45%, 240px);
  text-align: right;
}

.secrets-table td:first-child {
  border-left: 1px solid var(--pd-content-table-border, #e4e4e4);
  border-radius: 8px 0 0 8px;
}

.secrets-table td:last-child {
  border-right: 1px solid var(--pd-content-table-border, #e4e4e4);
  border-radius: 0 8px 8px 0;
}

.secrets-key {
  font-family: ui-monospace, SFMono-Regular, monospace;
}

.secrets-callout {
  border-left: 2px solid var(--thv-accent);
  background: var(--pd-content-bg, transparent);
  padding: 12px 15px;
  font-size: 11px;
  color: var(--thv-muted);
  margin: 18px 0;
}

/*
 * D01: token-equivalent shells for the Registry tab's public form fields.
 * The library Input component drops data-testid (no rest props) and the
 * library Dropdown changes the select's DOM/keyboard semantics, so these
 * mirror ui-svelte 1.31.0's Input.svelte affordance instead (AC06 documented
 * equivalent): a transparent resting surface with a visible bottom stroke
 * (S5), the host hover stroke/background, and the focus-within highlighted
 * full border + rounded container + focused background (S8). Fallbacks are
 * the host's own light-theme values so the standalone webview keeps the
 * affordance. Bindings, labels, test ids and clearing semantics are
 * untouched — only the field chrome changes.
 */
.field-shell {
  display: flex;
  align-items: center;
  padding: 4px; /* px-1 py-1 */
  background: var(--pd-input-field-bg, transparent);
  border: 1px solid transparent;
  border-bottom: 1px solid var(--pd-input-field-stroke, #aaabac);
}

.field-shell:hover {
  background: var(--pd-input-field-hover-bg, transparent);
  border-bottom-color: var(--pd-input-field-hover-stroke, #8e51ff);
}

.field-shell:focus-within {
  background: var(--pd-input-field-focused-bg, #f6f6f6);
  border: 1px solid var(--pd-input-field-hover-stroke, #8e51ff);
  border-radius: 6px; /* rounded-md, on the focused container only */
}

.field-shell input,
.field-shell select {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  padding: 0 2px; /* px-0.5 */
  background: transparent;
  color: var(--pd-input-field-focused-text, inherit);
  font-size: 12px; /* S2: field values are body text, not the 11px label class */
}

.field-shell input::placeholder {
  color: var(--pd-input-field-placeholder-text, #5c5c5c);
  opacity: 1;
}

.field-shell select:disabled {
  color: var(--pd-input-field-disabled-text, #aaabac);
}

/* The library Input rests disabled/readonly fields on the readonly stroke
   with no hover/focus treatment; the source select mirrors that while an
   apply is in flight. */
.field-shell-disabled,
.field-shell-disabled:hover,
.field-shell-disabled:focus-within {
  background: transparent;
  border: 1px solid transparent;
  border-bottom: 1px solid var(--pd-input-field-stroke-readonly, #707073);
}

/* Mockup .dialog-foot: right-aligned action row of the secrets modals. */
.dialog-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}
</style>

<script lang="ts">
import { focusHeading } from '../lib/focusHeading';
import ErrorBanner from '../lib/ErrorBanner.svelte';
import { Button, Checkbox, LinearProgress, Modal } from '@podman-desktop/ui-svelte';
import { onMount } from 'svelte';
import { router } from 'tinro';
import type { RegistryAuthStatus, RegistryOAuthConfig, ServerInfo, UpdateRegistryAuthConfig } from '/@shared/src/types';
import { AUTH_POLL_ATTEMPTS, AUTH_POLL_INTERVAL_MS, type RegistryAuthUi } from '../lib/registryAuthFlow';
import { queryParam } from '../lib/queryParam';
import { toolhiveClient } from '../api/client';

const MODE_CLASSES: Record<string, string> = {
  discovered: 'status-running',
  spawned: 'status-spawned',
  none: 'status-grey',
};

const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** Shape the raw rejection for the shared ErrorBanner (same helper as WorkloadDetail). */
const asBanner = (e: unknown): { name?: string; message: string } =>
  e && typeof e === 'object' && 'message' in e ? (e as Error) : { message: errMsg(e) };

let info = $state<ServerInfo | undefined>();
let connectOnly = $state(false);
let error = $state<{ name?: string; message: string } | undefined>();

const POLL_MS = 1000;
const FOLLOW_MAX_MS = 60_000;
const FOLLOW_MAX_CONSECUTIVE_RPC_FAILURES = 3;

// --- Settings sections (mockup tab nav: Connection & startup / Registry / ToolHive Secrets / Diagnostics) ----
type SettingsTab = 'connection' | 'registry' | 'secrets' | 'diagnostics';
let activeTab = $state<SettingsTab>('connection');
/** B3 capability gate: the whole Registry tab is absent unless advertised (same rule as the Registry page). */
const registryAuthSupported = $derived(info?.capabilities?.registryAuth === true);
/** Same capability gate for the Secrets tab: the store RPCs exist only on thv v0.79.0+. */
const secretsSupported = $derived(info?.capabilities?.secrets === true);

// --- Registry source + OAuth configuration (RG) -------------------------------------------
/** The registry source kinds of the upstream RegistryType enum (CONTRACTS.registryTypes). */
type SourceKind = 'default' | 'url' | 'file' | 'api';
const SOURCE_LABELS: Record<SourceKind, string> = {
  default: 'ToolHive default',
  url: 'Remote JSON URL',
  file: 'Local JSON file',
  api: 'Registry server API',
};
/**
 * Apply-confirmation poll budget: 30 × 2s = 60s, the registry router's own upstream route
 * timeout — a remote source change cannot still be validating past it. Reuses the F6
 * sign-in cadence (AUTH_POLL_INTERVAL_MS); confirmation accepts only the envelope reported
 * by getRegistryAuthStatus, never the kick-off resolution.
 */
const APPLY_POLL_ATTEMPTS = 30;

let authStatus = $state<RegistryAuthStatus | undefined>();
let sourceKind = $state<SourceKind>('default');
let sourceInput = $state('');
let allowPrivateIp = $state(false);
let issuer = $state('');
let clientId = $state('');
let scopesText = $state('');
let audience = $state('');
let review = $state<ReviewSnapshot | undefined>();
let applying = $state(false);
let applyOutcome = $state<'confirmed' | 'unconfirmed' | undefined>();
let authUi = $state<RegistryAuthUi>({ mode: 'hidden' });
let signingOut = $state(false);
let authPollSeq = 0;
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

interface ReviewSnapshot {
  request: UpdateRegistryAuthConfig;
  sourceNow: string;
  sourceNext: string;
  authNow: string;
  authNext: string;
  warnings: string[];
}

/**
 * One-shot ?section= deep link (registry | secrets | connection): the Registry heading's
 * Configure source button lands on `#/settings?section=registry`, so that tab opens
 * directly instead of the Connection & startup default. Applied only after getServerInfo
 * resolves the capability set — a section whose tab is not advertised (older thv) must
 * not strand the user on a tab that cannot render; it stays on the default. Later route
 * changes never move the tab: the param is consumed exactly once, at mount (the same
 * one-shot tinro pattern as WorkloadDetail's ?section=logs).
 */
function applySectionDeepLink(section: string, capabilities: ServerInfo['capabilities'] | undefined): void {
  if (section === 'connection') {
    activeTab = 'connection';
  } else if (section === 'registry' && capabilities?.registryAuth === true) {
    activeTab = 'registry';
  } else if (section === 'secrets' && capabilities?.secrets === true) {
    activeTab = 'secrets';
    // The deep link bypasses the tab click, so it must trigger the key-list load itself.
    void loadSecretKeys();
  }
}

onMount(() => {
  // Deep link (one-shot): read ?section= once at mount, before any RPC resolves —
  // plain navigation keeps the Connection & startup default.
  let sectionParam = '';
  const stop = router.subscribe(route => {
    sectionParam = queryParam(route.query.section);
  });
  stop();
  toolhiveClient
    .getConfiguration('toolhive')
    .then(cfg => {
      connectOnly = !!cfg?.connectOnly;
    })
    .catch(e => {
      error = asBanner(e);
    });
  toolhiveClient
    .getServerInfo()
    .then(i => {
      info = i;
      if (i.capabilities?.registryAuth === true) void loadRegistrySection();
      applySectionDeepLink(sectionParam, i.capabilities);
      // Mounted mid-spawn (e.g. during activation): follow the attempt to its outcome.
      if (i.starting) follow().catch(e => (error = asBanner(e)));
    })
    .catch(e => {
      error = asBanner(e);
    });
  return () => {
    destroyed = true;
  };
});

let destroyed = false;
let starting = $state(false);
let installing = $state(false);

async function download(): Promise<void> {
  installing = true;
  try {
    await toolhiveClient.installThv();
    while (!destroyed) {
      await new Promise(r => setTimeout(r, POLL_MS));
      if (destroyed) break;
      info = await toolhiveClient.getServerInfo();
      if (info.installState !== 'downloading' && info.installState !== 'verifying') break;
    }
  } catch (e) {
    error = asBanner(e);
  } finally {
    installing = false;
  }
}

/**
 * D01: the connect-only checkbox is the library Checkbox (host family). The
 * library input reports its new checked state through onclick; the optimistic
 * set + revert-on-failure semantics are unchanged, and bind:checked keeps the
 * rendered state driven by getConfiguration's report.
 */
async function onToggle(next: boolean): Promise<void> {
  const prev = connectOnly;
  connectOnly = next;
  try {
    await toolhiveClient.updateConfiguration('toolhive', { connectOnly: next });
    error = undefined;
  } catch (e) {
    connectOnly = prev;
    error = asBanner(e);
  }
}

/** Polls getServerInfo until the in-flight attempt resolves (server up, or failed with lastError). */
async function follow(): Promise<void> {
  starting = true;
  const deadline = Date.now() + FOLLOW_MAX_MS;
  let consecutiveRpcFailures = 0;
  try {
    while (!destroyed && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, POLL_MS));
      if (destroyed) break;
      try {
        info = await toolhiveClient.getServerInfo();
        consecutiveRpcFailures = 0;
      } catch (e) {
        consecutiveRpcFailures++;
        if (consecutiveRpcFailures >= FOLLOW_MAX_CONSECUTIVE_RPC_FAILURES) throw e;
        continue;
      }
      if (info.mode !== 'none' || !info.starting) break;
    }
    if (!destroyed && Date.now() >= deadline && info?.starting) {
      info = { ...info, starting: undefined };
      throw new Error('Could not confirm ToolHive server startup within 60 seconds.');
    }
  } catch (e) {
    if (info?.starting) info = { ...info, starting: undefined };
    throw e;
  } finally {
    starting = false;
  }
}

async function start(): Promise<void> {
  try {
    await toolhiveClient.startServer();
    await follow();
  } catch (e) {
    error = asBanner(e);
  }
}

// --- Registry section (RG) ------------------------------------------------------------------

/** Mount probe: the reported envelope drives the current-state card and the form prefill. */
async function loadRegistrySection(): Promise<void> {
  try {
    const status = await toolhiveClient.getRegistryAuthStatus();
    if (destroyed) return;
    authStatus = status;
    initFormFromStatus(status);
  } catch {
    if (destroyed) return;
    authStatus = undefined; // no reported state: the form still works, nothing is prefilled
  }
}

/** Prefills the form from the reported envelope — the only source of current configuration. */
function initFormFromStatus(status: RegistryAuthStatus): void {
  const kind = status.registry_type;
  sourceKind = kind === 'url' || kind === 'file' || kind === 'api' ? kind : 'default';
  sourceInput = sourceKind === 'default' ? '' : (status.registry_source ?? '');
  allowPrivateIp = false; // not reported upstream; the operator re-decides per change
  issuer = status.auth_config?.issuer ?? '';
  clientId = status.auth_config?.client_id ?? '';
  scopesText = status.auth_config?.scopes?.join(', ') ?? '';
  audience = status.auth_config?.audience ?? '';
}

/**
 * Builds the PUT /registry/default body. Absence carries meaning upstream (pointer fields):
 * no source field resets the registry to the built-in default, no `auth` clears the OAuth
 * configuration — the review snapshot states both before anything is sent.
 */
function buildRequest(): UpdateRegistryAuthConfig {
  const request: UpdateRegistryAuthConfig = {};
  if (sourceKind === 'url') request.url = sourceInput.trim();
  else if (sourceKind === 'api') request.api_url = sourceInput.trim();
  else if (sourceKind === 'file') request.local_path = sourceInput.trim();
  if (sourceKind === 'url' || sourceKind === 'api') request.allow_private_ip = allowPrivateIp;
  const issuerValue = issuer.trim();
  const clientIdValue = clientId.trim();
  const scopes = scopesText
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const audienceValue = audience.trim();
  if (issuerValue || clientIdValue || scopes.length > 0 || audienceValue) {
    const auth: RegistryOAuthConfig = { issuer: issuerValue, client_id: clientIdValue };
    if (scopes.length > 0) auth.scopes = scopes;
    if (audienceValue) auth.audience = audienceValue;
    request.auth = auth;
  }
  return request;
}

/** Empty-or-missing string fallback — `??` alone would pass the empty string through. */
function orPlaceholder(value: string | undefined, placeholder: string): string {
  if (value) return value;
  return placeholder;
}

function describeSource(kind: SourceKind, input: string): string {
  const value = input.trim();
  if (kind === 'default') return 'ToolHive default (built-in registry)';
  return `${SOURCE_LABELS[kind]}: ${orPlaceholder(value, '(not set)')}`;
}

function describeCurrentSource(): string {
  const kind = authStatus?.registry_type;
  if (!kind) return 'Unknown — not reported yet';
  if (kind === 'default') return 'ToolHive default (built-in registry)';
  const label = SOURCE_LABELS[kind] ?? kind;
  return `${label}: ${orPlaceholder(authStatus?.registry_source, '(source not reported)')}`;
}

function describeAuth(auth: RegistryOAuthConfig | undefined): string {
  if (!auth) return 'None — no OAuth configuration';
  const parts = [
    `issuer ${orPlaceholder(auth.issuer, '(empty)')}`,
    `client ID ${orPlaceholder(auth.client_id, '(empty)')}`,
  ];
  if (auth.scopes?.length) parts.push(`scopes ${auth.scopes.join(' ')}`);
  if (auth.audience) parts.push(`audience ${auth.audience}`);
  return parts.join(' · ');
}

function openReview(): void {
  if (applying) return;
  applyOutcome = undefined;
  const request = buildRequest();
  const noSource = request.url === undefined && request.api_url === undefined && request.local_path === undefined;
  const warnings: string[] = [];
  if (noSource && authStatus?.registry_type !== 'default') {
    warnings.push('No source is selected — the registry resets to the built-in ToolHive default.');
  }
  if (request.auth === undefined) {
    if (authStatus?.auth_config) {
      warnings.push('The OAuth configuration is cleared — set it again before signing in.');
    }
  } else if (!request.auth.issuer || !request.auth.client_id) {
    warnings.push('auth.issuer and auth.client_id are required — ToolHive rejects the request until both are set.');
  } else {
    warnings.push('Sign-in does not carry over: ToolHive overwrites the OAuth configuration on every update.');
  }
  review = {
    request,
    sourceNow: describeCurrentSource(),
    sourceNext: describeSource(sourceKind, sourceInput),
    authNow: describeAuth(authStatus?.auth_config),
    authNext: describeAuth(request.auth),
    warnings,
  };
}

function closeReview(): void {
  if (applying) return;
  review = undefined;
}

/**
 * Honest apply (H1-A kick-off + poll): the resolution proves the request was accepted (or
 * rejected typed) — never that the change took effect. Confirmation accepts only the
 * envelope getRegistryAuthStatus reports, on the APPLY_POLL_ATTEMPTS budget.
 */
async function applyChange(): Promise<void> {
  if (applying || !review) return;
  applying = true;
  applyOutcome = undefined;
  const request = review.request;
  try {
    await toolhiveClient.updateRegistryConfig(request);
  } catch (e) {
    if (!destroyed) error = asBanner(e);
    applying = false;
    return;
  }
  await pollApplyOutcome(request);
  applying = false;
}

async function pollApplyOutcome(request: UpdateRegistryAuthConfig): Promise<void> {
  for (let attempt = 0; attempt < APPLY_POLL_ATTEMPTS; attempt++) {
    await sleep(AUTH_POLL_INTERVAL_MS);
    if (destroyed) return;
    try {
      const status = await toolhiveClient.getRegistryAuthStatus();
      if (destroyed) return;
      authStatus = status;
      if (matchesRequest(status, request)) {
        applyOutcome = 'confirmed';
        initFormFromStatus(status);
        review = undefined;
        return;
      }
    } catch {
      // A transient probe failure must not end the wait; the attempt budget decides.
    }
  }
  if (!destroyed) applyOutcome = 'unconfirmed';
}

/**
 * The reported source matches the request: a `local_path` request confirms on 'file', a
 * `url`/`api_url` request on either 'url' or 'api' (upstream probes the URL to decide —
 * only ToolHive's report is authoritative), and a request with no source field on
 * 'default'. The SOURCE STRING must also equal the request: a stale pre-change envelope
 * still reports the old source during upstream's validation window, so type-bucket
 * matching alone could false-confirm a same-bucket change (FR-B final review).
 */
function sourceMatchesRequest(status: RegistryAuthStatus, request: UpdateRegistryAuthConfig): boolean {
  if (request.local_path !== undefined) {
    return status.registry_type === 'file' && status.registry_source === request.local_path;
  }
  if (request.url !== undefined || request.api_url !== undefined) {
    const requested = request.url ?? request.api_url ?? '';
    return (status.registry_type === 'url' || status.registry_type === 'api') && status.registry_source === requested;
  }
  return status.registry_type === 'default' && (status.registry_source ?? '') === '';
}

/**
 * The envelope matches the request when the reported source type and auth state equal what
 * was asked for — the only confirmation this UI accepts.
 */
function matchesRequest(status: RegistryAuthStatus | undefined, request: UpdateRegistryAuthConfig): boolean {
  if (!status) return false;
  const authOk = request.auth
    ? status.auth_status !== 'none' &&
      status.auth_config?.issuer === request.auth.issuer &&
      status.auth_config?.client_id === request.auth.client_id
    : status.auth_status === 'none';
  return sourceMatchesRequest(status, request) && authOk;
}

/** Sign-in, F6 semantics: kick-off + poll; confirmed only by reported `authenticated`. */
async function signIn(): Promise<void> {
  if (authUi.mode === 'pending' || applying) return;
  const pollId = ++authPollSeq;
  authUi = { mode: 'pending' };
  try {
    await toolhiveClient.registryLogin();
  } catch (e) {
    if (destroyed || pollId !== authPollSeq) return;
    authUi = { mode: 'login-error', message: errMsg(e) };
    return;
  }
  if (destroyed || pollId !== authPollSeq) return;
  await waitForAuthenticated(pollId);
}

async function waitForAuthenticated(pollId: number): Promise<void> {
  for (let attempt = 0; attempt < AUTH_POLL_ATTEMPTS; attempt++) {
    await sleep(AUTH_POLL_INTERVAL_MS);
    if (destroyed || pollId !== authPollSeq) return;
    try {
      const status = await toolhiveClient.getRegistryAuthStatus();
      if (destroyed || pollId !== authPollSeq) return;
      authStatus = status;
      if (status.auth_status === 'authenticated') {
        // ToolHive reported it — the only proof this UI accepts.
        authUi = { mode: 'signed-in' };
        return;
      }
    } catch {
      // A transient probe failure must not end the wait; the attempt budget decides.
    }
  }
  if (!destroyed && pollId === authPollSeq) authUi = { mode: 'timeout' };
}

/** Clears the cached tokens, then refreshes the reported state. */
async function signOut(): Promise<void> {
  if (signingOut || applying) return;
  signingOut = true;
  try {
    await toolhiveClient.registryLogout();
    if (destroyed) return;
    authUi = { mode: 'signed-out' };
    const status = await toolhiveClient.getRegistryAuthStatus();
    if (destroyed) return;
    authStatus = status;
  } catch (e) {
    if (!destroyed) error = asBanner(e);
  } finally {
    signingOut = false;
  }
}

// --- ToolHive Secrets section (VP-B) --------------------------------------------------------

/** Key NAMES only — raw values never cross the read RPC, never render, never persist here. */
let secretKeys = $state<string[] | undefined>();
/** The write dialog: 'new' takes a name + value; 'replace' fixes the key to re-write. */
let secretDialog = $state<{ mode: 'new' } | { mode: 'replace'; key: string } | undefined>();
let secretName = $state('');
/** The value being written — lives only in this form field until submit, then is dropped. */
let secretValue = $state('');
let secretSaving = $state(false);
/** The key whose Delete… confirmation is armed. */
let secretDeleteKey = $state<string | undefined>();
let secretDeleting = $state(false);

/** Loads the key list (tab open and every post-write refresh). */
async function loadSecretKeys(): Promise<void> {
  try {
    const keys = await toolhiveClient.listSecretKeys();
    if (destroyed) return;
    secretKeys = keys;
  } catch (e) {
    if (!destroyed) error = asBanner(e);
  }
}

function openSecretDialog(mode: 'new' | 'replace', key?: string): void {
  secretDialog = mode === 'replace' && key ? { mode: 'replace', key } : { mode: 'new' };
  secretName = key ?? '';
  secretValue = '';
}

/** Every close path (Cancel, Escape, submit) drops the value from form memory. */
function closeSecretDialog(): void {
  secretDialog = undefined;
  secretName = '';
  secretValue = '';
}

/**
 * Create or replace a value (both flows are the same upstream write — the backend
 * composes POST/PUT): the value is sent once and never read back; the refreshed key
 * list is the only outcome this UI renders.
 */
async function saveSecret(): Promise<void> {
  if (!secretDialog || secretSaving) return;
  const key = secretDialog.mode === 'replace' ? secretDialog.key : secretName.trim();
  if (!key || !secretValue) return; // upstream rejects both-missing with 400; gate locally
  secretSaving = true;
  try {
    await toolhiveClient.createOrUpdateSecret(key, secretValue);
    if (destroyed) return;
    closeSecretDialog();
    await loadSecretKeys();
  } catch (e) {
    if (!destroyed) error = asBanner(e);
  } finally {
    secretSaving = false;
  }
}

/** Confirms the armed delete; the refreshed list is the proof, never a local mutation. */
async function confirmDeleteSecret(): Promise<void> {
  const key = secretDeleteKey;
  if (!key || secretDeleting) return;
  secretDeleting = true;
  try {
    await toolhiveClient.deleteSecret(key);
    if (destroyed) return;
    secretDeleteKey = undefined;
    await loadSecretKeys();
  } catch (e) {
    if (!destroyed) error = asBanner(e);
  } finally {
    secretDeleting = false;
  }
}
</script>

<div class="thv-page">
  <h1 class="text-xl font-bold outline-none" use:focusHeading>Settings</h1>
  <!-- Shared ErrorBanner (PB): one error surface across Workloads/Registry/Detail/Settings.
       Settings has no dedicated retry action (Start server / Download thv already re-run
       the failed operation), so the banner renders without onRetry per its props. -->
  {#if error}<ErrorBanner error={error} />{/if}
  <div class="settings-tabs" role="group" aria-label="Settings sections">
    <div class="settings-tabs-scroll">
      <button
        type="button"
        class="tab"
        data-testid="settings-tab-connection"
        aria-pressed={activeTab === 'connection'}
        onclick={() => (activeTab = 'connection')}>Connection &amp; startup</button>
      {#if registryAuthSupported}
        <button
          type="button"
          class="tab"
          data-testid="settings-tab-registry"
          aria-pressed={activeTab === 'registry'}
          onclick={() => (activeTab = 'registry')}>Registry</button>
      {/if}
      {#if secretsSupported}
        <button
          type="button"
          class="tab"
          data-testid="settings-tab-secrets"
          aria-pressed={activeTab === 'secrets'}
          onclick={() => {
            activeTab = 'secrets';
            void loadSecretKeys();
          }}>ToolHive Secrets</button>
      {/if}
      <button
        type="button"
        class="tab"
        data-testid="settings-tab-diagnostics"
        aria-pressed={activeTab === 'diagnostics'}
        onclick={() => (activeTab = 'diagnostics')}>Diagnostics</button>
    </div>
  </div>

  {#if activeTab === 'connection'}
    {#if info}
      <div class="thv-card p-4">
        <dl class="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-3">
          <dt class="text-[var(--thv-muted)]">Server mode</dt>
          <dd>
            <span
              data-testid="mode-badge"
              data-variant={info.mode}
              class="inline-block rounded px-2 py-0.5 text-xs font-semibold {MODE_CLASSES[info.mode] ??
                MODE_CLASSES.none}">{info.mode}</span>
          </dd>
          {#if info.socketPath}
            <dt class="text-[var(--thv-muted)]">Socket path</dt>
            <dd>{info.socketPath}</dd>
          {/if}
          {#if info.thvVersion}
            <dt class="text-[var(--thv-muted)]">thv version</dt>
            <dd>
              <span>{info.thvVersion}</span>
              {#if info.versionBelowFloor}<span class="thv-warning-text ml-2">⚠ below v0.79.0</span>{/if}
            </dd>
          {/if}
        </dl>
      </div>
      {#if info.installState}
        <div data-testid="install-state">
          {#if info.installState === 'downloading'}Downloading thv…{/if}
          {#if info.installState === 'verifying'}Verifying thv…{/if}
          {#if info.installState === 'downloading' || info.installState === 'verifying'}
            <div class="mt-1 max-w-sm"><LinearProgress /></div>
          {/if}
          {#if info.installState === 'done'}thv installed.{/if}
          {#if info.installState === 'failed'}<span role="alert" class="thv-error-text"
              >Install failed: {info.installError}</span
            >{/if}
        </div>
      {/if}
      {#if info.noBinary && info.installState !== 'done'}
        <Button type="primary" onclick={download} disabled={installing}>Download thv…</Button>
      {/if}
      {#if info.mode === 'none' && info.starting && !starting}
        <div role="status" data-testid="server-starting">Starting ToolHive server…</div>
      {:else if info.mode === 'none'}
        {#if info.lastError && !starting}
          {#if info.reason === 'runtime-unavailable'}
            <div role="alert" data-testid="last-error" class="thv-card thv-alert-error p-3">
              <div class="font-semibold">ToolHive can't reach a container runtime</div>
              <ol class="list-decimal pl-5 text-sm">
                <li>Open Podman Desktop's Resources tab and confirm the Podman machine shows "Running".</li>
                <li>
                  If you just started Podman Desktop or restarted the machine, wait a few seconds — it can take a moment
                  to become reachable.
                </li>
                <li>Click Start server below to retry.</li>
              </ol>
              <div class="mt-2 text-xs text-[var(--thv-muted)]">{info.lastError}</div>
            </div>
          {:else}
            <div role="alert" data-testid="last-error" class="thv-error-text">
              Server failed to start{info.reason ? ` (${info.reason})` : ''}: {info.lastError}
            </div>
          {/if}
        {/if}
        <Button type="primary" onclick={start} disabled={starting}>{starting ? 'Starting…' : 'Start server'}</Button>
      {/if}
    {/if}
    <div class="thv-card flex flex-col gap-3 p-4">
      <Checkbox
        class="text-sm"
        bind:checked={connectOnly}
        title="Connect only to an existing ToolHive server"
        onclick={onToggle}>
        <span>Connect only to an existing ToolHive server</span>
      </Checkbox>
      <p class="text-sm text-[var(--thv-muted)]">
        Takes effect after reloading the extension / restarting Podman Desktop
      </p>
    </div>
  {:else if activeTab === 'registry' && registryAuthSupported}
    <!-- RG: the mockup's Settings Registry tab. Source selection + OAuth configuration close
         the H1-A limitation (an unconfigured registry could only be fixed outside the
         extension). Honest states: apply is kick-off + poll of getRegistryAuthStatus; sign-in
         is confirmed only by the reported authenticated state. -->
    <section data-testid="registry-settings">
      <h2 class="text-lg font-semibold">Registry source</h2>
      <p class="mb-4 text-sm text-[var(--thv-muted)]">
        Select the catalog used by this ToolHive instance. Changing it can affect other ToolHive applications using the
        same server.
      </p>

      {#if authStatus}
        <div class="thv-card mb-4 p-4" data-testid="registry-current-state">
          <dl class="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-3">
            <dt class="text-[var(--thv-muted)]">Registry</dt>
            <dd>{authStatus.registry_name ?? 'default'}</dd>
            <dt class="text-[var(--thv-muted)]">Source type</dt>
            <dd>{authStatus.registry_type ?? '—'}</dd>
            <dt class="text-[var(--thv-muted)]">Source</dt>
            <dd>{orPlaceholder(authStatus.registry_source, '(built-in)')}</dd>
            <dt class="text-[var(--thv-muted)]">Sign-in state</dt>
            <dd>{authStatus.auth_status}</dd>
          </dl>
        </div>
      {/if}

      <div class="thv-card flex flex-col gap-3 p-4">
        <label class="flex flex-col gap-1 text-sm font-medium">
          Source type
          <span class="field-shell{applying ? ' field-shell-disabled' : ''}">
            <select data-testid="registry-source-select" bind:value={sourceKind} disabled={applying}>
              <option value="default">ToolHive default</option>
              <option value="url">Remote JSON URL</option>
              <option value="file">Local JSON file</option>
              <option value="api">Registry server API</option>
            </select>
          </span>
        </label>
        {#if sourceKind === 'url'}
          <label class="flex flex-col gap-1 text-sm">
            Registry URL
            <span class="field-shell">
              <input
                data-testid="registry-source-input"
                bind:value={sourceInput}
                placeholder="https://example.com/registry.json" />
            </span>
          </label>
        {:else if sourceKind === 'file'}
          <label class="flex flex-col gap-1 text-sm">
            Local file path
            <span class="field-shell">
              <input
                data-testid="registry-source-input"
                bind:value={sourceInput}
                placeholder="/path/to/registry.json" />
            </span>
          </label>
        {:else if sourceKind === 'api'}
          <label class="flex flex-col gap-1 text-sm">
            Registry API URL
            <span class="field-shell">
              <input
                data-testid="registry-source-input"
                bind:value={sourceInput}
                placeholder="https://registry.example.com" />
            </span>
          </label>
        {/if}
        {#if sourceKind === 'url' || sourceKind === 'api'}
          <!-- R03: the library Checkbox takes no rest props, so it drops the
               raw input's data-testid. The retired registry-allow-private-ip
               ID is restored through this wrapper so tests keep a stable seam
               around the native checkbox (accessible name + bind:checked +
               disabled-during-apply all unchanged). -->
          <span data-testid="registry-allow-private-ip">
            <Checkbox
              class="text-sm"
              bind:checked={allowPrivateIp}
              disabled={applying}
              title="Allow private IP addresses">
              <span>Allow private IP addresses</span>
            </Checkbox>
          </span>
        {/if}

        <h3 class="mt-2 text-base font-semibold">OAuth configuration</h3>
        <label class="flex flex-col gap-1 text-sm">
          Issuer
          <span class="field-shell">
            <input data-testid="registry-oauth-issuer" bind:value={issuer} placeholder="https://accounts.example.com" />
          </span>
        </label>
        <label class="flex flex-col gap-1 text-sm">
          Client ID
          <span class="field-shell">
            <input data-testid="registry-oauth-client-id" bind:value={clientId} />
          </span>
        </label>
        <label class="flex flex-col gap-1 text-sm">
          Scopes
          <span class="field-shell">
            <input data-testid="registry-oauth-scopes" bind:value={scopesText} placeholder="openid, profile" />
          </span>
        </label>
        <label class="flex flex-col gap-1 text-sm">
          Audience
          <span class="field-shell">
            <input data-testid="registry-oauth-audience" bind:value={audience} />
          </span>
        </label>
        <p class="text-xs text-[var(--thv-muted)]">
          Public OAuth fields only — no client secret exists on this surface. Empty fields clear the configuration.
        </p>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="thv-button thv-button-primary"
            data-testid="registry-review-open"
            onclick={openReview}
            disabled={applying}>Review source change</button>
          {#if authUi.mode === 'pending'}
            <button type="button" class="thv-button" data-testid="registry-sign-in-pending" disabled aria-busy="true"
              >Waiting for registry sign-in…</button>
          {:else if authUi.mode === 'login-error' || authUi.mode === 'timeout'}
            <button
              type="button"
              class="thv-button thv-button-primary"
              data-testid="registry-retry-sign-in"
              onclick={signIn}>Try sign-in again</button>
          {:else if authUi.mode === 'signed-in' || authStatus?.auth_status === 'authenticated'}
            <button
              type="button"
              class="thv-button"
              data-testid="registry-sign-out"
              onclick={signOut}
              disabled={signingOut}>Sign out</button>
          {:else}
            <button type="button" class="thv-button" data-testid="registry-sign-in" onclick={signIn}>Sign in…</button>
          {/if}
        </div>

        {#if applying}
          <p data-testid="registry-apply-status" role="status" class="text-sm">
            Applying the change… the reported state above stays current until ToolHive confirms the new one.
          </p>
        {:else if applyOutcome === 'confirmed'}
          <p data-testid="registry-apply-status" role="status" class="text-sm">
            Change applied — the reported state above is current.
          </p>
        {:else if applyOutcome === 'unconfirmed'}
          <p data-testid="registry-apply-status" role="alert" class="thv-warning-text text-sm">
            The change was not confirmed within 60 seconds — it may still be applying. The current reported state is
            shown above; review it before retrying.
          </p>
        {/if}

        {#if authUi.mode === 'pending'}
          <p data-testid="registry-sign-in-state" role="status" class="text-sm">
            Waiting for registry sign-in — complete the OAuth flow in the browser ToolHive opened. Sign-in is confirmed
            only when ToolHive reports the registry as authenticated.
          </p>
        {:else if authUi.mode === 'login-error'}
          <p data-testid="registry-sign-in-state" role="alert" class="thv-error-text text-sm">
            Sign-in failed: {authUi.message}
            <span class="block"
              >Registry sign-in needs OAuth configured on the ToolHive registry source — set it above, then try again.</span>
          </p>
        {:else if authUi.mode === 'timeout'}
          <p data-testid="registry-sign-in-state" role="status" class="text-sm">
            Sign-in was not confirmed within two minutes. The OAuth flow may still be open in your browser — try sign-in
            again, or check the reported state above.
          </p>
        {:else if authUi.mode === 'signed-in'}
          <p data-testid="registry-sign-in-state" role="status" class="text-sm">
            Signed in to the registry — ToolHive reports the sign-in state as authenticated.
          </p>
        {:else if authUi.mode === 'signed-out'}
          <p data-testid="registry-sign-in-state" role="status" class="text-sm">
            Signed out of the registry — ToolHive reports the sign-in state as {authStatus?.auth_status ?? 'unknown'}.
          </p>
        {/if}
      </div>

      {#if review}
        <div class="thv-card mt-4 p-4" data-testid="registry-review">
          <h3 class="font-semibold">Review source change</h3>
          <dl class="mt-2 grid grid-cols-[10rem_1fr] gap-x-4 gap-y-3">
            <dt class="text-[var(--thv-muted)]">Registry</dt>
            <dd>default — the only registry ToolHive v0.80.0 supports</dd>
            <dt class="text-[var(--thv-muted)]">Source</dt>
            <dd>{review.sourceNow} → {review.sourceNext}</dd>
            <dt class="text-[var(--thv-muted)]">OAuth</dt>
            <dd>{review.authNow} → {review.authNext}</dd>
          </dl>
          <ul class="mt-3 list-disc pl-5 text-sm">
            {#each review.warnings as warning}
              <li>{warning}</li>
            {/each}
          </ul>
          <p class="mt-3 text-xs text-[var(--thv-muted)]">
            Apply sends the change to ToolHive and waits for its confirmation — a remote source is validated on the
            server, which can take up to a minute.
          </p>
          <div class="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              class="thv-button thv-button-primary"
              data-testid="registry-apply"
              onclick={applyChange}
              disabled={applying}>{applying ? 'Applying…' : 'Apply change'}</button>
            <button
              type="button"
              class="thv-button"
              data-testid="registry-review-back"
              onclick={closeReview}
              disabled={applying}>Back</button>
          </div>
        </div>
      {/if}
    </section>
  {:else if activeTab === 'secrets' && secretsSupported}
    <!-- VP-B: the mockup's ToolHive Secrets section. Key NAMES only cross the read
         RPC; values live in the write dialog's form field alone and are dropped the
         moment the write resolves (ADR 0003's invariant, applied to Settings). -->
    <section data-testid="secrets-settings">
      <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold">ToolHive Secrets</h2>
          <p class="text-sm text-[var(--thv-muted)]">
            Manage secret names and replace values without revealing stored credentials.
          </p>
        </div>
        <button
          type="button"
          class="thv-button thv-button-primary"
          data-testid="secret-new"
          onclick={() => openSecretDialog('new')}>New secret</button>
      </div>

      <table class="secrets-table" data-testid="secrets-table">
        <thead>
          <tr>
            <th>Name</th>
            <th class="secrets-actions-col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {#if secretKeys?.length === 0}
            <tr>
              <td colspan="2" class="text-[var(--thv-muted)]">No secrets stored yet.</td>
            </tr>
          {/if}
          {#each secretKeys ?? [] as key (key)}
            <tr data-testid="secret-row">
              <td class="secrets-key">{key}</td>
              <td>
                <div class="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    class="thv-button"
                    aria-label="Replace value for {key}"
                    onclick={() => openSecretDialog('replace', key)}>Replace value</button>
                  <button
                    type="button"
                    class="thv-button"
                    aria-label="Delete {key}"
                    onclick={() => (secretDeleteKey = key)}>Delete…</button>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>

      <p class="secrets-callout">
        ToolHive secrets and Podman container-engine secrets are separate stores. Deleting a workload must not silently
        delete shared secrets.
      </p>
    </section>
  {:else}
    <!-- F1-07: the community/not-endorsed statement, exactly as the mockup's Diagnostics
         section shows it. Understated — a plain metadata row, no banner. -->
    <section data-testid="diagnostics">
      <h2 class="text-lg font-semibold">Diagnostics</h2>
      <div class="thv-card p-4">
        <dl class="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-3">
          <dt class="text-[var(--thv-muted)]">About</dt>
          <dd data-testid="community-statement">
            Community extension; not affiliated with or endorsed by Stacklok. ToolHive is a trademark of Stacklok.
          </dd>
        </dl>
      </div>
    </section>
  {/if}

  {#if secretDialog}
    <!-- The mockup's "Write a secret" modal: masked value input, value sent once and
         never read back. Replace mode fixes the key (re-naming would create a different
         secret, not replace this one). VP-F: the library Modal renders its panel/fade
         through bare --pd-modal-* tokens; app.css's [role=dialog]/fade-bg rules give
         this surface the same opaque fallbacks the custom dialog shells use, so the
         page behind never bleeds through. -->
    <Modal
      name={secretDialog.mode === 'new' ? 'Write a secret' : `Replace ${secretDialog.key}`}
      focusContainer
      ignoreFocusOut
      onclose={closeSecretDialog}>
      <div class="p-5" data-testid="secret-dialog">
        <h2 class="mb-3 text-base font-semibold">
          {secretDialog.mode === 'new' ? 'Write a secret' : `Replace ${secretDialog.key}`}
        </h2>
        {#if secretDialog.mode === 'new'}
          <label class="mb-3 flex flex-col gap-1 text-sm font-medium">
            Secret name
            <input data-testid="secret-name-input" bind:value={secretName} placeholder="api-token" />
          </label>
        {:else}
          <p class="mb-3 text-sm">
            Secret name <span class="secrets-key">{secretDialog.key}</span>
          </p>
        {/if}
        <label class="mb-3 flex flex-col gap-1 text-sm font-medium">
          New value
          <input data-testid="secret-value-input" bind:value={secretValue} type="password" autocomplete="off" />
        </label>
        <p class="mb-1 text-xs text-[var(--thv-muted)]">
          The value is sent to ToolHive once and never read back — stored values are never retrieved for display.
        </p>
        <div class="dialog-foot">
          <Button type="secondary" aria-label="Cancel secret" onclick={closeSecretDialog}>Cancel</Button>
          <Button type="primary" disabled={secretSaving} onclick={saveSecret}>
            {secretDialog.mode === 'new' ? 'Create secret' : 'Replace value'}
          </Button>
        </div>
      </div>
    </Modal>
  {/if}

  {#if secretDeleteKey}
    <!-- Honest confirmation: deleting a shared secret is a cross-workload blast-radius
         action (ADR 0003: references survive, values do not). -->
    <Modal
      name={`Delete ${secretDeleteKey}?`}
      focusContainer
      ignoreFocusOut
      onclose={() => (secretDeleteKey = undefined)}>
      <div class="p-5" data-testid="secret-delete-dialog">
        <h2 class="mb-2 text-base font-semibold">Delete {secretDeleteKey}?</h2>
        <p class="mb-1 text-sm">
          Remove this secret from ToolHive's default store? Workloads referencing it keep the reference and may fail
          until a replacement value is stored.
        </p>
        <div class="dialog-foot">
          <Button
            type="secondary"
            aria-label="Cancel delete {secretDeleteKey}"
            onclick={() => (secretDeleteKey = undefined)}>Cancel</Button>
          <Button
            type="danger"
            aria-label="Confirm delete {secretDeleteKey}"
            disabled={secretDeleting}
            onclick={confirmDeleteSecret}>Delete secret</Button>
        </div>
      </div>
    </Modal>
  {/if}
</div>
