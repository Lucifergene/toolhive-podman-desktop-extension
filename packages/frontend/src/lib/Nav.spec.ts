import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { router } from 'tinro';
import { expect, test } from 'vitest';
import Nav from './Nav.svelte';

/** Reads the live tinro path without keeping a subscription alive. */
function currentPath(): string {
  let path = '';
  router.subscribe(r => (path = r.path || '/'))();
  return path;
}

/** The stable hook the tab buttons carry for the active route (the library `selected` prop is visual-only). */
const activeTab = (label: string) => screen.getByRole('button', { name: label });

test('renders the page-local tab strip: three tab buttons plus the attribution link', () => {
  router.goto('/');
  const { container } = render(Nav);
  expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['MCP Servers', 'Registry', 'Settings']);
  expect(screen.queryByRole('link', { name: 'MCP Servers' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Powered by ToolHive' })).toBeInTheDocument();
  // VP-F: the strip must not read as host chrome — the row paints no band of its
  // own (no divider border) and sits at the pages' content padding rhythm.
  const strip = container.querySelector('nav > div');
  expect(strip).toHaveClass('px-5');
  expect(strip).not.toHaveClass('border-b');
});

test('marks the active route as the selected tab', () => {
  router.goto('/registry');
  render(Nav);
  expect(activeTab('Registry')).toHaveClass('nav-tab-active');
  expect(activeTab('Registry')).toHaveAttribute('aria-pressed', 'true');
  expect(activeTab('MCP Servers')).not.toHaveClass('nav-tab-active');
  expect(activeTab('Settings')).not.toHaveClass('nav-tab-active');
});

test('shows the subtle Powered by ToolHive attribution exactly as the mockup does (F1-07)', () => {
  render(Nav);
  const attribution = screen.getByRole('link', { name: 'Powered by ToolHive' });
  expect(attribution).toHaveAttribute('href', 'https://github.com/stacklok/toolhive');
  expect(attribution).toHaveAttribute('target', '_blank');
  expect(attribution).toHaveAttribute('rel', 'noopener noreferrer');
  // The attribution is never the current page.
  expect(attribution).not.toHaveAttribute('aria-current');
  expect(attribution).not.toHaveAttribute('aria-pressed');
});

test.each([
  ['/', 'MCP Servers'],
  ['/workloads/alpha', 'MCP Servers'],
  ['/registry', 'Registry'],
  ['/settings', 'Settings'],
])('marks %s as the active %s route', (path, activeLabel) => {
  router.goto(path);
  render(Nav);

  expect(activeTab(activeLabel)).toHaveClass('nav-tab-active');
  expect(activeTab(activeLabel)).toHaveAttribute('aria-pressed', 'true');
  for (const label of ['MCP Servers', 'Registry', 'Settings']) {
    if (label !== activeLabel) {
      expect(activeTab(label)).not.toHaveClass('nav-tab-active');
      expect(activeTab(label)).toHaveAttribute('aria-pressed', 'false');
    }
  }
});

test('activating a tab routes through tinro and moves the selected state', async () => {
  router.goto('/');
  render(Nav);
  await fireEvent.click(activeTab('Settings'));
  expect(currentPath()).toBe('/settings');
  await waitFor(() => expect(activeTab('Settings')).toHaveClass('nav-tab-active'));
  await waitFor(() => expect(activeTab('MCP Servers')).not.toHaveClass('nav-tab-active'));
});

test('keyboard operable: tabs are focusable native buttons whose activation is never blocked', async () => {
  router.goto('/');
  render(Nav);
  const registry = activeTab('Registry');
  // Native <button>: focusable in the tab order, and Enter/Space keydowns are
  // left to the browser's built-in activation (jsdom does not synthesize the
  // click itself), which fires the onclick that routes through tinro.
  registry.focus();
  expect(registry).toHaveFocus();
  expect(await fireEvent.keyDown(registry, { key: 'Enter' })).toBe(true);
  expect(await fireEvent.keyUp(registry, { key: 'Enter' })).toBe(true);
  expect(await fireEvent.keyDown(registry, { key: ' ' })).toBe(true);
  expect(await fireEvent.keyUp(registry, { key: ' ' })).toBe(true);
  await fireEvent.click(registry);
  expect(currentPath()).toBe('/registry');
  await waitFor(() => expect(registry).toHaveClass('nav-tab-active'));
});
