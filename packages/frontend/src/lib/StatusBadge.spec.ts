import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import { expect, test } from 'vitest';
import StatusBadge from './StatusBadge.svelte';

test('renders running as green', () => {
  render(StatusBadge, { status: 'running' });
  expect(screen.getByTestId('status-badge')).toHaveClass('status-running');
});
test('renders starting as pending', () => {
  render(StatusBadge, { status: 'starting' });
  expect(screen.getByTestId('status-badge')).toHaveClass('status-pending');
});
test('renders stopped and unknown as grey with raw text', () => {
  render(StatusBadge, { status: 'error' });
  const b = screen.getByTestId('status-badge');
  expect(b).toHaveClass('status-grey');
  expect(b).toHaveTextContent('error');
  expect(b).toHaveAttribute('aria-label', 'error');
});
