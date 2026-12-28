<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { Button, Checkbox, Input, Spinner } from '@podman-desktop/ui-svelte';
import { dialogFocus } from './dialogFocus';
import { formatStatus } from './serverTable';
import { toolhiveClient } from '../api/client';
import {
  ToolHiveConnectionError,
  ToolHiveNoServerError,
  type RegistryGroup,
  type ServerInfo,
  type ToolHiveCapabilities,
  type UpdateWorkloadRequest,
  type WorkloadConfig,
  type WorkloadSecretReference,
} from '/@shared/src/types';

type Transport = 'stdio' | 'sse' | 'streamable-http';
type ProxyMode = 'sse' | 'streamable-http';
interface EnvRow {
  id: number;
  key: string;
  value: string;
}
interface SecretRefRow extends WorkloadSecretReference {
  id: number;
}
interface VolumeRow {
  id: number;
  host: string;
  container: string;
  accessMode: 'ro' | 'rw';
}
interface ArgumentRow {
  id: number;
  value: string;
}

/**
 * The workload edit dialog (F5-01): a full-replace round-trip on the run-config echo.
 * It loads `getWorkloadConfig(name)`, lets the user edit the B3-supported field set
 * (env vars, secret store references, volumes, network access, ports, cmd arguments,
 * transport/proxy settings, group) and posts the COMPLETE config back via
 * `updateWorkload` — upstream has no PATCH, so a missing field resets that setting.
 * `network_isolation` is ALWAYS sent explicitly (omitted means ON upstream).
 *
 * Editing always stops, deletes, recreates and starts the workload (downtime, spike
 * §1.3); when the current status is `running` the dialog requires an explicit
 * acknowledgement before the submit. `updateWorkload` resolving only proves the edit
 * was ACCEPTED — the parent navigates to the table whose poll shows starting → running.
 * An edit pulling an uncached image can outlast the 10s RPC window: the rejection
 * `Error('Timeout')` means the edit still proceeds, so it is answered with honest
 * "still in progress" copy — never an error claim.
 */
let {
  name,
  status,
  onClose,
  onSubmitted,
}: {
  /** Immutable workload name (upstream: name comes from the URL path, never the body). */
  name: string;
  /** Exact backend status snapshot at open time; `running` requires the downtime acknowledgement. */
  status: string;
  onClose: () => void;
  /** Called once the edit is ACCEPTED ({name, port}); the parent closes and navigates. */
  onSubmitted: (name: string) => void;
} = $props();

let loading = $state(true);
let loadError = $state(false);
let config = $state<WorkloadConfig | undefined>();
let capabilities = $state<ToolHiveCapabilities | undefined>();
let groups = $state<RegistryGroup[]>([]);
let storedSecretKeys = $state<string[]>([]);

// --- form state -------------------------------------------------------------------------
let envRows = $state<EnvRow[]>([]);
let secretRows = $state<SecretRefRow[]>([]);
let volumeRows = $state<VolumeRow[]>([]);
let argumentRows = $state<ArgumentRow[]>([]);
let transport = $state<Transport>('stdio');
let proxyMode = $state<ProxyMode>('streamable-http');
let proxyPort = $state('');
let targetPort = $state('');
let networkIsolation = $state(true);
let allowGateway = $state(false);
let group = $state('default');
let newGroupOpen = $state(false);
let newGroupName = $state('');
let creatingGroup = $state(false);
let acknowledged = $state(false);

// Focus restore: the trigger that opened this dialog gets focus back on close (Escape,
// Cancel and the submit handoff all unmount it in the parent).
const focus = dialogFocus();
focus.capture();

let pending = $state(false);
let unavailable = $state(false);
let timeoutNote = $state(false);
let fieldError = $state<string>();
let fieldErrors = $state<Record<string, string>>({});
let dialogElement = $state<HTMLDivElement | undefined>();
let closed = false;
let nextRowId = 1;

