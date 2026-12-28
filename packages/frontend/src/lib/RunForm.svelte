<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { Button, Checkbox, Input } from '@podman-desktop/ui-svelte';
import { focusHeading } from './focusHeading';
import { toolhiveClient } from '../api/client';
import {
  ToolHiveConnectionError,
  ToolHiveNoServerError,
  type CreateWorkloadRequest,
  type ToolHiveCapabilities,
  type WorkloadNetworkAccess,
  type WorkloadVolume,
} from '/@shared/src/types';

type Transport = 'stdio' | 'sse' | 'streamable-http';
type SecretRow =
  | { id: number; kind: 'new'; name: string; target: string; value: string }
  | { id: number; kind: 'existing'; name: string; target: string };
interface VolumeRow extends WorkloadVolume {
  id: number;
}
interface EnvRow {
  id: number;
  key: string;
  value: string;
}
interface ArgumentRow {
  id: number;
  value: string;
}

let {
  image = '',
  name = '',
  onClose,
  onSubmitted,
}: {
  image?: string;
  name?: string;
  onClose: () => void;
  onSubmitted: (name: string) => void;
} = $props();

// svelte-ignore state_referenced_locally
let wName = $state(name);
// svelte-ignore state_referenced_locally
let wImage = $state(image);
let serverType = $state<'docker' | 'package'>('docker');
let packageProtocol = $state<'npx' | 'uvx' | 'go'>('npx');
let packageName = $state('');
let group = $state('');
let transport = $state<Transport>('stdio');
let stdioProxyMode = $state<'sse' | 'streamable-http'>('streamable-http');
let proxyPort = $state('');
let targetPort = $state('');
let envRows = $state<EnvRow[]>([]);
let secretRows = $state<SecretRow[]>([]);
let volumeRows = $state<VolumeRow[]>([]);
let argumentRows = $state<ArgumentRow[]>([]);
let networkMode = $state<WorkloadNetworkAccess['mode']>('proxy');
let destinations = $state<'anywhere' | 'selected'>('anywhere');
let allowedHosts = $state<{ id: number; value: string }[]>([]);
let allowedPorts = $state<{ id: number; value: string }[]>([]);
let allowHostAccess = $state(false);
let activeTab = $state<'configuration' | 'network'>('configuration');
let capabilities = $state<ToolHiveCapabilities | undefined>();
let capabilityVersion = $state('');
let capabilityLoadFailed = $state(false);
let capabilityLoading = $state(true);
let storedSecretKeys = $state<string[]>([]);
let secretListError = $state(false);
let pending = $state(false);
let unavailable = $state(false);
let fieldError = $state<string>();
let fieldErrors = $state<Record<string, string>>({});
let dialogElement: HTMLDivElement;
let closed = false;
let nextRowId = 1;
const pickerOperations = new Map<string, number>();
let pickerBusyId = $state<number | undefined>();

// Selects stay native <select> controls (the library Dropdown replaces them with a
// button/popup that changes DOM semantics and keyboard behavior); they keep the
// boxed look on real host tokens. Same for the secret-value input, which must keep
// autocomplete="new-password" (the library Input has no autocomplete prop).
const selectClass =
  'w-full rounded border border-[var(--pd-content-table-border,#e4e4e4)] bg-[var(--pd-content-bg)] px-2 py-1.5 text-[var(--pd-default-text,inherit)]';
const subtleText = 'text-sm opacity-75';
const maxErrorLength = 300;

function sanitize(msg: string, submittedSecrets: string[] = []): string {
  let safe = msg;
  const currentSecrets = secretRows
    .filter((row): row is Extract<SecretRow, { kind: 'new' }> => row.kind === 'new')
    .map(row => row.value);
  for (const secret of [...currentSecrets, ...submittedSecrets]) {
    if (secret) safe = safe.split(secret).join('[redacted]');
  }
  // eslint-disable-next-line no-control-regex
  const clean = safe.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return clean.length > maxErrorLength ? clean.slice(0, maxErrorLength) + '…' : clean;
}

const available = (capability: keyof ToolHiveCapabilities) =>
  capabilities?.[capability] ?? (capabilityLoadFailed && !capabilityLoading);
const versionFor = (capability: keyof ToolHiveCapabilities) =>
  capability === 'podmanHostAccess' ? '0.80.0' : '0.79.0';
function unavailableMessage(capability: keyof ToolHiveCapabilities): string {
  if (capabilityLoading) return 'Checking ToolHive capabilities…';
  if (capabilityLoadFailed) {
    return 'ToolHive capabilities could not be checked. Unsupported options may be rejected when installing.';
  }
  const connectedVersion = capabilityVersion ? ` (connected: ${capabilityVersion})` : '';
  return `Requires ToolHive v${versionFor(capability)} or newer${connectedVersion}.`;
}

