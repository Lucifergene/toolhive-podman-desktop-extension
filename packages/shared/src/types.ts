/**
 * Shared domain types, typed errors and reverse-engineered ToolHive contract constants.
 * Only runtime code here: `isWorkload`, the status taxonomy helpers, the error classes and the CONTRACTS constants.
 */

/**
 * The complete workload status enum of thv v0.80.0 — 11 values, nothing extra.
 * Provenance: running/stopped/error/unhealthy verified live 2026-12-27 on thv v0.80.0
 * (commit 66e87580bdb6f09567284c303f450b1ac643016f, payload spike §2);
 * starting/stopping/removing/unknown/unauthenticated/auth_retrying/policy_stopped are source-confirmed
 * enum values (pkg/container/runtime/types.go, pkg/api/v1/workload_types.go) that the read-only spike
 * could not observe live (its §9). Classify with the taxonomy helpers below, never by inference.
 */
export type WorkloadStatus =
  | 'running'
  | 'stopped'
  | 'error'
  | 'starting'
  | 'stopping'
  | 'unhealthy'
  | 'removing'
  | 'unknown'
  | 'unauthenticated'
  | 'auth_retrying'
  | 'policy_stopped';

/**
 * All transport types of thv v0.80.0 (pkg/transport/types/transport.go); 'sse' is deprecated upstream.
 * Provenance: enum verified in source 2026-12-27, commit 66e87580bdb6f09567284c303f450b1ac643016f.
 */
export type TransportType = 'stdio' | 'sse' | 'streamable-http' | 'inspector';

/** Transports a client may request on workload create/edit ('inspector' is registry/run-internal). */
export type RequestedTransportType = 'stdio' | 'sse' | 'streamable-http';

/** Proxy modes of thv v0.80.0; 'sse' is deprecated upstream. */
export type ProxyMode = 'sse' | 'streamable-http';

export interface Workload {
  name: string;
  package: string;
  /** Permissive on purpose: exact backend status only (see WorkloadStatus for the full v0.80.0 enum). */
  status: WorkloadStatus | string;
  /** Local proxy URL — even for remote workloads; the upstream remote URL only appears in the run-config echo. */
  url?: string;
  port?: number;
  group?: string;
  /**
   * RFC 3339 WITH a local timezone offset (e.g. "+05:30"): when ToolHive first wrote this workload's
   * status file. Parse it; never assume UTC.
   */
  created_at?: string;
  /**
   * omitempty upstream: present (true) only on remote workloads; absence means false.
   * Never infer remote-ness from other fields (package, labels, transport).
   */
  remote?: boolean;
  /** Conditional upstream (omitempty); absence means "no additional status context". */
  status_context?: string;
  /** Configured transport: containers run stdio, remotes a direct transport. Always present on v0.80.0 lists. */
  transport_type?: TransportType;
  /** The EFFECTIVE proxy mode: for stdio the proxy mode, for direct transports it equals transport_type. */
  proxy_mode?: ProxyMode;
  /**
   * Container workloads carry image labels with the standard ToolHive labels filtered out.
   * Remote workloads carry RAW `toolhive*` bookkeeping keys (toolhive, toolhive-basename, toolhive-name,
   * toolhive-port, toolhive-transport) — never treat remote labels as user metadata.
   */
  labels?: Record<string, string>;
  /**
   * The configured tools FILTER (ToolsFilter), not a discovered inventory; absent on all live
   * workloads at v0.80.0. Absence means "no filter", never "no tools".
   */
  tools?: string[];
  /**
   * RFC 3339. ALWAYS the Go zero time "0001-01-01T00:00:00Z" in list responses on v0.80.0's
   * Docker/Podman runtime (the list path never populates it) — treat the sentinel as null via
   * isZeroTimestamp and never display it.
   */
  started_at?: string;
}

export interface RegistryServer {
  name: string;
  /** Live registry entries carry both `title` and `description`. */
  title?: string;
  description?: string;
  image?: string;
  repository?: string;
  /**
   * Registry classification (real live data at v0.80.0: 95 Official / 14 Community in the default catalog).
   * Provenance: live-verified 2026-12-27 on thv v0.80.0 (commit 66e87580bdb6f09567284c303f450b1ac643016f).
   */
  tier?: 'Official' | 'Community';
  /**
   * Registry lifecycle status. There is NO collections concept at v0.80.0 (F3-01 proved it unreachable);
   * tier/status/tags are the only real classification data.
   */
  status?: 'Active' | 'Deprecated';
  /** Flat free-form tags (largely auto-derived from tool names); not a collection, never synthesize groupings. */
  tags?: string[];
  metadata?: {
    stars?: number;
    last_updated?: string;
  };
  /** Markdown overview text of the registry entry. */
  overview?: string;
  /** Upstream server URL; present on remote entries only (container entries carry `image`). */
  url?: string;
  /** Transport declared by the registry entry (e.g. 'stdio', 'streamable-http'). */
  transport?: string;
}

