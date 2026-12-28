import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { RegistryAuthStatus } from '/@shared/src/types';
import type { RegistryAuthBannerState } from './registryAuthFlow';
import RegistryAuthBanner from './RegistryAuthBanner.svelte';

const configured: RegistryAuthStatus = { auth_status: 'configured', auth_type: 'oauth' };
const authenticated: RegistryAuthStatus = { auth_status: 'authenticated', auth_type: 'oauth' };

function mount(state: RegistryAuthBannerState, authStatus?: RegistryAuthStatus) {
  const handlers = {
    onSignIn: vi.fn(),
    onRetryCatalog: vi.fn(),
    onSignOut: vi.fn(),
  };
  render(RegistryAuthBanner, { props: { state, authStatus, ...handlers } });
  return handlers;
}

afterEach(cleanup);

describe('RegistryAuthBanner', () => {
  test('required: backend message, honest sign-in semantics, Retry + Sign in actions', () => {
    const handlers = mount({ mode: 'required', message: 'registry requires authentication' }, configured);
    const banner = screen.getByTestId('registry-auth-banner');
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Registry sign-in required');
    expect(banner).toHaveTextContent('registry requires authentication');
    expect(banner).toHaveTextContent(/an accepted request alone never counts as signed in/);
    // The reported auth_status renders exactly where it is actionable.
    expect(banner).toHaveTextContent('Current sign-in state: configured.');
    expect(screen.getByRole('alert')).toBe(screen.getByTestId('registry-auth-banner'));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(handlers.onRetryCatalog).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('registry-auth-sign-in'));
    expect(handlers.onSignIn).toHaveBeenCalledTimes(1);
  });

  test('required: the sign-in state line stays absent when the status probe has not answered', () => {
    mount({ mode: 'required', message: 'registry requires authentication' });
    expect(screen.getByTestId('registry-auth-banner')).not.toHaveTextContent(/Current sign-in state/);
  });

  test('pending: waiting copy that never claims signed-in, with a disabled busy action', () => {
    mount({ mode: 'pending' }, configured);
    const banner = screen.getByTestId('registry-auth-banner');
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Waiting for registry sign-in');
    expect(banner).toHaveTextContent(/Complete the OAuth flow in the browser ToolHive opened/);
    expect(banner).not.toHaveTextContent(/Signed in to the registry/);
    expect(banner).toHaveTextContent('Current sign-in state: configured.');
    expect(screen.getByTestId('registry-auth-pending')).toBeDisabled();
    expect(screen.getByTestId('registry-auth-pending')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByTestId('registry-auth-sign-in')).toBeNull();
  });

  test('login-error: the backend message plus honest configuration copy; no dead-end action', () => {
    const handlers = mount({
      mode: 'login-error',
      message: 'POST /api/v1beta/registry/auth/login failed: 400 oauth is not configured for registry',
    });
    const banner = screen.getByTestId('registry-auth-banner');
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Registry sign-in failed');
    expect(banner).toHaveTextContent(/oauth is not configured for registry/);
    // RG: registry OAuth is now configurable in the extension — point at the Settings section.
    expect(banner).toHaveTextContent(/Configure it in Settings → Registry/);
    expect(banner).toHaveTextContent(/then try sign-in again/);
    expect(screen.getByRole('alert')).toBe(banner);
    // The banner stays action-light: configuration lives in Settings → Registry, not here.
    expect(screen.queryByRole('button', { name: 'Configure source' })).toBeNull();
    fireEvent.click(screen.getByTestId('registry-auth-retry-sign-in'));
    expect(handlers.onSignIn).toHaveBeenCalledTimes(1);
  });

  test('timeout: honest not-confirmed copy with Try sign-in again and Reload catalog', () => {
    const handlers = mount({ mode: 'timeout' });
    const banner = screen.getByTestId('registry-auth-banner');
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Registry sign-in not confirmed');
    expect(banner).toHaveTextContent(/not confirmed within two minutes/);
    expect(banner).toHaveTextContent(/may still be open in your browser/);
    fireEvent.click(screen.getByRole('button', { name: 'Reload catalog' }));
    expect(handlers.onRetryCatalog).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('registry-auth-retry-sign-in'));
    expect(handlers.onSignIn).toHaveBeenCalledTimes(1);
  });

  test('signed-in: appears only with ToolHive-reported authentication and offers Sign out', () => {
    const handlers = mount({ mode: 'signed-in' }, authenticated);
    const banner = screen.getByTestId('registry-auth-banner');
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Signed in to the registry');
    expect(banner).toHaveTextContent(/reports the registry sign-in state as authenticated/);
    expect(screen.getByRole('status')).toBe(banner);
    fireEvent.click(screen.getByTestId('registry-auth-sign-out'));
    expect(handlers.onSignOut).toHaveBeenCalledTimes(1);
  });

  test('signed-out: reports the exact post-logout state and offers Sign in again', () => {
    const handlers = mount({ mode: 'signed-out' }, configured);
    const banner = screen.getByTestId('registry-auth-banner');
    expect(screen.getByTestId('registry-auth-title')).toHaveTextContent('Signed out of the registry');
    expect(banner).toHaveTextContent(/reports the registry sign-in state as configured/);
    fireEvent.click(screen.getByTestId('registry-auth-sign-in'));
    expect(handlers.onSignIn).toHaveBeenCalledTimes(1);
  });
});
