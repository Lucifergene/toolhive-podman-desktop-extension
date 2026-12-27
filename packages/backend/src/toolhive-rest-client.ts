import http from 'node:http';

import type {
  CreateWorkloadRequest,
  LogsPayload,
  RegistryServer,
  ToolHiveCreateWorkloadRequest,
  Workload,
} from '/@shared/src/types';
import { ToolHiveApiError, ToolHiveConnectionError } from '/@shared/src/types';

const BASE = '/api/v1beta';
/**
 * Total wall-clock deadline per request. Must stay below the webview RPC timeout (RPC_TIMEOUT_MS, 10s)
 * so a hung server reaches the UI as a typed ToolHiveConnectionError instead of the RPC layer's
 * untyped `Error('Timeout')`.
 */
export const REQUEST_TIMEOUT_MS = 8_000;
/**
 * POST /workloads pulls the image before answering (thv mounts it with imageRetrievalTimeout + 1m).
 * Only the background create task in api-impl calls it, never an RPC hot path.
 */
export const CREATE_TIMEOUT_MS = 7 * 60_000;

interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

interface RawRegistryServer {
  name: string;
  title?: string;
  description?: string;
  image?: string;
  repository_url?: string;
}

const enc = encodeURIComponent;

/**
 * Explicit projection: never spread RPC input (which may contain transient secret values) onto the wire.
 * Contract: ToolHive v0.79.0/v0.80.0 pkg/api/v1/workload_types.go and toolhive-core v0.0.65
 * permissions/profile.go. Network and volume mapping follows Studio's prepareCreateWorkloadData.
 * Validation and storing new secrets belong to the background create orchestrator.
 */
export function toToolHiveCreateWorkloadRequest(
  request: Omit<CreateWorkloadRequest, 'newSecrets'>,
): ToolHiveCreateWorkloadRequest {
  const wire: ToolHiveCreateWorkloadRequest = { name: request.name, image: request.image };
  if (request.group !== undefined) wire.group = request.group;
  if (request.env_vars !== undefined) wire.env_vars = { ...request.env_vars };
  if (request.transport !== undefined) wire.transport = request.transport;
  if (request.target_port !== undefined) wire.target_port = request.target_port;
  if (request.cmd_arguments !== undefined) wire.cmd_arguments = [...request.cmd_arguments];
  if (request.proxy_port !== undefined) wire.proxy_port = request.proxy_port;
  if (request.transport === 'stdio' && request.proxy_mode !== undefined) wire.proxy_mode = request.proxy_mode;
  if (request.secrets !== undefined) wire.secrets = request.secrets.map(({ name, target }) => ({ name, target }));
  if (request.volumes !== undefined) {
    wire.volumes = request.volumes.map(
      ({ host, container, accessMode }) => `${host}:${container}${accessMode === 'ro' ? ':ro' : ''}`,
    );
  }

  const network = request.networkAccess;
  if (network !== undefined) {
    wire.network_isolation = network.mode === 'proxy';
    if (network.mode === 'proxy') {
      const anywhere = network.destinations === 'anywhere';
      wire.permission_profile = {
        network: {
          outbound: {
            allow_host: anywhere ? [] : [...network.hosts],
            allow_port: anywhere ? [] : [...network.ports],
            insecure_allow_all: anywhere,
          },
        },
      };
      wire.allow_docker_gateway = network.allowHostAccess;
    } else if (network.mode === 'host') {
      wire.permission_profile = { network: { mode: 'host' } };
    }
  }
  return wire;
}

/** REST client for `thv serve` over a unix socket. Workload endpoints need no nonce header. */
export class ToolHiveRestClient {
  constructor(
    private readonly socketPath: string,
    /** Default per-request deadline (test seam). */
    private readonly timeoutMs: number = REQUEST_TIMEOUT_MS,
  ) {}

  async getHealth(timeoutMs?: number): Promise<{ nonce?: string }> {
    const res = await this.request('GET', '/health', undefined, timeoutMs);
    const nonce = res.headers['x-toolhive-nonce'];
    return { nonce: Array.isArray(nonce) ? nonce[0] : nonce };
  }

  async getVersion(timeoutMs?: number): Promise<{ version: string }> {
    return this.json(await this.request('GET', `${BASE}/version`, undefined, timeoutMs));
  }

  /**
   * Full-field workload list projection (B1-01).
   *
   * The v0.80.0 list item is a 1:1 shape of the shared `Workload` contract
   * (payload spike §2–3), so the raw parsed rows are returned untouched —
   * never narrowed, never enriched: `remote`, `status_context`,
   * `transport_type`, `proxy_mode`, `labels`, `tools`, `started_at`,
   * `created_at`, `name`, `package`, `status`, `url`, `port` and `group` all
   * cross exactly as ToolHive reports them. Auth/health are NEVER inferred
   * here, and `started_at` arrives as the zero-time sentinel on this runtime
   * (CONTRACTS.zeroTimestampSentinel) — it must survive as-is so the UI can
   * treat it as null.
   *
   * `?all=true` must stay: the default list hides non-running containers
   * (remotes surface only when running/unhealthy/auth_retrying), so stopped
   * workloads would be invisible and never restartable from the UI (spike §6).
   * This is the ONE request made here: per-workload `/status` is a separate
   * single-workload endpoint, never fanned out for list rendering. Envelope:
   * `{"workloads": [...]}`; a missing key means an empty list.
   */
  async listWorkloads(): Promise<Workload[]> {
    const data = this.json<{ workloads?: Workload[] }>(await this.request('GET', `${BASE}/workloads?all=true`));
    return data.workloads ?? [];
  }