export interface WorkloadSecretReference {
  name: string;
  target: string;
}

/** Transient RPC input only. Store through the secrets API before workload creation. */
export interface NewWorkloadSecret extends WorkloadSecretReference {
  value: string;
}

export interface WorkloadVolume {
  host: string;
  container: string;
  accessMode: 'ro' | 'rw';
}

export type VolumePathSelectionResult =
  { state: 'pending' } | { state: 'selected'; path: string } | { state: 'cancelled' } | { state: 'expired' };

export interface WorkloadNetworkAccess {
  mode: 'proxy' | 'none' | 'host';
  destinations: 'anywhere' | 'selected';
  hosts: string[];
  ports: number[];
  allowHostAccess: boolean;
}

/**
 * Webview-to-backend input, not the ToolHive REST body.
 *
 * Exactly-one-of reference: `image` creates a container/package workload, `url` a remote one
 * (the thv createRequest's "Remote server specific fields", B3-01 §1.2). The backend create
 * validation rejects both-set and neither-set requests with a typed error — there is never a
 * silent fallback between the two references.
 */
export interface CreateWorkloadRequest {
  name: string;
  /** Container image or package reference (npx:// uvx:// go://) for container/package creates. */
  image?: string;
  /** Remote server URL for remote creates; presence makes the workload remote. */
  url?: string;
  env_vars?: Record<string, string>;
  group?: string;
  proxy_port?: number;
  transport?: RequestedTransportType;
  target_port?: number;
  cmd_arguments?: string[];
  proxy_mode?: ProxyMode;
  secrets?: WorkloadSecretReference[];
  newSecrets?: NewWorkloadSecret[];
  volumes?: WorkloadVolume[];
  networkAccess?: WorkloadNetworkAccess;
}

/** ToolHive v0.79+ REST fields only; secrets are store references, never values. */
export interface ToolHiveCreateWorkloadRequest {
  name: string;
  /** Container image; absent on remote (url) creates. */
  image?: string;
  /** Remote server URL ("Remote server specific fields", thv createRequest); makes the workload remote. */
  url?: string;
  group?: string;
  env_vars?: Record<string, string>;
  transport?: RequestedTransportType;
  target_port?: number;
  cmd_arguments?: string[];
  proxy_port?: number;
  proxy_mode?: ProxyMode;
  secrets?: WorkloadSecretReference[];
  volumes?: string[];
  network_isolation?: boolean;
  permission_profile?: {
    network: {
      mode?: 'host';
      outbound?: {
        allow_host: string[];
        allow_port: number[];
        insecure_allow_all: boolean;
      };
    };
  };
  allow_docker_gateway?: boolean;
}

/**
 * One per-item outcome of `bulkStartWorkloads`. Composed by the extension backend from per-name
 * restart calls (never from the upstream bulk endpoint, which cannot express per-item outcomes).
 */
export interface BulkStartResult {
  name: string;
  /**
   * True when the restart was ISSUED (202 Accepted). NOT proof of authentication or health —
   * the workload may still fail to come up; poll getWorkloads/getWorkloadStatus for the outcome.
   */
  accepted: boolean;
  error?: {
    /** REST status when the per-name call was answered (404 not found, 400 invalid name); absent on transport failures. */
    status?: number;
    message: string;
  };
}

/** Secret-store references for remote-workload OAuth credentials; raw values never cross the RPC. */
export interface RemoteOAuthConfig {
  issuer?: string;
  authorize_url?: string;
  token_url?: string;
  client_id?: string;
  client_secret?: WorkloadSecretReference;
  bearer_token?: WorkloadSecretReference;
  scopes?: string[];
  use_pkce?: boolean;
  /** Additional OAuth parameters (upstream remoteOAuthConfig field; item shape not captured live). */
  oauth_params?: Record<string, string>;
  /** The only field persisted from user input when discovery is used (observed live on the exa workload). */
  callback_port?: number;
  skip_browser?: boolean;
  /** RFC 8707 resource indicator. */
  resource?: string;
}

