import type { ToolHiveApi } from '/@shared/src/toolhive-api';
import {
  ToolHiveNoServerError,
  type CreateWorkloadRequest,
  type LogsPayload,
  type RegistryServer,
  type ServerInfo,
  type Workload,
} from '/@shared/src/types';
import type { ServerManager } from './server-manager';
import type { ToolHiveRestClient } from './toolhive-rest-client';

export interface ToolHiveApiImplOptions {
  manager: ServerManager;
  /** Wired to extensionApi.configuration in Task 12; absent => empty section / no-op update. */
  configProvider?: {
    get(): Promise<Record<string, unknown>>;
    update(values: Record<string, unknown>): Promise<void>;
  };
}

/** MessageProxy flattens Error instances to strings, so reject with the plain serializable envelope. */
function toEnvelope(err: unknown): unknown {
  if (err && typeof (err as { toJSON?: unknown }).toJSON === 'function') {
    return (err as { toJSON(): unknown }).toJSON();
  }
  if (err instanceof Error) return { name: err.name, message: err.message };
  return err;
}

export class ToolHiveApiImpl implements ToolHiveApi {
  private readonly manager: ServerManager;
  private readonly configProvider: ToolHiveApiImplOptions['configProvider'];
  private lastInfo: ServerInfo | undefined;

  constructor(options: ToolHiveApiImplOptions) {
    this.manager = options.manager;
    this.configProvider = options.configProvider;
  }

  private async withClient<T>(fn: (client: ToolHiveRestClient) => Promise<T>): Promise<T> {
    try {
      const client = this.manager.getClient();
      if (!client) throw new ToolHiveNoServerError();
      return await fn(client);
    } catch (err) {
      throw toEnvelope(err);
    }
  }

  getWorkloads(): Promise<Workload[]> {
    return this.withClient(c => c.listWorkloads());
  }

  getWorkloadStatus(name: string): Promise<{ status: string }> {
    return this.withClient(c => c.getWorkloadStatus(name));
  }

  stopWorkload(name: string): Promise<void> {
    return this.withClient(c => c.stopWorkload(name));
  }

  startWorkload(name: string): Promise<void> {
    return this.withClient(c => c.restartWorkload(name));
  }

  restartWorkload(name: string): Promise<void> {
    return this.withClient(c => c.restartWorkload(name));
  }

  deleteWorkload(name: string): Promise<{ stopIssued: boolean }> {
    return this.withClient(async c => {
      const { status } = await c.getWorkloadStatus(name);
      if (status === 'stopped') {
        await c.deleteWorkload(name);
        return { stopIssued: false };
      }
      await c.stopWorkload(name);
      return { stopIssued: true };
    });
  }

  finalizeDelete(name: string): Promise<void> {
    return this.withClient(c => c.deleteWorkload(name));
  }

  getLogs(name: string): Promise<LogsPayload> {
    return this.withClient(c => c.getLogs(name));
  }

  getProxyLogs(name: string): Promise<LogsPayload> {
    return this.withClient(c => c.getProxyLogs(name));
  }

  listRegistry(): Promise<RegistryServer[]> {
    return this.withClient(c => c.listRegistry());
  }

  async searchRegistry(query: string): Promise<RegistryServer[]> {
    const all = await this.listRegistry();
    const q = query.toLowerCase();
    return all.filter(s => [s.name, s.title, s.description].some(f => f?.toLowerCase().includes(q)));
  }

  createWorkload(request: CreateWorkloadRequest): Promise<{ name: string }> {
    return this.withClient(async c => {
      const res = await c.createWorkload(request);
      return { name: res.name };
    });
  }

  async getServerInfo(): Promise<ServerInfo> {
    if (this.lastInfo && (this.lastInfo.mode !== 'none' || !this.manager.getClient())) {
      return this.lastInfo;
    }
    return this.manager.getClient() ? { mode: 'discovered' } : { mode: 'none' };
  }

  async startServer(): Promise<{ starting: true }> {
    // Fire and forget: the spawn/health window (up to 15s) runs in the background; frontend polls getServerInfo.
    this.manager.ensureServer({ manual: true }).then(
      info => {
        this.lastInfo = info;
      },
      err => {
        this.lastInfo = { mode: 'none', lastError: err instanceof Error ? err.message : String(err) };
      },
    );
    return { starting: true };
  }

  async getConfiguration(): Promise<Record<string, unknown>> {
    return this.configProvider ? this.configProvider.get() : {};
  }

  async updateConfiguration(values: Record<string, unknown>): Promise<void> {
    await this.configProvider?.update(values);
  }
}
