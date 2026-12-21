import type { ToolHiveApi } from '/@shared/src/toolhive-api';
import {
  ToolHiveNoServerError,
  type CreateStatus,
  type CreateWorkloadRequest,
  type LogsPayload,
  type RegistryServer,
  type ServerInfo,
  type Workload,
} from '/@shared/src/types';
import type { ServerManager } from './server-manager';
import type { InstallPhase } from './thv-installer';
import { REQUEST_TIMEOUT_MS, toToolHiveCreateWorkloadRequest, type ToolHiveRestClient } from './toolhive-rest-client';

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

const errMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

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
  /** Background creates keyed by workload name (pending + failed); merged into getServerInfo(). */
  private readonly creates = new Map<string, CreateStatus>();

  constructor(options: ToolHiveApiImplOptions) {
    this.installer = options.installer;
    this.manager = options.manager;
    this.configProvider = options.configProvider;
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
      // Reject before REST or retained status until background secret storage is implemented.
      if (request.newSecrets?.length) throw new Error('Creating new secrets is not available yet.');
      const wireRequest = toToolHiveCreateWorkloadRequest(request);
      const { name } = request;
      if (this.creates.get(name)?.state === 'creating') {
        throw new Error(`workload ${name} is already being created`);
      }
      const entry: CreateStatus = { name, state: 'creating' };
      this.creates.set(name, entry);
      c.createWorkload(wireRequest).then(
        () => {
          if (this.creates.get(name) === entry) this.creates.delete(name);
        },
        err => {
          if (this.creates.get(name) === entry)
            this.creates.set(name, { name, state: 'failed', error: errMessage(err) });
        },
      );
      return { name };
    });
  }

  async dismissCreate(name: string): Promise<void> {
    if (this.creates.get(name)?.state === 'failed') this.creates.delete(name);
  }

  async getServerInfo(): Promise<ServerInfo> {
    const base = this.manager.getInfo();
    const info: ServerInfo = this.creates.size
      ? { ...base, creates: [...this.creates.values()].map(c => ({ ...c })) }
      : base;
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
