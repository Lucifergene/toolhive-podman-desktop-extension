import type { ToolHiveRedesignApi } from '/@shared/src/toolhive-api';
import {
  ToolHiveApiError,
  ToolHiveNoServerError,
  type BulkStartResult,
  type CreateStatus,
  type CreateWorkloadRequest,
  type LogsPayload,
  type RegistryAuthStatus,
  type RegistryGroup,
  type RegistryServer,
  type ServerInfo,
  type UpdateWorkloadRequest,
  type VolumePathSelectionResult,
  type Workload,
  type WorkloadConfig,
} from '/@shared/src/types';
import type { ServerManager } from './server-manager';
import type { InstallPhase } from './thv-installer';
import { getToolHiveCapabilities, assertCreateReference, prepareNewSecrets, safeCreateError } from './create-workload';
import { REQUEST_TIMEOUT_MS, toToolHiveCreateWorkloadRequest, type ToolHiveRestClient } from './toolhive-rest-client';

export interface ToolHiveApiImplOptions {
  manager: ServerManager;
  /** Wired to extensionApi.configuration in extension.ts; absent => empty section / no-op update. */
  configProvider?: {
    get(section: string): Promise<Record<string, unknown>>;
    update(section: string, values: Record<string, unknown>): Promise<void>;
  };
  /** Background installer for the thv binary (a ThvInstaller in production). */
  installer?: { install(onPhase?: (phase: InstallPhase) => void): Promise<string> };
  /** Opens the host's native path picker; absent in tests/headless contexts, where selection cancels. */
  pickHostPath?: () => Promise<string | undefined>;
}

/** MessageProxy flattens Error instances to strings, so reject with the plain serializable envelope. */
function toEnvelope(err: unknown): unknown {
  if (err && typeof (err as { toJSON?: unknown }).toJSON === 'function') {
    return (err as { toJSON(): unknown }).toJSON();
  }
  if (err instanceof Error) return { name: err.name, message: err.message };
  return err;
}

const errMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/**
 * Per-item bulk-start failure: keeps the REST status when ToolHive answered the per-name call
 * (ToolHiveApiError — 404 not found, 400 invalid name, any other HTTP status); transport failures
 * (ToolHiveConnectionError and everything else) carry the message only.
 */
function toBulkStartError(err: unknown): NonNullable<BulkStartResult['error']> {
  if (err instanceof ToolHiveApiError) return { status: err.status, message: err.message };
  return { message: errMessage(err) };
}

const VOLUME_PICKER_OPERATION_TTL_MS = 10 * 60 * 1000;
const MAX_VOLUME_PICKER_OPERATIONS = 100;
/**
 * How long registryLogin waits for a fast upstream answer (400 "OAuth not configured" arrives
 * immediately, as does a 200 when a valid token is already cached) before falling back to kick-off
 * semantics: the interactive browser dance can run for minutes, far past the 10s RPC window, so the
 * RPC resolves promptly and the frontend polls getRegistryAuthStatus for the real outcome.
 * Exported for the spec (module-level, so RpcExtension does not publish it as an RPC channel).
 */
export const REGISTRY_LOGIN_FAST_WINDOW_MS = 5_000;

type VolumePickerOperation =
  | { state: 'pending'; expiresAt: number }
  | { state: 'selected'; path: string; expiresAt: number }
  | { state: 'cancelled'; expiresAt: number };

/**
 * Module-level (not a class method) so RpcExtension.registerInstance, which exposes every prototype
 * method as an RPC channel, does not publish it.
 */
async function withClient<T>(manager: ServerManager, fn: (client: ToolHiveRestClient) => Promise<T>): Promise<T> {
  try {
    const client = manager.getClient();
    if (!client) throw new ToolHiveNoServerError();
    return await fn(client);
  } catch (err) {
    throw toEnvelope(err);
  }
}

function finishVolumePathSelection(
  operations: Map<string, VolumePickerOperation>,
  operationId: string,
  path: string | undefined,
): void {
  const operation = operations.get(operationId);
  if (!operation) return;
  if (operation.expiresAt <= Date.now()) {
    operations.delete(operationId);
    return;
  }
  if (operation.state !== 'pending') return;

  if (path) {
    operations.set(operationId, {
      state: 'selected',
      path,
      expiresAt: Date.now() + VOLUME_PICKER_OPERATION_TTL_MS,
    });
  } else {
    operations.set(operationId, {
      state: 'cancelled',
      expiresAt: Date.now() + VOLUME_PICKER_OPERATION_TTL_MS,
    });
  }
}

