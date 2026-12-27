import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import RegistryFilterBar from './RegistryFilterBar.svelte';

afterEach(cleanup);

describe('RegistryFilterBar', () => {
  test('offers exactly All / Local / Remote — the Collections option is cancelled (F3-01)', () => {
    render(RegistryFilterBar, { query: '', onSearchInput: vi.fn() });
    const select = screen.getByLabelText('Registry type filter');
    const options = [...select.querySelectorAll('option')].map(option => option.textContent);
    expect(options).toEqual(['All types', 'Local servers', 'Remote servers']);
    expect(screen.queryByText('Collections')).not.toBeInTheDocument();
  });

  test('emits search input and toggles the Cards/List view', async () => {
    const onSearchInput = vi.fn();
    render(RegistryFilterBar, { query: '', onSearchInput });
    const search = screen.getByLabelText('Search registry');
    expect(search).toHaveAttribute('placeholder', 'Search MCP servers...');
    await fireEvent.input(search, { target: { value: 'git' } });
    expect(onSearchInput).toHaveBeenCalledExactlyOnceWith('git');

    const cards = screen.getByRole('button', { name: 'Cards' });
    const list = screen.getByRole('button', { name: 'List' });
    expect(cards).toHaveAttribute('aria-pressed', 'true');
    expect(list).toHaveAttribute('aria-pressed', 'false');
    await fireEvent.click(list);
    expect(cards).toHaveAttribute('aria-pressed', 'false');
    expect(list).toHaveAttribute('aria-pressed', 'true');
    await fireEvent.click(cards);
    expect(cards).toHaveAttribute('aria-pressed', 'true');
  });

  test('reflects the selected type filter and disables controls while refreshing', async () => {
    const { rerender } = render(RegistryFilterBar, { query: '', onSearchInput: vi.fn() });
    const select = screen.getByLabelText('Registry type filter');
    await fireEvent.change(select, { target: { value: 'remote' } });
    expect(select).toHaveValue('remote');
    rerender({ query: '', typeFilter: 'local', view: 'list', disabled: true, onSearchInput: vi.fn() });
    expect(select).toHaveValue('local');
    expect(screen.getByLabelText('Search registry')).toBeDisabled();
    expect(select).toBeDisabled();
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
  });
});
