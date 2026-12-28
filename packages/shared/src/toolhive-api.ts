import type {
  BulkStartResult,
  CreateWorkloadRequest,
  LogsPayload,
  RegistryAuthStatus,
  RegistryGroup,
  RegistryServer,
  ServerInfo,
  UpdateRegistryAuthConfig,
  UpdateWorkloadRequest,
  VolumePathSelectionResult,
  Workload,
  WorkloadConfig,
} from './types';

/**
 * RPC contract between webview and backend. Every method must return well inside the
 * template MessageProxy's 10s hard timeout: long operations are kick-off + polling.
 */
export interface ToolHiveApi {
  getWorkloads(): Promise<Workload[]>;
  getWorkloadStatus(name: string): Promise<{ status: string }>;
  stopWorkload(name: string): Promise<void>;
  /** start === restart; thv has no separate start endpoint. */
  startWorkload(name: string): Promise<void>;
  restartWorkload(name: string): Promise<void>;
  /** Resolves as soon as stop is issued; never waits for `stopped` (frontend drives the wait). */
  deleteWorkload(name: string): Promise<{ stopIssued: boolean }>;
  /** Issues the DELETE after the frontend has observed the workload reach `stopped`. */
  finalizeDelete(name: string): Promise<void>;
  getLogs(name: string): Promise<LogsPayload>;
  getProxyLogs(name: string): Promise<LogsPayload>;
  listRegistry(): Promise<RegistryServer[]>;
  searchRegistry(query: string): Promise<RegistryServer[]>;
  refreshRegistry(): Promise<void>;
  /** Lists names only; raw stored values never cross RPC. */
  listSecretKeys(): Promise<string[]>;
  /**
   * Kick-off only: thv pulls the image before answering, which can take minutes. Resolves once the
   * create is queued; progress/failure surfaces via getServerInfo().creates.
   */
  createWorkload(request: CreateWorkloadRequest): Promise<{ name: string }>;
  /** Clears a failed create entry from getServerInfo().creates. */
  dismissCreate(name: string): Promise<void>;
  /** Starts native host path selection without holding the RPC open while the user chooses. */
  beginVolumePathSelection(): Promise<{ operationId: string }>;
  /** Polls a native path selection; a selected path is consumed exactly once. */
  getVolumePathSelection(operationId: string): Promise<VolumePathSelectionResult>;
  /** Discards a pending or completed native path selection. */
  abandonVolumePathSelection(operationId: string): Promise<void>;
  getServerInfo(): Promise<ServerInfo>;
  /** Resolves immediately; the frontend polls getServerInfo for the outcome. */
  startServer(): Promise<{ starting: true }>;
  /** Kick-off only; poll getServerInfo().installState for progress. */
  installThv(): Promise<{ started: true }>;
  getConfiguration(section: string): Promise<Record<string, unknown>>;
  updateConfiguration(section: string, values: Record<string, unknown>): Promise<void>;
}

/**
 * S1 redesign RPC surface, ADDED on top of ToolHiveApi: every existing method keeps its exact
 * signature. This is a separate interface because the backend's ToolHiveApiImpl still
 * `implements ToolHiveApi`; each method joins the backend's enforced surface when its Wave-1
 * story lands (B2-02 bulk start, B3-03/04 edit + groups, B3-05 remote auth). The fixture-backed
 * mock client implements this full surface today, so frontend stories can build against it
 * without a backend. Expected end state: api-impl adopts `implements ToolHiveRedesignApi` and
 * this interface merges into ToolHiveApi.
 */
