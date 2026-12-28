import { randomBytes } from 'node:crypto';

import { withOwnedRunDialog } from './create-workloads-utils.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export const SMOKE_SETTLE_TIMEOUT_MS = 45_000;
export const SMOKE_CREATE_TIMEOUT_MS = 300_000;

export function generateSmokeName() {
  return `e2e-smoke-memory-${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;
}

export function hasSmokeWorkload(document, name) {
  // Stage 3: the Servers table is the library Table — rows are div[role="row"]
  // elements whose accessible name is the workload name (the component has no
  // row attribute passthrough, so the old tr[data-testid] surface is gone).
  return [...document.querySelectorAll('[role="row"][aria-label]')].some(
    row => row.getAttribute('aria-label') === name,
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
    document.querySelector('[role="table"]') !== null ||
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
    document.querySelector('[aria-busy="true"]') === null
  );
}

export async function runSmokeFormCheck(session) {
  let openedBySmoke = false;
  const result = await withOwnedRunDialog(session, async markOpened => {
    // Guard first: a pre-existing dialog must be rejected before ANY other UI
    // action (including navigation) so a retained draft is never disturbed.
    const guarded = await session.eval(
      `document.querySelector('[role="dialog"]') !== null ? 'DIALOG_ALREADY_OPEN' : 'OK'`,
    );
    if (guarded !== 'OK') return { formOpened: false, detail: guarded };
    // The "Add server ▾" CTA lives on the Servers page heading; return there
    // first (the registry check leaves the session on #/registry).
    await session.eval(`location.hash = '#/'; 1`);
    await sleep(500);
    const opened = await session.eval(`(() => {
      // F7: the header CTA is "Add server ▾" (glyph aria-hidden) opening the
      // shared source dialog; the legacy "Enter image manually" button is gone.
      const button = [...document.querySelectorAll('button')]
        .find(candidate => (candidate.textContent || '').trim().startsWith('Add server'));
      if (!button) return 'NO_ADD_BUTTON';
      button.click();
      return 'OK';
    })()`);
    if (opened !== 'OK') return { formOpened: false, detail: opened };

    // The guard and click happen in one page task, so a retained draft cannot
    // slip between the check and the action that establishes ownership.
    openedBySmoke = true;
    markOpened();
    // The Add server dialog opens; drive it to the RunForm hand-off. The source
    // type is the library Dropdown (US2b): its trigger button shows the current
    // selection and every fresh open defaults to 'local', so the flow only needs
    // the reference input — the native select[aria-label="Server type"] it used
    // to drive no longer exists (the Dropdown's hidden select carries no label).
    const dialogUp = await session.until(
      `document.querySelector('[role="dialog"] input[aria-label="Image, package, or upstream URL"]') !== null`,
      { timeoutMs: 10_000, intervalMs: 250 },
    );
    if (!dialogUp) return { formOpened: false, detail: 'ADD_DIALOG_DID_NOT_OPEN' };
    await session.eval(`(() => {
      const input = document.querySelector('[role="dialog"] input[aria-label="Image, package, or upstream URL"]');
      input.value = 'ghcr.io/example/mcp-server:1.0.0';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return 1;
    })()`);
    const reviewed = await session.eval(`(() => {
      const submit = [...document.querySelectorAll('[role="dialog"] button')]
        .find(b => (b.textContent || '').trim() === 'Review configuration');
      if (!submit) return 'NO_REVIEW_BUTTON';
      submit.click();
      return 'OK';
    })()`);
    if (reviewed !== 'OK') return { formOpened: false, detail: reviewed };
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