// svelte-ignore state_referenced_locally
// Intentional snapshot: the acknowledgement requirement is decided by the status at open time.
const requiresAcknowledgement = status === 'running';
/** Picker options: listGroups plus the current group when the list is stale/failed, so the value stays valid. */
const groupOptions = $derived(
  groups.some(g => g.name === group) ? groups : [...groups, { name: group, registered_clients: [] }],
);
// Selects stay native <select> controls (the library Dropdown replaces them with a
// button/popup that changes DOM semantics and keyboard behavior); they keep the
// boxed look on real host tokens.
const selectClass =
  'w-full rounded border border-[var(--pd-content-table-border,#e4e4e4)] bg-[var(--pd-content-bg)] px-2 py-1.5 text-[var(--pd-default-text,inherit)]';
const subtleText = 'text-sm opacity-75';
const maxErrorLength = 300;

function sanitize(msg: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = msg.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return clean.length > maxErrorLength ? clean.slice(0, maxErrorLength) + '…' : clean;
}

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
  void load();
});

onDestroy(() => {
  closed = true;
  focus.restore();
});

async function load(): Promise<void> {
  loading = true;
  loadError = false;
  try {
    // A capability-probe failure must not block the edit: the gates just stay closed.
    const [info, cfg] = await Promise.all([
      toolhiveClient.getServerInfo().catch((): ServerInfo | undefined => undefined),
      toolhiveClient.getWorkloadConfig(name),
    ]);
    if (closed) return;
    capabilities = info?.capabilities;
    config = cfg;
    prefill(cfg);
    if (info?.capabilities?.groups) {
      try {
        groups = await toolhiveClient.listGroups();
      } catch {
        groups = [];
      }
    }
    if (info?.capabilities?.secrets) {
      try {
        storedSecretKeys = await toolhiveClient.listSecretKeys();
      } catch {
        storedSecretKeys = [];
      }
    }
    loading = false;
  } catch {
    if (closed) return;
    loadError = true;
    loading = false;
  }
}

/**
 * Parse a thv wire volume "host:container[:ro|:rw]" into an editable row.
 *
 * Parsed from the RIGHT: the access mode is the trailing `:ro`/`:rw` segment when present,
 * then the remainder splits into host/container AT ITS LAST COLON — the host side may itself
 * contain a colon (a Windows drive letter, e.g. `C:\host:/container:ro`) while the container
 * side is a POSIX path and never does. Splitting on every colon corrupts such rows
 * (host=`C`, container=`\host`), which surfaces as phantom validation errors on untouched
 * volume rows and would re-serialize a corrupted spec on submit.
 */
function parseVolume(spec: string): VolumeRow {
  let rest = spec;
  let accessMode: 'ro' | 'rw' = 'rw';
  const trailing = rest.slice(rest.lastIndexOf(':') + 1);
  if (trailing === 'ro' || trailing === 'rw') {
    accessMode = trailing;
    rest = rest.slice(0, rest.lastIndexOf(':'));
  }
  const containerColon = rest.lastIndexOf(':');
  return {
    id: nextRowId++,
    host: containerColon === -1 ? rest : rest.slice(0, containerColon),
    container: containerColon === -1 ? '' : rest.slice(containerColon + 1),
    accessMode,
  };
}

/** Serialize a row back to the thv wire form (rw is the upstream default; only :ro is explicit). */
function formatVolume(row: VolumeRow): string {
  return `${row.host.trim()}:${row.container.trim()}${row.accessMode === 'ro' ? ':ro' : ''}`;
}

function prefill(cfg: WorkloadConfig): void {
  envRows = Object.entries(cfg.env_vars ?? {}).map(([key, value]) => ({ id: nextRowId++, key, value }));
  secretRows = (cfg.secrets ?? []).map(secret => ({ id: nextRowId++, ...secret }));
  volumeRows = (cfg.volumes ?? []).map(parseVolume);
  argumentRows = (cfg.cmd_arguments ?? []).map(value => ({ id: nextRowId++, value }));
  transport = cfg.transport ?? 'stdio';
  proxyMode = cfg.proxy_mode ?? (transport === 'stdio' ? 'streamable-http' : (transport as ProxyMode));
  proxyPort = cfg.proxy_port ? String(cfg.proxy_port) : '';
  targetPort = cfg.target_port ? String(cfg.target_port) : '';
  networkIsolation = cfg.network_isolation ?? true; // omitted upstream means ON
  allowGateway = cfg.allow_docker_gateway ?? false;
  group = cfg.group ?? 'default';
}