  async getWorkloadStatus(name: string, timeoutMs?: number): Promise<{ status: string }> {
    return this.json(await this.request('GET', `${BASE}/workloads/${enc(name)}/status`, undefined, timeoutMs));
  }

  async stopWorkload(name: string, timeoutMs?: number): Promise<void> {
    await this.request('POST', `${BASE}/workloads/${enc(name)}/stop`, undefined, timeoutMs);
  }

  async restartWorkload(name: string): Promise<void> {
    await this.request('POST', `${BASE}/workloads/${enc(name)}/restart`);
  }

  /** Raw DELETE only; stop-then-delete composition lives in api-impl. */
  async deleteWorkload(name: string, timeoutMs?: number): Promise<void> {
    await this.request('DELETE', `${BASE}/workloads/${enc(name)}`, undefined, timeoutMs);
  }

  async getLogs(name: string): Promise<LogsPayload> {
    const res = await this.request('GET', `${BASE}/workloads/${enc(name)}/logs`);
    return { name, logs: res.body };
  }

  async getProxyLogs(name: string): Promise<LogsPayload> {
    const res = await this.request('GET', `${BASE}/workloads/${enc(name)}/proxy-logs`);
    return { name, logs: res.body };
  }

  async listRegistry(): Promise<RegistryServer[]> {
    const data = this.json<{ servers?: RawRegistryServer[]; remote_servers?: RawRegistryServer[] }>(
      await this.request('GET', `${BASE}/registry/default/servers`),
    );
    const metadata = (s: RawRegistryServer) => ({
      name: s.name,
      title: s.title,
      description: s.description,
      repository: s.repository_url,
    });
    const servers: RegistryServer[] = (data.servers ?? []).map(s => ({
      ...metadata(s),
      image: s.image,
    }));
    const remoteServers: RegistryServer[] = (data.remote_servers ?? []).map(s => metadata(s));
    return [...servers, ...remoteServers];
  }

  async refreshRegistry(): Promise<void> {
    await this.request('POST', `${BASE}/registry/default/refresh`);
  }

  async listSecretKeys(): Promise<string[]> {
    const data = this.json<{ keys?: { key: string }[] }>(await this.request('GET', `${BASE}/secrets/default/keys`));
    return (data.keys ?? []).map(({ key }) => key);
  }

  async createSecretKey(key: string, value: string): Promise<string> {
    const data = this.json<{ key: string }>(await this.request('POST', `${BASE}/secrets/default/keys`, { key, value }));
    return data.key;
  }

  async createWorkload(request: ToolHiveCreateWorkloadRequest): Promise<{ name: string; port: number }> {
    return this.json(await this.request('POST', `${BASE}/workloads`, request, CREATE_TIMEOUT_MS));
  }

  private json<T>(res: RawResponse): T {
    return JSON.parse(res.body) as T;
  }

  private request(
    method: string,
    path: string,
    body?: unknown,
    timeoutMs: number = this.timeoutMs,
  ): Promise<RawResponse> {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    return new Promise<RawResponse>((resolvePromise, rejectPromise) => {
      // Total deadline (not socket-idle): a server trickling bytes still times out.
      const timer = setTimeout(() => {
        rejectPromise(new ToolHiveConnectionError(this.socketPath, method, path, 'ETIMEDOUT'));
        req.destroy();
      }, timeoutMs);
      const resolve = (v: RawResponse): void => {
        clearTimeout(timer);
        resolvePromise(v);
      };
      const reject = (e: Error): void => {
        clearTimeout(timer);
        rejectPromise(e);
      };
      const headers: Record<string, string | number> = {};
      if (payload !== undefined) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(payload);
      }
      const req = http.request({ socketPath: this.socketPath, path, method, headers }, res => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('error', err => reject(this.connError(method, path, err)));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode ?? 0;
          if (status < 200 || status >= 300) {
            reject(new ToolHiveApiError(status, text, method, path));
            return;
          }
          resolve({ status, headers: res.headers, body: text });
        });
      });
      req.on('error', err => reject(this.connError(method, path, err)));
      if (payload !== undefined) req.write(payload);
      req.end();
    });
  }

  private connError(method: string, path: string, err: Error): ToolHiveConnectionError {
    const code = (err as NodeJS.ErrnoException).code ?? 'UNKNOWN';
    return new ToolHiveConnectionError(this.socketPath, method, path, code);
  }
}
