import http from 'node:http';

import type { CreateWorkloadRequest, LogsPayload, RegistryServer, Workload } from '/@shared/src/types';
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

/** REST client for `thv serve` over a unix socket. Workload endpoints need no nonce header. */
export class ToolHiveRestClient {
  constructor(
    private readonly socketPath: string,
    /** Default per-request deadline (test seam). */
    private readonly timeoutMs: number = REQUEST_TIMEOUT_MS,
  ) {}

  async getHealth(): Promise<{ nonce?: string }> {
    const res = await this.request('GET', '/health');
    const nonce = res.headers['x-toolhive-nonce'];
    return { nonce: Array.isArray(nonce) ? nonce[0] : nonce };
  }

  async getVersion(): Promise<{ version: string }> {
    return this.json(await this.request('GET', `${BASE}/version`));
  }

  async listWorkloads(): Promise<Workload[]> {
    // all=true, otherwise thv returns only running workloads and stopped ones
    // are invisible in the UI (and can never be restarted from it).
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
    const data = this.json<{ servers?: RawRegistryServer[] }>(
      await this.request('GET', `${BASE}/registry/default/servers`),
    );
    return (data.servers ?? []).map(s => ({
      name: s.name,
      title: s.title,
      description: s.description,
      image: s.image,
      repository: s.repository_url,
    }));
  }

  async createWorkload(request: CreateWorkloadRequest): Promise<{ name: string; port: number }> {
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
