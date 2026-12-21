import { describe, expect, test } from 'vitest';
import { queryParam } from './queryParam';

describe('queryParam', () => {
  // tinro's query parser splits on '&' and '=' but never calls decodeURIComponent,
  // so values written with encodeURIComponent arrive still-encoded. Registry.svelte
  // links to /run?image=<encoded>, so without decoding the Run form receives
  // "ghcr.io%2Fstacklok%2F..." and the create POST fails with 500.
  test('decodes a percent-encoded container image reference', () => {
    expect(queryParam('ghcr.io%2Fstacklok%2Fdockyard%2Fnpx%2Fpinecone-mcp%3A0.3.0')).toBe(
      'ghcr.io/stacklok/dockyard/npx/pinecone-mcp:0.3.0',
    );
  });

  test('decodes encoded separators that would otherwise break the query string', () => {
    expect(queryParam('a%26b%3Dc%2Cd')).toBe('a&b=c,d');
  });

  test('leaves an already-plain value untouched', () => {
    expect(queryParam('server-memory')).toBe('server-memory');
  });

  test('returns empty string for missing values', () => {
    expect(queryParam(undefined)).toBe('');
    // queryParam takes unknown and must survive null; asserting that needs the literal.
    // eslint-disable-next-line no-null/no-null
    expect(queryParam(null)).toBe('');
  });

  // tinro yields `true` for a bare key ("?image") and an array when an
  // unencoded value contains a comma. Neither is a string, and handing one to
  // the form would throw on .trim().
  test('normalizes tinro non-string shapes', () => {
    expect(queryParam(true)).toBe('');
    expect(queryParam(['a%2Fb', 'c'])).toBe('a/b');
    expect(queryParam([])).toBe('');
  });

  // A lone '%' is not valid percent-encoding; decodeURIComponent throws URIError.
  test('falls back to the raw value when it is not valid encoding', () => {
    expect(queryParam('100%')).toBe('100%');
    expect(queryParam('%E0%A4%A')).toBe('%E0%A4%A');
  });
});
