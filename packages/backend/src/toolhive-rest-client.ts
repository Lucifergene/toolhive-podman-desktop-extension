import http from 'node:http';

import type {
  CreateWorkloadRequest,
  LogsPayload,
  RegistryAuthStatus,
  RegistryGroup,
  RegistryOAuthConfig,
  RegistryServer,
  RegistryErrorCode,
  ToolHiveCreateWorkloadRequest,
  UpdateRegistryAuthConfig,
  UpdateWorkloadRequest,
  Workload,
  WorkloadConfig,
} from '/@shared/src/types';
import {
  isRegistryErrorCode,
  ToolHiveApiError,
  ToolHiveConnectionError,
  ToolHiveRegistryError,
} from '/@shared/src/types';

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
/**
 * POST /workloads/{name}/edit is mounted in thv's long-running route class (~11 min: validation may
 * pull the image, exactly like create — B3-01 spike §1.1, workloads.go:117,133), so it cannot share
 * the 8s default deadline. Mirror of CREATE_TIMEOUT_MS semantics.
 */
export const EDIT_TIMEOUT_MS = 7 * 60_000;
/**
 * POST /registry/auth/login blocks until the user completes the host-side OAuth browser dance, which
 * can take minutes. api-impl never waits for it on the RPC hot path (kick-off + poll convention);
 * the frontend observes the outcome via getRegistryAuthStatus.
 */
export const REGISTRY_LOGIN_TIMEOUT_MS = 5 * 60_000;
/**
 * PUT /registry/default runs under the registry router's 60s middleware timeout upstream
 * (pkg/api/server.go middlewareTimeout): a remote source change probes and fetches the new
 * registry server-side (5s HTTP clients) before answering. api-impl never waits for it on the
 * RPC hot path (kick-off + poll convention, exactly like registryLogin); the frontend observes
 * the outcome via getRegistryAuthStatus.
 */
export const REGISTRY_UPDATE_TIMEOUT_MS = 60_000;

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
  tier?: 'Official' | 'Community';
  status?: 'Active' | 'Deprecated';
  tags?: string[];
  metadata?: { stars?: number; last_updated?: string };
  overview?: string;
  transport?: string;
  /** Upstream URL — present on remote entries only (F3-01 spike AC1). */
  url?: string;
}

/** One entry of GET /registry's `registries` envelope (auth + source fields per B3-01 spike §3.1). */
interface RawRegistryInfo {
  name?: string;
  auth_status?: RegistryAuthStatus['auth_status'];
  auth_type?: string;
  /** Registry source type (upstream RegistryType enum: file | url | api | default). */
  type?: NonNullable<RegistryAuthStatus['registry_type']>;
  /** Registry source: URL or file path, '' for the built-in default. */
  source?: string;
  /** Non-secret OAuth config (omitempty upstream — nil when auth_status is 'none'). */
  auth_config?: RegistryOAuthConfig;
}

const enc = encodeURIComponent;

/**
 * Registry endpoints answer errors as STRUCTURED JSON `{code, message}` (503 registry_auth_required /
 * registry_unavailable, 502 registry_legacy_format — B3-01 spike §3.1, upstream registry.go
 * RegistryAuthRequiredCode), unlike the workload API's plain-text errors. Returns the structured
 * payload only when the body really carries a known code; anything else (plain text, unknown or
 * missing code, malformed JSON) falls back to the plain ToolHiveApiError path.
 */
function parseStructuredRegistryError(body: string): { code: RegistryErrorCode; message: string } | undefined {
  try {
    const data = JSON.parse(body) as { code?: unknown; message?: unknown };
    if (isRegistryErrorCode(data?.code)) {
      return { code: data.code, message: typeof data.message === 'string' ? data.message : body };
    }
  } catch {
    // Plain-text error body (the workload API's convention): not a structured registry error.
  }
  return undefined;
}

/**
 * Explicit projection: never spread RPC input (which may contain transient secret values) onto the wire.
 * Contract: ToolHive v0.79.0/v0.80.0 pkg/api/v1/workload_types.go and toolhive-core v0.0.65
 * permissions/profile.go. Network and volume mapping follows Studio's prepareCreateWorkloadData.
 * Validation and storing new secrets belong to the background create orchestrator.
 *
 * RI: `url` maps through for remote creates ("Remote server specific fields", B3-01 §1.2) —
 * image and url are mutually exclusive on the wire; each is included only when present, so an
 * image create keeps its exact historical body and a url create carries no image.
 */
