import type {
  CreateWorkloadRequest,
  LogsPayload,
  RegistryServer,
  ServerInfo,
  VolumePathSelectionResult,
  Workload,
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
