import http from 'node:http';

import type { CreateWorkloadRequest, LogsPayload, RegistryServer, Workload } from '/@shared/src/types';
import { ToolHiveApiError, ToolHiveConnectionError } from '/@shared/src/types';

const BASE = '/api/v1beta';
const REQUEST_TIMEOUT_MS = 10_000;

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
  constructor(private readonly socketPath: string) {}

  async getHealth(): Promise<{ nonce?: string }> {
    const res = await this.request('GET', '/health');
    const nonce = res.headers['x-toolhive-nonce'];
    return { nonce: Array.isArray(nonce) ? nonce[0] : nonce };
  }

  async getVersion(): Promise<{ version: string }> {
    return this.json(await this.request('GET', `${BASE}/version`));
  }

  async listWorkloads(): Promise<Workload[]> {
    const data = this.json<{ workloads?: Workload[] }>(await this.request('GET', `${BASE}/workloads`));
    return data.workloads ?? [];
  }

  async getWorkloadStatus(name: string): Promise<{ status: string }> {
    return this.json(await this.request('GET', `${BASE}/workloads/${enc(name)}/status`));
  }

  async stopWorkload(name: string): Promise<void> {
    await this.request('POST', `${BASE}/workloads/${enc(name)}/stop`);
  }

  async restartWorkload(name: string): Promise<void> {
    await this.request('POST', `${BASE}/workloads/${enc(name)}/restart`);
  }

  /** Raw DELETE only; stop-then-delete composition lives in api-impl. */
  async deleteWorkload(name: string): Promise<void> {
    await this.request('DELETE', `${BASE}/workloads/${enc(name)}`);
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
    return this.json(await this.request('POST', `${BASE}/workloads`, request));
  }

  private json<T>(res: RawResponse): T {
    return JSON.parse(res.body) as T;
  }

  private request(method: string, path: string, body?: unknown): Promise<RawResponse> {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    return new Promise<RawResponse>((resolve, reject) => {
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
      req.setTimeout(REQUEST_TIMEOUT_MS, () => {
        req.destroy();
        reject(new ToolHiveConnectionError(this.socketPath, method, path, 'ETIMEDOUT'));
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