export function toToolHiveCreateWorkloadRequest(
  request: Omit<CreateWorkloadRequest, 'newSecrets'>,
): ToolHiveCreateWorkloadRequest {
  const wire: ToolHiveCreateWorkloadRequest = { name: request.name };
  if (request.image !== undefined) wire.image = request.image;
  if (request.url !== undefined) wire.url = request.url;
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
    // E0/F3-01 projection: carry the real registry payload fields the UI renders
    // (tier, status, tags, metadata, overview, transport; url on remote entries).
    // Provenance: live-captured v0.80.0 payload in
    // docs/research/2026-12-27-thv-registry-collections-spike.md (AC1/AC4).
    const metadata = (s: RawRegistryServer): RegistryServer => ({
      name: s.name,
      title: s.title,
      description: s.description,
      repository: s.repository_url,
      tier: s.tier,
      status: s.status,
      tags: s.tags,
      metadata: s.metadata,
      overview: s.overview,
      transport: s.transport,
      url: s.url,
      image: s.image,
    });
    const servers: RegistryServer[] = (data.servers ?? []).map(metadata);
    const remoteServers: RegistryServer[] = (data.remote_servers ?? []).map(metadata);
    return [...servers, ...remoteServers];
  }

  async refreshRegistry(): Promise<void> {
    await this.request('POST', `${BASE}/registry/default/refresh`);
  }

  async listSecretKeys(): Promise<string[]> {
    const data = this.json<{ keys?: { key: string }[] }>(await this.request('GET', `${BASE}/secrets/default/keys`));
    return (data.keys ?? []).map(({ key }) => key);
  }

  async createSecretKey(key: string, value: string, timeoutMs?: number): Promise<string> {
    const data = this.json<{ key: string }>(
      await this.request('POST', `${BASE}/secrets/default/keys`, { key, value }, timeoutMs),
    );
    return data.key;
  }

  /**
   * PUT /secrets/default/keys/{key} — the replace path of the default store (upstream
   * v0.80.0 pkg/api/v1/secrets.go): body is ONLY {value} (the key lives in the path),
   * 200 with {key, message} on success, 404 typed when the key does not exist. The
   * caller (api-impl.createOrUpdateSecret) owns the POST-409 fallback composition.
   */
  async updateSecretKey(key: string, value: string, timeoutMs?: number): Promise<void> {
    await this.request('PUT', `${BASE}/secrets/default/keys/${enc(key)}`, { value }, timeoutMs);
  }

  /**
   * DELETE /secrets/default/keys/{key} — verified present at upstream v0.80.0: 204
   * No Content on success, 404 typed when the key does not exist.
   */
  async deleteSecretKey(key: string, timeoutMs?: number): Promise<void> {
    await this.request('DELETE', `${BASE}/secrets/default/keys/${enc(key)}`, undefined, timeoutMs);
  }

  async createWorkload(request: ToolHiveCreateWorkloadRequest): Promise<{ name: string; port: number }> {
    return this.json(await this.request('POST', `${BASE}/workloads`, request, CREATE_TIMEOUT_MS));
  }

  /**
   * Full-replace edit (POST /workloads/{name}/edit): the request body IS the entire new run config —
   * no PATCH/merge semantics exist upstream. The name is immutable and comes from the path, never the
   * body. `network_isolation` MUST already be explicit in the caller's request (omitted ⇒ ON upstream
   * — B3-01 spike §1.2); this method passes the body through untouched. 200 `{name, port}` only proves
   * ACCEPTANCE: the stop→delete→recreate→start swap continues in the background (poll status; never
   * wait here). `proxy_port` 0/omitted preserves the existing port. 400 bad request / unknown group,
   * 404 unknown workload. Long timeout: validation may pull the image (spike §1.1).
   */
  async updateWorkload(name: string, request: UpdateWorkloadRequest): Promise<{ name: string; port: number }> {
    return this.json(await this.request('POST', `${BASE}/workloads/${enc(name)}/edit`, request, EDIT_TIMEOUT_MS));
  }

  /**
   * The GET /workloads/{name} run-config echo (a createRequest re-serialized from persisted state —
   * a COMPLETELY different schema from the list `Workload`): the canonical edit round-trip source
   * (getWorkloadConfig → mutate → updateWorkload). Secrets appear as store references only.
   */
  async getWorkloadConfig(name: string): Promise<WorkloadConfig> {
    return this.json(await this.request('GET', `${BASE}/workloads/${enc(name)}`));
  }

  /** Redacted full RunConfig (OIDC/auth-middleware secrets stripped upstream) for display only; opaque shape. */
  async exportWorkload(name: string): Promise<unknown> {
    return this.json(await this.request('GET', `${BASE}/workloads/${enc(name)}/export`));
  }

  /**
   * Groups never list their workloads: membership is derived from each workload's `group` field
   * (B3-01 spike §2.1). `registered_clients` is normalized defensively in case upstream ever omits
   * it (the live probe always carried it; only plugins/skills are documented omitempty).
   */
  async listGroups(): Promise<RegistryGroup[]> {
    const data = this.json<{ groups?: RegistryGroup[] }>(await this.request('GET', `${BASE}/groups`));
    return (data.groups ?? []).map(group => ({ ...group, registered_clients: group.registered_clients ?? [] }));
  }

  /** POST /groups `{name}` → 201 `{name}`; a duplicate name rejects 409 (typed). */
  async createGroup(name: string): Promise<{ name: string }> {
    return this.json(await this.request('POST', `${BASE}/groups`, { name }));
  }

  /**
   * DELETE /groups/{name}?with-workloads=true|false → 204. false moves member workloads to the
   * `default` group; true deletes them. Deleting `default` itself rejects 400 (typed) — gate it off
   * in the UI (CONTRACTS.protectedGroupName).
   */
  async deleteGroup(name: string, withWorkloads: boolean): Promise<void> {
    await this.request('DELETE', `${BASE}/groups/${enc(name)}?with-workloads=${withWorkloads}`);
  }

  /**
   * Registry auth state of the thv SERVER (browse-private-registry auth; distinct from workload
   * auth). GET /registry carries `registries[0].auth_status` (none|configured|authenticated) and
   * `auth_type` ('oauth' when configured, '' when none — B3-01 spike §3.1), plus — since the RG
   * configure story — the registry source fields the Settings tab displays: name, type
   * (CONTRACTS.registryTypes), source ('' for the built-in default) and the non-secret
   * `auth_config` (omitempty upstream, so absent means "not configured"). A missing envelope
   * entry reads as "no auth" with no source fields, mirroring the `?? []` fallbacks of the
   * other list endpoints.
   */
  async getRegistryAuthStatus(): Promise<RegistryAuthStatus> {
    const data = this.json<{ registries?: RawRegistryInfo[] }>(await this.request('GET', `${BASE}/registry`));
    const registry = data.registries?.[0];
    return {
      auth_status: registry?.auth_status ?? 'none',
      auth_type: registry?.auth_type ?? '',
      ...(registry?.name !== undefined && { registry_name: registry.name }),
      ...(registry?.type !== undefined && { registry_type: registry.type }),
      ...(registry?.source !== undefined && { registry_source: registry.source }),
      ...(registry?.auth_config !== undefined && { auth_config: { ...registry.auth_config } }),
    };
  }

  /**
   * Interactive OAuth login (serve mode): the flow runs server-side and opens a browser on the HOST,
   * so the POST stays open until the user completes the dance — hence REGISTRY_LOGIN_TIMEOUT_MS, not
   * the 8s default. Resolves `{status:'authenticated'}` on 200; 400 typed when OAuth is not
   * configured. api-impl applies kick-off semantics on top of this.
   */
  async registryLogin(): Promise<{ status: 'authenticated' }> {
    return this.json(await this.request('POST', `${BASE}/registry/auth/login`, undefined, REGISTRY_LOGIN_TIMEOUT_MS));
  }

  /** Clears cached registry tokens; resolves `{status:'logged_out'}` on 200. */
  async registryLogout(): Promise<{ status: 'logged_out' }> {
    return this.json(await this.request('POST', `${BASE}/registry/auth/logout`));
  }

  /**
   * Configures the default registry (PUT /registry/default, RG story — upstream
   * UpdateRegistryRequest, B3-01 spike §3.1). The body passes through UNTOUCHED and SPARSE:
   * upstream reads field presence (pointers), so only the fields the caller set cross the
   * wire — no source field means reset-to-default, no `auth` means CLEAR the OAuth config.
   * The registry name is fixed (`default`, the only registry at v0.80.0) and lives in the
   * path. A remote source change validates server-side (probe + fetch, up to the 60s route
   * timeout) — hence REGISTRY_UPDATE_TIMEOUT_MS, not the 8s default; api-impl applies
   * kick-off semantics on top of this. Errors from this handler are plain text (400 invalid
   * request / missing auth.issuer or client_id, 403 policy, 502 invalid registry, 504
   * unreachable) and hydrate typed; structured {code} bodies hydrate registry-scoped.
   */
  async updateRegistryConfig(request: UpdateRegistryAuthConfig): Promise<{ type: string }> {
    return this.json(await this.request('PUT', `${BASE}/registry/default`, request, REGISTRY_UPDATE_TIMEOUT_MS));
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
            reject(this.errorFromResponse(method, path, status, text));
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

  /**
   * Registry endpoints answer errors as structured JSON `{code, message}` (B3-01 spike §3.1), unlike
   * the plain-text workload API: hydrate those to ToolHiveRegistryError so the frontend can branch on
   * `code`. Scoped to /registry paths only — every other error (including plain-text registry bodies
   * and non-registry endpoints) keeps the existing ToolHiveApiError contract unchanged.
   */
  private errorFromResponse(
    method: string,
    path: string,
    status: number,
    body: string,
  ): ToolHiveApiError | ToolHiveRegistryError {
    if (path.startsWith(`${BASE}/registry`)) {
      const structured = parseStructuredRegistryError(body);
      if (structured) return new ToolHiveRegistryError(structured.code, status, structured.message);
    }
    return new ToolHiveApiError(status, body, method, path);
  }

  private connError(method: string, path: string, err: Error): ToolHiveConnectionError {
    const code = (err as NodeJS.ErrnoException).code ?? 'UNKNOWN';
    return new ToolHiveConnectionError(this.socketPath, method, path, code);
  }
}