function removeExpiredVolumePickerOperations(operations: Map<string, VolumePickerOperation>): void {
  const now = Date.now();
  for (const [operationId, operation] of operations) {
    if (operation.expiresAt <= now) operations.delete(operationId);
  }
}

export class ToolHiveApiImpl implements ToolHiveRedesignApi {
  private readonly manager: ServerManager;
  private readonly configProvider: ToolHiveApiImplOptions['configProvider'];

  /**
   * Install state is installer-scoped, not server-scoped, so it lives here (not in ServerManager)
   * and is merged into getServerInfo().
   */
  private installState: ServerInfo['installState'];
  private installError: string | undefined;
  private readonly installer: ToolHiveApiImplOptions['installer'];
  /** Background creates keyed by workload name (pending + failed); merged into getServerInfo(). */
  private readonly creates = new Map<string, CreateStatus>();
  /** Native user-waiting path selection is independent of create progress and never enters ServerInfo. */
  private readonly volumePickerOperations = new Map<string, VolumePickerOperation>();
  private readonly pickHostPath: ToolHiveApiImplOptions['pickHostPath'];
  private volumePickerOperationSequence = 0;

  constructor(options: ToolHiveApiImplOptions) {
    this.installer = options.installer;
    this.manager = options.manager;
    this.configProvider = options.configProvider;
    this.pickHostPath = options.pickHostPath;
  }

  getWorkloads(): Promise<Workload[]> {
    return withClient(this.manager, c => c.listWorkloads());
  }

  getWorkloadStatus(name: string): Promise<{ status: string }> {
    return withClient(this.manager, c => c.getWorkloadStatus(name));
  }

  stopWorkload(name: string): Promise<void> {
    return withClient(this.manager, c => c.stopWorkload(name));
  }

  startWorkload(name: string): Promise<void> {
    return withClient(this.manager, c => c.restartWorkload(name));
  }

  restartWorkload(name: string): Promise<void> {
    return withClient(this.manager, c => c.restartWorkload(name));
  }

  /**
   * Bulk start: fans out ONE per-name restart per entry (start === restart; thv has no separate
   * start endpoint) and composes independent per-item outcomes — NEVER the upstream bulk endpoint
   * `POST /workloads/restart`, which answers one aggregate 202 with an empty body (even for
   * nonexistent names) and so cannot express per-item failures. Kick-off semantics: resolves once
   * every per-name request has been answered (they run concurrently, each under the REST deadline)
   * and never waits for workloads to reach running. `accepted` only means the restart was issued —
   * it does NOT prove the workload is authenticated or healthy; poll getWorkloads/getWorkloadStatus
   * for the real outcome. One failing name never cancels or blocks the others; an empty batch
   * resolves to empty results without contacting the server.
   */
  bulkStartWorkloads(names: string[]): Promise<BulkStartResult[]> {
    if (names.length === 0) return Promise.resolve([]);
    return withClient(this.manager, async client => {
      const settled = await Promise.allSettled(names.map(name => client.restartWorkload(name)));
      return settled.map((outcome, i): BulkStartResult => {
        const name = names[i];
        if (outcome.status === 'fulfilled') return { name, accepted: true };
        return { name, accepted: false, error: toBulkStartError(outcome.reason) };
      });
    });
  }

