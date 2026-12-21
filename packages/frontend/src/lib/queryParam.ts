/**
 * Normalize one tinro query-string value into a plain decoded string.
 *
 * tinro parses the query itself (`split('&')` / `split('=')`) and never calls
 * `decodeURIComponent`, so a value written with `encodeURIComponent` — as
 * Registry.svelte does for image refs — arrives still percent-encoded. It also
 * yields `true` for a bare key (`?image`) and a string[] when a raw value
 * contains a comma, so the shape is not guaranteed to be a string either.
 */
export function queryParam(raw: unknown): string {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first !== 'string') return '';
  try {
    return decodeURIComponent(first);
  } catch {
    // Malformed encoding (a lone '%', a truncated escape). The raw text is a
    // better guess than throwing out of a route render.
    return first;
  }
}