/** Local proxy OIDC validator options; `client_secret` is write-only on update (GET returns ""). */
export interface WorkloadOidcOptions {
  issuer?: string;
  audience?: string;
  jwks_url?: string;
  introspection_url?: string;
  client_id?: string;
  client_secret?: string;
}

/** permission_profile as serialized in the run-config echo (shape captured live 2026-12-27, thv v0.80.0). */
export interface WorkloadPermissionProfile {
  name?: string;
  network?: {
    mode?: 'host';
    outbound?: {
      allow_host?: string[];
      allow_port?: number[];
      insecure_allow_all?: boolean;
    };
    inbound?: Record<string, unknown>;
  };
}

/**
 * Webview-to-backend edit input, modeled on thv v0.80.0's updateRequest (POST /workloads/{name}/edit).
 * FULL-REPLACE semantics: the request becomes the entire new run config — no PATCH/merge exists upstream.
 * Build it from getWorkloadConfig(name), mutate, and post it back; a missing field resets that setting.
 * The workload name is immutable and comes from the RPC argument, not from this object.
 */
export interface UpdateWorkloadRequest {
  /** Container image; protocol schemes (uvx:// npx:// go://) allowed with runtime_config. */
  image?: string;
  /** Remote server URL; presence makes the workload remote. */
  url?: string;
  /** Remote-workload OAuth; re-auth/credential changes ride via these secret references. */
  oauth_config?: RemoteOAuthConfig;
  /** Extra headers for remote servers (registry.Header[] upstream; item shape not captured in the spikes). */
  headers?: unknown[];
  /**
   * Build config for protocol-scheme images; on other images accepted only as an inert echo of the
   * persisted config — pass the getWorkloadConfig value through unchanged.
   */
  runtime_config?: unknown;
  /** Plain env vars only (values in clear); never put secrets here. */
  env_vars?: Record<string, string>;
  /** Secret-store REFERENCES ({name, target}); raw values never cross the RPC contract. */
  secrets?: WorkloadSecretReference[];
  cmd_arguments?: string[];
  /** Volume mounts in the thv wire form "host:container[:ro|:rw]". */
  volumes?: string[];
  transport?: RequestedTransportType;
  proxy_mode?: ProxyMode;
  host?: string;
  target_port?: number;
  /** 0 or omitted preserves the existing proxy port across the edit. */
  proxy_port?: number;
  max_request_body_size?: number;
  proxy_read_timeout?: number;
  /** Configured tools FILTER (null = no filter), never a discovered inventory. */
  tools?: string[] | null;
  /** Per-tool enable/disable overrides (map upstream; null in all live captures). */
  tools_override?: Record<string, boolean> | null;
  permission_profile?: WorkloadPermissionProfile;
  /**
   * MUST be sent explicitly: omitted (nil) means isolation ON upstream. Send false to preserve an
   * unisolated workload, and never drop the field when echoing a config back.
   */
  network_isolation?: boolean;
  trust_proxy_headers?: boolean;
  allow_docker_gateway?: boolean;
  read_only_rootfs?: boolean;
  /** Local proxy OIDC validator; omit client_secret on update to preserve it when the binding matches. */
  oidc?: WorkloadOidcOptions;
  /** Authorization config reference. */
  authz_config?: string;
  /** Plain + secret-derived header forwarding (headerForwardConfig upstream; shape not captured in the spikes). */
  header_forward?: unknown;
  /** Must already exist upstream (400 otherwise); a missing group resets the workload to the default group. */
  group?: string;
}

/**
 * The GET /workloads/{name} run-config echo: the canonical edit round-trip source
 * (getWorkloadConfig → mutate → updateWorkload). Completely different schema from the list Workload.
 */
export interface WorkloadConfig extends UpdateWorkloadRequest {
  name: string;
}

/**
 * A workload/client permission group (GET /groups) — NOT a registry collection (no such concept
 * exists at v0.80.0). The group object does not list its workloads; membership is derived from each
 * workload's `group` field.
 */
export interface RegistryGroup {
  name: string;
  registered_clients: string[];
  /** Omitted when empty upstream. */
  plugins?: string[];
  skills?: string[];
}