  /**
   * Full-replace edit (POST /workloads/{name}/edit): the workload is stopped, deleted, recreated and
   * started — editing a running workload is allowed but always causes downtime, and the swap is
   * asynchronous. The promise resolves at the 200 {name, port} ACCEPTANCE and never waits for the
   * workload to reach running (kick-off semantics: poll getWorkloads/getWorkloadStatus for
   * starting→running; this method issues no status calls of its own). The name is immutable and comes
   * from the path argument; `network_isolation` MUST be explicit in the request (omitted ⇒ ON
   * upstream); the group must already exist (400 otherwise); port 0/omitted preserves the port.
   *
   * F5/F6 note: upstream validates + pulls the image synchronously before answering (edit route =
   * long-running class, see EDIT_TIMEOUT_MS). An edit that keeps the existing image answers in well
   * under the RPC window; an edit that switches to an uncached image can outlast it, in which case
   * the webview's await falls through to its timeout — observe the outcome via status polling, never
   * via this promise alone.
   */
  updateWorkload(name: string, request: UpdateWorkloadRequest): Promise<{ name: string; port: number }> {
    return withClient(this.manager, c => c.updateWorkload(name, request));
  }

  /**
   * The GET /workloads/{name} run-config echo: the canonical edit round-trip source
   * (getWorkloadConfig → mutate → updateWorkload). Completely different schema from the list
   * Workload; secrets appear as store references only.
   */
  getWorkloadConfig(name: string): Promise<WorkloadConfig> {
    return withClient(this.manager, c => c.getWorkloadConfig(name));
  }

  /** Redacted full RunConfig (OIDC/auth-middleware secrets stripped upstream) for display only; opaque shape. */
  exportWorkload(name: string): Promise<unknown> {
    return withClient(this.manager, c => c.exportWorkload(name));
  }

  /** Groups never list their workloads: derive membership from each workload's `group` field. */
  listGroups(): Promise<RegistryGroup[]> {
    return withClient(this.manager, c => c.listGroups());
  }

  /** Creates a group; resolves {name} on 201. Conflicts (existing name) reject upstream with 409. */
  createGroup(name: string): Promise<{ name: string }> {
    return withClient(this.manager, c => c.createGroup(name));
  }

  /**
   * withWorkloads=false moves member workloads to the `default` group; true deletes all workloads in
   * the group. Deleting the `default` group is rejected upstream with 400 — surfaced typed so the UI
   * can gate it off (CONTRACTS.protectedGroupName).
   */
  deleteGroup(name: string, withWorkloads: boolean): Promise<void> {
    return withClient(this.manager, c => c.deleteGroup(name, withWorkloads));
  }

  /** Registry auth state of the thv server (browse-private-registry auth; distinct from workload auth). */
  getRegistryAuthStatus(): Promise<RegistryAuthStatus> {
    return withClient(this.manager, c => c.getRegistryAuthStatus());
  }

  /**
   * Interactive registry OAuth login: the flow runs SERVER-side (it opens the browser on the host),
   * so the POST can easily outlast the 10s RPC window. Kick-off + poll convention (like
   * createWorkload): fast upstream answers stay truthful — 400 "OAuth not configured" arrives
   * immediately and rejects this RPC typed, and an already-cached token resolves a truthful 200 — but
   * once REGISTRY_LOGIN_FAST_WINDOW_MS elapses the RPC resolves promptly while the flow continues in
   * the background. From that point a resolved {status:'authenticated'} only means "login kicked
   * off", never proof of authentication: the frontend MUST poll getRegistryAuthStatus for the flip to
   * authenticated (a late failure is deliberately swallowed here).
   */
  registryLogin(): Promise<{ status: 'authenticated' }> {
    return withClient(this.manager, async c => {
      const login = c.registryLogin();
      // Attached before the race: once the fast window elapses, the late outcome is intentionally
      // dropped (polling is the source of truth), and a late rejection must never be unhandled.
      login.catch(() => undefined);
      let fastWindowTimer: ReturnType<typeof setTimeout> | undefined;
      const fastWindow = new Promise<'fast-window-elapsed'>(resolve => {
        fastWindowTimer = setTimeout(() => resolve('fast-window-elapsed'), REGISTRY_LOGIN_FAST_WINDOW_MS);
      });
      const outcome = await Promise.race([login, fastWindow]);
      clearTimeout(fastWindowTimer);
      return outcome === 'fast-window-elapsed' ? { status: 'authenticated' } : outcome;
    });
  }

  /** Clears cached registry tokens; resolves once logged out. */
  registryLogout(): Promise<{ status: 'logged_out' }> {
    return withClient(this.manager, c => c.registryLogout());
  }