onMount(() => {
  void loadCapabilities();
});

onDestroy(() => {
  closed = true;
  for (const operationId of pickerOperations.keys()) {
    void toolhiveClient.abandonVolumePathSelection(operationId).catch(() => undefined);
  }
  pickerOperations.clear();
});

async function loadCapabilities(): Promise<void> {
  try {
    const info = await toolhiveClient.getServerInfo();
    if (closed) return;
    capabilities = info.capabilities;
    capabilityVersion = info.thvVersion ?? '';
    capabilityLoadFailed = !info.capabilities;
    if (info.capabilities?.secrets) {
      try {
        storedSecretKeys = await toolhiveClient.listSecretKeys();
      } catch {
        secretListError = true;
      }
    }
  } catch {
    if (!closed) capabilityLoadFailed = true;
  } finally {
    if (!closed) capabilityLoading = false;
  }
}

function addEnv(): void {
  envRows.push({ id: nextRowId++, key: '', value: '' });
}
function addArgument(): void {
  argumentRows.push({ id: nextRowId++, value: '' });
}
function addSecret(kind: SecretRow['kind']): void {
  if (!available('secrets')) return;
  secretRows.push(
    kind === 'new'
      ? { id: nextRowId++, kind, name: '', target: '', value: '' }
      : { id: nextRowId++, kind, name: '', target: '' },
  );
}
function addVolume(): void {
  if (!available('volumes')) return;
  volumeRows.push({ id: nextRowId++, host: '', container: '', accessMode: 'rw' });
}
function addHost(): void {
  allowedHosts.push({ id: nextRowId++, value: '' });
}
function addPort(): void {
  allowedPorts.push({ id: nextRowId++, value: '' });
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
  if (!wName.trim()) errors.name = 'Enter a server name.';
  const actualImage = serverType === 'docker' ? wImage.trim() : packageName.trim();
  if (!actualImage) errors.image = serverType === 'docker' ? 'Enter a Docker image.' : 'Enter a package name.';
  if (serverType === 'package' && !available('packages')) errors.serverType = unavailableMessage('packages');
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

  for (const row of secretRows) {
    if (!available('secrets')) {
      errors.secrets = unavailableMessage('secrets');
      break;
    }
    if (!row.target.trim()) errors[`secretTarget${row.id}`] = 'Enter an environment target for this secret.';
    if (row.kind === 'new' && !row.name.trim()) errors[`secretName${row.id}`] = 'Enter a secret name.';
    if (row.kind === 'new' && !row.value) errors[`secretValue${row.id}`] = 'Enter a secret value.';
    if (row.kind === 'existing' && !row.name) errors[`secretStored${row.id}`] = 'Choose an existing secret.';
  }
  const targets = [...envKeys, ...secretRows.map(row => row.target.trim()).filter(Boolean)];
  if (new Set(targets).size !== targets.length) {
    errors.secrets = 'Environment and secret targets must be unique.';
    for (const row of envRows)
      if (targets.filter(target => target === row.key.trim()).length > 1)
        errors[`envKey${row.id}`] = 'Environment and secret targets must be unique.';
    for (const row of secretRows)
      if (targets.filter(target => target === row.target.trim()).length > 1)
        errors[`secretTarget${row.id}`] = 'Environment and secret targets must be unique.';
  }

  if (volumeRows.length && !available('volumes')) errors.volumes = unavailableMessage('volumes');
  for (const row of volumeRows) {
    if (!/^(\/|[A-Za-z]:[\\/])/.test(row.host.trim())) errors[`volumeHost${row.id}`] = 'Enter an absolute host path.';
    if (!row.container.trim().startsWith('/')) errors[`volumeContainer${row.id}`] = 'Enter an absolute container path.';
  }

  if (!available('networkProfiles') && (networkMode !== 'proxy' || destinations !== 'anywhere' || allowHostAccess)) {
    errors.network = unavailableMessage('networkProfiles');
  }
  if (networkMode === 'proxy' && available('networkProfiles') && allowHostAccess && !available('podmanHostAccess')) {
    errors.network = unavailableMessage('podmanHostAccess');
  }
  if (networkMode === 'proxy' && destinations === 'selected') {
    const hosts = allowedHosts.map(row => row.value.trim()).filter(Boolean);
    if (new Set(hosts).size !== hosts.length) errors.network = 'Allowed hosts must be unique.';
    for (const row of allowedHosts)
      if (!row.value.trim()) errors[`allowedHost${row.id}`] = 'Enter a host or remove this row.';
    for (const row of allowedPorts) {
      if (!row.value.trim()) errors[`allowedPort${row.id}`] = 'Enter a port or remove this row.';
      else portValue(row.value, 'Allowed port', `allowedPort${row.id}`, errors);
    }
  }

  fieldErrors = errors;
  if (Object.keys(errors).length) {
    const firstInvalid = dialogElement?.querySelector<HTMLElement>('[aria-invalid="true"]');
    firstInvalid?.focus();
    return false;
  }
  return true;
}

