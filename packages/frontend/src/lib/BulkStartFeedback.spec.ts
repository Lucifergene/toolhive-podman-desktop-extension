import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { BulkStartResult, Workload } from '/@shared/src/types';
import BulkStartFeedback from './BulkStartFeedback.svelte';

afterEach(cleanup);

const w = (name: string): Workload => ({
  name,
  package: `img/${name}`,
  status: 'stopped',
  url: `http://x/${name}`,
  group: 'default',
});

function mount(props: { targets: Workload[]; results?: BulkStartResult[] }) {
  const onDismiss = vi.fn();
  render(BulkStartFeedback, {
    props: { targets: props.targets, results: props.results, onDismiss },
  });
  return { onDismiss };
}

describe('BulkStartFeedback', () => {
  test('while in flight: the mockup progress line, singularized', () => {
    mount({ targets: [w('gamma')] });

    const callout = screen.getByRole('status');
    expect(callout).toHaveTextContent('Starting 1 selected server…');
    expect(screen.getByRole('button', { name: 'Dismiss bulk start feedback' })).toBeInTheDocument();
  });

  test('plural progress line for several targets', () => {
    mount({ targets: [w('gamma'), w('delta')] });

    expect(screen.getByRole('status')).toHaveTextContent('Starting 2 selected servers…');
  });

  test('all-success run: the mockup summary and the issued — starting honesty per item', () => {
    mount({
      targets: [w('delta'), w('gamma')],
      results: [
        { name: 'delta', accepted: true },
        { name: 'gamma', accepted: true },
      ],
    });

    const callout = screen.getByRole('status');
    expect(callout).toHaveTextContent('Start requests finished: 2 accepted, 0 failed.');
    expect(callout).toHaveTextContent('delta: Start request issued — starting.');
    expect(callout).toHaveTextContent('gamma: Start request issued — starting.');
    // Accepted never claims running: the poll owns the follow-up status.
    expect(callout).toHaveTextContent(/does not prove authentication or health/);
    expect(callout).not.toHaveTextContent(/is now running/i);
  });

  test('partial failure: accepted and failed items both render, nothing is aborted', () => {
    mount({
      targets: [w('atlassian'), w('gamma')],
      results: [
        {
          name: 'atlassian',
          accepted: false,
          error: {
            status: 400,
            message: 'POST /api/v1beta/workloads/atlassian/restart failed: 400 unhealthy workload',
          },
        },
        { name: 'gamma', accepted: true },
      ],
    });

    const callout = screen.getByRole('status');
    expect(callout).toHaveTextContent('Start requests finished: 1 accepted, 1 failed.');
    // The failed item shows its displayable error message as-is, in the error tone.
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(
      'atlassian: POST /api/v1beta/workloads/atlassian/restart failed: 400 unhealthy workload',
    );
    expect(items[0]).toHaveClass('error');
    // The accepted sibling still rendered — a per-item failure never blocks the rest.
    expect(items[1]).toHaveTextContent('gamma: Start request issued — starting.');
    expect(items[1]).not.toHaveClass('error');
  });

  test('a 404 per-item failure renders its message verbatim', () => {
    mount({
      targets: [w('ghost')],
      results: [{ name: 'ghost', accepted: false, error: { status: 404, message: 'workload ghost not found' } }],
    });

    const callout = screen.getByRole('status');
    expect(callout).toHaveTextContent('Start requests finished: 0 accepted, 1 failed.');
    expect(callout).toHaveTextContent('ghost: workload ghost not found');
  });

  test('hides the honesty note when nothing was accepted', () => {
    mount({
      targets: [w('ghost')],
      results: [{ name: 'ghost', accepted: false, error: { message: 'workload ghost not found' } }],
    });

    expect(screen.getByRole('status')).not.toHaveTextContent(/does not prove authentication or health/);
  });

  test('dismiss fires once', async () => {
    const { onDismiss } = mount({
      targets: [w('gamma')],
      results: [{ name: 'gamma', accepted: true }],
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Dismiss bulk start feedback' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