function addEnv(): void {
  envRows.push({ id: nextRowId++, key: '', value: '' });
}
function addSecret(): void {
  if (capabilities?.secrets !== true) return;
  secretRows.push({ id: nextRowId++, name: '', target: '' });
}
function addVolume(): void {
  if (capabilities?.volumes !== true) return;
  volumeRows.push({ id: nextRowId++, host: '', container: '', accessMode: 'rw' });
}
function addArgument(): void {
  argumentRows.push({ id: nextRowId++, value: '' });
}

function portValue(value: string, label: string, key: string, errors: Record<string, string>): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535)
    errors[key] = `${label} must be a whole number from 1 to 65535.`;
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535 ? parsed : undefined;
}

function validate(): boolean {
  const errors: Record<string, string> = {};
  if (proxyPort.trim()) portValue(proxyPort, 'Proxy port', 'proxyPort', errors);
  if (transport !== 'stdio') {
    if (!targetPort.trim()) errors.targetPort = 'Enter a target port for this transport.';
    else portValue(targetPort, 'Target port', 'targetPort', errors);
  }
  if (envRows.some(row => !row.key.trim())) {
    errors.env = 'Enter a key for each environment variable.';
    for (const row of envRows) if (!row.key.trim()) errors[`envKey${row.id}`] = 'Enter an environment variable key.';
  }
  const envKeys = envRows.map(row => row.key.trim()).filter(Boolean);
  if (new Set(envKeys).size !== envKeys.length) {
    errors.env = 'Environment variable keys must be unique.';
    for (const row of envRows)
      if (envKeys.filter(key => key === row.key.trim()).length > 1)
        errors[`envKey${row.id}`] = 'Environment variable keys must be unique.';
  }
  // Secret rows are editable only when the editor is rendered; otherwise they are trusted pass-through.
  if (capabilities?.secrets === true) {
    for (const row of secretRows) {
      if (!row.name.trim()) errors[`secretName${row.id}`] = 'Choose a stored secret.';
      if (!row.target.trim()) errors[`secretTarget${row.id}`] = 'Enter an environment target for this secret.';
    }
    const targets = [...envKeys, ...secretRows.map(row => row.target.trim()).filter(Boolean)];
    if (new Set(targets).size !== targets.length) {
      errors.secrets = 'Environment and secret targets must be unique.';
      for (const row of secretRows)
        if (targets.filter(target => target === row.target.trim()).length > 1)
          errors[`secretTarget${row.id}`] = 'Environment and secret targets must be unique.';
    }
  }
  if (capabilities?.volumes === true) {
    for (const row of volumeRows) {
      if (!/^(\/|[A-Za-z]:[\\/])/.test(row.host.trim())) errors[`volumeHost${row.id}`] = 'Enter an absolute host path.';
      if (!row.container.trim().startsWith('/'))
        errors[`volumeContainer${row.id}`] = 'Enter an absolute container path.';
    }
  }
  fieldErrors = errors;
  if (Object.keys(errors).length) {
    dialogElement?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    return false;
  }
  return true;
}

/**
 * Full-replace body: the ENTIRE loaded echo with the form's edits applied. The name
 * never rides in the body (immutable, comes from the RPC path argument), and
 * `network_isolation` is always present.
 */
function buildRequest(): UpdateWorkloadRequest {
  // eslint-disable-next-line sonarjs/no-unused-vars -- name is stripped on purpose: immutable upstream, never in the body
  const { name: _configName, ...req } = config as WorkloadConfig;
  req.env_vars = Object.fromEntries(envRows.map(row => [row.key.trim(), row.value]));
  req.secrets = secretRows.map(row => ({ name: row.name.trim(), target: row.target.trim() }));
  req.volumes = volumeRows.map(formatVolume);
  req.cmd_arguments = argumentRows.map(row => row.value).filter(value => value !== '');
  req.transport = transport;
  req.proxy_mode = transport === 'stdio' ? proxyMode : transport;
  // 0/omitted preserves the existing proxy port upstream; an empty field means "keep current".
  if (proxyPort.trim()) req.proxy_port = Number(proxyPort);
  else delete req.proxy_port;
  if (transport !== 'stdio') req.target_port = portValue(targetPort, 'Target port', 'targetPort', {});
  else if (targetPort.trim()) req.target_port = Number(targetPort);
  else delete req.target_port;
  // ALWAYS explicit: omitted (nil) means isolation ON upstream.
  req.network_isolation = networkIsolation;
  req.allow_docker_gateway = allowGateway;
  req.group = group;
  // oidc.client_secret is write-only upstream: the echo returns "", echoing it back would
  // clobber the stored secret — omit it so a matching binding preserves the stored value.
  if (req.oidc) {
    const oidc = { ...req.oidc };
    if (!oidc.client_secret) delete oidc.client_secret;
    req.oidc = oidc;
  }
  return req;
}

