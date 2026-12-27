/**
 * Registry auth flow contract (F6-02): the UI-state types the Registry page and its
 * auth banner share, plus the poll cadence for confirming sign-in.
 *
 * Two remote-auth surfaces exist and must never be conflated (spike §3): REGISTRY auth
 * (this module — authenticating the thv server to the upstream MCP registry via
 * `registryLogin`/`registryLogout`, status via `getRegistryAuthStatus`) and remote-WORKLOAD
 * auth (the ReauthDialog / workload status surface).
 *
 * Kick-off semantics (B3-05): the interactive OAuth flow runs SERVER-side (it opens the
 * browser on the host), so a resolved `registryLogin` only means the login was kicked off
 * — never proof of authentication. The only proof this UI accepts is ToolHive's reported
 * `auth_status` flipping to `authenticated`, probed on the cadence below until it does,
 * with an honest timeout after AUTH_POLL_ATTEMPTS probes (60 × 2s = two minutes — keep
 * the banner's copy in sync when changing these).
 */
export type RegistryAuthUi =
  | { mode: 'hidden' }
  | { mode: 'pending' }
  | { mode: 'login-error'; message: string }
  | { mode: 'timeout' }
  | { mode: 'signed-in' }
  | { mode: 'signed-out' };

/**
 * What the banner renders: a flow step above, or the derived auth-required state the
 * page computes from the typed `registry_auth_required` error (503 JSON envelope,
 * branched on `code`).
 */
export type RegistryAuthBannerState =
  | Exclude<RegistryAuthUi, { mode: 'hidden' }>
  | {
      mode: 'required';
      message: string;
    };

/** Cadence of the getRegistryAuthStatus poll that watches for the confirmed sign-in. */
export const AUTH_POLL_INTERVAL_MS = 2_000;

/** Poll budget before the honest timeout state (60 × 2s = two minutes). */
export const AUTH_POLL_ATTEMPTS = 60;
