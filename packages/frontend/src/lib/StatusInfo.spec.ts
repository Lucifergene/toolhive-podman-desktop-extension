import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, test } from 'vitest';
import { router } from 'tinro';
import StatusInfo from './StatusInfo.svelte';

afterEach(cleanup);

function mount(name = 'atlassian', status = 'unhealthy', context = 'Health check failed.') {
  render(StatusInfo, { props: { name, status, context } });
}

describe('StatusInfo', () => {
  test('renders the info button with an accessible name', () => {
    mount('atlassian', 'unhealthy', 'Health check failed.');
    const btn = screen.getByTestId('status-info');
    expect(btn).toHaveAttribute('aria-label', 'Status details for atlassian');
    expect(btn).toHaveAttribute('aria-expanded', 'false');
  });

  test('clicking reveals the status context and the exact status', async () => {
    mount('github', 'unauthenticated', 'Remote server rejected authentication.');
    await fireEvent.click(screen.getByTestId('status-info'));
    const panel = screen.getByTestId('status-popover');
    expect(panel).toHaveTextContent('Remote server rejected authentication.');
    expect(panel).toHaveTextContent('unauthenticated');
    expect(screen.getByTestId('status-info')).toHaveAttribute('aria-expanded', 'true');
  });

  test('popover links to the detail page and closes on navigation', async () => {
    mount('github', 'unauthenticated', 'Update credentials.');
    await fireEvent.click(screen.getByTestId('status-info'));
    const link = screen.getByRole('link', { name: 'View details →' });
    expect(link).toHaveAttribute('href', '/workloads/github');
    await fireEvent.click(link);
    let path = '';
    router.subscribe(r => (path = r.path))();
    expect(path).toBe('/workloads/github');
    expect(screen.queryByTestId('status-popover')).toBeNull();
  });

  test('escape closes the popover and restores focus to the trigger', async () => {
    mount('x', 'error', 'Failed.');
    const btn = screen.getByTestId('status-info');
    btn.focus();
    await fireEvent.click(btn);
    await fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('status-popover')).toBeNull();
    expect(btn).toHaveFocus();
  });

  test('clicking outside closes the popover', async () => {
    mount();
    await fireEvent.click(screen.getByTestId('status-info'));
    expect(screen.getByTestId('status-popover')).toBeInTheDocument();
    await fireEvent.click(document.body);
    expect(screen.queryByTestId('status-popover')).toBeNull();
  });

  test('clicking the trigger again toggles the popover closed', async () => {
    mount();
    const btn = screen.getByTestId('status-info');
    await fireEvent.click(btn);
    expect(screen.getByTestId('status-popover')).toBeInTheDocument();
    await fireEvent.click(btn);
    expect(screen.queryByTestId('status-popover')).toBeNull();
  });

  test('formats multi-word statuses for display without remapping them', async () => {
    mount('docs', 'auth_retrying', 'Retrying.');
    await fireEvent.click(screen.getByTestId('status-info'));
    expect(screen.getByTestId('status-popover')).toHaveTextContent('auth retrying');
  });

  // F6 judgment call, recorded as a contract: the popover stays informational. A re-auth
  // affordance does NOT fit the locked mockup popover (F1) — restart-with-confirmation
  // lives on the detail page (ReauthDialog), and the row's actions cell already offers
  // restart. Assert the popover never grows an action button for unauthenticated rows.
  test('unauthenticated rows keep the popover informational: context + details link, no re-auth action', async () => {
    mount('github', 'unauthenticated', 'Remote server rejected authentication; update credentials.');
    await fireEvent.click(screen.getByTestId('status-info'));
    const panel = screen.getByTestId('status-popover');
    expect(panel).toHaveTextContent('Remote server rejected authentication; update credentials.');
    expect(panel).toHaveTextContent('unauthenticated');
    expect(screen.getByRole('link', { name: 'View details →' })).toBeInTheDocument();
    expect(
      panel.querySelectorAll('button').length === 0 &&
        !panel.textContent?.match(/re-?authenticat/i) &&
        !panel.textContent?.match(/restart/i),
    ).toBe(true);
  });
});
