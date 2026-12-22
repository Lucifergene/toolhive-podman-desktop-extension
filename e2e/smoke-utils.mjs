import { randomBytes } from 'node:crypto';

import { withOwnedRunDialog } from './create-workloads-utils.mjs';

export const SMOKE_SETTLE_TIMEOUT_MS = 45_000;
export const SMOKE_CREATE_TIMEOUT_MS = 300_000;

export function generateSmokeName() {
  return `e2e-smoke-memory-${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;
}

export function hasSmokeWorkload(document, name) {
  return [...document.querySelectorAll('tr[data-testid="workload-row"]')].some(
    row => row.getAttribute('data-name') === name,
  );
}

export async function runOwnedSmokeCreate({ name, prepare, submit, waitForCreated, waitForRunning, cleanup }) {
  if (!(await prepare(name))) {
    return {
      nameAvailable: false,
      submitted: false,
      created: false,
      running: false,
      deleted: false,
      reason: 'name-collision',
    };
  }

  if (!(await submit(name))) {
    return {
      nameAvailable: true,
      submitted: false,
      created: false,
      running: false,
      deleted: false,
      reason: 'submit-not-accepted',
    };
  }

  if (!(await waitForCreated(name))) {
    return {
      nameAvailable: true,
      submitted: true,
      created: false,
      running: false,
      deleted: false,
      reason: 'create-not-observed',
    };
  }

  let running = false;
  let runningError;
  try {
    running = await waitForRunning(name);
  } catch (error) {
    runningError = error;
  }

  await cleanup(name);
  if (runningError) throw runningError;

  return {
    nameAvailable: true,
    submitted: true,
    created: true,
    running: running === true,
    deleted: true,
    reason: 'complete',
  };
}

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

export function smokeSubmitReady(document) {
  const dialog = document.querySelector('[role="dialog"]');
  const button = dialog?.querySelector('button[type="submit"]');
  return !!button && !button.disabled;
}

export function clickSmokeSubmit(document) {
  const dialog = document.querySelector('[role="dialog"]');
  if (!dialog) return 'DIALOG_NOT_FOUND';
  const button = [...dialog.querySelectorAll('button[type="submit"]')][0];
  if (!button) return 'SUBMIT_NOT_FOUND';
  if (button.disabled) return 'DISABLED';

  button.click();
  return 'OK';
}

export async function submitSmokeCreate(session) {
  const ready = await session.until(`(${smokeSubmitReady.toString()})(document)`, {
    timeoutMs: 20_000,
    intervalMs: 250,
  });
  if (!ready) return 'NOT_READY';

  return session.eval(`(${clickSmokeSubmit.toString()})(document)`);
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