/** Registry auth state of the thv server (distinct from remote-workload auth). */
export interface RegistryAuthStatus {
  auth_status: 'none' | 'configured' | 'authenticated';
  /** 'oauth' when configured, '' when none (a 'bearer' type is listed upstream as future). */
  auth_type: string;
  /**
   * Registry name from the GET /registry envelope (RG story). v0.80.0 has exactly one
   * registry, always `default`; absent when the envelope carried no entry (the historical
   * "no auth" fallback shape).
   */
  registry_name?: string;
  /**
   * Registry source type per the upstream RegistryType enum, synced to CONTRACTS.registryTypes.
   * Absent when the envelope carried no entry.
   */
  registry_type?: (typeof CONTRACTS.registryTypes)[number];
  /** Registry source: URL or file path, '' when built-in; absent when the envelope carried no entry. */
  registry_source?: string;
  /**
   * The registry's non-secret OAuth configuration (upstream OAuthPublicConfig), read from the
   * same envelope. Upstream omits it (nil) when auth_status is 'none' — absence means "not
   * configured", never "configured but hidden".
   */
  auth_config?: RegistryOAuthConfig;
}

/**
 * Public OAuth configuration of the registry auth surface. Identical fields for read and
 * write: upstream's OAuthPublicConfig (GET /registry envelope) and UpdateRegistryAuthRequest
 * (PUT /registry/default `auth`) carry the same four members and NO secret — client secrets
 * do not exist on this surface (B3-01 spike §3.1/§4.3). issuer and client_id are required
 * upstream when `auth` is sent; audience and scopes are optional.
 */
export interface RegistryOAuthConfig {
  /** OIDC issuer URL. */
  issuer?: string;
  /** OAuth client ID. */
  client_id?: string;
  /** OAuth scopes (optional). */
  scopes?: string[];
  /** OAuth audience (optional). */
  audience?: string;
}

/**
 * PUT /api/v1beta/registry/default request body (upstream UpdateRegistryRequest, B3-01 spike
 * §3.1). The registry name is fixed (`default` — the only registry at v0.80.0) and comes from
 * the path, never the body. Sparse by design — every field is optional, and ABSENCE CARRIES
 * MEANING upstream (pointer fields):
 *
 * - At most ONE of `url` / `api_url` / `local_path` may be set (400 otherwise). Sending NONE
 *   of them RESETS the registry to the built-in default (`type: "default"`) — there is no
 *   "keep current source" field, so a request that only changes `auth` also resets the source.
 * - `auth` ABSENT CLEARS the OAuth configuration (upstream overwrites auth on every update so
 *   stale tokens never leak to a different registry server). To keep auth while changing the
 *   source, re-send the current `auth` values; to change only auth on a custom source,
 *   re-send the current source fields too.
 * - `allow_private_ip` permits private-IP (and, when set, plain-HTTP) registry sources;
 *   upstream ignores it for `local_path`.
 *
 * The registry TYPE in the response is server-detected (a `url` without a .json suffix is
 * probed to decide `url` vs `api`), so the client must never fabricate it.
 */
export interface UpdateRegistryAuthConfig {
  /** Registry URL (remote JSON catalog); auto-detects to type 'url' or 'api' upstream. */
  url?: string;
  /** MCP Registry API URL; auto-detects to type 'api' or 'url' upstream. */
  api_url?: string;
  /** Local registry file path; selects type 'file'. */
  local_path?: string;
  /** Allow private IP addresses for the registry URL or API URL. */
  allow_private_ip?: boolean;
  /** OAuth configuration; absent CLEARS the registry OAuth configuration. */
  auth?: RegistryOAuthConfig;
}

export interface ServerInfo {
  mode: 'discovered' | 'spawned' | 'none';
  socketPath?: string;
  thvVersion?: string;
  versionBelowFloor?: boolean;
  capabilities?: ToolHiveCapabilities;
  pid?: number;
  lastError?: string;
  /** Structured flag; never gate UI behavior on `lastError` message text. */
  noBinary?: boolean;
  /** Machine-readable failure class (download hint and notification copy branch on it). */
  reason?: 'no-binary' | 'spawn-failed' | 'spawn-timeout' | 'lock-race' | 'unhealthy' | 'runtime-unavailable';
  installState?: 'downloading' | 'verifying' | 'done' | 'failed';
  installError?: string;
  /** Set while an ensureServer attempt (discover/spawn/health) is in flight; mode is 'none' meanwhile. */
  starting?: true;
  /** Background workload creates (image pull can take minutes): pending and failed only; success drops the entry. */
  creates?: CreateStatus[];
  /**
   * Background workload edits (POST /workloads/{name}/edit pulls the image before answering):
   * pending ('editing') and failed only; success DROPS the entry — the workload list poll shows
   * the starting → running swap instead. Same lifecycle rules as `creates`.
   */
  edits?: EditStatus[];
}

