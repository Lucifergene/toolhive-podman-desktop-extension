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
import type { InstallPhase } from './thv-installer';
import type { ToolHiveRestClient } from './toolhive-rest-client';

export interface ToolHiveApiImplOptions {
  manager: ServerManager;
  /** Wired to extensionApi.configuration in extension.ts; absent => empty section / no-op update. */
  configProvider?: {
    get(section: string): Promise<Record<string, unknown>>;
    update(section: string, values: Record<string, unknown>): Promise<void>;
  };
  /** Background installer for the thv binary (a ThvInstaller in production). */
  installer?: { install(onPhase?: (phase: InstallPhase) => void): Promise<string> };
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

  /**
   * Install state is installer-scoped, not server-scoped, so it lives here (not in ServerManager)
   * and is merged into getServerInfo().
   */
  private installState: ServerInfo['installState'];
  private installError: string | undefined;
  private readonly installer: ToolHiveApiImplOptions['installer'];

  constructor(options: ToolHiveApiImplOptions) {
    this.installer = options.installer;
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
    const info = this.manager.getInfo();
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
        this.installError = err instanceof Error ? err.message : String(err);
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
