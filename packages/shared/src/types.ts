/**
 * Shared domain types, typed errors and reverse-engineered ToolHive contract constants.
 * Only runtime code here: `isWorkload`, the error classes and the CONTRACTS constants.
 */

export interface Workload {
  name: string;
  package: string;
  status: 'running' | 'stopped' | 'starting' | string;
  url?: string;
  port?: number;
  group?: string;
  created_at?: string;
}

export interface RegistryServer {
  name: string;
  /** Live registry entries carry both `title` and `description`. */
  title?: string;
  description?: string;
  image?: string;
  repository?: string;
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
  | { state: 'pending' }
  | { state: 'selected'; path: string }
  | { state: 'cancelled' }
  | { state: 'expired' };

export interface WorkloadNetworkAccess {
  mode: 'proxy' | 'none' | 'host';
  destinations: 'anywhere' | 'selected';
  hosts: string[];
  ports: number[];
  allowHostAccess: boolean;
}

/** Webview-to-backend input, not the ToolHive REST body. */
export interface CreateWorkloadRequest {
  name: string;
  image: string;
  env_vars?: Record<string, string>;
  group?: string;
  proxy_port?: number;
  transport?: 'stdio' | 'sse' | 'streamable-http';
  target_port?: number;
  cmd_arguments?: string[];
  proxy_mode?: 'sse' | 'streamable-http';
  secrets?: WorkloadSecretReference[];
  newSecrets?: NewWorkloadSecret[];
  volumes?: WorkloadVolume[];
  networkAccess?: WorkloadNetworkAccess;
}

/** ToolHive v0.79+ REST fields only; secrets are store references, never values. */
export interface ToolHiveCreateWorkloadRequest {
  name: string;
  image: string;
  group?: string;
  env_vars?: Record<string, string>;
  transport?: 'stdio' | 'sse' | 'streamable-http';
  target_port?: number;
  cmd_arguments?: string[];
  proxy_port?: number;
  proxy_mode?: 'sse' | 'streamable-http';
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
}

export interface CreateStatus {
  name: string;
  state: 'creating' | 'failed';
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
} as const;
