/**
 * The dialog focus-restore pattern shared by the modals (the original form lives in
 * BulkStartDialog and GroupsDialog): a dialog opened from a trigger element must return
 * keyboard focus to that trigger when it closes. Escape, Cancel and the submit handoff all
 * unmount the dialog in the parent, so the restore runs in onDestroy — without it keyboard
 * users are dropped on `<body>`.
 *
 * `capture()` must run at the top of the instance script, BEFORE focus moves into the
 * dialog: an onMount capture is too late for dialogs that focus their heading via
 * `{@attach focusHeading}` (attach effects run before onMount).
 */
export interface DialogFocus {
  /** Record the element that had focus when the dialog opened. */
  capture(): void;
  /** Move focus back to the captured trigger; a detached or missing trigger is skipped. */
  restore(): void;
}

export function dialogFocus(): DialogFocus {
  let previouslyFocused: Element | undefined;
  return {
    capture(): void {
      previouslyFocused = document.activeElement ?? undefined;
    },
    restore(): void {
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    },
  };
}