function buildRequest(): CreateWorkloadRequest {
  const req: CreateWorkloadRequest = {
    name: wName.trim(),
    image: serverType === 'docker' ? wImage.trim() : `${packageProtocol}://${packageName.trim()}`,
    transport,
    proxy_mode: transport === 'stdio' ? stdioProxyMode : transport,
  };
  if (group.trim()) req.group = group.trim();
  const proxyPortNumber = proxyPort.trim() ? Number(proxyPort) : undefined;
  if (proxyPortNumber) req.proxy_port = proxyPortNumber;
  if (transport !== 'stdio' && targetPort.trim()) req.target_port = Number(targetPort);
  const args = argumentRows.map(row => row.value).filter(value => value !== '');
  if (args.length) req.cmd_arguments = args;
  if (envRows.length) {
    req.env_vars = Object.fromEntries(envRows.map(row => [row.key.trim(), row.value]));
  }
  const existingSecrets = secretRows
    .filter((row): row is Extract<SecretRow, { kind: 'existing' }> => row.kind === 'existing')
    .map(row => ({ name: row.name, target: row.target.trim() }));
  const newSecrets = secretRows
    .filter((row): row is Extract<SecretRow, { kind: 'new' }> => row.kind === 'new')
    .map(row => ({ name: row.name.trim(), target: row.target.trim(), value: row.value }));
  if (existingSecrets.length) req.secrets = existingSecrets;
  if (newSecrets.length) req.newSecrets = newSecrets;
  if (volumeRows.length)
    req.volumes = volumeRows.map(({ host, container, accessMode }) => ({
      host: host.trim(),
      container: container.trim(),
      accessMode,
    }));
  if (available('networkProfiles')) {
    req.networkAccess = {
      mode: networkMode,
      destinations: networkMode === 'proxy' ? destinations : 'anywhere',
      hosts:
        networkMode === 'proxy' && destinations === 'selected'
          ? allowedHosts.map(row => row.value.trim()).filter(Boolean)
          : [],
      ports:
        networkMode === 'proxy' && destinations === 'selected'
          ? allowedPorts.map(row => Number(row.value)).filter(Number.isInteger)
          : [],
      allowHostAccess: networkMode === 'proxy' && allowHostAccess && available('podmanHostAccess'),
    };
  }
  return req;
}

async function submit(event?: Event): Promise<void> {
  event?.preventDefault();
  if (pending || closed || capabilityLoading || !available('packages') || !validate()) return;
  pending = true;
  fieldError = undefined;
  unavailable = false;
  const req = buildRequest();
  const submittedSecrets = req.newSecrets?.map(secret => secret.value) ?? [];
  try {
    await toolhiveClient.createWorkload(req);
    if (closed) return;
    // Raw secret values only live in this component until the create kick-off succeeds.
    secretRows = [];
    onSubmitted(req.name);
  } catch (error) {
    if (closed) return;
    if (error instanceof ToolHiveConnectionError || error instanceof ToolHiveNoServerError) {
      unavailable = true;
    } else {
      fieldError = sanitize(error instanceof Error ? error.message : String(error), submittedSecrets);
    }
  } finally {
    if (!closed) pending = false;
  }
}

function close(): void {
  if (closed) return;
  closed = true;
  for (const operationId of pickerOperations.keys()) {
    void toolhiveClient.abandonVolumePathSelection(operationId).catch(() => undefined);
  }
  pickerOperations.clear();
  onClose();
}

function onDialogKeydown(event: KeyboardEvent): void {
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
  ].filter(element => !element.hidden);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (
    event.shiftKey &&
    (document.activeElement === first ||
      document.activeElement === dialogElement ||
      document.activeElement?.id === 'run-form-title')
  ) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
}

function onTabKeydown(event: KeyboardEvent): void {
  let nextTab: 'configuration' | 'network' | undefined;
  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowDown':
    case 'End':
      nextTab = 'network';
      break;
    case 'ArrowLeft':
    case 'ArrowUp':
    case 'Home':
      nextTab = 'configuration';
      break;
    default:
      return;
  }
  if (!nextTab) return;
  event.preventDefault();
  activeTab = nextTab;
  const tabId = nextTab === 'configuration' ? 'configuration-tab' : 'network-tab';
  document.getElementById(tabId)?.focus();
}

