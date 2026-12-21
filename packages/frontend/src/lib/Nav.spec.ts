import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import { router } from 'tinro';
import { expect, test } from 'vitest';
import Nav from './Nav.svelte';

test('renders nav shell with active route', async () => {
  router.goto('/registry');
  render(Nav);
  const links = screen.getAllByRole('link').map(l => l.textContent);
  expect(links).toEqual(['Workloads', 'Registry', 'Settings']);
  expect(screen.getByRole('link', { name: 'Registry' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: 'Workloads' })).not.toHaveAttribute('aria-current');
});
