import type { Workload } from '/@shared/src/types';
import { LIVE_WORKLOADS, MOCKUP_REMOTE_UPSTREAM_URLS, MOCKUP_WORKLOADS } from './workloads';
import {
  MOCK_GROUPS,
  MOCK_REGISTRY_AUTH_CONFIGURED,
  MOCK_REGISTRY_AUTH_STATUS,
  MOCK_REGISTRY_SERVERS,
} from './registry';
import { MOCK_LOGS, MOCK_PROXY_LOGS, MOCK_SECRET_KEYS, MOCK_SERVER_INFO, type MockLogs } from './server';
import { LIVE_WORKLOAD_CONFIGS, LIVE_WORKLOAD_EXPORTS, MOCKUP_WORKLOAD_CONFIGS } from './workload-configs';

export type { MockLogs };

export type MockDataset = 'mockup' | 'live';

/** Which workload dataset a mock scenario loads ('mockup' = the locked mockup's 12 examples). */
export function mockWorkloads(dataset: MockDataset): Workload[] {
  return dataset === 'live' ? LIVE_WORKLOADS : MOCKUP_WORKLOADS;
}

export {
  LIVE_WORKLOADS,
  LIVE_WORKLOAD_CONFIGS,
  LIVE_WORKLOAD_EXPORTS,
  MOCK_GROUPS,
  MOCK_LOGS,
  MOCK_PROXY_LOGS,
  MOCK_REGISTRY_AUTH_CONFIGURED,
  MOCK_REGISTRY_AUTH_STATUS,
  MOCK_REGISTRY_SERVERS,
  MOCK_SECRET_KEYS,
  MOCK_SERVER_INFO,
  MOCKUP_REMOTE_UPSTREAM_URLS,
  MOCKUP_WORKLOADS,
  MOCKUP_WORKLOAD_CONFIGS,
};
