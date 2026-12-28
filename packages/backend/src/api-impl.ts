import type { ContainerView, ToolHiveRedesignApi } from '/@shared/src/toolhive-api';
import {
  ToolHiveApiError,
  ToolHiveNoServerError,
  type BulkStartResult,
  type CreateStatus,
  type CreateWorkloadRequest,
  type EditStatus,
  type LogsPayload,
  type RegistryAuthStatus,
  type RegistryGroup,
  type RegistryServer,
  type ServerInfo,
  type SerializedToolHiveError,
  type UpdateRegistryAuthConfig,
  type UpdateWorkloadRequest,
  type VolumePathSelectionResult,
  type Workload,
  type WorkloadConfig,
} from '/@shared/src/types';
import type { ServerManager } from './server-manager';
import type { InstallPhase } from './thv-installer';
import { getToolHiveCapabilities, assertCreateReference, prepareNewSecrets, safeCreateError } from './create-workload';
import { REQUEST_TIMEOUT_MS, toToolHiveCreateWorkloadRequest, type ToolHiveRestClient } from './toolhive-rest-client';

/**
 * The matching-relevant subset of Podman Desktop's ContainerInfo (verified against the
 * v1.12.0 extension-api.d.ts, the support floor): `Names` is Dockerode-style (entries carry a
 * leading '/'; Podman Desktop normalizes podman names to that form too), `Labels` is a plain
 * string map and `State` is the engine state ('running', 'exited', ...). Kept local so the
 * backend never imports @podman-desktop/api outside extension.ts (vitest aliases it away).
 */
export interface ContainerInfoLike {
  engineId: string;
  engineName: string;
  Id: string;
  Names: string[];
  Labels: { [label: string]: string };
  State: string;
}

/** Podman Desktop container-engine + navigation surface openContainerView needs; wired in extension.ts. */
export interface ContainerNavigation {
  listContainers(): Promise<ContainerInfoLike[]>;
  navigateToContainer(id: string): Promise<void>;
  navigateToContainerLogs(id: string): Promise<void>;
  navigateToContainerInspect(id: string): Promise<void>;
  navigateToContainerTerminal(id: string): Promise<void>;
}

/** Which navigation method each ContainerView maps to on the injected Podman Desktop API. */
const CONTAINER_VIEW_NAVIGATION: Record<
  ContainerView,
  'navigateToContainer' | 'navigateToContainerLogs' | 'navigateToContainerInspect' | 'navigateToContainerTerminal'
> = {
  container: 'navigateToContainer',
  logs: 'navigateToContainerLogs',
  inspect: 'navigateToContainerInspect',
  terminal: 'navigateToContainerTerminal',
};

/**
 * ToolHive's own labels on managed containers (pkg/labels/labels.go at thv v0.80.0):
 * `toolhive=true` marks every container ToolHive manages, `toolhive-basename` carries the base
 * name — the workload name the API reports — and `toolhive-auxiliary-workload=true` marks the
 * runtime sidecars (dns/egress/ingress, named <workload>-<suffix>) that thv's own lister skips
 * and that must never be navigation targets. (Distinct from `toolhive-auxiliary`, which marks
 * auxiliary *workloads* like inspector and is deliberately NOT excluded here.)
 */
const TOOLHIVE_MANAGED_LABEL = 'toolhive';
const TOOLHIVE_BASENAME_LABEL = 'toolhive-basename';
const TOOLHIVE_AUXILIARY_WORKLOAD_LABEL = 'toolhive-auxiliary-workload';

/** Typed rejection of openContainerView: no unique container, or the Podman Desktop calls failed. */
export class ToolHiveContainerNavigationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolHiveContainerNavigationError';
  }
  toJSON(): SerializedToolHiveError {
    return { name: this.name, message: this.message };
  }
}

/** Outcome of matching a workload name against the container engine's containers. */
export type ContainerMatch =
  { state: 'matched'; container: ContainerInfoLike } | { state: 'not-found' } | { state: 'ambiguous'; count: number };

/**
 * Resolves a workload's primary container the same way thv itself does (inspectContainerByName at
 * v0.80.0): only ToolHive-managed containers (toolhive=true), never auxiliary sidecars
 * (toolhive-auxiliary-workload=true), matched by the toolhive-basename label first with exact
 * container name as the pre-label fallback. Label matching keeps working regardless of which
 * provider (podman or docker) runs the container, and a same-named unmanaged container is never
 * matched. Multiple matches resolve to the single running container (thv's own tie-break);
 * anything less unique is ambiguous — the caller must withhold navigation, never pick the first.
 */
