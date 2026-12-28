import { describe, expect, test } from 'vitest';
import { assertCreateReference } from './create-workload';

/**
 * RI: the create contract's exactly-one-of rule. `image` creates a container/package workload,
 * `url` a remote one (the thv createRequest's "Remote server specific fields", B3-01 §1.2).
 * The rule must surface as a typed rejection BEFORE any create side effect — never a silent
 * fallback from one reference to the other.
 */
describe('assertCreateReference', () => {
  test('accepts an image-only create (container/package)', () => {
    expect(() => assertCreateReference({ image: 'mcp/fetch:latest' })).not.toThrow();
    expect(() => assertCreateReference({ image: 'npx://mcp-server-fetch', url: undefined })).not.toThrow();
  });

  test('accepts a url-only create (remote; no image needed)', () => {
    expect(() => assertCreateReference({ url: 'https://mcp.exa.ai/mcp' })).not.toThrow();
    expect(() => assertCreateReference({ image: undefined, url: 'https://mcp.exa.ai/mcp' })).not.toThrow();
  });

  test('rejects a create carrying both image and url', () => {
    expect(() => assertCreateReference({ image: 'mcp/fetch', url: 'https://mcp.example.test/mcp' })).toThrow(
      'Workload create needs exactly one reference: send either image or url, not both.',
    );
  });

  test('rejects a create carrying neither image nor url', () => {
    expect(() => assertCreateReference({})).toThrow(
      'Workload create needs exactly one reference: an image (container/package) or a url (remote server).',
    );
  });

  test('treats empty strings as absent references', () => {
    expect(() => assertCreateReference({ image: '', url: '' })).toThrow(/exactly one reference/);
    expect(() => assertCreateReference({ image: '', url: 'https://mcp.example.test/mcp' })).not.toThrow();
    expect(() => assertCreateReference({ image: 'mcp/fetch', url: '' })).not.toThrow();
  });
});
