import { withOwnedRunDialog } from './create-workloads-utils.mjs';

export const SMOKE_SETTLE_TIMEOUT_MS = 45_000;

export function backendReachable(document) {
  return (
    document.querySelector('[data-testid="no-server"]') === null &&
    ![...document.querySelectorAll('[data-alert-title]')].some(element => {
      const title = element.textContent?.trim();
      return title === 'Cannot reach ToolHive' || title === 'ToolHive API error';
    })
  );
}

export function setSmokeName(document, name) {
  const input = document.querySelector('[role="dialog"] input[aria-label="Name"]');
  if (!input) return 'NAME_INPUT_NOT_FOUND';

  const Input = document.defaultView?.HTMLInputElement ?? globalThis.HTMLInputElement;
  const setter = Input && Object.getOwnPropertyDescriptor(Input.prototype, 'value')?.set;
  if (!setter) return 'NO_SETTER';

  const EventConstructor = document.defaultView?.Event ?? globalThis.Event;
  if (!EventConstructor) return 'NO_EVENT';
  setter.call(input, name);
  input.dispatchEvent(new EventConstructor('input', { bubbles: true }));
  input.dispatchEvent(new EventConstructor('change', { bubbles: true }));
  return input.value === name ? 'OK' : 'VALUE_MISMATCH';
}

export function workloadsViewReady(document) {
  if (
    document.querySelector('table:not([aria-busy="true"]) tbody') !== null ||
    document.querySelector('[data-testid="no-workloads"]') !== null ||
    document.querySelector('[data-testid="no-server"]') !== null ||
    [...document.querySelectorAll('[data-alert-title]')].some(element => {
      const title = element.textContent?.trim();
      return title === 'Cannot reach ToolHive' || title === 'ToolHive API error';
    })
  ) {
    return true;
  }

  // A create can be pending before any workload row exists. It is a settled
  // view only after the initial workload fetch has left its loading state.
  return (
    document.querySelector('[data-testid="create-pending"]') !== null &&
    document.querySelector('table[aria-busy="true"]') === null
  );
}

export async function runSmokeFormCheck(session) {
  let openedBySmoke = false;
  const result = await withOwnedRunDialog(session, async markOpened => {
    const opened = await session.eval(`(() => {
      if (document.querySelector('[role="dialog"]')) return 'DIALOG_ALREADY_OPEN';
      const button = [...document.querySelectorAll('button[aria-label^="Run "]')]
        .find(candidate => (candidate.getAttribute('aria-label') || '').length > 0);
      if (!button) return 'NO_RUN_BUTTON';
      button.click();
      return 'OK';
    })()`);
    if (opened !== 'OK') return { formOpened: false, detail: opened };

    // The guard and click happen in one page task, so a retained draft cannot
    // slip between the check and the action that establishes ownership.
    openedBySmoke = true;
    markOpened();
    const formOpened = await session.until(
      `document.querySelector('[role="dialog"] input[aria-label="Image"]') !== null`,
      {
        timeoutMs: 10_000,
        intervalMs: 250,
      },
    );
    const image = formOpened
      ? await session.eval(`document.querySelector('[role="dialog"] input[aria-label="Image"]')?.value || ''`)
      : '';
    return { formOpened, image, detail: formOpened ? '' : 'RUN_FORM_DID_NOT_OPEN' };
  });

  const dialogClosed = openedBySmoke && (await session.eval(`document.querySelector('[role="dialog"]') === null`));
  return { ...result, dialogClosed };
}