export function findWorkloadContainer(containers: ContainerInfoLike[], name: string): ContainerMatch {
  const candidates = containers.filter(
    container =>
      container.Labels?.[TOOLHIVE_MANAGED_LABEL] === 'true' &&
      container.Labels?.[TOOLHIVE_AUXILIARY_WORKLOAD_LABEL] !== 'true',
  );
  const matches = candidates.filter(
    container =>
      container.Labels?.[TOOLHIVE_BASENAME_LABEL] === name || container.Names?.some(n => n.replace(/^\//, '') === name),
  );
  if (matches.length === 0) return { state: 'not-found' };
  if (matches.length === 1) return { state: 'matched', container: matches[0] };
  const running = matches.filter(container => container.State === 'running');
  if (running.length === 1) return { state: 'matched', container: running[0] };
  return { state: 'ambiguous', count: matches.length };
}

/**
 * Module-level (not a class method) so RpcExtension.registerInstance, which exposes every
 * prototype method as an RPC channel, does not publish it.
 */
async function openContainerViewIn(navigation: ContainerNavigation, name: string, view: ContainerView): Promise<void> {
  let containers: ContainerInfoLike[];
  try {
    containers = await navigation.listContainers();
  } catch (err) {
    throw new ToolHiveContainerNavigationError(
      `listing containers from Podman Desktop failed for workload ${name}: ${errMessage(err)}`,
    );
  }
  const match = findWorkloadContainer(containers, name);
  if (match.state === 'not-found') {
    throw new ToolHiveContainerNavigationError(
      `workload ${name} has no matching container in Podman Desktop — it may be remote, or its container is not visible to the container engine`,
    );
  }
  if (match.state === 'ambiguous') {
    throw new ToolHiveContainerNavigationError(
      `workload ${name} matches ${match.count} containers in Podman Desktop — no unique container to open`,
    );
  }
  try {
    await navigation[CONTAINER_VIEW_NAVIGATION[view]](match.container.Id);
  } catch (err) {
    throw new ToolHiveContainerNavigationError(
      `opening the ${view} view of workload ${name} failed: ${errMessage(err)}`,
    );
  }
}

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
  /**
   * Podman Desktop containerEngine.listContainers + navigation (both present since v1.12.0, the
   * support floor); absent in tests/headless contexts, where openContainerView rejects typed.
   */
  containerNavigation?: ContainerNavigation;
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
/**
 * Same kick-off convention for updateRegistryConfig: fast upstream answers (200 for a local
 * file / reset-to-default change, typed 400/403/404/502/504 rejections) stay truthful, but a
 * remote source change validates server-side (probe + fetch, up to the 60s route timeout) —
 * past this window the RPC resolves with the kick-off ack and the frontend polls
 * getRegistryAuthStatus, which also reports the registry source fields.
 * Exported for the spec (module-level, so RpcExtension does not publish it as an RPC channel).
 */
export const REGISTRY_UPDATE_FAST_WINDOW_MS = 5_000;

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
  /** Background edits keyed by workload name (pending + failed); merged into getServerInfo(). */
  private readonly edits = new Map<string, EditStatus>();
  /** Native user-waiting path selection is independent of create progress and never enters ServerInfo. */
  private readonly volumePickerOperations = new Map<string, VolumePickerOperation>();
  private readonly pickHostPath: ToolHiveApiImplOptions['pickHostPath'];
  /** Podman Desktop containerEngine + navigation, wired in extension.ts; absent in tests/headless. */
  private readonly containerNavigation: ToolHiveApiImplOptions['containerNavigation'];
  private volumePickerOperationSequence = 0;

  constructor(options: ToolHiveApiImplOptions) {
    this.installer = options.installer;
    this.manager = options.manager;
    this.configProvider = options.configProvider;
    this.pickHostPath = options.pickHostPath;
    this.containerNavigation = options.containerNavigation;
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
   * Full-replace edit (POST /workloads/{name}/edit) as kick-off (H1-A — the creates[] pattern for
   * edits): upstream validates and PULLS THE IMAGE before answering — minutes for an uncached
   * image, far past the 10s RPC window — so the REST call (EDIT_TIMEOUT_MS 7min) runs in the
   * background and this RPC resolves immediately with {name}. The workload is stopped, deleted,
   * recreated and started by the swap; editing a running workload is allowed but always causes
   * downtime. getServerInfo().edits reports the in-flight edit and any failure (REST 400/404/
   * transport land in the entry's error); success DROPS the entry — the workload list poll is the
   * source of truth for starting → running (this method issues no status calls of its own). The
   * promise proves kick-off ONLY, never acceptance: the REST 200 {name, port} acceptance is
   * observed by the background task alone. The name is immutable and comes from the path
   * argument; `network_isolation` MUST be explicit in the request (omitted ⇒ ON upstream); the
   * group must already exist (400 otherwise). A synchronous failure (no server, or an edit
   * already in flight for that name) still rejects the RPC — every REST-layer failure does not.
   */
  updateWorkload(name: string, request: UpdateWorkloadRequest): Promise<{ name: string }> {
    return withClient(this.manager, async c => {
      if (this.edits.get(name)?.state === 'editing') {
        throw new Error(`workload ${name} is already being edited`);
      }
      const entry: EditStatus = { name, state: 'editing' };
      this.edits.set(name, entry);

      // Kick-off: never awaited on the RPC path. The identity check keeps a late settle from
      // clobbering a newer edit's entry (the same guard the create orchestrator uses).
      c.updateWorkload(name, request).then(
        () => {
          if (this.edits.get(name) === entry) this.edits.delete(name);
        },
        err => {
          if (this.edits.get(name) === entry) this.edits.set(name, { name, state: 'failed', error: errMessage(err) });
        },
      );
      return { name };
    });
  }

  /** Mirrors dismissCreate: only a FAILED entry is dismissible; a pending edit must run its course. */
  async dismissEdit(name: string): Promise<void> {
    if (this.edits.get(name)?.state === 'failed') this.edits.delete(name);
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

  /**
   * Configures the default registry (PUT /registry/default), kick-off + poll like registryLogin
   * (H1-A): a remote source change validates server-side (URL probe + fetch, up to the 60s
   * route timeout), far past the 10s RPC window. Fast answers stay truthful — a 200 resolves
   * with the registry type after the update, and typed rejections (400 invalid body / missing
   * auth.issuer or auth.client_id, 403 policy, 502 invalid registry, 504 unreachable) reject
   * this RPC synchronously. Once REGISTRY_UPDATE_FAST_WINDOW_MS elapses the RPC resolves with
   * the kick-off ack `{type:'pending'}` (the SERVER detects the registry type — 'url' vs 'api'
   * — so the client never fabricates it) while the update continues in the background; from
   * that point the late outcome is deliberately swallowed and getRegistryAuthStatus — which
   * also reports the registry source fields — is the poll surface and the only source of
   * truth. Absence carries meaning in the request: no source field resets the registry to the
   * built-in default, no `auth` clears the OAuth configuration.
   */
  updateRegistryConfig(request: UpdateRegistryAuthConfig): Promise<{ type: string }> {
    return withClient(this.manager, async c => {
      const update = c.updateRegistryConfig(request);
      // Attached before the race: once the fast window elapses, the late outcome is intentionally
      // dropped (polling is the source of truth), and a late rejection must never be unhandled.
      update.catch(() => undefined);
      let fastWindowTimer: ReturnType<typeof setTimeout> | undefined;
      const fastWindow = new Promise<'fast-window-elapsed'>(resolve => {
        fastWindowTimer = setTimeout(() => resolve('fast-window-elapsed'), REGISTRY_UPDATE_FAST_WINDOW_MS);
      });
      const outcome = await Promise.race([update, fastWindow]);
      clearTimeout(fastWindowTimer);
      return outcome === 'fast-window-elapsed' ? { type: 'pending' } : outcome;
    });
  }

  /**
   * Native Podman Desktop navigation (⋮ menu): resolves the workload's container via
   * containerEngine.listContainers() — no ToolHive server round-trip, so this works even while
   * the workload list is being fetched — and calls navigation.navigateToContainer* with the
   * container id. Rejects with a typed ToolHiveContainerNavigationError envelope whenever the
   * workload has no unique container (remote workloads never have one) or the Podman Desktop
   * calls fail — never a silent no-op.
   */
  async openContainerView(name: string, view: ContainerView): Promise<void> {
    try {
      if (!this.containerNavigation) {
        throw new ToolHiveContainerNavigationError(
          `opening the ${view} view for workload ${name} is not available: Podman Desktop container APIs are not wired`,
        );
      }
      await openContainerViewIn(this.containerNavigation, name, view);
    } catch (err) {
      throw toEnvelope(err);
    }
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

  /**
   * Create-or-replace a secret value (Settings → ToolHive Secrets): upstream v0.80.0
   * has NO single upsert endpoint (pkg/api/v1/secrets.go) — the POST rejects 409 when
   * the key already exists (the existence check runs whenever the provider can read)
   * and the PUT /secrets/default/keys/{key} rejects 404 when it does not — so this
   * composes them: POST first, PUT on the typed 409. Two serial requests share one
   * REST deadline so the pair still settles inside the RPC timeout (the same pattern
   * as deleteWorkload). The value is written once and never read back; any other
   * typed rejection (including the fallback's 404 for a key deleted concurrently)
   * surfaces unchanged.
   */
  createOrUpdateSecret(key: string, value: string): Promise<void> {
    return withClient(this.manager, async c => {
      const deadline = Date.now() + REQUEST_TIMEOUT_MS;
      const remaining = (): number => Math.max(deadline - Date.now(), 1);
      try {
        await c.createSecretKey(key, value, remaining());
      } catch (err) {
        if (!(err instanceof ToolHiveApiError) || err.status !== 409) throw err;
        await c.updateSecretKey(key, value, remaining());
      }
    });
  }

  /**
   * Deletes a secret key (DELETE /secrets/default/keys/{key}, present at v0.80.0).
   * Workloads referencing the key keep their references — the UI's confirmation
   * states the blast radius; the extension never deletes secrets on its own.
   */
  deleteSecret(key: string): Promise<void> {
    return withClient(this.manager, c => c.deleteSecretKey(key));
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
    let info: ServerInfo = infoWithCapabilities;
    if (this.creates.size) info = { ...info, creates: [...this.creates.values()].map(c => ({ ...c })) };
    if (this.edits.size) info = { ...info, edits: [...this.edits.values()].map(e => ({ ...e })) };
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