export interface CreateStatus {
  name: string;
  state: 'creating' | 'failed';
  error?: string;
}

/**
 * Background edit status (H1-A): the `creates[]` pattern applied to edits. Kept a SEPARATE
 * interface from CreateStatus on purpose — the lifecycle is identical but the states are
 * operation-specific ('editing', never 'creating'), and widening CreateStatus.state to carry
 * 'editing' would force every creates[] consumer to handle a state that can never occur there.
 */
export interface EditStatus {
  name: string;
  state: 'editing' | 'failed';
  error?: string;
}

/** Server-version-gated create controls exposed to the webview. */
export interface ToolHiveCapabilities {
  packages: boolean;
  secrets: boolean;
  volumes: boolean;
  networkProfiles: boolean;
  /** Podman host/gateway access in the network egress proxy (ToolHive v0.80.0+). */
  podmanHostAccess: boolean;
  /**
   * Full run-config edit (POST /workloads/{name}/edit) — verified supported at v0.80.0.
   * Optional until the backend capability projector (Wave-1 B3) sets it; absence = not advertised
   * by this extension build's backend, which is NOT evidence the server lacks the capability.
   */
  workloadEdit?: boolean;
  /** Groups API (list/create/delete) — verified supported at v0.80.0. Optional for the same reason. */
  groups?: boolean;
  /** Remote-workload auth (oauth_config on create/edit) — verified supported at v0.80.0. */
  remoteAuth?: boolean;
  /** Registry auth surface (status/login/logout, serve mode) — verified supported at v0.80.0. */
  registryAuth?: boolean;
}

export interface LogsPayload {
  name: string;
  logs: string;
}

export function isWorkload(v: unknown): v is Workload {
  // eslint-disable-next-line no-null/no-null -- typeof null === 'object' is a JS quirk; this is the only way to exclude it here.
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.name === 'string' && typeof o.package === 'string' && typeof o.status === 'string';
}

/**
 * Status taxonomy of the S1 redesign, matching EXACT backend status strings only —
 * never infer transitioning/attention state from other fields (auth, health, labels, ...).
 */
const TRANSITIONING_STATUSES: ReadonlySet<string> = new Set(['starting', 'stopping', 'removing']);
const ATTENTION_STATUSES: ReadonlySet<string> = new Set([
  'error',
  'unhealthy',
  'unknown',
  'unauthenticated',
  'auth_retrying',
  'policy_stopped',
]);

/** transitioning = starting | stopping | removing (an operation is in flight). */
export function isTransitioningStatus(status: string): boolean {
  return TRANSITIONING_STATUSES.has(status);
}

/**
 * needsAttention = error | unhealthy | unknown | unauthenticated | auth_retrying | policy_stopped.
 * An ordinary Stopped workload does NOT need attention, and policy_stopped is NOT an ordinary stop.
 */
export function needsAttentionStatus(status: string): boolean {
  return ATTENTION_STATUSES.has(status);
}

/**
 * Warning-TONE statuses for DISPLAY (the locked mockup's attention styling): the attention
 * set minus `auth_retrying` — automatic recovery in progress stays muted — and minus ordinary
 * `stopped`; only `running` renders green. The Servers table row status and the detail meta
 * line share this one set, so the two surfaces cannot drift apart.
 */
export const WARNING_STATUSES: ReadonlySet<string> = new Set([
  'error',
  'unhealthy',
  'unknown',
  'unauthenticated',
  'policy_stopped',
]);

/** Ordinary stop: exactly 'stopped'. policy_stopped needs attention and is explicitly excluded. */
export function isStoppedStatus(status: string): boolean {
  return status === 'stopped';
}

/**
 * True when a timestamp is thv's zero-time sentinel: `started_at` in list responses is ALWAYS
 * "0001-01-01T00:00:00Z" on v0.80.0's Docker/Podman runtime (the list path never populates it),
 * so this means "unknown", not "started at the epoch" — treat it as null and never display it.
 */
export function isZeroTimestamp(value: string | undefined): boolean {
  return value === CONTRACTS.zeroTimestampSentinel;
}

