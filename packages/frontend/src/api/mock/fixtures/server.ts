import type { CreateStatus, LogsPayload, ServerInfo } from '/@shared/src/types';

/**
 * Server-state fixtures for the mock client, shaped on the live v0.80.0 probes:
 * thvVersion v0.80.0, all capabilities advertised true at that version
 * (packages/secrets/volumes/networkProfiles/podmanHostAccess + the S1 surface:
 * workloadEdit/groups/remoteAuth/registryAuth), and the secret keys observed live
 * (the github workload stores a GITHUB_PERSONAL_ACCESS_TOKEN reference).
 */
export const MOCK_SERVER_INFO: ServerInfo = {
  mode: 'spawned',
  thvVersion: 'v0.80.0',
  pid: 1565,
  capabilities: {
    packages: true,
    secrets: true,
    volumes: true,
    networkProfiles: true,
    podmanHostAccess: true,
    workloadEdit: true,
    groups: true,
    remoteAuth: true,
    registryAuth: true,
  },
};

/** Secret-store keys visible on the live machine (names only; values never cross the RPC). */
export const MOCK_SECRET_KEYS: string[] = ['github'];

export type MockLogs = LogsPayload;

const GITHUB_LOG_LINES = `{"level":"info","msg":"GitHub MCP Server starting","version":"2.2.0"}
{"level":"info","msg":"tools enabled: create_issue, get_issue, list_pull_requests, search_repositories"}
{"level":"info","msg":"listening on :13700"}
{"level":"info","msg":"MCP server ready"}
`;

const GITHUB_PROXY_LOG_LINES = `{"level":"info","msg":"proxy listening","port":13700,"transport":"streamable-http"}
{"level":"debug","msg":"request","method":"POST","path":"/mcp"}
{"level":"debug","msg":"response","status":200}
`;

/** Log fixtures keyed by workload name; other names get a generic entry. */
export const MOCK_LOGS: Record<string, MockLogs> = {
  github: { name: 'github', logs: GITHUB_LOG_LINES },
};

export const MOCK_PROXY_LOGS: Record<string, MockLogs> = {
  github: { name: 'github', logs: GITHUB_PROXY_LOG_LINES },
};

/** A pending create entry the scenario can pre-load (see MockScenario.creates). */
export const mockCreateStatus = (name: string, state: CreateStatus['state'], error?: string): CreateStatus => ({
  name,
  state,
  error,
});
