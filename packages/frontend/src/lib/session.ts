/** Once-per-session UI flags (module-level; reset only by tests). */
let versionWarningDismissed = false;

export function isVersionWarningDismissed(): boolean {
  return versionWarningDismissed;
}
export function dismissVersionWarning(): void {
  versionWarningDismissed = true;
}
export function resetSessionState(): void {
  versionWarningDismissed = false;
}