/**
 * Serializable error shape that crosses the RPC boundary (MessageProxy flattens
 * rejected errors to message strings, so backend rejects with this plain object
 * and frontend client.ts hydrates it back into the classes below).
 */
export interface SerializedToolHiveError {
  name: string;
  message: string;
  status?: number;
  socketPath?: string;
  reason?: string;
  /** Present only on ToolHiveRegistryError: the structured registry error code to branch on. */
  code?: RegistryErrorCode;
}

const BODY_SNIPPET_MAX = 200;

export class ToolHiveApiError extends Error {
  constructor(
    public status: number,
    public body: string,
    public method: string,
    public path: string,
  ) {
    super(`${method} ${path} failed: ${status} ${body.slice(0, BODY_SNIPPET_MAX)}`);
    this.name = 'ToolHiveApiError';
  }
  toJSON(): SerializedToolHiveError {
    return { name: this.name, message: this.message, status: this.status };
  }
}

export class ToolHiveConnectionError extends Error {
  constructor(
    public socketPath: string,
    public method: string,
    public path: string,
    public errno: string,
  ) {
    super(`${method} ${path} on unix:${socketPath} failed: ${errno}`);
    this.name = 'ToolHiveConnectionError';
  }
  toJSON(): SerializedToolHiveError {
    return { name: this.name, message: this.message, socketPath: this.socketPath };
  }
}

/** Thrown instead of a plain Error so empty-state suppression matches a stable name, never message text. */
export class ToolHiveNoServerError extends Error {
  constructor(message = 'no toolhive server') {
    super(message);
    this.name = 'ToolHiveNoServerError';
  }
  toJSON(): SerializedToolHiveError {
    return { name: this.name, message: this.message };
  }
}

export class ToolHiveDeleteTimeoutError extends Error {
  constructor(workloadName: string) {
    super(
      `workload ${workloadName} did not reach stopped within 30s — stop was already issued; verify with getWorkloadStatus before retrying delete`,
    );
    this.name = 'ToolHiveDeleteTimeoutError';
  }
  toJSON(): SerializedToolHiveError {
    return { name: this.name, message: this.message };
  }
}

/**
 * Structured error codes the registry endpoints return as JSON bodies on 503/502 instead of the
 * usual plain-text errors: `{ code, message }`. Desktop clients are expected to branch on `code`.
 * Provenance: source-verified at thv v0.80.0 (pkg/api/v1/registry.go, RegistryAuthRequiredCode),
 * commit 66e87580bdb6f09567284c303f450b1ac643016f; registry_auth_required + registry_unavailable
 * come with HTTP 503, registry_legacy_format with 502.
 */
export type RegistryErrorCode = 'registry_auth_required' | 'registry_unavailable' | 'registry_legacy_format';

/** Runtime guard for values claimed to be RegistryErrorCode (e.g. deserialized error envelopes). */
export function isRegistryErrorCode(value: unknown): value is RegistryErrorCode {
  return value === 'registry_auth_required' || value === 'registry_unavailable' || value === 'registry_legacy_format';
}

/** Rejected by the backend when a registry endpoint answers with a structured 503/502 JSON body. */
export class ToolHiveRegistryError extends Error {
  constructor(
    public code: RegistryErrorCode,
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ToolHiveRegistryError';
  }
  toJSON(): SerializedToolHiveError {
    return { name: this.name, message: this.message, status: this.status, code: this.code };
  }
}

/**
 * Reverse-engineered ToolHive contracts. Any thv release can silently change these;
 * this block is the one place to update, and the provenance comments make drift diagnosable.
 */