async function submit(event?: Event): Promise<void> {
  event?.preventDefault();
  if (pending || closed || loading || !config) return;
  if (!validate()) return;
  pending = true;
  fieldError = undefined;
  unavailable = false;
  timeoutNote = false;
  const request = buildRequest();
  try {
    await toolhiveClient.updateWorkload(name, request);
    if (closed) return;
    // ACCEPTED only: the lifecycle swap is asynchronous; never claim more than that.
    onSubmitted(name);
  } catch (e) {
    if (closed) return;
    if (isRpcTimeout(e)) {
      // The edit proceeds server-side; the promise alone is not the outcome.
      timeoutNote = true;
    } else if (e instanceof ToolHiveConnectionError || e instanceof ToolHiveNoServerError) {
      unavailable = true;
    } else {
      fieldError = sanitize(errMsg(e));
    }
  } finally {
    if (!closed) pending = false;
  }
}

async function createNewGroup(): Promise<void> {
  const newGroup = newGroupName.trim();
  if (!newGroup || creatingGroup) return;
  creatingGroup = true;
  try {
    await toolhiveClient.createGroup(newGroup);
    if (closed) return;
    groups = [...groups, { name: newGroup, registered_clients: [] }];
    group = newGroup;
    newGroupName = '';
    newGroupOpen = false;
    const next = { ...fieldErrors };
    delete next.group;
    fieldErrors = next;
  } catch (e) {
    if (closed) return;
    fieldErrors = { ...fieldErrors, group: sanitize(errMsg(e)) };
  } finally {
    if (!closed) creatingGroup = false;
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
      document.activeElement?.id === 'edit-configuration-title')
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
    aria-labelledby="edit-configuration-title"
    tabindex="-1"
    data-testid="edit-configuration-dialog"
    class="flex max-h-[min(92vh,900px)] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[var(--pd-content-table-border,#e4e4e4)] bg-[var(--pd-content-bg)] text-[var(--pd-default-text,inherit)] shadow-xl"
    onkeydown={onDialogKeydown}>
    <header
      class="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--pd-content-table-border,#e4e4e4)] p-5">
      <div>
        <h1 id="edit-configuration-title" class="text-xl font-semibold">Edit MCP server</h1>
        <p class={subtleText}>Editing {name} · current status: {status === '' ? 'unknown' : formatStatus(status)}</p>
      </div>
      <button type="button" class="rounded px-2 py-1 hover:bg-black/10" aria-label="Close dialog" onclick={close}
        >×</button>
    </header>

    {#if loading}
      <div role="status" class="flex items-center gap-2 p-5">
        <Spinner size="1em" label="Loading configuration" />Loading configuration…
      </div>
    {:else if loadError}
      <div class="p-5">
        <div role="alert" class="rounded border border-red-600 bg-red-600/10 p-3">
          The configuration could not be loaded from ToolHive.
        </div>
        <div class="mt-3 flex justify-end gap-3">
          <Button type="secondary" onclick={close}>Close</Button>
          <Button type="primary" onclick={() => void load()}>Retry</Button>
        </div>
      </div>
    {:else if config}
      <form class="flex min-h-0 flex-1 flex-col" onsubmit={submit}>
        <div class="min-h-0 flex-1 overflow-y-auto p-5">
          <div class="mb-5 rounded border border-amber-600 bg-amber-600/10 p-3" data-testid="edit-downtime-callout">
            <p>
              ToolHive applies edits by stopping, deleting and recreating the server, then starting it again —
              <strong>{name}</strong> will be unavailable during the swap. Pulling an uncached image can take several minutes.
            </p>
          </div>

          {#if requiresAcknowledgement}
            <div class="mb-5" data-testid="edit-acknowledgement">
              <Checkbox bind:checked={acknowledged} title="Acknowledge that {name} will be stopped and recreated">
                <span
                  ><strong>{name} is running.</strong> Applying changes stops, deletes and recreates it — accept the downtime
                  to continue.</span>
              </Checkbox>
            </div>
          {/if}

          <div class="mb-5 grid gap-4 sm:grid-cols-2">
            <div class="flex flex-col gap-1">
              <span class="font-semibold">Name</span>
              <span class={subtleText}>{name} (the name cannot be changed)</span>
            </div>
            <div class="flex flex-col gap-1">
              <span class="font-semibold">{config.url ? 'Upstream URL' : 'Image'}</span>
              <span class={subtleText}>{config.url ?? config.image ?? '—'}</span>
            </div>
          </div>

          <fieldset class="mb-5 flex flex-col gap-3 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
            <legend class="px-1 font-semibold">Transport and proxy</legend>
            <label class="flex flex-col gap-1">
              Transport
              <select class={selectClass} aria-label="Transport" bind:value={transport}>
                <option value="stdio">stdio</option><option value="sse">SSE</option><option value="streamable-http"
                  >Streamable HTTP</option>
              </select>
            </label>
            <label class="flex flex-col gap-1">
              Proxy mode {#if transport !== 'stdio'}<span class={subtleText}>Derived from transport</span>{/if}
              <select
                class={selectClass}
                aria-label="Proxy mode"
                bind:value={proxyMode}
                disabled={transport !== 'stdio'}>
                <option value="sse">SSE</option><option value="streamable-http">Streamable HTTP</option>
              </select>
            </label>
            <div class="grid gap-4 sm:grid-cols-2">
              <label class="flex flex-col gap-1">
                Proxy port
                <Input
                  type="text"
                  aria-label="Proxy port"
                  bind:value={proxyPort}
                  aria-invalid={!!fieldErrors.proxyPort} />
                <span class={subtleText}>Leave empty to keep the current port.</span>
                {#if fieldErrors.proxyPort}<span role="alert" class="text-sm text-red-600">{fieldErrors.proxyPort}</span
                  >{/if}
              </label>
              <label class="flex flex-col gap-1">
                Target port
                <Input
                  type="text"
                  aria-label="Target port"
                  bind:value={targetPort}
                  aria-invalid={!!fieldErrors.targetPort} />
                {#if fieldErrors.targetPort}<span role="alert" class="text-sm text-red-600"
                    >{fieldErrors.targetPort}</span
                  >{/if}
              </label>
            </div>
          </fieldset>

          <fieldset class="mb-5 flex flex-col gap-2 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
            <legend class="px-1 font-semibold">Command arguments</legend>
            {#each argumentRows as row, index (row.id)}
              <div class="flex gap-2">
                <Input aria-label={`Command argument ${index + 1}`} bind:value={row.value} />
                <button
                  type="button"
                  aria-label={`Remove command argument ${index + 1}`}
                  class="rounded border px-2"
                  onclick={() => (argumentRows = argumentRows.filter(item => item.id !== row.id))}>Remove</button>
              </div>
            {/each}
            <button
              type="button"
              class="self-start text-[var(--pd-default-text-link,#8e51ff)] underline"
              onclick={addArgument}>Add command argument</button>
          </fieldset>

          <fieldset class="mb-5 flex flex-col gap-2 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
            <legend class="px-1 font-semibold">Environment variables</legend>
            {#each envRows as row, index (row.id)}
              <div class="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                <Input
                  aria-label={`Env key ${index + 1}`}
                  bind:value={row.key}
                  aria-invalid={!!fieldErrors[`envKey${row.id}`]} />
                <Input aria-label={`Env value ${index + 1}`} bind:value={row.value} />
                <button
                  type="button"
                  aria-label={`Remove env ${index + 1}`}
                  class="rounded border px-2"
                  onclick={() => (envRows = envRows.filter(item => item.id !== row.id))}>Remove</button>
              </div>
            {/each}
            {#if fieldErrors.env}<p role="alert" class="text-sm text-red-600">{fieldErrors.env}</p>{/if}
            <button
              type="button"
              class="self-start text-[var(--pd-default-text-link,#8e51ff)] underline"
              onclick={addEnv}>Add env var</button>
          </fieldset>

          {#if capabilities?.secrets === true}
            <fieldset
              class="mb-5 flex flex-col gap-3 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
              <legend class="px-1 font-semibold">Secrets</legend>
              <p class={subtleText}>
                Secret references into ToolHive's secret store — values are never shown or sent here.
              </p>
              {#each secretRows as row, index (row.id)}
                <div
                  class="grid gap-2 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-3 sm:grid-cols-2">
                  <label class="flex flex-col gap-1">
                    Stored secret
                    <select
                      class={selectClass}
                      aria-label={`Stored secret ${index + 1}`}
                      bind:value={row.name}
                      aria-invalid={!!fieldErrors[`secretName${row.id}`]}>
                      <option value="">Choose a stored secret</option>
                      {#each storedSecretKeys as key (key)}<option value={key}>{key}</option>{/each}
                    </select>
                    {#if fieldErrors[`secretName${row.id}`]}<span role="alert" class="text-sm text-red-600"
                        >{fieldErrors[`secretName${row.id}`]}</span
                      >{/if}
                  </label>
                  <label class="flex flex-col gap-1">
                    Secret target<Input
                      aria-label={`Secret target ${index + 1}`}
                      bind:value={row.target}
                      aria-invalid={!!fieldErrors[`secretTarget${row.id}`]} />{#if fieldErrors[`secretTarget${row.id}`]}
                      <span role="alert" class="text-sm text-red-600">{fieldErrors[`secretTarget${row.id}`]}</span>{/if}
                  </label>
                  <button
                    type="button"
                    aria-label={`Remove secret ${index + 1}`}
                    class="justify-self-start rounded border px-2 py-1"
                    onclick={() => (secretRows = secretRows.filter(item => item.id !== row.id))}>Remove secret</button>
                </div>
              {/each}
              {#if fieldErrors.secrets}<p role="alert" class="text-sm text-red-600">{fieldErrors.secrets}</p>{/if}
              <button type="button" class="self-start rounded border px-3 py-1" onclick={addSecret}>Add secret</button>
            </fieldset>
          {/if}

          {#if capabilities?.volumes === true}
            <fieldset
              class="mb-5 flex flex-col gap-3 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
              <legend class="px-1 font-semibold">Storage volumes</legend>
              {#each volumeRows as row, index (row.id)}
                <div
                  class="grid gap-2 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-3 sm:grid-cols-2">
                  <label class="flex flex-col gap-1">
                    Host path<Input
                      aria-label={`Host path ${index + 1}`}
                      bind:value={row.host}
                      aria-invalid={!!fieldErrors[`volumeHost${row.id}`]} />{#if fieldErrors[`volumeHost${row.id}`]}
                      <span role="alert" class="text-sm text-red-600">{fieldErrors[`volumeHost${row.id}`]}</span>{/if}
                  </label>
                  <label class="flex flex-col gap-1">
                    Container path<Input
                      aria-label={`Container path ${index + 1}`}
                      bind:value={row.container}
                      aria-invalid={!!fieldErrors[
                        `volumeContainer${row.id}`
                      ]} />{#if fieldErrors[`volumeContainer${row.id}`]}
                      <span role="alert" class="text-sm text-red-600">{fieldErrors[`volumeContainer${row.id}`]}</span
                      >{/if}
                  </label>
                  <label class="flex flex-col gap-1">
                    Access mode<select
                      class={selectClass}
                      aria-label={`Access mode ${index + 1}`}
                      bind:value={row.accessMode}
                      ><option value="ro">Read-only</option><option value="rw">Read-write</option></select>
                  </label>
                  <button
                    type="button"
                    aria-label={`Remove volume ${index + 1}`}
                    class="self-end justify-self-start rounded border px-2 py-1"
                    onclick={() => (volumeRows = volumeRows.filter(item => item.id !== row.id))}>Remove volume</button>
                </div>
              {/each}
              {#if fieldErrors.volumes}<p role="alert" class="text-sm text-red-600">{fieldErrors.volumes}</p>{/if}
              <button
                type="button"
                class="self-start text-[var(--pd-default-text-link,#8e51ff)] underline"
                onclick={addVolume}>Add volume</button>
            </fieldset>
          {/if}

          <fieldset class="mb-5 flex flex-col gap-3 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
            <legend class="px-1 font-semibold">Network access</legend>
            <Checkbox bind:checked={networkIsolation} title="Network isolation">
              <span
                ><strong>Network isolation</strong><br /><span class={subtleText}
                  >Filter outbound traffic through ToolHive's proxy. This setting is always sent explicitly — a missing
                  value would re-enable isolation upstream.</span
                ></span>
            </Checkbox>
            <Checkbox
              bind:checked={allowGateway}
              title="Allow host machine access"
              disabled={capabilities?.podmanHostAccess !== true}>
              <span
                ><strong>Allow host machine access</strong><br /><span class={subtleText}
                  >{capabilities?.podmanHostAccess === true
                    ? 'Allow this server to reach services on the Podman host.'
                    : 'Requires ToolHive v0.80.0 or newer.'}</span
                ></span>
            </Checkbox>
          </fieldset>

          {#if capabilities?.groups === true}
            <fieldset class="flex flex-col gap-2 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
              <legend class="px-1 font-semibold">Group</legend>
              <select class={selectClass} aria-label="Group" bind:value={group}>
                {#each groupOptions as g (g.name)}<option value={g.name}>{g.name}</option>{/each}
              </select>
              <p class={subtleText}>The group must exist; unknown groups are rejected by ToolHive.</p>
              {#if newGroupOpen}
                <div class="flex flex-wrap gap-2">
                  <Input aria-label="New group name" placeholder="new-group" bind:value={newGroupName} />
                  <button
                    type="button"
                    class="shrink-0 rounded border px-3 py-1"
                    disabled={creatingGroup || !newGroupName.trim()}
                    onclick={() => void createNewGroup()}>Create group</button>
                </div>
              {:else}
                <button
                  type="button"
                  class="self-start text-[var(--pd-default-text-link,#8e51ff)] underline"
                  onclick={() => (newGroupOpen = true)}>New group…</button>
              {/if}
              {#if fieldErrors.group}<span role="alert" class="text-sm text-red-600">{fieldErrors.group}</span>{/if}
            </fieldset>
          {/if}

          {#if timeoutNote}
            <div
              role="status"
              data-testid="edit-timeout-note"
              class="mt-4 rounded border border-amber-600 bg-amber-600/10 p-3">
              The edit is still in progress — this request exceeded the extension's response window, but ToolHive
              continues stopping, recreating and starting {name} (an uncached image can take minutes). Close this dialog and
              refresh to observe the new status.
            </div>
          {/if}

          {#if unavailable}
            <div role="alert" class="mt-4 flex items-center gap-3 rounded border border-red-600 bg-red-600/10 p-3">
              <span class="flex-1">ToolHive server unavailable</span>
              <button type="button" class="rounded border px-3 py-1" disabled={pending} onclick={() => void submit()}
                >Retry</button>
            </div>
          {/if}
          {#if fieldError}
            <div role="alert" data-testid="edit-error" class="mt-4 rounded border border-red-600 bg-red-600/10 p-3">
              {fieldError}
            </div>
          {/if}
        </div>

        <footer class="flex shrink-0 justify-end gap-3 border-t border-[var(--pd-content-table-border,#e4e4e4)] p-4">
          <Button type="secondary" onclick={close}>Cancel</Button>
          <button
            type="submit"
            data-testid="edit-submit"
            class="rounded-[6px] border border-[var(--pd-button-primary-border,transparent)] bg-[var(--pd-button-primary-bg,#8e51ff)] px-4 py-2 font-semibold text-[var(--pd-button-primary-text,#ffffff)] shadow-[0px_1px_4px_0px_var(--pd-shadow-color,rgba(0,0,0,0.14))] hover:bg-[var(--pd-button-primary-hover-bg,#9f78ff)] disabled:opacity-50"
            disabled={pending || loading || (requiresAcknowledgement && !acknowledged)}
            aria-busy={pending}>{pending ? 'Applying…' : 'Apply changes'}</button>
        </footer>
      </form>
    {/if}
  </div>
</div>