  deleteWorkload(name: string): Promise<{ stopIssued: boolean }> {
    return withClient(this.manager, async c => {
      // Two serial requests share one REST deadline so the pair still settles inside the RPC timeout.
      const deadline = Date.now() + REQUEST_TIMEOUT_MS;
      const remaining = (): number => Math.max(deadline - Date.now(), 1);
      const { status } = await c.getWorkloadStatus(name, remaining());
      if (status === 'stopped') {
        await c.deleteWorkload(name, remaining());
        return { stopIssued: false };
      }
      await c.stopWorkload(name, remaining());
      return { stopIssued: true };
    });
  }

  finalizeDelete(name: string): Promise<void> {
    return withClient(this.manager, c => c.deleteWorkload(name));
  }

  getLogs(name: string): Promise<LogsPayload> {
    return withClient(this.manager, c => c.getLogs(name));
  }

  getProxyLogs(name: string): Promise<LogsPayload> {
    return withClient(this.manager, c => c.getProxyLogs(name));
  }

  listRegistry(): Promise<RegistryServer[]> {
    return withClient(this.manager, c => c.listRegistry());
  }

  refreshRegistry(): Promise<void> {
    return withClient(this.manager, c => c.refreshRegistry());
  }

  listSecretKeys(): Promise<string[]> {
    return withClient(this.manager, c => c.listSecretKeys());
  }

  async searchRegistry(query: string): Promise<RegistryServer[]> {
    const all = await this.listRegistry();
    const q = query.toLowerCase();
    return all.filter(s => [s.name, s.title, s.description].some(f => f?.toLowerCase().includes(q)));
  }

  /**
   * Kick-off only: thv pulls the image before answering (minutes for an uncached image), far past the
   * RPC timeout. The POST runs in the background; getServerInfo().creates reports pending/failed.
   */
  createWorkload(request: CreateWorkloadRequest): Promise<{ name: string }> {
    return withClient(this.manager, async c => {
      const { name } = request;
      if (this.creates.get(name)?.state === 'creating') {
        throw new Error(`workload ${name} is already being created`);
      }
      assertCreateReference(request);
      const capabilities = getToolHiveCapabilities(this.manager.getInfo().thvVersion);
      assertCreateCapabilities(request, capabilities);
      const entry: CreateStatus = { name, state: 'creating' };
      this.creates.set(name, entry);

      const submittedValues = (request.newSecrets ?? []).map(secret => secret.value);
      const createTask = (async () => {
        const { newSecrets, ...requestWithoutNewSecrets } = request;
        const createdSecrets = await prepareNewSecrets(c, newSecrets);
        const createRequest =
          createdSecrets.length > 0
            ? { ...requestWithoutNewSecrets, secrets: [...(request.secrets ?? []), ...createdSecrets] }
            : requestWithoutNewSecrets;
        await c.createWorkload(toToolHiveCreateWorkloadRequest(createRequest));
      })();

      createTask.then(
        () => {
          if (this.creates.get(name) === entry) this.creates.delete(name);
        },
        err => {
          if (this.creates.get(name) === entry)
            this.creates.set(name, { name, state: 'failed', error: safeCreateError(err, submittedValues) });
        },
      );
      return { name };
    });
  }

  async dismissCreate(name: string): Promise<void> {
    if (this.creates.get(name)?.state === 'failed') this.creates.delete(name);
  }

  async beginVolumePathSelection(): Promise<{ operationId: string }> {
    removeExpiredVolumePickerOperations(this.volumePickerOperations);
    if (this.volumePickerOperations.size >= MAX_VOLUME_PICKER_OPERATIONS) {
      throw new Error('too many volume path selections are already active');
    }

    const operationId = `volume-path-${++this.volumePickerOperationSequence}`;
    const operation: VolumePickerOperation = {
      state: 'pending',
      expiresAt: Date.now() + VOLUME_PICKER_OPERATION_TTL_MS,
    };
    this.volumePickerOperations.set(operationId, operation);

    // Never await the user-facing dialog in an RPC: it may remain open beyond the 10s proxy timeout.
    Promise.resolve()
      .then(() => this.pickHostPath?.())
      .then(path => finishVolumePathSelection(this.volumePickerOperations, operationId, path))
      .catch(() => finishVolumePathSelection(this.volumePickerOperations, operationId, undefined));

    return { operationId };
  }

