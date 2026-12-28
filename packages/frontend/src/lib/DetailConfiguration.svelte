<style>
.detail-configuration {
  max-width: 850px;
}

.meta {
  display: grid;
  grid-template-columns: 160px minmax(0, 1fr);
  gap: 12px;
  margin: 0;
}

.meta dt {
  color: var(--thv-muted);
}

.meta dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.entry-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.muted {
  color: var(--thv-muted);
}

.edit-row {
  margin-top: 18px;
}

.callout {
  margin-top: 18px;
  padding: 12px 15px;
  border-left: 2px solid var(--thv-accent);
  background: color-mix(in srgb, var(--pd-default-text, #777) 5%, var(--pd-content-bg, transparent));
  color: var(--thv-muted);
  font-size: 11px;
}

@media (max-width: 600px) {
  .meta {
    grid-template-columns: 1fr;
    gap: 4px;
  }

  .meta dd {
    margin-bottom: 10px;
  }
}
</style>

<script lang="ts">
import type { WorkloadConfig, WorkloadSecretReference } from '/@shared/src/types';

/**
 * The Configuration section of the server detail page (VP-A): a READ-ONLY rendering of the
 * run-config echo (`getWorkloadConfig(name)` — the same payload the edit dialog round-trips),
 * as a definition list of the meaningful fields.
 *
 * Display policy is deliberately reference-shaped: environment variables render as KEYS
 * ONLY and secrets as store REFERENCES ONLY ({name, target}). The echo itself carries no
 * raw secret values (they never cross the RPC contract), and this view adds the same
 * policy for env values so nothing sensitive is ever displayed.
 *
 * The "Edit configuration" action is the page's capability-gated `editAction` (B3:
 * `workloadEdit`); without it the button is absent, never dead.
 */
let {
  config,
  onEdit = undefined,
}: {
  config: WorkloadConfig;
  /** Opens the edit dialog; rendered only when the server advertises the workloadEdit capability. */
  onEdit?: () => void;
} = $props();

/** Remote echoes carry the upstream `url`; container echoes the `image` (exactly-one-of upstream). */
const url = $derived(config.url?.trim() ?? '');
const image = $derived(config.image?.trim() ?? '');
const source = $derived(url !== '' ? url : image);
/** Omitted network_isolation means ON upstream — never render a false "Off" for absent data. */
const isolationOn = $derived(config.network_isolation ?? true);
const envKeys = $derived(Object.keys(config.env_vars ?? {}));
const secretRefs = $derived(config.secrets ?? []);
const volumes = $derived(config.volumes ?? []);
const profileName = $derived(config.permission_profile?.name?.trim() ?? '');

function secretRefText(ref: WorkloadSecretReference): string {
  return `${ref.name} → ${ref.target}`;
}
</script>

<section class="detail-configuration" data-testid="detail-configuration">
  <h2 class="thv-details-heading text-lg font-semibold">Configuration</h2>
  <dl class="meta">
    <dt>Source</dt>
    <dd class={source ? 'mono' : 'mono muted'} data-testid="config-source">{source || '—'}</dd>
    <dt>Transport</dt>
    <dd class={config.transport ? '' : 'muted'} data-testid="config-transport">{config.transport ?? '—'}</dd>
    <dt>Proxy mode</dt>
    <dd class={config.proxy_mode ? '' : 'muted'} data-testid="config-proxy-mode">{config.proxy_mode ?? '—'}</dd>
    <dt>Ports</dt>
    <dd class="mono" data-testid="config-ports">
      <span class={config.proxy_port === undefined ? 'muted' : ''}>Proxy {config.proxy_port ?? '—'}</span>
      <span aria-hidden="true"> · </span>
      <span class={config.target_port === undefined ? 'muted' : ''}>Target {config.target_port ?? '—'}</span>
    </dd>
    <dt>Group</dt>
    <dd class={config.group ? '' : 'muted'} data-testid="config-group">{config.group ?? '—'}</dd>
    <dt>Environment variables</dt>
    <dd data-testid="config-env-keys">
      {#if envKeys.length > 0}
        <ul class="entry-list">
          {#each envKeys as key (key)}
            <li class="mono">{key}</li>
          {/each}
        </ul>
      {:else}
        <span class="muted">None</span>
      {/if}
    </dd>
    <dt>Secret references</dt>
    <dd data-testid="config-secret-refs">
      {#if secretRefs.length > 0}
        <ul class="entry-list">
          {#each secretRefs as ref, index (index)}
            <li class="mono">{secretRefText(ref)}</li>
          {/each}
        </ul>
      {:else}
        <span class="muted">None</span>
      {/if}
    </dd>
    <dt>Volumes</dt>
    <dd data-testid="config-volumes">
      {#if volumes.length > 0}
        <ul class="entry-list">
          {#each volumes as volume, index (index)}
            <li class="mono">{volume}</li>
          {/each}
        </ul>
      {:else}
        <span class="muted">None</span>
      {/if}
    </dd>
    <dt>Network isolation</dt>
    <dd data-testid="config-network">{isolationOn ? 'On' : 'Off'}</dd>
    <dt>Network profile</dt>
    <dd class={profileName ? 'mono' : 'mono muted'} data-testid="config-network-profile">{profileName || '—'}</dd>
  </dl>
  {#if onEdit}
    <div class="edit-row">
      <button type="button" class="thv-button" data-testid="configuration-edit" onclick={onEdit}
        >Edit configuration</button>
    </div>
  {/if}
  <div class="callout" data-testid="configuration-honesty-note">
    This is the effective run configuration echoed by ToolHive. Environment variables are shown as keys only and secrets
    as store references — stored values are never displayed. Editing replaces the full run configuration; the workload
    restarts with the new settings.
  </div>
</section>
