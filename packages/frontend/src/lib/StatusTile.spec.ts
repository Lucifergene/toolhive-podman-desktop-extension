import '@testing-library/jest-dom/vitest';
import { cleanup, render } from '@testing-library/svelte';
import { afterEach, describe, expect, test } from 'vitest';
import StatusTile from './StatusTile.svelte';

/**
 * D06 unit contract of the shared status tile: exact backend statuses map
 * onto the native StatusIcon state families — green filled exactly for
 * `running`, the host ERROR role (R01) for `error`, degraded filled for the
 * remaining advisory WARNING_STATUSES, the native in-flight spinner for
 * transitions, neutral outline for everything else. VISUAL MAPPING ONLY: the
 * tile never remaps a status; the title carries the exact formatted status
 * string. (The row and detail-header integrations are covered by
 * serverTableNameCell.spec.ts and WorkloadDetail.spec.ts.)
 */

function tile(status: string, size?: number): HTMLElement {
  render(StatusTile, {
    props: { status, 'data-testid': 'tile', ...(size !== undefined ? { size } : {}) },
  });
  return document.querySelector('[data-testid="tile"]') as HTMLElement;
}

afterEach(cleanup);

describe('StatusTile state roles (D06)', () => {
  test('running is the only green filled tile, titled with the exact status', () => {
    const el = tile('running');
    expect(el).toHaveClass('status-tile-solid', 'status-tile-running');
    expect(el).not.toHaveClass('status-tile-degraded');
    expect(el).not.toHaveClass('status-tile-error');
    expect(el).toHaveAttribute('title', 'running');
    expect(el.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  test('error takes the distinct host error role, never the degraded amber (R01)', () => {
    const el = tile('error');
    expect(el).toHaveClass('status-tile-solid', 'status-tile-error');
    expect(el).not.toHaveClass('status-tile-running');
    expect(el).not.toHaveClass('status-tile-degraded');
    // The title keeps the exact formatted status, never the role name.
    expect(el).toHaveAttribute('title', 'error');
  });

  test.each(['unhealthy', 'unknown', 'unauthenticated', 'policy_stopped'])(
    'advisory status %s gets the degraded filled tile, distinct from the error role',
    status => {
      const el = tile(status);
      expect(el).toHaveClass('status-tile-solid', 'status-tile-degraded');
      expect(el).not.toHaveClass('status-tile-running');
      expect(el).not.toHaveClass('status-tile-error');
      // The title keeps the exact formatted status, never the role name.
      expect(el).toHaveAttribute('title', status.replaceAll('_', ' '));
    },
  );

  test.each(['starting', 'stopping', 'removing'])(
    'transition %s renders the in-flight spinner on a neutral outline, never green',
    status => {
      const el = tile(status);
      expect(el).toHaveClass('status-tile-outline');
      expect(el).not.toHaveClass('status-tile-running');
      expect(el).not.toHaveClass('status-tile-degraded');
      expect(el).not.toHaveClass('status-tile-error');
      expect(el.querySelector('[role="status"]')).not.toBeNull();
    },
  );

  test.each(['stopped', 'auth_retrying'])('inactive status %s is a neutral outline with the MCP glyph', status => {
    const el = tile(status);
    expect(el).toHaveClass('status-tile-outline');
    expect(el).not.toHaveClass('status-tile-running');
    expect(el).not.toHaveClass('status-tile-degraded');
    expect(el).not.toHaveClass('status-tile-error');
    expect(el.querySelector('[role="status"]')).toBeNull();
    expect(el.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  test('an unknown future status falls back to the neutral outline without inventing a role', () => {
    const el = tile('something-new');
    expect(el).toHaveClass('status-tile-outline');
    expect(el).not.toHaveClass('status-tile-running');
    expect(el).not.toHaveClass('status-tile-degraded');
    expect(el).not.toHaveClass('status-tile-error');
    expect(el).toHaveAttribute('title', 'something-new');
  });

  test('the glyph size follows the size prop (20px rows, 24px detail header)', () => {
    const row = tile('running');
    expect(row.querySelector('svg')).toHaveAttribute('width', '20');
    cleanup();
    const detail = tile('running', 24);
    expect(detail.querySelector('svg')).toHaveAttribute('width', '24');
  });
});
