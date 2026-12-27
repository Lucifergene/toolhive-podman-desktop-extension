/**
 * Workload name prefill derived from a registry entry name.
 * `io.github.stacklok/time` -> `time`; keeps only workload-name-safe characters.
 * The workload name stays editable in the configure flow — this is a prefill, not a constraint.
 */
export function registryWorkloadName(name: string): string {
  const last = name.split('/').pop() ?? name;
  const safe = last.toLowerCase().replaceAll(/[^a-z0-9_-]/g, '-');
  let start = 0;
  let end = safe.length;
  while (start < end && safe[start] === '-') start++;
  while (end > start && safe[end - 1] === '-') end--;
  return safe.slice(start, end) || 'server';
}
