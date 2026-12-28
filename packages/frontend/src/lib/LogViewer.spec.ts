import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, test } from 'vitest';
import LogViewer from './LogViewer.svelte';

afterEach(cleanup);

describe('LogViewer', () => {
  test('renders the log lines in a labelled region', () => {
    render(LogViewer, { props: { logs: 'INFO starting\nINFO ready' } });
    const pre = screen.getByRole('region', { name: 'Log output' });
    expect(pre).toHaveTextContent('INFO starting');
    expect(pre).toHaveTextContent('INFO ready');
  });

  test('renders the empty-logs placeholder when no logs exist and no search is active', () => {
    render(LogViewer, { props: { logs: '' } });
    expect(screen.getByTestId('no-logs')).toHaveTextContent('No logs yet');
    expect(screen.queryByRole('region', { name: 'Log output' })).toBeNull();
    expect(screen.queryByTestId('no-log-matches')).toBeNull();
  });

  test('renders the no-match empty state while a search is active and nothing matches', () => {
    render(LogViewer, { props: { logs: '', filtering: true, query: 'timeout' } });
    const empty = screen.getByTestId('no-log-matches');
    expect(empty).toHaveTextContent(/no log lines match/i);
    expect(empty).toHaveTextContent('timeout');
    expect(screen.queryByTestId('no-logs')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Log output' })).toBeNull();
  });

  test('switches to the no-match state when a rerender filters every line out', async () => {
    const { rerender } = render(LogViewer, { props: { logs: 'INFO starting' } });
    await rerender({ logs: '', filtering: true, query: 'zzz' });
    expect(screen.getByTestId('no-log-matches')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Log output' })).toBeNull();
  });

  test('auto-scrolls to the bottom whenever the displayed logs change', async () => {
    const { rerender } = render(LogViewer, { props: { logs: 'line one' } });
    const pre = screen.getByRole('region', { name: 'Log output' });
    Object.defineProperty(pre, 'scrollHeight', { value: 500, configurable: true });
    await rerender({ logs: 'line one\nline two' });
    expect(pre.scrollTop).toBe(500);
  });
});
