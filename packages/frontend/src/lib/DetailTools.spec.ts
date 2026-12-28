import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, test } from 'vitest';
import DetailTools from './DetailTools.svelte';

afterEach(cleanup);

describe('DetailTools', () => {
  test('absent filter renders the honest empty state: no filter means all tools exposed', () => {
    render(DetailTools, { props: { tools: undefined } });
    expect(screen.getByTestId('tools-empty-state')).toHaveTextContent(
      'No tool filter configured — this server exposes all its tools.',
    );
    // The honesty note renders in every state.
    expect(screen.getByTestId('tools-honesty-note')).toBeInTheDocument();
  });

  test('an explicitly empty filter array is also "no filter configured"', () => {
    render(DetailTools, { props: { tools: [] } });
    expect(screen.getByTestId('tools-empty-state')).toHaveTextContent('exposes all its tools');
    expect(screen.queryByTestId('tools-filter-list')).toBeNull();
  });

  test('renders the configured filter entries verbatim, never inventing an inventory', () => {
    render(DetailTools, { props: { tools: ['list_pods', 'get_resource'] } });
    const list = screen.getByTestId('tools-filter-list');
    expect(list).toHaveTextContent('list_pods');
    expect(list).toHaveTextContent('get_resource');
    expect(screen.queryByTestId('tools-empty-state')).toBeNull();
    // Honest heading: never the mockup's "Available tools" claim of a discovered inventory.
    expect(screen.queryByRole('heading', { name: 'Available tools' })).toBeNull();
  });

  test('the honesty note says filter-not-inventory and why no inventory can be shown', () => {
    render(DetailTools, { props: { tools: ['list_pods'] } });
    const note = screen.getByTestId('tools-honesty-note');
    expect(note).toHaveTextContent(/filter/i);
    expect(note).toHaveTextContent(/introspection/i);
    expect(note).not.toHaveTextContent(/discovered inventory of tools/i);
  });

  test('duplicate filter entries render without crashing (the list is keyed by position)', () => {
    render(DetailTools, { props: { tools: ['list_pods', 'list_pods'] } });
    expect(screen.getAllByText('list_pods')).toHaveLength(2);
  });
});
