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
 * Version floor for the S1 redesign surfaces this backend advertises: workload edit
 * (POST /workloads/{name}/edit), groups CRUD, remote-workload auth (oauth_config on
 * create/edit) and registry auth (status/login/logout). All four verified at v0.80.0
 * by the B3-01 spike; no lower bound was established (same situation as podmanHostAccess).
 *
 * Source: docs/research/2026-12-27-thv-edit-groups-remote-auth-spike.md §4.
 */
const REDESIGN_SURFACES_VERSION = [0, 80, 0] as const;

/**
 * ToolHive v0.79.0's workload API documents package create, secret references,
 * volumes and network profiles. Its allow_docker_gateway docs only cover Docker;
 * v0.80.0 explicitly adds Podman gateway/host-interface support.
 *
 * Sources:
 * - https://github.com/stacklok/toolhive/blob/v0.79.0/docs/server/docs.go
 * - https://github.com/stacklok/toolhive/blob/v0.79.0/pkg/api/v1/secrets.go
 * - https://github.com/stacklok/toolhive/blob/v0.80.0/docs/server/docs.go
 * - B3-01 spike (edit/groups/remote-auth, all at v0.80.0), see REDESIGN_SURFACES_VERSION.
 */
export function getToolHiveCapabilities(version?: string): ToolHiveCapabilities {
  const parsed = parseVersion(version);
  if (!parsed) return allCapabilities(false);

  const redesignSurfaces = compareVersion(parsed, REDESIGN_SURFACES_VERSION) >= 0;
  return {
    packages: compareVersion(parsed, VERSION_FLOOR) >= 0,
    secrets: compareVersion(parsed, VERSION_FLOOR) >= 0,
    volumes: compareVersion(parsed, VERSION_FLOOR) >= 0,
    networkProfiles: compareVersion(parsed, VERSION_FLOOR) >= 0,
    podmanHostAccess: compareVersion(parsed, PODMAN_HOST_ACCESS_VERSION) >= 0,
    workloadEdit: redesignSurfaces,
    groups: redesignSurfaces,
    remoteAuth: redesignSurfaces,
    registryAuth: redesignSurfaces,
  };
}

function allCapabilities(value: boolean): ToolHiveCapabilities {
  return {
    packages: value,
    secrets: value,
    volumes: value,
    networkProfiles: value,
    podmanHostAccess: value,
    workloadEdit: value,
    groups: value,
    remoteAuth: value,
    registryAuth: value,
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

/**
 * Exactly-one-of create-reference validation (RI): `image` creates a container/package workload,
 * `url` a remote one (the thv createRequest's "Remote server specific fields", B3-01 §1.2 —
 * upstream builds remote auth from the url server-side, so remote creates need no image).
 * Rejects both-set and neither-set requests BEFORE any create side effect (secrets storage,
 * creates[] entry, REST call); never falls back from one reference to the other. Empty strings
 * count as absent.
 */
export function assertCreateReference(request: Pick<CreateWorkloadRequest, 'image' | 'url'>): void {
  const hasImage = !!request.image;
  const hasUrl = !!request.url;
  if (hasImage && hasUrl) {
    throw new Error('Workload create needs exactly one reference: send either image or url, not both.');
  }
  if (!hasImage && !hasUrl) {
    throw new Error(
      'Workload create needs exactly one reference: an image (container/package) or a url (remote server).',
    );
  }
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
