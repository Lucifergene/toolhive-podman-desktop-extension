import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { expect, test, vi } from 'vitest';
import ErrorBanner from './ErrorBanner.svelte';
import { ToolHiveConnectionError } from '/@shared/src/types';

const err = new ToolHiveConnectionError('/s.sock', 'GET', '/workloads', 'ECONNREFUSED');

test('ErrorBanner renders typed error with retry', async () => {
  const onRetry = vi.fn();
  render(ErrorBanner, { error: err, onRetry });
  expect(screen.getByRole('alert')).toHaveTextContent('ECONNREFUSED');
  await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});

test('ErrorBanner pending state disables retry', async () => {
  const onRetry = vi.fn();
  render(ErrorBanner, { error: err, onRetry, pending: true });
  const btn = screen.getByRole('button');
  expect(btn).toBeDisabled();
  await fireEvent.click(btn);
  expect(onRetry).not.toHaveBeenCalled();
});
