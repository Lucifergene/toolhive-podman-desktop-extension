import type { ContainerView, ToolHiveApi, ToolHiveRedesignApi } from '/@shared/src/toolhive-api';
import {
  CONTRACTS,
  ToolHiveApiError,
  ToolHiveRegistryError,
  type BulkStartResult,
  type CreateStatus,
  type CreateWorkloadRequest,
  type EditStatus,
  type LogsPayload,
  type RegistryAuthStatus,
  type RegistryErrorCode,
  type RegistryGroup,
  type RegistryServer,
  type ServerInfo,
  type UpdateRegistryAuthConfig,
  type UpdateWorkloadRequest,
  type VolumePathSelectionResult,
  type Workload,
  type WorkloadConfig,
} from '/@shared/src/types';
import {
  LIVE_WORKLOAD_CONFIGS,
  MOCKUP_WORKLOAD_CONFIGS,
  LIVE_WORKLOAD_EXPORTS,
  MOCK_GROUPS,
  MOCK_LOGS,
  MOCK_PROXY_LOGS,
  MOCK_REGISTRY_AUTH_STATUS,
  MOCK_REGISTRY_SERVERS,
  MOCK_SECRET_KEYS,
  MOCK_SERVER_INFO,
  MOCKUP_REMOTE_UPSTREAM_URLS,
  mockWorkloads,
  type MockDataset,
} from './fixtures';

/**
 * Fixture-backed mock implementation of the full ToolHive API surface
 * (`ToolHiveRedesignApi`, i.e. every existing `ToolHiveApi` method plus the S1 additions),
 * so frontend stories can run the whole UI without a ToolHive backend.
 *
 * ## Selecting the mock
 *
 * - `selectToolHiveClient(toolhiveClient)` returns the mock when mock mode is requested,
 *   otherwise the real RPC client — wire it wherever the real client is consumed.
 * - Mock mode is requested by the URL query parameter `?mockApi=1` (also bare `?mockApi` or
 *   `?mockApi=true`) or `localStorage.setItem('toolhive.mockApi', '1')`.
 *
 * ## Scriptable behaviors (pass a `MockScenario` to `createMockToolHiveClient`)
 *
 * - `dataset`: which workload fixtures to serve — 'mockup' (default; the locked mockup's
 *   12 lifecycle/attention examples) or 'live' (the payload spike's 9 captured workloads).
 * - `transitionDelayMs`: how long a `starting`/`stopping` state stays visible before it
 *   completes (default 300ms; pass 0 in tests). Operations are kick-off + poll, exactly like
 *   the real backend: `startWorkload` resolves immediately while the status flips.
 * - `startFailures`: per-name errors that make start/restart (and the corresponding
 *   `bulkStartWorkloads` items) fail — script bulk-start partial outcomes by mixing failing
 *   names with unknown names (404 per item).
 * - `createOutcome`: what `createWorkload` does — 'succeed' (default), 'fail' (the create
 *   entry turns failed and surfaces via `getServerInfo().creates`), or 'stay-pending'.
 * - `editOutcome`: what `updateWorkload` does — 'succeed' (default), 'fail' (the edit entry
 *   turns failed and surfaces via `getServerInfo().edits`), or 'stay-pending'. Mirrors the
 *   real backend's H1-A kick-off: the workload keeps its current status until the edit is
 *   accepted, then swaps to `starting` → `running`.
 * - `registryAuth` / `registryError`: the registry auth state to start from, and an optional
 *   structured error code that makes `listRegistry`/`searchRegistry` reject with
 *   `ToolHiveRegistryError` (503, or 502 for registry_legacy_format).
 * - `volumeSelectionOutcome` / `volumeSelectionPath`: what the native path picker does. *
 * Rejections use the shared typed error classes (`ToolHiveApiError`, `ToolHiveRegistryError`),
 * i.e. the hydrated shapes the real client produces after crossing the RPC boundary.
 */

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Deterministic `created_at` for workloads the mock creates/recreates (local-offset RFC 3339, like thv). */
const MOCK_NOW = '2026-12-27T23:45:00.000000+05:30';

const DEFAULT_VOLUME_SELECTION_PATH = '/Users/demo/mcp-data';