async function browseHostPath(id: number): Promise<void> {
  if (pickerBusyId !== undefined || !available('volumes')) return;
  pickerBusyId = id;
  try {
    const { operationId } = await toolhiveClient.beginVolumePathSelection();
    if (closed) {
      void toolhiveClient.abandonVolumePathSelection(operationId).catch(() => undefined);
      return;
    }
    pickerOperations.set(operationId, id);
    while (!closed && pickerOperations.has(operationId)) {
      const result = await toolhiveClient.getVolumePathSelection(operationId);
      if (closed || !pickerOperations.has(operationId)) return;
      if (result.state === 'pending') {
        await new Promise(resolve => setTimeout(resolve, 350));
        continue;
      }
      pickerOperations.delete(operationId);
      if (result.state === 'selected') {
        const row = volumeRows.find(item => item.id === id);
        if (row) row.host = result.path;
      }
      return;
    }
  } catch {
    if (!closed)
      fieldErrors = { ...fieldErrors, volumes: 'Could not open the native path picker. Enter the host path manually.' };
  } finally {
    if (!closed) pickerBusyId = undefined;
  }
}

function goNetworkMode(value: WorkloadNetworkAccess['mode']): void {
  if (!available('networkProfiles')) return;
  networkMode = value;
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
    aria-labelledby="run-form-title"
    tabindex="-1"
    class="flex max-h-[min(92vh,900px)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[var(--pd-modal-border,#c8c8c8)] bg-[var(--pd-modal-bg,#f9fafb)] text-[var(--pd-default-text,inherit)]"
    onkeydown={onDialogKeydown}>
    <header
      class="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--pd-content-table-border,#e4e4e4)] p-5">
      <div>
        <h1 id="run-form-title" class="text-xl font-semibold outline-none" use:focusHeading>Add local MCP server</h1>
        <p class={subtleText}>Configure a local server to add it to MCP Servers.</p>
      </div>
      <button type="button" class="rounded px-2 py-1 hover:bg-black/10" aria-label="Close dialog" onclick={close}
        >×</button>
    </header>

    <div class="shrink-0 border-b border-[var(--pd-content-table-border,#e4e4e4)] px-5">
      <div role="tablist" tabindex="-1" aria-label="Server configuration" class="flex gap-5" onkeydown={onTabKeydown}>
        <button
          id="configuration-tab"
          type="button"
          role="tab"
          tabindex={activeTab === 'configuration' ? 0 : -1}
          aria-selected={activeTab === 'configuration'}
          aria-controls="configuration-panel"
          class="border-b-2 px-1 py-3 {activeTab === 'configuration'
            ? 'border-[var(--pd-button-tab-border-selected,#8e51ff)] font-semibold'
            : 'border-transparent opacity-75'}"
          onclick={() => (activeTab = 'configuration')}>Configuration</button>
        <button
          id="network-tab"
          type="button"
          role="tab"
          tabindex={activeTab === 'network' ? 0 : -1}
          aria-selected={activeTab === 'network'}
          aria-controls="network-panel"
          class="border-b-2 px-1 py-3 {activeTab === 'network'
            ? 'border-[var(--pd-button-tab-border-selected,#8e51ff)] font-semibold'
            : 'border-transparent opacity-75'}"
          onclick={() => (activeTab = 'network')}>Network access</button>
      </div>
    </div>

    <form class="flex min-h-0 flex-1 flex-col" onsubmit={submit}>
      <div class="min-h-0 flex-1 overflow-y-auto p-5">
        {#if !capabilityLoading && capabilities && !capabilities.packages}
          <div role="alert" class="mb-5 rounded border border-amber-600 bg-amber-600/10 p-3">
            Creating custom servers requires ToolHive v0.79.0 or newer. {capabilityVersion
              ? `(connected: ${capabilityVersion})`
              : ''}
          </div>
        {/if}
        {#if activeTab === 'configuration'}
          <div
            id="configuration-panel"
            role="tabpanel"
            tabindex="-1"
            aria-labelledby="configuration-tab"
            class="flex flex-col gap-5">
            <div class="flex flex-col gap-2">
              <span class="font-semibold">Server type</span>
              <label class="flex items-center gap-2">
                <input
                  type="radio"
                  name="server-type"
                  value="docker"
                  checked={serverType === 'docker'}
                  onchange={() => (serverType = 'docker')} />
                Docker image
              </label>
              <label
                class="flex items-center gap-2"
                aria-describedby={!available('packages') ? 'package-capability-help' : undefined}>
                <input
                  type="radio"
                  name="server-type"
                  value="package"
                  checked={serverType === 'package'}
                  disabled={!available('packages')}
                  onchange={() => (serverType = 'package')} />
                Package manager
              </label>
              {#if !available('packages')}<p id="package-capability-help" class={subtleText}>
                  {unavailableMessage('packages')}
                </p>{/if}
            </div>

            {#if serverType === 'docker'}
              <label class="flex flex-col gap-1">
                Image *
                <Input
                  aria-label="Image"
                  bind:value={wImage}
                  aria-invalid={!!fieldErrors.image}
                  aria-describedby={fieldErrors.image ? 'image-error' : undefined} />
                {#if fieldErrors.image}<span id="image-error" role="alert" class="text-sm text-red-600"
                    >{fieldErrors.image}</span
                  >{/if}
              </label>
            {:else}
              <div class="grid gap-4 sm:grid-cols-[minmax(0,1fr)_2fr]">
                <label class="flex flex-col gap-1">
                  Package protocol
                  <select class={selectClass} aria-label="Package protocol" bind:value={packageProtocol}>
                    <option value="npx">npx</option><option value="uvx">uvx</option><option value="go">go</option>
                  </select>
                </label>
                <label class="flex flex-col gap-1">
                  Package *
                  <Input
                    aria-label="Package"
                    bind:value={packageName}
                    aria-invalid={!!fieldErrors.image}
                    aria-describedby={fieldErrors.image ? 'image-error' : undefined} />
                  {#if fieldErrors.image}<span id="image-error" role="alert" class="text-sm text-red-600"
                      >{fieldErrors.image}</span
                    >{/if}
                </label>
              </div>
            {/if}

            <div class="grid gap-4 sm:grid-cols-2">
              <label class="flex flex-col gap-1">
                Name *
                <Input
                  aria-label="Name"
                  bind:value={wName}
                  aria-invalid={!!fieldErrors.name}
                  aria-describedby={fieldErrors.name ? 'name-error' : undefined} />
                {#if fieldErrors.name}<span id="name-error" role="alert" class="text-sm text-red-600"
                    >{fieldErrors.name}</span
                  >{/if}
              </label>
              <label class="flex flex-col gap-1">Group<Input aria-label="Group" bind:value={group} /></label>
            </div>

            <fieldset class="flex flex-col gap-3 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
              <legend class="px-1 font-semibold">Transport and proxy</legend>
              <label class="flex flex-col gap-1">
                Transport
                <select class={selectClass} aria-label="Transport" bind:value={transport}>
                  <option value="stdio">stdio</option><option value="sse">SSE</option><option value="streamable-http"
                    >Streamable HTTP</option>
                </select>
              </label>
              {#if transport !== 'stdio'}
                <label class="flex flex-col gap-1">
                  Target port *
                  <Input
                    type="text"
                    aria-label="Target port"
                    bind:value={targetPort}
                    aria-invalid={!!fieldErrors.targetPort}
                    aria-describedby={fieldErrors.targetPort ? 'target-port-error' : undefined} />
                  {#if fieldErrors.targetPort}<span id="target-port-error" role="alert" class="text-sm text-red-600"
                      >{fieldErrors.targetPort}</span
                    >{/if}
                </label>
              {/if}
              <label class="flex flex-col gap-1">
                Proxy mode {#if transport !== 'stdio'}<span class={subtleText}>Derived from transport</span>{/if}
                <select
                  class={selectClass}
                  aria-label="Proxy mode"
                  bind:value={stdioProxyMode}
                  disabled={transport !== 'stdio'}>
                  <option value="sse">SSE</option><option value="streamable-http">Streamable HTTP</option>
                </select>
              </label>
              <label class="flex flex-col gap-1">
                Proxy port
                <Input
                  type="text"
                  aria-label="Proxy port"
                  bind:value={proxyPort}
                  aria-invalid={!!fieldErrors.proxyPort}
                  aria-describedby={fieldErrors.proxyPort ? 'proxy-port-error' : undefined} />
                {#if fieldErrors.proxyPort}<span id="proxy-port-error" role="alert" class="text-sm text-red-600"
                    >{fieldErrors.proxyPort}</span
                  >{/if}
                <span class={subtleText}>Leave empty to let ToolHive choose automatically.</span>
              </label>
            </fieldset>

            <fieldset class="flex flex-col gap-2 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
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

            <fieldset class="flex flex-col gap-2 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
              <legend class="px-1 font-semibold">Environment variables</legend>
              {#each envRows as row, index (row.id)}
                <div class="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                  <label class="flex flex-col gap-1"
                    ><span class="sr-only">Env key {index + 1}</span><Input
                      aria-label={`Env key ${index + 1}`}
                      bind:value={row.key}
                      aria-invalid={!!fieldErrors[`envKey${row.id}`]} />{#if fieldErrors[`envKey${row.id}`]}<span
                        role="alert"
                        class="text-sm text-red-600">{fieldErrors[`envKey${row.id}`]}</span
                      >{/if}</label>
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

            <fieldset class="flex flex-col gap-3 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
              <legend class="px-1 font-semibold">Secrets</legend>
              {#if !available('secrets')}
                <p class={subtleText}>{unavailableMessage('secrets')}</p>
                <button type="button" class="self-start rounded border px-3 py-1" disabled>Add secret</button>
              {:else}
                {#if secretListError}<p role="status" class={subtleText}>
                    Existing secrets could not be loaded. You can still add a new secret.
                  </p>{/if}
                {#each secretRows as row, index (row.id)}
                  <div
                    class="grid gap-2 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-3 sm:grid-cols-2">
                    {#if row.kind === 'new'}
                      <label class="flex flex-col gap-1"
                        >New secret name<Input
                          aria-label={`New secret name ${index + 1}`}
                          bind:value={row.name}
                          aria-invalid={!!fieldErrors[
                            `secretName${row.id}`
                          ]} />{#if fieldErrors[`secretName${row.id}`]}<span role="alert" class="text-sm text-red-600"
                            >{fieldErrors[`secretName${row.id}`]}</span
                          >{/if}</label>
                      <label class="flex flex-col gap-1"
                        >Secret value<input
                          class={selectClass}
                          type="password"
                          autocomplete="new-password"
                          aria-label={`New secret value ${index + 1}`}
                          bind:value={row.value}
                          aria-invalid={!!fieldErrors[
                            `secretValue${row.id}`
                          ]} />{#if fieldErrors[`secretValue${row.id}`]}<span role="alert" class="text-sm text-red-600"
                            >{fieldErrors[`secretValue${row.id}`]}</span
                          >{/if}</label>
                      <p class="sm:col-span-2 {subtleText}">
                        If this name already exists, ToolHive stores the new value with a non-colliding suffix.
                      </p>
                    {:else}
                      <label class="flex flex-col gap-1">
                        Stored secret
                        <select
                          class={selectClass}
                          aria-label={`Stored secret ${index + 1}`}
                          bind:value={row.name}
                          aria-invalid={!!fieldErrors[`secretStored${row.id}`]}>
                          <option value="">Choose a stored secret</option>
                          {#each storedSecretKeys as key (key)}<option value={key}>{key}</option>{/each}
                        </select>
                        {#if fieldErrors[`secretStored${row.id}`]}<span role="alert" class="text-sm text-red-600"
                            >{fieldErrors[`secretStored${row.id}`]}</span
                          >{/if}
                      </label>
                    {/if}
                    <label class="flex flex-col gap-1"
                      >Secret target<Input
                        aria-label={`Secret target ${index + 1}`}
                        bind:value={row.target}
                        aria-invalid={!!fieldErrors[
                          `secretTarget${row.id}`
                        ]} />{#if fieldErrors[`secretTarget${row.id}`]}<span role="alert" class="text-sm text-red-600"
                          >{fieldErrors[`secretTarget${row.id}`]}</span
                        >{/if}</label>
                    <button
                      type="button"
                      aria-label={`Remove secret ${index + 1}`}
                      class="justify-self-start rounded border px-2 py-1"
                      onclick={() => (secretRows = secretRows.filter(item => item.id !== row.id))}
                      >Remove secret</button>
                  </div>
                {/each}
                {#if fieldErrors.secrets}<p role="alert" class="text-sm text-red-600">{fieldErrors.secrets}</p>{/if}
                <div class="flex flex-wrap gap-3">
                  <button
                    type="button"
                    class="rounded border px-3 py-1"
                    aria-label="Add secret"
                    onclick={() => addSecret('new')}>Add new secret</button>
                  <button
                    type="button"
                    class="rounded border px-3 py-1"
                    aria-label="Use existing secret"
                    onclick={() => addSecret('existing')}>Use existing secret</button>
                </div>
              {/if}
            </fieldset>

            <fieldset class="flex flex-col gap-3 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
              <legend class="px-1 font-semibold">Storage volumes</legend>
              {#if !available('volumes')}
                <p class={subtleText}>{unavailableMessage('volumes')}</p>
                <button type="button" class="self-start rounded border px-3 py-1" disabled>Add volume</button>
              {:else}
                {#each volumeRows as row, index (row.id)}
                  <div
                    class="grid gap-2 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-3 sm:grid-cols-2">
                    <label class="flex flex-col gap-1">
                      Host path
                      <span class="flex gap-2"
                        ><Input
                          aria-label={`Host path ${index + 1}`}
                          bind:value={row.host}
                          aria-invalid={!!fieldErrors[`volumeHost${row.id}`]} /><button
                          type="button"
                          class="shrink-0 rounded border px-2"
                          aria-label={`Browse host path ${index + 1}`}
                          disabled={pickerBusyId !== undefined}
                          onclick={() => browseHostPath(row.id)}
                          >{pickerBusyId === row.id ? 'Opening…' : 'Browse'}</button
                        ></span>
                      {#if fieldErrors[`volumeHost${row.id}`]}<span role="alert" class="text-sm text-red-600"
                          >{fieldErrors[`volumeHost${row.id}`]}</span
                        >{/if}
                    </label>
                    <label class="flex flex-col gap-1"
                      >Container path<Input
                        aria-label={`Container path ${index + 1}`}
                        bind:value={row.container}
                        aria-invalid={!!fieldErrors[
                          `volumeContainer${row.id}`
                        ]} />{#if fieldErrors[`volumeContainer${row.id}`]}<span
                          role="alert"
                          class="text-sm text-red-600">{fieldErrors[`volumeContainer${row.id}`]}</span
                        >{/if}</label>
                    <label class="flex flex-col gap-1"
                      >Access mode<select
                        class={selectClass}
                        aria-label={`Access mode ${index + 1}`}
                        bind:value={row.accessMode}
                        ><option value="ro">Read-only</option><option value="rw">Read-write</option></select
                      ></label>
                    <button
                      type="button"
                      class="self-end justify-self-start rounded border px-2 py-1"
                      aria-label={`Remove volume ${index + 1}`}
                      onclick={() => (volumeRows = volumeRows.filter(item => item.id !== row.id))}
                      >Remove volume</button>
                  </div>
                {/each}
                {#if fieldErrors.volumes}<p role="alert" class="text-sm text-red-600">{fieldErrors.volumes}</p>{/if}
                <p class={subtleText}>
                  Paths are mounted as provided; the extension does not copy host files or grant broader host access.
                </p>
                <button
                  type="button"
                  class="self-start text-[var(--pd-default-text-link,#8e51ff)] underline"
                  onclick={addVolume}>Add volume</button>
              {/if}
            </fieldset>
          </div>
        {:else}
          <div
            id="network-panel"
            role="tabpanel"
            tabindex="-1"
            aria-labelledby="network-tab"
            class="flex flex-col gap-5">
            {#if !available('networkProfiles')}
              <div role="status" class="rounded border border-amber-600 bg-amber-600/10 p-3">
                {unavailableMessage('networkProfiles')}
              </div>
            {/if}
            <fieldset class="flex flex-col gap-4 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
              <legend class="px-1 font-semibold">Network mode</legend>
              <label class="flex gap-2"
                ><input
                  type="radio"
                  name="network-mode"
                  checked={networkMode === 'proxy'}
                  disabled={!available('networkProfiles')}
                  onchange={() => goNetworkMode('proxy')} /><span
                  ><strong>Isolate behind an HTTP proxy</strong><br /><span class={subtleText}
                    >Filter outbound traffic through ToolHive's proxy.</span
                  ></span
                ></label>
              <label class="flex gap-2"
                ><input
                  type="radio"
                  name="network-mode"
                  aria-label="No isolation"
                  checked={networkMode === 'none'}
                  disabled={!available('networkProfiles')}
                  onchange={() => goNetworkMode('none')} /><span
                  ><strong>No isolation</strong><br /><span class={subtleText}
                    >Allow unrestricted outbound network access.</span
                  ></span
                ></label>
              <label class="flex gap-2"
                ><input
                  type="radio"
                  name="network-mode"
                  aria-label="Host networking"
                  checked={networkMode === 'host'}
                  disabled={!available('networkProfiles')}
                  onchange={() => goNetworkMode('host')} /><span
                  ><strong>Host networking</strong><br /><span class={subtleText}
                    >Host networking bypasses outbound filtering and exposes the host network namespace.</span
                  ></span
                ></label>
            </fieldset>

            {#if networkMode === 'proxy'}
              <fieldset class="flex flex-col gap-4 rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
                <legend class="px-1 font-semibold">Allowed destinations</legend>
                <label class="flex gap-2"
                  ><input
                    type="radio"
                    name="destinations"
                    aria-label="Anywhere"
                    checked={destinations === 'anywhere'}
                    disabled={!available('networkProfiles')}
                    onchange={() => (destinations = 'anywhere')} />Anywhere</label>
                <label class="flex gap-2"
                  ><input
                    type="radio"
                    name="destinations"
                    aria-label="Selected destinations"
                    checked={destinations === 'selected'}
                    disabled={!available('networkProfiles')}
                    onchange={() => (destinations = 'selected')} />Selected destinations</label>
                {#if destinations === 'selected'}
                  {#if allowedHosts.length === 0 && allowedPorts.length === 0}<p
                      role="status"
                      class="rounded border border-amber-600 bg-amber-600/10 p-3">
                      An empty selected allowlist blocks outbound traffic.
                    </p>{/if}
                  <div class="flex flex-col gap-2">
                    {#each allowedHosts as host, index (host.id)}
                      <div class="flex gap-2">
                        <label class="flex-1"
                          >Allowed host<Input
                            aria-label={`Allowed host ${index + 1}`}
                            bind:value={host.value}
                            aria-invalid={!!fieldErrors[`allowedHost${host.id}`] ||
                              !!fieldErrors.network} />{#if fieldErrors[`allowedHost${host.id}`]}<span
                              role="alert"
                              class="text-sm text-red-600">{fieldErrors[`allowedHost${host.id}`]}</span
                            >{/if}</label
                        ><button
                          type="button"
                          class="mt-5 rounded border px-2"
                          aria-label={`Remove allowed host ${index + 1}`}
                          onclick={() => (allowedHosts = allowedHosts.filter(item => item.id !== host.id))}
                          >Remove</button>
                      </div>
                    {/each}
                    <button
                      type="button"
                      class="self-start text-[var(--pd-default-text-link,#8e51ff)] underline"
                      onclick={addHost}>Add allowed host</button>
                  </div>
                  <div class="flex flex-col gap-2">
                    {#each allowedPorts as port, index (port.id)}
                      <div class="flex gap-2">
                        <label class="flex-1"
                          >Allowed port<Input
                            type="text"
                            aria-label={`Allowed port ${index + 1}`}
                            bind:value={port.value}
                            aria-invalid={!!fieldErrors[
                              `allowedPort${port.id}`
                            ]} />{#if fieldErrors[`allowedPort${port.id}`]}<span
                              role="alert"
                              class="text-sm text-red-600">{fieldErrors[`allowedPort${port.id}`]}</span
                            >{/if}</label
                        ><button
                          type="button"
                          class="mt-5 rounded border px-2"
                          aria-label={`Remove allowed port ${index + 1}`}
                          onclick={() => (allowedPorts = allowedPorts.filter(item => item.id !== port.id))}
                          >Remove</button>
                      </div>
                    {/each}
                    <button
                      type="button"
                      class="self-start text-[var(--pd-default-text-link,#8e51ff)] underline"
                      onclick={addPort}>Add allowed port</button>
                  </div>
                {/if}
              </fieldset>
              <div class="rounded border border-[var(--pd-content-table-border,#e4e4e4)] p-4">
                <Checkbox
                  bind:checked={allowHostAccess}
                  title="Allow host machine access"
                  disabled={!available('podmanHostAccess')}>
                  <span
                    ><strong>Allow host machine access</strong><br /><span class={subtleText}
                      >Allow this server to reach services on the Podman host.</span
                    >{#if !available('podmanHostAccess')}<br /><span class="text-sm text-amber-700"
                        >{unavailableMessage('podmanHostAccess')}</span
                      >{/if}</span>
                </Checkbox>
              </div>
            {/if}
            {#if fieldErrors.network}<p role="alert" class="text-sm text-red-600">{fieldErrors.network}</p>{/if}
          </div>
        {/if}

        {#if unavailable}
          <div role="alert" class="mt-4 flex items-center gap-3 rounded border border-red-600 bg-red-600/10 p-3">
            <span class="flex-1">Server unavailable</span>
            <Button type="secondary" disabled={pending} onclick={() => submit()}>Retry</Button>
          </div>
        {/if}
        {#if fieldError}<div
            role="alert"
            data-testid="field-error"
            class="mt-4 rounded border border-red-600 bg-red-600/10 p-3">
            {fieldError}
          </div>{/if}
      </div>

      <footer class="flex shrink-0 justify-end gap-3 border-t border-[var(--pd-content-table-border,#e4e4e4)] p-4">
        <Button type="secondary" onclick={close}>Cancel</Button>
        <button
          type="submit"
          class="rounded-[6px] border border-[var(--pd-button-primary-border,transparent)] bg-[var(--pd-button-primary-bg,#8e51ff)] px-4 py-2 font-semibold text-[var(--pd-button-primary-text,#ffffff)] shadow-[0px_1px_4px_0px_var(--pd-shadow-color,rgba(0,0,0,0.14))] hover:bg-[var(--pd-button-primary-hover-bg,#9f78ff)] disabled:opacity-50"
          disabled={pending || capabilityLoading || !available('packages')}
          aria-busy={pending}>{pending ? 'Installing…' : 'Install'}</button>
      </footer>
    </form>
  </div>
</div>