  async getVolumePathSelection(operationId: string): Promise<VolumePathSelectionResult> {
    const operation = this.volumePickerOperations.get(operationId);
    if (!operation || operation.expiresAt <= Date.now()) {
      this.volumePickerOperations.delete(operationId);
      return { state: 'expired' };
    }
    if (operation.state === 'pending') return { state: 'pending' };
    if (operation.state === 'cancelled') return { state: 'cancelled' };

    this.volumePickerOperations.delete(operationId);
    return { state: 'selected', path: operation.path };
  }

  async abandonVolumePathSelection(operationId: string): Promise<void> {
    const operation = this.volumePickerOperations.get(operationId);
    if (!operation) return;
    if (operation.expiresAt <= Date.now()) {
      this.volumePickerOperations.delete(operationId);
      return;
    }
    if (operation.state === 'cancelled') return;
    this.volumePickerOperations.set(operationId, {
      state: 'cancelled',
      expiresAt: operation.expiresAt,
    });
  }

  async getServerInfo(): Promise<ServerInfo> {
    const base = this.manager.getInfo();
    const infoWithCapabilities: ServerInfo = {
      ...base,
      capabilities: getToolHiveCapabilities(base.thvVersion),
    };
    const info: ServerInfo = this.creates.size
      ? { ...infoWithCapabilities, creates: [...this.creates.values()].map(c => ({ ...c })) }
      : infoWithCapabilities;
    if (!this.installState) return info;
    const merged: ServerInfo = { ...info, installState: this.installState };
    if (this.installError) merged.installError = this.installError;
    if (this.installState === 'done' && info.noBinary) {
      // The binary now exists at <storageDir>/bin/thv; the manager's cached no-binary failure is stale.
      merged.noBinary = false;
      delete merged.lastError;
      delete merged.reason;
    }
    return merged;
  }

  /** Kick-off only (the RPC proxy times out at 10s); the download runs in the background. */
  async installThv(): Promise<{ started: true }> {
    if (this.installState === 'downloading' || this.installState === 'verifying') return { started: true };
    if (!this.installer) throw new Error('thv installer is not available');
    this.installState = 'downloading';
    this.installError = undefined;
    this.installer
      .install(phase => {
        this.installState = phase;
      })
      .then(() => {
        this.installState = 'done';
      })
      .catch(err => {
        this.installState = 'failed';
        this.installError = errMessage(err);
      });
    return { started: true };
  }

  async startServer(): Promise<{ starting: true }> {
    // Fire and forget (ensureServer dedupes in-flight calls): the spawn/health window runs in the background;
    // the frontend polls getServerInfo, which reads the manager's state (including failures).
    this.manager.ensureServer({ manual: true }).catch(() => {
      // outcome is recorded in manager.getInfo()
    });
    return { starting: true };
  }

  async getConfiguration(section: string): Promise<Record<string, unknown>> {
    return this.configProvider ? this.configProvider.get(section) : {};
  }

  async updateConfiguration(section: string, values: Record<string, unknown>): Promise<void> {
    await this.configProvider?.update(section, values);
  }
}

function assertCreateCapabilities(
  request: CreateWorkloadRequest,
  capabilities: ReturnType<typeof getToolHiveCapabilities>,
): void {
  if (!capabilities.packages) throw new Error('Creating custom servers requires ToolHive v0.79.0 or newer.');
  if ((request.secrets?.length || request.newSecrets?.length) && !capabilities.secrets) {
    throw new Error('Secrets for custom servers require ToolHive v0.79.0 or newer.');
  }
  if (request.volumes?.length && !capabilities.volumes) {
    throw new Error('Volumes for custom servers require ToolHive v0.79.0 or newer.');
  }
  if (request.networkAccess && !capabilities.networkProfiles) {
    throw new Error('Network profiles for custom servers require ToolHive v0.79.0 or newer.');
  }
  if (
    request.networkAccess?.mode === 'proxy' &&
    request.networkAccess.allowHostAccess &&
    !capabilities.podmanHostAccess
  ) {
    throw new Error('Podman host access requires ToolHive v0.80.0 or newer.');
  }
}