export interface ToolHiveRedesignApi extends ToolHiveApi {
  /**
   * Bulk start: the backend fans out ONE per-name restart call per entry and composes per-item
   * outcomes — it must NEVER call the upstream bulk endpoint, which always answers 202 with an
   * empty body (even for nonexistent names) and so cannot express per-item outcomes. `accepted`
   * means the restart was issued, NOT that the workload is authenticated or healthy — poll
   * getWorkloads/getWorkloadStatus for the real outcome. One failing name never cancels the others.
   */
  bulkStartWorkloads(names: string[]): Promise<BulkStartResult[]>;
  /**
   * Full-replace edit (POST /workloads/{name}/edit), KICK-OFF ONLY (H1-A — the creates[]
   * pattern for edits): upstream validates and PULLS THE IMAGE before answering, which can take
   * minutes — far past the 10s RPC window — so the REST call runs in the background exactly like
   * createWorkload. The promise resolves as soon as the edit is queued (proof of kick-off ONLY,
   * never acceptance or success): getServerInfo().edits reports the in-flight edit and any
   * failure (REST 400/404/transport land in the entry's error), and success DROPS the entry —
   * poll getWorkloads for the starting → running swap. The name is immutable and comes from the
   * path argument. `network_isolation` MUST be sent explicitly (omitted means ON upstream). The
   * group must already exist. The kick-off itself rejects only for synchronous problems (no
   * server, or an edit already in flight for that name).
   */
  updateWorkload(name: string, request: UpdateWorkloadRequest): Promise<{ name: string }>;
  /** Clears a failed edit entry from getServerInfo().edits. */
  dismissEdit(name: string): Promise<void>;
  /**
   * The GET /workloads/{name} run-config echo: the canonical edit round-trip source
   * (getWorkloadConfig → mutate → updateWorkload). Completely different schema from the list
   * Workload; secrets appear as store references only.
   */
  getWorkloadConfig(name: string): Promise<WorkloadConfig>;
  /** Redacted full RunConfig (OIDC/auth-middleware secrets stripped) for display only; opaque shape. */
  exportWorkload(name: string): Promise<unknown>;
  /**
   * Workload/client permission groups. The group object does not list its workloads; derive
   * membership from each workload's `group` field. NOT a registry collection (none exist at v0.80.0).
   */
  listGroups(): Promise<RegistryGroup[]>;
  /** Creates a group; resolves {name} on 201. Conflicts (existing name) reject upstream with 409. */
  createGroup(name: string): Promise<{ name: string }>;
  /**
   * withWorkloads=false moves member workloads to the `default` group; true deletes all workloads
   * in the group. Deleting the `default` group is rejected upstream with 400 — gate it off in the UI.
   */
  deleteGroup(name: string, withWorkloads: boolean): Promise<void>;
  /** Registry auth state of the thv server (browse-private-registry auth; distinct from workload auth). */
  getRegistryAuthStatus(): Promise<RegistryAuthStatus>;
  /**
   * Kicks off the interactive registry OAuth login (the flow runs server-side and opens
   * the browser there). Resolution is a KICK-OFF acknowledgement, NOT proof of
   * authentication: a fast 200 (cached tokens) resolves truthfully, otherwise the
   * late outcome is deliberately swallowed and getRegistryAuthStatus() is the poll
   * surface and the only source of truth for the real auth_status. A typed 400
   * rejects synchronously when OAuth is not configured.
   */
  registryLogin(): Promise<{ status: 'authenticated' }>;
  /** Clears cached registry tokens; resolves once logged out. */
  registryLogout(): Promise<{ status: 'logged_out' }>;
  /**
   * Configures the default registry (PUT /api/v1beta/registry/default): the registry source
   * (`url` / `api_url` / `local_path` — at most one; none of them RESETS the registry to the
   * built-in default) and the OAuth configuration (`auth`; ABSENT CLEARS it — upstream
   * overwrites auth on every update so stale tokens never leak to a different registry
   * server; issuer and client_id are required when `auth` is sent).
   *
   * Resolution mirrors registryLogin (H1-A): upstream validates remote sources server-side
   * (URL probe + fetch, up to its 60s route timeout), which can exceed the 10s RPC window.
   * Fast answers are truthful — a 200 resolves with `{type}` = the registry type after the
   * update, and typed rejections (400 invalid body / missing issuer or client_id, 403 policy,
   * 404, 502 invalid registry, 504 unreachable) surface synchronously. A slow apply resolves
   * as a kick-off acknowledgment whose `type` is the literal `'pending'` (the server detects
   * the type, so the client never fabricates it) while the update continues in the
   * background; from there getRegistryAuthStatus() — which now also reports the registry
   * source fields — is the poll surface and the only source of truth.
   */
  updateRegistryConfig(request: UpdateRegistryAuthConfig): Promise<{ type: string }>;
  /**
   * Native Podman Desktop navigation to a workload's container (the ⋮ menu's "Open
   * container" / "Container logs"). The backend resolves the container id by matching
   * the workload name against containerEngine.listContainers() — the `toolhive=true`
   * + `toolhive-basename=<name>` labels first, exact container name as fallback, the
   * same resolver order thv itself uses — then calls navigation.navigateToContainer*
   * with the container id. Both Podman Desktop APIs exist since v1.12.0 (the support
   * floor; verified against the v1.12.0 extension-api.d.ts). Rejects with a typed
   * ToolHiveContainerNavigationError when no unique container matches (remote
   * workloads never have one; the frontend also hides the entries for remote rows)
   * or when the engine list / navigation call itself fails — never a silent no-op.
   */
  openContainerView(name: string, view: ContainerView): Promise<void>;
  /**
   * Stores a secret VALUE in the default store under `key`, creating or replacing it
   * (Settings → ToolHive Secrets; the value is sent once and never read back —
   * listSecretKeys stays the only read surface, names only).
   *
   * Upstream v0.80.0 has NO single upsert endpoint (pkg/api/v1/secrets.go): the POST
   * rejects 409 when the key already exists (its existence check runs whenever the
   * provider can read, which the encrypted default provider can), and the
   * PUT /secrets/default/keys/{key} rejects 404 when the key does not — so the
   * backend composes them: POST first, PUT on 409. Resolves once ToolHive accepted
   * the write; a 404 from the fallback (key deleted concurrently) or any other
   * typed rejection surfaces unchanged.
   */
  createOrUpdateSecret(key: string, value: string): Promise<void>;
  /**
   * Deletes a secret key from the default store — DELETE /secrets/default/keys/{key},
   * verified present at thv v0.80.0 (204 No Content; 404 typed when the key is
   * already gone). Workloads referencing the key keep their references and may fail
   * until a replacement value is stored — the UI's confirmation states this; the
   * extension never deletes secrets during workload cleanup (ADR 0003).
   */
  deleteSecret(key: string): Promise<void>;
}

/** Native Podman Desktop container destinations openContainerView can navigate to. */
export type ContainerView = 'container' | 'logs' | 'inspect' | 'terminal';
