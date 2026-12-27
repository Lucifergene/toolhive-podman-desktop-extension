import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import { router } from 'tinro';
import { expect, test } from 'vitest';
import Nav from './Nav.svelte';

test('renders nav shell with active route', async () => {
  router.goto('/registry');
  render(Nav);
  const links = screen.getAllByRole('link').map(l => l.textContent);
  expect(links).toEqual(['MCP Servers', 'Registry', 'Settings', 'Powered by ToolHive']);
  expect(screen.getByRole('link', { name: 'Registry' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: 'MCP Servers' })).not.toHaveAttribute('aria-current');
});

test('shows the subtle Powered by ToolHive attribution exactly as the mockup does (F1-07)', () => {
  render(Nav);
  const attribution = screen.getByRole('link', { name: 'Powered by ToolHive' });
  expect(attribution).toHaveAttribute('href', 'https://github.com/stacklok/toolhive');
  expect(attribution).toHaveAttribute('target', '_blank');
  expect(attribution).toHaveAttribute('rel', 'noopener noreferrer');
  // The attribution is never the current page.
  expect(attribution).not.toHaveAttribute('aria-current');
});

test.each([
  ['/', 'MCP Servers'],
  ['/workloads/alpha', 'MCP Servers'],
  ['/registry', 'Registry'],
  ['/settings', 'Settings'],
])('marks %s as the active %s route', async (path, activeLabel) => {
  router.goto(path);
  render(Nav);

  expect(screen.getByRole('link', { name: activeLabel })).toHaveAttribute('aria-current', 'page');
  for (const label of ['MCP Servers', 'Registry', 'Settings']) {
    if (label !== activeLabel) expect(screen.getByRole('link', { name: label })).not.toHaveAttribute('aria-current');
  }
});