export const CONTRACTS = {
  /**
   * Candidate locations of the `server.json` that `thv serve` writes (pid, socket/url, nonce).
   * Provenance: the macOS path is verified live 2026-12-16 on thv v0.79.1 and 2026-12-21 on v0.80.0.
   * The Linux and Windows paths are UNVERIFIED guesses (not tested on those platforms).
   * Entries are unexpanded strings (`~`, `%LOCALAPPDATA%`): callers must expand them at use sites.
   */
  serverJsonCandidatePaths: [
    '~/Library/Application Support/toolhive/server/server.json', // verified (macOS)
    '~/.local/share/toolhive/server/server.json', // UNVERIFIED (Linux)
    '%LOCALAPPDATA%/toolhive/server/server.json', // UNVERIFIED (Windows)
  ],
  /**
   * Header carrying the server nonce on every request.
   * Provenance: observed live 2026-12-16 on thv v0.79.1, re-verified 2026-12-21 on v0.80.0.
   */
  nonceHeader: 'X-Toolhive-Nonce',
  /**
   * REST base path of the thv API.
   * Provenance: verified live 2026-12-16 on thv v0.79.1 / 2026-12-21 on v0.80.0.
   */
  apiBasePath: '/api/v1beta',
  /**
   * stop/restart/delete return 202 Accepted with an EMPTY body: do not parse JSON from them,
   * and 202 means "issued", not "done" (poll status). Provenance: verified live 2026-12-16 on v0.79.1.
   */
  emptyBodyAcceptedStatus: 202,
  /**
   * Error responses are plain text, NOT JSON. Provenance: verified live 2026-12-16 on v0.79.1.
   */
  errorBodyIsPlainText: true,
  /**
   * The complete 11-value workload status enum at v0.80.0 — no extras exist.
   * Provenance: running/stopped/error/unhealthy verified live 2026-12-27 on thv v0.80.0
   * (commit 66e87580bdb6f09567284c303f450b1ac643016f); the other seven values are source-confirmed
   * (pkg/api/v1/workload_types.go enums tag) but were not observable live by the read-only spike.
   */
  workloadStatuses: [
    'running',
    'stopped',
    'error',
    'starting',
    'stopping',
    'unhealthy',
    'removing',
    'unknown',
    'unauthenticated',
    'auth_retrying',
    'policy_stopped',
  ],
  /**
   * `started_at` in list responses is ALWAYS the Go zero time on the Docker/Podman runtime at
   * v0.80.0 — present but meaningless. Treat it as null (see isZeroTimestamp) and never display it.
   * Provenance: live-verified on all 9 workloads 2026-12-27, thv v0.80.0
   * (commit 66e87580bdb6f09567284c303f450b1ac643016f); root cause: the list path never sets
   * StartedAt (pkg/container/docker/client.go ListWorkloads vs GetWorkloadInfo).
   */
  zeroTimestampSentinel: '0001-01-01T00:00:00Z',
  /**
   * GET /workloads WITHOUT all=true hides non-running workloads: containers surface only when
   * running or auth_retrying, remotes additionally when unhealthy. Any All/stopped/error view
   * must send all=true.
   * Provenance: live-verified 2026-12-27 on thv v0.80.0 (commit 66e87580bdb6f09567284c303f450b1ac643016f).
   */
  workloadListAllParam: 'all=true',
  /**
   * Structured registry error codes returned as JSON bodies `{code, message}` (unlike the usual
   * plain-text errors) on 503/502 from registry data endpoints. Branch on `code`.
   * Provenance: source-verified at thv v0.80.0 (pkg/api/v1/registry.go, RegistryAuthRequiredCode),
   * commit 66e87580bdb6f09567284c303f450b1ac643016f, 2026-12-27.
   */
  registryErrorCodes: ['registry_auth_required', 'registry_unavailable', 'registry_legacy_format'],
  /**
   * Registry auth status values (GET /api/v1beta/registry).
   * Provenance: 'none' with auth_type '' verified live 2026-12-27 on thv v0.80.0
   * (commit 66e87580bdb6f09567284c303f450b1ac643016f); 'configured'/'authenticated' from source
   * (pkg/registry/auth_manager.go).
   */
  registryAuthStatuses: ['none', 'configured', 'authenticated'],
  /**
   * Registry source types (upstream RegistryType enum). 'default' is the built-in registry
   * (empty source); a `url` without a .json suffix is probed server-side to decide 'url' vs
   * 'api', so only ToolHive's response/envelope is authoritative for the type.
   * Provenance: source-verified at thv v0.80.0 via docs/server/swagger.json
   * (pkg_api_v1.RegistryType, pkg/api/v1/registry.go), commit
   * 66e87580bdb6f09567284c303f450b1ac643016f; GET-only probe, not exercised live.
   */
  registryTypes: ['file', 'url', 'api', 'default'],
  /**
   * The delete-protected group: DELETE /groups/default fails with 400 upstream — gate it off in the UI.
   * Provenance: source-verified at thv v0.80.0 (pkg/api/v1/groups.go), commit
   * 66e87580bdb6f09567284c303f450b1ac643016f; the B3 spike was GET-only, so the 400 itself was not live-probed.
   */
  protectedGroupName: 'default',
} as const;
