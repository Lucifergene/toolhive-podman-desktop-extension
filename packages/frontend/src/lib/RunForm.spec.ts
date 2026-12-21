import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import RunForm from './RunForm.svelte';
import { ToolHiveConnectionError } from '/@shared/src/types';

const api = vi.hoisted(() => ({ createWorkload: vi.fn() }));
vi.mock('../api/client', () => ({
  toolhiveClient: api,
  saveRouterState: vi.fn(),
  getRouterState: () => ({ url: '/' }),
}));

beforeEach(() => {
  api.createWorkload.mockReset();
});
afterEach(() => {
  cleanup();
});

async function fill(name = 'test') {
  await fireEvent.input(screen.getByLabelText(/^name/i), { target: { value: name } });
}

describe('RunForm', () => {
  test('submits createWorkload with form values', async () => {
    api.createWorkload.mockResolvedValue({ name: 'test' });
    render(RunForm, { image: 'mcp/fetch:latest' });
    await fill();
    await fireEvent.click(screen.getByRole('button', { name: /add env/i }));
    await fireEvent.input(screen.getByLabelText('Env key 1'), { target: { value: 'FOO' } });
    await fireEvent.input(screen.getByLabelText('Env value 1'), { target: { value: 'bar' } });
    await fireEvent.click(screen.getByRole('button', { name: /^run$/i }));
    await waitFor(() =>
      expect(api.createWorkload).toHaveBeenCalledWith({
        name: 'test',
        image: 'mcp/fetch:latest',
        env_vars: { FOO: 'bar' },
      }),
    );
  });

  test('shows error when create rejects (Review Focus 4)', async () => {
    api.createWorkload.mockImplementation(async () => {
      throw new Error('name already exists');
    });
    render(RunForm, { image: 'mcp/fetch:latest' });
    await fill();
    await fireEvent.click(screen.getByRole('button', { name: /^run$/i }));
    expect(await screen.findByText(/name already exists/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveValue('test');
  });

  test('truncates long error bodies', async () => {
    api.createWorkload.mockImplementation(async () => {
      throw new Error('x'.repeat(1000));
    });
    render(RunForm, { image: 'i' });
    await fill();
    await fireEvent.click(screen.getByRole('button', { name: /^run$/i }));
    const el = await screen.findByTestId('field-error');
    expect(el.textContent!.length).toBeLessThanOrEqual(301);
  });

  test('submit disabled while pending', async () => {
    let resolve!: (v: { name: string }) => void;
    api.createWorkload.mockReturnValue(new Promise(r => (resolve = r)));
    render(RunForm, { image: 'mcp/fetch:latest' });
    await fill();
    const btn = screen.getByRole('button', { name: /^run$/i });
    await fireEvent.click(btn);
    await waitFor(() => expect(btn).toBeDisabled());
    await fireEvent.click(btn);
    expect(api.createWorkload).toHaveBeenCalledTimes(1);
    resolve({ name: 'test' });
    await waitFor(() => expect(api.createWorkload).toHaveBeenCalledTimes(1));
  });

  test('distinguishes connection errors from 4xx', async () => {
    api.createWorkload.mockRejectedValue(new ToolHiveConnectionError('/s.sock', 'POST', '/workloads', 'ECONNREFUSED'));
    render(RunForm, { image: 'mcp/fetch:latest' });
    await fill();
    await fireEvent.click(screen.getByRole('button', { name: /^run$/i }));
    expect(await screen.findByText(/server unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    expect(screen.queryByTestId('field-error')).toBeNull();
    api.createWorkload.mockResolvedValue({ name: 'test' });
    await fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(api.createWorkload).toHaveBeenCalledTimes(2));
  });
});
