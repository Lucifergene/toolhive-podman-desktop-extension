import {
  ToolHiveApiError,
  type CreateWorkloadRequest,
  type ToolHiveCapabilities,
  type WorkloadSecretReference,
} from '/@shared/src/types';
import type { ToolHiveRestClient } from './toolhive-rest-client';

const VERSION_FLOOR = [0, 79, 0] as const;
const PODMAN_HOST_ACCESS_VERSION = [0, 80, 0] as const;
const TOOLHIVE_ERROR_BODY_SNIPPET_MAX = 200;

/**
 * ToolHive v0.79.0's workload API documents package create, secret references,
 * volumes and network profiles. Its allow_docker_gateway docs only cover Docker;
 * v0.80.0 explicitly adds Podman gateway/host-interface support.
 *
 * Sources:
 * - https://github.com/stacklok/toolhive/blob/v0.79.0/docs/server/docs.go
 * - https://github.com/stacklok/toolhive/blob/v0.79.0/pkg/api/v1/secrets.go
 * - https://github.com/stacklok/toolhive/blob/v0.80.0/docs/server/docs.go
 */
export function getToolHiveCapabilities(version?: string): ToolHiveCapabilities {
  const parsed = parseVersion(version);
  if (!parsed) return allCapabilities(false);

  return {
    packages: compareVersion(parsed, VERSION_FLOOR) >= 0,
    secrets: compareVersion(parsed, VERSION_FLOOR) >= 0,
    volumes: compareVersion(parsed, VERSION_FLOOR) >= 0,
    networkProfiles: compareVersion(parsed, VERSION_FLOOR) >= 0,
    podmanHostAccess: compareVersion(parsed, PODMAN_HOST_ACCESS_VERSION) >= 0,
  };
}

function allCapabilities(value: boolean): ToolHiveCapabilities {
  return {
    packages: value,
    secrets: value,
    volumes: value,
    networkProfiles: value,
    podmanHostAccess: value,
  };
}

function parseVersion(version?: string): [number, number, number] | undefined {
  if (!version) return undefined;
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!match) return undefined;
  const parsed = match.slice(1, 4).map(Number);
  if (parsed.some(part => !Number.isSafeInteger(part))) return undefined;
  return parsed as [number, number, number];
}

function compareVersion(left: readonly number[], right: readonly number[]): number {
  for (let index = 0; index < right.length; index++) {
    if (left[index] !== right[index]) return left[index]! - right[index]!;
  }
  return 0;
}

/** Stores submitted values sequentially and returns only the ToolHive-facing references. */
export async function prepareNewSecrets(
  client: Pick<ToolHiveRestClient, 'listSecretKeys' | 'createSecretKey'>,
  newSecrets: NonNullable<CreateWorkloadRequest['newSecrets']> = [],
): Promise<WorkloadSecretReference[]> {
  if (newSecrets.length === 0) return [];

  const knownKeys = new Set(await client.listSecretKeys());
  const references: WorkloadSecretReference[] = [];
  for (const { name, target, value } of newSecrets) {
    const key = nextAvailableKey(name, knownKeys);
    const storedKey = await client.createSecretKey(key, value);
    knownKeys.add(key);
    knownKeys.add(storedKey);
    references.push({ name: storedKey, target });
  }
  return references;
}

function nextAvailableKey(requestedKey: string, knownKeys: Set<string>): string {
  if (!knownKeys.has(requestedKey)) return requestedKey;
  let suffix = 2;
  while (knownKeys.has(`${requestedKey}_${suffix}`)) suffix++;
  return `${requestedKey}_${suffix}`;
}

/** Converts any echoed submitted value in an upstream error into a safe placeholder. */
export function safeCreateError(err: unknown, submittedValues: readonly string[]): string {
  const redact = (text: string): string =>
    [...new Set(submittedValues.filter(Boolean))]
      .sort((left, right) => right.length - left.length)
      .reduce((safeText, value) => safeText.split(value).join('[redacted]'), text);

  if (err instanceof ToolHiveApiError) {
    const prefix = redact(`${err.method} ${err.path} failed: ${err.status} `);
    const safeBody = redact(err.body).slice(0, TOOLHIVE_ERROR_BODY_SNIPPET_MAX);
    return `${prefix}${safeBody}`;
  }

  const message = err instanceof Error ? err.message : String(err);
  return redact(message);
}
