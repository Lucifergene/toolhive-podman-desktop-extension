<script lang="ts">
import type { RegistryAuthStatus } from '/@shared/src/types';
import type { RegistryAuthBannerState } from './registryAuthFlow';

/**
 * Registry sign-in/out banner (F6-02), rendered by the Registry page only where auth is
 * actionable. Honest by construction: the pending state never claims sign-in, and the
 * signed-in state appears only after the page's poll saw ToolHive report
 * `auth_status: 'authenticated'` — an accepted login request alone never counts.
 */
let {
  state,
  authStatus = undefined,
  onSignIn,
  onRetryCatalog,
  onSignOut,
  onConfigureSource,
}: {
  state: RegistryAuthBannerState;
  /** ToolHive's reported registry auth state; rendered only in actionable modes. */
  authStatus?: RegistryAuthStatus;
  onSignIn: () => void;
  onRetryCatalog: () => void;
  onSignOut: () => void;
  onConfigureSource: () => void;
} = $props();

const TITLE: Record<RegistryAuthBannerState['mode'], string> = {
  required: 'Registry sign-in required',
  pending: 'Waiting for registry sign-in',
  'login-error': 'Registry sign-in failed',
  timeout: 'Registry sign-in not confirmed',
  'signed-in': 'Signed in to the registry',
  'signed-out': 'Signed out of the registry',
};

const attention = $derived(state.mode === 'required' || state.mode === 'login-error' || state.mode === 'timeout');
const title = $derived(TITLE[state.mode]);
</script>

<div
  role={attention ? 'alert' : 'status'}
  class="thv-card {attention ? 'thv-alert-warning' : ''} flex items-center gap-3 p-3"
  data-testid="registry-auth-banner">
  <div class="flex-1">
    <div class="font-semibold" data-testid="registry-auth-title">{title}</div>
    <div class="text-sm opacity-80" data-testid="registry-auth-body">
      {#if state.mode === 'required'}
        <p>{state.message}</p>
        <p>
          Sign in authenticates this ToolHive server to the registry. ToolHive opens the OAuth flow in a browser and
          this page waits for its confirmation — an accepted request alone never counts as signed in.
        </p>
      {:else if state.mode === 'pending'}
        <p>
          Sign-in was started. Complete the OAuth flow in the browser ToolHive opened; the catalog reloads as soon as
          ToolHive reports the registry as authenticated.
        </p>
      {:else if state.mode === 'login-error'}
        <p>{state.message}</p>
        <p>
          Registry sign-in needs OAuth configured on the ToolHive registry source — review the registry configuration
          (Configure source) and try again.
        </p>
      {:else if state.mode === 'timeout'}
        <p>
          Sign-in was not confirmed within two minutes. The OAuth flow may still be open in your browser. Start it
          again, or reload the catalog to see the current state.
        </p>
      {:else if state.mode === 'signed-in'}
        <p>ToolHive reports the registry sign-in state as authenticated.</p>
      {:else}
        <p>ToolHive reports the registry sign-in state as {authStatus?.auth_status ?? 'unknown'}.</p>
      {/if}
      {#if authStatus && (state.mode === 'required' || state.mode === 'pending')}
        <p class="mt-1">Current sign-in state: {authStatus.auth_status}.</p>
      {/if}
    </div>
  </div>
  <div class="flex shrink-0 flex-wrap items-center gap-2">
    {#if state.mode === 'required'}
      <button type="button" class="thv-button" onclick={onRetryCatalog}>Retry</button>
      <button type="button" class="thv-button thv-button-primary" data-testid="registry-auth-sign-in" onclick={onSignIn}
        >Sign in to registry</button>
    {:else if state.mode === 'pending'}
      <button
        type="button"
        class="thv-button thv-button-primary"
        data-testid="registry-auth-pending"
        disabled
        aria-busy="true">Waiting for sign-in…</button>
    {:else if state.mode === 'login-error'}
      <button type="button" class="thv-button" onclick={onConfigureSource}>Configure source</button>
      <button
        type="button"
        class="thv-button thv-button-primary"
        data-testid="registry-auth-retry-sign-in"
        onclick={onSignIn}>Try sign-in again</button>
    {:else if state.mode === 'timeout'}
      <button type="button" class="thv-button" onclick={onRetryCatalog}>Reload catalog</button>
      <button
        type="button"
        class="thv-button thv-button-primary"
        data-testid="registry-auth-retry-sign-in"
        onclick={onSignIn}>Try sign-in again</button>
    {:else if state.mode === 'signed-in'}
      <button type="button" class="thv-button" data-testid="registry-auth-sign-out" onclick={onSignOut}
        >Sign out</button>
    {:else}
      <button type="button" class="thv-button thv-button-primary" data-testid="registry-auth-sign-in" onclick={onSignIn}
        >Sign in</button>
    {/if}
  </div>
</div>
