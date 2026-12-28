import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import RowMenu from './RowMenu.svelte';

afterEach(cleanup);

async function openMenu() {
  await fireEvent.click(screen.getByRole('button', { name: 'More actions for atlassian' }));
}

describe('RowMenu', () => {
  test('trigger exposes menu semantics and starts collapsed', () => {
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn() });
    const trigger = screen.getByRole('button', { name: 'More actions for atlassian' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('opens a labelled menu with the details link and the separated delete action', async () => {
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn() });
    await openMenu();
    const menu = screen.getByRole('menu');
    expect(menu).toHaveAttribute('aria-label', 'Actions for atlassian');
    expect(screen.getByRole('menuitem', { name: 'View logs' })).toBeInTheDocument();
    const del = screen.getByRole('menuitem', { name: 'Delete atlassian' });
    expect(del).toHaveTextContent('Delete server…');
    expect(screen.getByRole('button', { name: 'More actions for atlassian' })).toHaveAttribute('aria-expanded', 'true');
  });

  test('with onEdit wired, Edit configuration… is the FIRST item (locked mockup order)', async () => {
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn(), onEdit: vi.fn() });
    await openMenu();
    const items = screen.getAllByRole('menuitem');
    expect(items.map(i => i.textContent)).toEqual(['Edit configuration…', 'View logs', 'Delete server…']);
  });

  test('without onEdit the Edit configuration entry is absent (F5 capability gate)', async () => {
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn() });
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Edit configuration…' })).toBeNull();
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual(['View logs', 'Delete server…']);
  });

  test('with onOpenContainer wired, the native entries follow View logs behind a divider (CL, locked mockup order)', async () => {
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn(), onOpenContainer: vi.fn() });
    await openMenu();
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual([
      'View logs',
      'Open container',
      'Container logs',
      'Delete server…',
    ]);
    // The mockup separates the native pair from View logs and from Delete by dividers.
    const menu = screen.getByRole('menu');
    expect(menu.querySelectorAll('hr')).toHaveLength(2);
  });

  test('full container-row order with every capability wired', async () => {
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn(), onEdit: vi.fn(), onOpenContainer: vi.fn() });
    await openMenu();
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual([
      'Edit configuration…',
      'View logs',
      'Open container',
      'Container logs',
      'Delete server…',
    ]);
  });

  test('without onOpenContainer the native entries are absent (remote rows, CL gate)', async () => {
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn() });
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Open container' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Container logs' })).toBeNull();
  });

  test('Open container closes the menu and asks the parent to open the container view', async () => {
    const onOpenContainer = vi.fn();
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn(), onOpenContainer });
    await openMenu();
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Open container' }));
    expect(onOpenContainer).toHaveBeenCalledExactlyOnceWith('container');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('Container logs closes the menu and asks the parent to open the logs view', async () => {
    const onOpenContainer = vi.fn();
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn(), onOpenContainer });
    await openMenu();
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Container logs' }));
    expect(onOpenContainer).toHaveBeenCalledExactlyOnceWith('logs');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('Edit configuration closes the menu and notifies the parent', async () => {
    const onEdit = vi.fn();
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn(), onEdit });
    await openMenu();
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Edit configuration…' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('delete request closes the menu and notifies the parent', async () => {
    const onDelete = vi.fn();
    render(RowMenu, { name: 'atlassian', onDelete });
    await openMenu();
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Delete atlassian' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('View logs navigates to the detail page and closes the menu', async () => {
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn() });
    await openMenu();
    await fireEvent.click(screen.getByRole('menuitem', { name: 'View logs' }));
    expect(screen.queryByRole('menu')).toBeNull();
    let path = '';
    const { router } = await import('tinro');
    router.subscribe(r => (path = r.path))();
    expect(path).toBe('/workloads/atlassian');
  });

  test('escape closes and restores focus to the trigger', async () => {
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn() });
    const trigger = screen.getByRole('button', { name: 'More actions for atlassian' });
    trigger.focus();
    await openMenu();
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  test('arrow keys move focus between items; Tab closes', async () => {
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn() });
    await openMenu();
    const logs = screen.getByRole('menuitem', { name: 'View logs' });
    const del = screen.getByRole('menuitem', { name: 'Delete atlassian' });
    expect(logs).toHaveFocus();
    await fireEvent.keyDown(logs, { key: 'ArrowDown' });
    expect(del).toHaveFocus();
    await fireEvent.keyDown(del, { key: 'ArrowUp' });
    expect(logs).toHaveFocus();
    await fireEvent.keyDown(logs, { key: 'Tab' });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('clicking outside closes the menu; clicking the trigger toggles it', async () => {
    render(RowMenu, { name: 'atlassian', onDelete: vi.fn() });
    const trigger = screen.getByRole('button', { name: 'More actions for atlassian' });
    await fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await fireEvent.click(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
    await fireEvent.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await fireEvent.click(trigger);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