/**
 * The mock's DEFAULT start failures (VP-B / visual-pass-1 MCP Servers #4): the locked
 * mockup's illustrative bulk-start selection — atlassian + playwright — reports one
 * accepted and one failed ("Start request failed; server remains Unhealthy."), which
 * is why atlassian stays Unhealthy in the mockup's state. Script an explicit
 * `startFailures` in a scenario to replace this entirely ({} for a clean slate).
 */
const DEFAULT_START_FAILURES: NonNullable<MockScenario['startFailures']> = {
  atlassian: { status: 400, message: 'Start request failed; server remains Unhealthy.' },
};

export interface MockScenario {
  /** Workload dataset to serve. @default 'mockup' */
  dataset?: MockDataset;
  /** How long a status transition stays visible before completing (ms). @default 300 */
  transitionDelayMs?: number;
  /** Per-name start/restart failures; also compose the bulkStartWorkloads per-item outcomes.
   * @default the mockup's illustrative failure (atlassian) — pass an explicit value, {} for none. */
  startFailures?: Record<string, { status?: number; message: string }>;
  /** What createWorkload does. @default 'succeed' */
  createOutcome?: 'succeed' | 'fail' | 'stay-pending';
  /** What updateWorkload does. @default 'succeed' */
  editOutcome?: 'succeed' | 'fail' | 'stay-pending';
  /** Initial registry auth + source envelope. @default the live-probed default registry (no auth) */
  registryAuth?: RegistryAuthStatus;
  /** When set, listRegistry/searchRegistry/refreshRegistry reject with this structured registry error. */
  registryError?: RegistryErrorCode;
  /** beginVolumePathSelection outcome. @default 'selected' */
  volumeSelectionOutcome?: 'selected' | 'cancelled' | 'pending';
  /** Path a successful volume selection returns. @default '/Users/demo/mcp-data' */
  volumeSelectionPath?: string;
  /** Pre-loaded create entries surfaced via getServerInfo().creates. */
  creates?: CreateStatus[];
  /** Pre-loaded edit entries surfaced via getServerInfo().edits. */
  edits?: EditStatus[];
}

type VolumePickerOperation = { state: 'pending' } | { state: 'selected'; path: string } | { state: 'cancelled' };

interface MockState {
  workloads: Workload[];
  configs: Record<string, WorkloadConfig>;
  groups: RegistryGroup[];
  registryAuth: RegistryAuthStatus;
  /** Secret KEY names only — the mock never stores or surfaces values (the standing invariant). */
  secretKeys: string[];
  creates: Map<string, CreateStatus>;
  edits: Map<string, EditStatus>;
  volumeSelections: Map<string, VolumePickerOperation>;
  portSequence: number;
  operationSequence: number;
}

export function createMockToolHiveClient(scenario: MockScenario = {}): ToolHiveRedesignApi {
  const dataset: MockDataset = scenario.dataset ?? 'mockup';
  const delayMs = scenario.transitionDelayMs ?? 300;
  const createOutcome = scenario.createOutcome ?? 'succeed';
  const editOutcome = scenario.editOutcome ?? 'succeed';
  const volumeOutcome = scenario.volumeSelectionOutcome ?? 'selected';
  const startFailures = scenario.startFailures ?? DEFAULT_START_FAILURES;

  const state: MockState = {
    workloads: clone(mockWorkloads(dataset)),
    configs: dataset === 'live' ? clone(LIVE_WORKLOAD_CONFIGS) : {},
    groups: clone(MOCK_GROUPS),
    registryAuth: clone(scenario.registryAuth ?? MOCK_REGISTRY_AUTH_STATUS),
    secretKeys: clone(MOCK_SECRET_KEYS),
    creates: new Map((scenario.creates ?? []).map(create => [create.name, clone(create)])),
    edits: new Map((scenario.edits ?? []).map(edit => [edit.name, clone(edit)])),
    volumeSelections: new Map(),
    portSequence: 21000,
    operationSequence: 0,
  };

  const find = (name: string): Workload | undefined => state.workloads.find(w => w.name === name);

  const notFound = (name: string): ToolHiveApiError =>
    new ToolHiveApiError(404, `workload ${name} not found`, 'GET', `/api/v1beta/workloads/${name}`);

  /** Kick-off style transition, mirroring the backend: flip synchronously, complete after the delay. */
  const completeAfterDelay = (name: string, ...steps: Array<(w: Workload) => void>): void => {
    setTimeout(() => {
      const workload = find(name);
      if (!workload) return;
      for (const step of steps) step(workload);
    }, delayMs);
  };

  const kickOffStart = (name: string): void => {
    const workload = find(name);
    if (!workload) return;
    workload.status = 'starting';
    completeAfterDelay(name, w => {
      w.status = 'running';
      delete w.status_context;
    });
  };

  const failStart = (name: string): { status?: number; message: string } | undefined => startFailures[name];

  const upstreamUrlFor = (name: string): string =>
    MOCKUP_REMOTE_UPSTREAM_URLS[name] ?? `https://mcp.example.test/${name}`;

  /** Synthesize a run-config echo for workloads without a captured fixture. */
  const synthesizeConfig = (name: string, workload: Workload): WorkloadConfig => {
    const isRemote = workload.remote === true || workload.package === 'remote';
    const upstream = isRemote ? upstreamUrlFor(name) : undefined;
    const transport: WorkloadConfig['transport'] =
      workload.transport_type === 'sse' || workload.transport_type === 'streamable-http'
        ? workload.transport_type
        : 'stdio';
    return {
      name,
      image: isRemote ? upstream : workload.package,
      url: upstream,
      host: '127.0.0.1',
      cmd_arguments: [],
      target_port: workload.port,
      proxy_port: workload.port,
      env_vars: {},
      secrets: [],
      volumes: [],
      transport,
      authz_config: '',
      oidc: { issuer: '', audience: '', jwks_url: '', introspection_url: '', client_id: '', client_secret: '' },
      permission_profile: {
        name: 'image',
        network: { outbound: { insecure_allow_all: true }, inbound: {} },
      },
      proxy_mode: workload.proxy_mode ?? 'streamable-http',
      network_isolation: true,
      trust_proxy_headers: false,
      group: workload.group ?? 'default',
      ...(isRemote ? { oauth_config: { callback_port: 8666 } } : {}),
    };
  };

  const getConfig = (name: string): WorkloadConfig => {
    const existing = state.configs[name];
    if (existing) return existing;
    const workload = find(name);
    if (!workload) throw notFound(name);
    // VP-A wiring: the mockup fixture echoes are authoritative for the
    // mockup-dataset workloads (edit round-trips, Configuration tab); anything
    // else (creates, live-dataset names) falls back to synthesis.
    const fixtureEcho = MOCKUP_WORKLOAD_CONFIGS[name];
    const resolved = fixtureEcho ?? synthesizeConfig(name, workload);
    state.configs[name] = resolved;
    return resolved;
  };

  const throwIfRegistryError = (): void => {
    if (scenario.registryError) {
      throw new ToolHiveRegistryError(
        scenario.registryError,
        scenario.registryError === 'registry_legacy_format' ? 502 : 503,
        `registry unavailable: ${scenario.registryError}`,
      );
    }
  };

  const volumeSelectionPath = (): string => scenario.volumeSelectionPath ?? DEFAULT_VOLUME_SELECTION_PATH;

  const restartWith = (name: string): Promise<void> => {
    const failure = failStart(name);
    if (failure) {
      return Promise.reject(
        new ToolHiveApiError(failure.status ?? 400, failure.message, 'POST', `/api/v1beta/workloads/${name}/restart`),
      );
    }
    const workload = find(name);
    if (!workload) return Promise.reject(notFound(name));
    kickOffStart(name);
    return Promise.resolve();
  };

  const client: ToolHiveRedesignApi = {
    async getWorkloads(): Promise<Workload[]> {
      return clone(state.workloads);
    },

    async getWorkloadStatus(name: string): Promise<{ status: string }> {
      const workload = find(name);
      if (!workload) throw notFound(name);
      return { status: workload.status };
    },

    stopWorkload(name: string): Promise<void> {
      const workload = find(name);
      if (!workload) return Promise.reject(notFound(name));
      workload.status = 'stopping';
      completeAfterDelay(name, w => {
        w.status = 'stopped';
        delete w.status_context;
      });
      return Promise.resolve();
    },

    startWorkload(name: string): Promise<void> {
      return restartWith(name);
    },

    restartWorkload(name: string): Promise<void> {
      return restartWith(name);
    },

    async bulkStartWorkloads(names: string[]): Promise<BulkStartResult[]> {
      return names.map((name): BulkStartResult => {
        const failure = failStart(name);
        if (failure) return { name, accepted: false, error: failure };
        if (!find(name)) {
          return { name, accepted: false, error: { status: 404, message: `workload ${name} not found` } };
        }
        kickOffStart(name);
        return { name, accepted: true };
      });
    },

    async deleteWorkload(name: string): Promise<{ stopIssued: boolean }> {
      const workload = find(name);
      if (!workload) throw notFound(name);
      if (workload.status === 'stopped') {
        state.workloads = state.workloads.filter(w => w.name !== name);
        delete state.configs[name];
        return { stopIssued: false };
      }
      workload.status = 'stopping';
      completeAfterDelay(name, w => {
        w.status = 'stopped';
        delete w.status_context;
      });
      return { stopIssued: true };
    },

    finalizeDelete(name: string): Promise<void> {
      if (!find(name)) return Promise.reject(notFound(name));
      state.workloads = state.workloads.filter(w => w.name !== name);
      delete state.configs[name];
      return Promise.resolve();
    },

    async getLogs(name: string): Promise<LogsPayload> {
      const workload = find(name);
      if (!workload) throw notFound(name);
      return clone(MOCK_LOGS[name] ?? { name, logs: `${name}: no captured log lines\n` });
    },

    async getProxyLogs(name: string): Promise<LogsPayload> {
      const workload = find(name);
      if (!workload) throw notFound(name);
      return clone(MOCK_PROXY_LOGS[name] ?? { name, logs: `${name}: no captured proxy log lines\n` });
    },

    async listRegistry(): Promise<RegistryServer[]> {
      throwIfRegistryError();
      return clone(MOCK_REGISTRY_SERVERS);
    },

    async searchRegistry(query: string): Promise<RegistryServer[]> {
      throwIfRegistryError();
      const q = query.toLowerCase();
      return clone(
        MOCK_REGISTRY_SERVERS.filter(s => [s.name, s.title, s.description].some(f => f?.toLowerCase().includes(q))),
      );
    },

    refreshRegistry(): Promise<void> {
      throwIfRegistryError();
      return Promise.resolve();
    },

    async listSecretKeys(): Promise<string[]> {
      return clone(state.secretKeys);
    },

    /**
     * Upsert, mirroring api-impl.createOrUpdateSecret's contract: the key appears in
     * the list once created, an existing key is replaced in place. The VALUE is
     * deliberately dropped — the mock stores key names only, so values never surface
     * on any read path (the standing invariant).
     */
    async createOrUpdateSecret(key: string, _value: string): Promise<void> {
      if (!state.secretKeys.includes(key)) state.secretKeys.push(key);
    },

    /** Deletes a key; 404 typed when it is already gone (mirrors the upstream DELETE). */
    async deleteSecret(key: string): Promise<void> {
      if (!state.secretKeys.includes(key)) {
        throw new ToolHiveApiError(404, `secret ${key} not found`, 'DELETE', `/api/v1beta/secrets/default/keys/${key}`);
      }
      state.secretKeys = state.secretKeys.filter(k => k !== key);
    },

    createWorkload(request: CreateWorkloadRequest): Promise<{ name: string }> {
      const { name } = request;
      if (state.creates.get(name)?.state === 'creating') {
        return Promise.reject(new Error(`workload ${name} is already being created`));
      }
      // Mirrors the backend create rule (create-workload.ts assertCreateReference): image creates
      // a container/package workload, url a remote one — exactly one of the two, never a fallback.
      const hasImage = !!request.image;
      const hasUrl = !!request.url;
      if (hasImage && hasUrl) {
        return Promise.reject(
          new Error('Workload create needs exactly one reference: send either image or url, not both.'),
        );
      }
      if (!hasImage && !hasUrl) {
        return Promise.reject(
          new Error(
            'Workload create needs exactly one reference: an image (container/package) or a url (remote server).',
          ),
        );
      }
      const entry: CreateStatus = { name, state: 'creating' };
      state.creates.set(name, entry);

      const port = request.proxy_port && request.proxy_port > 0 ? request.proxy_port : ++state.portSequence;
      // Remote creates have no image pull: the workload lists immediately as `starting` and
      // completes per the transitionDelayMs knob, mirroring upstream's fast remote start.
      let createdRemote: Workload | undefined;
      if (hasUrl) {
        createdRemote = {
          name,
          package: 'remote',
          remote: true,
          url: `http://127.0.0.1:${port}/mcp`,
          port,
          transport_type: request.transport ?? 'stdio',
          proxy_mode: request.proxy_mode ?? 'streamable-http',
          status: 'starting',
          created_at: MOCK_NOW,
          group: request.group ?? 'default',
          started_at: CONTRACTS.zeroTimestampSentinel,
        };
        state.workloads.push(createdRemote);
      }

      setTimeout(() => {
        if (state.creates.get(name) !== entry) return;
        if (createOutcome === 'fail') {
          state.creates.set(name, {
            name,
            state: 'failed',
            error: hasUrl ? 'remote create failed: simulated failure' : 'image pull failed: simulated failure',
          });
          if (createdRemote) state.workloads = state.workloads.filter(w => w !== createdRemote);
          return;
        }
        if (createOutcome === 'stay-pending') return;
        state.creates.delete(name);
        if (createdRemote) {
          createdRemote.status = 'running';
          return;
        }
        state.workloads.push({
          name,
          package: request.image ?? '',
          url: `http://127.0.0.1:${port}/mcp`,
          port,
          transport_type: request.transport ?? 'stdio',
          proxy_mode: request.proxy_mode ?? 'streamable-http',
          status: 'running',
          created_at: MOCK_NOW,
          group: request.group ?? 'default',
          started_at: CONTRACTS.zeroTimestampSentinel,
        });
      }, delayMs);

      return Promise.resolve({ name });
    },

    dismissCreate(name: string): Promise<void> {
      if (state.creates.get(name)?.state === 'failed') state.creates.delete(name);
      return Promise.resolve();
    },

    beginVolumePathSelection(): Promise<{ operationId: string }> {
      const operationId = `volume-path-${++state.operationSequence}`;
      state.volumeSelections.set(operationId, { state: 'pending' });
      setTimeout(() => {
        const operation = state.volumeSelections.get(operationId);
        if (operation?.state !== 'pending') return;
        if (volumeOutcome === 'selected') {
          state.volumeSelections.set(operationId, { state: 'selected', path: volumeSelectionPath() });
        } else if (volumeOutcome === 'cancelled') {
          state.volumeSelections.set(operationId, { state: 'cancelled' });
        }
      }, delayMs);
      return Promise.resolve({ operationId });
    },

    async getVolumePathSelection(operationId: string): Promise<VolumePathSelectionResult> {
      const operation = state.volumeSelections.get(operationId);
      if (!operation) return { state: 'expired' };
      if (operation.state === 'pending') return { state: 'pending' };
      if (operation.state === 'cancelled') return { state: 'cancelled' };
      state.volumeSelections.delete(operationId);
      return { state: 'selected', path: operation.path };
    },

    abandonVolumePathSelection(operationId: string): Promise<void> {
      const operation = state.volumeSelections.get(operationId);
      if (operation?.state === 'pending') state.volumeSelections.set(operationId, { state: 'cancelled' });
      return Promise.resolve();
    },

    /**
     * H1-A kick-off, mirroring the real backend: the edit entry appears in getServerInfo().edits
     * immediately, the workload KEEPS its current status until the edit is accepted (upstream
     * validates + pulls the image first), then the swap applies (starting → running per
     * transitionDelayMs). REST-shaped failures (404 ghost, 400 unknown group) and the scripted
     * editOutcome land in the entry's error — never in the kick-off promise, which rejects only
     * when an edit is already in flight for that name (the backend's synchronous guard).
     */
    updateWorkload(name: string, request: UpdateWorkloadRequest): Promise<{ name: string }> {
      if (state.edits.get(name)?.state === 'editing') {
        return Promise.reject(new Error(`workload ${name} is already being edited`));
      }
      const entry: EditStatus = { name, state: 'editing' };
      state.edits.set(name, entry);

      setTimeout(() => {
        if (state.edits.get(name) !== entry) return;
        const workload = find(name);
        if (!workload) {
          state.edits.set(name, {
            name,
            state: 'failed',
            error: new ToolHiveApiError(404, 'workload not found', 'POST', `/api/v1beta/workloads/${name}/edit`)
              .message,
          });
          return;
        }
        if (request.group !== undefined && !state.groups.some(g => g.name === request.group)) {
          state.edits.set(name, {
            name,
            state: 'failed',
            error: new ToolHiveApiError(
              400,
              `group '${request.group}' does not exist`,
              'POST',
              `/api/v1beta/workloads/${name}/edit`,
            ).message,
          });
          return;
        }
        if (editOutcome === 'fail') {
          state.edits.set(name, { name, state: 'failed', error: 'edit failed: simulated failure' });
          return; // the edit never applied: the workload is untouched
        }
        if (editOutcome === 'stay-pending') return;
        // ACCEPTED: drop the entry and apply the swap — from here the workload list is the
        // source of truth (full-replace recreate: stop → delete → recreate → start; port 0/
        // omitted preserves the port; network_isolation omitted means ON).
        state.edits.delete(name);
        const port =
          request.proxy_port && request.proxy_port > 0 ? request.proxy_port : (workload.port ?? ++state.portSequence);
        const becomesRemote = request.url !== undefined;
        const recreated: Workload = {
          name,
          package: becomesRemote ? 'remote' : (request.image ?? workload.package),
          url: `http://127.0.0.1:${port}/mcp`,
          port,
          transport_type: request.transport ?? workload.transport_type,
          proxy_mode: request.proxy_mode ?? workload.proxy_mode,
          status: 'starting',
          created_at: MOCK_NOW,
          labels: workload.labels,
          group: request.group ?? 'default',
          ...(becomesRemote ? { remote: true as const } : {}),
          started_at: CONTRACTS.zeroTimestampSentinel,
          ...(Array.isArray(request.tools) ? { tools: request.tools } : {}),
        };
        state.workloads = state.workloads.map(w => (w.name === name ? recreated : w));
        state.configs[name] = {
          ...clone(request),
          name,
          proxy_port: port,
          network_isolation: request.network_isolation ?? true,
        };
        completeAfterDelay(name, w => {
          w.status = 'running';
        });
      }, delayMs);

      return Promise.resolve({ name });
    },

    dismissEdit(name: string): Promise<void> {
      if (state.edits.get(name)?.state === 'failed') state.edits.delete(name);
      return Promise.resolve();
    },

    async getWorkloadConfig(name: string): Promise<WorkloadConfig> {
      return clone(getConfig(name));
    },

    async exportWorkload(name: string): Promise<unknown> {
      const workload = find(name);
      if (!workload) throw notFound(name);
      return clone(LIVE_WORKLOAD_EXPORTS[name] ?? getConfig(name));
    },

    async listGroups(): Promise<RegistryGroup[]> {
      return clone(state.groups);
    },

    async createGroup(name: string): Promise<{ name: string }> {
      if (state.groups.some(g => g.name === name)) {
        throw new ToolHiveApiError(409, `group ${name} already exists`, 'POST', '/api/v1beta/groups');
      }
      state.groups.push({ name, registered_clients: [] });
      return { name };
    },

    async deleteGroup(name: string, withWorkloads: boolean): Promise<void> {
      if (name === CONTRACTS.protectedGroupName) {
        throw new ToolHiveApiError(400, `cannot delete group ${name}`, 'DELETE', `/api/v1beta/groups/${name}`);
      }
      if (!state.groups.some(g => g.name === name)) {
        throw new ToolHiveApiError(404, `group ${name} not found`, 'DELETE', `/api/v1beta/groups/${name}`);
      }
      state.groups = state.groups.filter(g => g.name !== name);
      if (withWorkloads) {
        state.workloads = state.workloads.filter(w => w.group !== name);
      } else {
        for (const w of state.workloads) {
          if (w.group === name) w.group = CONTRACTS.protectedGroupName;
        }
      }
    },

    async getRegistryAuthStatus(): Promise<RegistryAuthStatus> {
      return clone(state.registryAuth);
    },

    async registryLogin(): Promise<{ status: 'authenticated' }> {
      // Only the sign-in state flips; the envelope's source fields and auth_config survive
      // (upstream login resolves tokens against the existing configuration).
      state.registryAuth = {
        ...state.registryAuth,
        auth_status: 'authenticated',
        auth_type: state.registryAuth.auth_type || 'oauth',
      };
      return { status: 'authenticated' };
    },

    async registryLogout(): Promise<{ status: 'logged_out' }> {
      // Upstream logout clears cached TOKENS, not the configuration: a configured registry
      // reads 'configured' after logout; one that was never configured stays 'none'.
      const configured = !!state.registryAuth.auth_config;
      state.registryAuth = {
        ...state.registryAuth,
        auth_status: configured ? 'configured' : 'none',
        auth_type: configured ? state.registryAuth.auth_type || 'oauth' : '',
      };
      return { status: 'logged_out' };
    },

    /**
     * Applies PUT /registry/default, mirroring the upstream handler (registry.go v0.80.0):
     * source first, then auth — an auth rejection leaves the source applied but the auth
     * state untouched (the mock throws before writing auth). Absence carries meaning: no
     * source field resets to the built-in default; no `auth` CLEARS the OAuth configuration.
     * DetectRegistryType is mirrored: .json-suffixed URLs are 'url', other URLs 'api'
     * (upstream probes), local paths 'file'. Resolves immediately with the new type —
     * the real backend only falls back to kick-off when the server-side fetch is slow.
     */
    async updateRegistryConfig(request: UpdateRegistryAuthConfig): Promise<{ type: string }> {
      if (request.url === undefined && request.api_url === undefined && request.local_path === undefined) {
        state.registryAuth = { ...state.registryAuth, registry_type: 'default', registry_source: '' };
      } else if (request.local_path !== undefined) {
        state.registryAuth = { ...state.registryAuth, registry_type: 'file', registry_source: request.local_path };
      } else {
        const input = request.url ?? request.api_url ?? '';
        state.registryAuth = {
          ...state.registryAuth,
          registry_type: input.endsWith('.json') ? 'url' : 'api',
          registry_source: input,
        };
      }
      if (request.auth !== undefined) {
        if (!request.auth.issuer || !request.auth.client_id) {
          throw new ToolHiveApiError(
            400,
            'auth.issuer and auth.client_id are required',
            'PUT',
            '/api/v1beta/registry/default',
          );
        }
        state.registryAuth = {
          ...state.registryAuth,
          auth_status: 'configured',
          auth_type: 'oauth',
          auth_config: { ...request.auth },
        };
      } else {
        state.registryAuth = {
          ...state.registryAuth,
          auth_status: 'none',
          auth_type: '',
          auth_config: undefined,
        };
      }
      return { type: state.registryAuth.registry_type ?? 'default' };
    },

    /**
     * CL mock-mode gap: the fixture mock runs in a plain browser with no Podman Desktop host,
     * so native container navigation cannot work — reject honestly instead of pretending to
     * navigate. (Added by the CL worker to keep the typed client surface complete; flagged to
     * the coordinator as the one mock-client touch this story required.)
     */
    openContainerView(name: string, _view: ContainerView): Promise<void> {
      return Promise.reject(
        new Error(`opening the container view for ${name} is not available in mock mode (no Podman Desktop host)`),
      );
    },

    async getServerInfo(): Promise<ServerInfo> {
      const info: ServerInfo = clone(MOCK_SERVER_INFO);
      if (state.creates.size) info.creates = [...state.creates.values()].map(c => clone(c));
      if (state.edits.size) info.edits = [...state.edits.values()].map(e => clone(e));
      return info;
    },

    startServer(): Promise<{ starting: true }> {
      return Promise.resolve({ starting: true });
    },

    installThv(): Promise<{ started: true }> {
      return Promise.resolve({ started: true });
    },

    async getConfiguration(): Promise<Record<string, unknown>> {
      return {};
    },

    async updateConfiguration(): Promise<void> {},
  };

  return client;
}

const MOCK_STORAGE_KEY = 'toolhive.mockApi';
const MOCK_QUERY_PARAM = 'mockApi';

/** Whether mock mode was requested for this webview (query param ?mockApi=1 or localStorage flag). */
export function isMockClientRequested(): boolean {
  if (typeof window === 'undefined') return false;
  const param = new URLSearchParams(window.location.search).get(MOCK_QUERY_PARAM);
  if (typeof param === 'string') return param === '' || param === '1' || param.toLowerCase() === 'true';
  try {
    return window.localStorage.getItem(MOCK_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Client factory for development: returns the fixture-backed mock when mock mode is requested,
 * otherwise the real RPC client. The cast is sound in the transitional state: the real client is
 * a MessageProxy proxy that forwards ANY method name as an RPC channel, so it already speaks the
 * new methods at runtime once the backend implements them — only the static type lags behind.
 */
export function selectToolHiveClient(realClient: ToolHiveApi): ToolHiveRedesignApi {
  return isMockClientRequested() ? createMockToolHiveClient() : (realClient as ToolHiveRedesignApi);
}
