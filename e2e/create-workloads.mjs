/**
 * End-to-end creation checks against the OCI-installed ToolHive extension.
 *
 * Prerequisites: Podman Desktop is running with CDP enabled, the published OCI
 * extension is installed (not source-loaded), and ToolHive can pull images.
 * Run: npm run test:e2e:create
 */

import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { findWebview, openPanel, Session, targets } from './cdp.mjs';
import {
  isWorkloadConfirmedGone,
  needsStoppedDeleteRetry,
  refreshFailedCreateForCleanup,
  runFormDialogOpen,
  runIndependentCreationCases,
  validateRemoteExtensionCard,
  withOwnedRunDialog,
} from './create-workloads-utils.mjs';
import { backendReachable, workloadsViewReady } from './smoke-utils.mjs';

const IMAGE = 'ghcr.io/stacklok/dockyard/npx/server-memory:2026.8.31';
const REGISTRY_SERVER = 'Memory';
const CREATE_TIMEOUT_MS = Number(process.env.PD_E2E_CREATE_TIMEOUT_MS ?? 300_000);
const CLEANUP_TIMEOUT_MS = Number(process.env.PD_E2E_CLEANUP_TIMEOUT_MS ?? 120_000);
const POLL_INTERVAL_MS = 2_000;

const runToken = `${Date.now().toString(36)}-${process.pid.toString(36)}-${randomBytes(3).toString('hex')}`;
const workloadNames = {
  custom: `e2e-custom-memory-${runToken}`,
  registry: `e2e-registry-memory-${runToken}`,
};

const submittedNames = new Set();
let failures = 0;

function report(label, passed, detail = '') {
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!passed) failures++;
  return passed;
}

function assertNoSourceLoaded() {
  if (process.platform !== 'darwin') return 'process argument check skipped outside macOS';

  const processes = execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' });
  const desktop = processes
    .split('\n')
    .find(line => line.includes('/Podman Desktop.app/Contents/MacOS/Podman Desktop'));
  if (!desktop) throw new Error('Podman Desktop process was not found');
  if (desktop.includes('--extension-folder')) {
    throw new Error('Podman Desktop is running with --extension-folder; source-loaded tests are not allowed');
  }
  return 'Podman Desktop process has no --extension-folder';
}

async function navigate(session, hash) {
  const expectedHeading = hash === '#/registry' ? 'Registry' : hash === '#/' ? 'MCP Servers' : undefined;
  await session.eval(`location.hash = ${JSON.stringify(hash)}; 1`);
  const arrived = await session.until(
    `location.hash.endsWith(${JSON.stringify(hash)}) && ${expectedHeading
      ? `document.querySelector('h1')?.textContent?.trim() === ${JSON.stringify(expectedHeading)}`
      : 'document.querySelector(\'h1\') !== null'}`,
    { timeoutMs: 15_000, intervalMs: 250 },
  );
  if (!arrived) throw new Error(`ToolHive did not open route ${hash}`);
}

async function setInput(session, selector, value) {
  const result = await session.eval(`(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    if (!input) return 'NOT_FOUND';
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setter) return 'NO_SETTER';
    setter.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value === ${JSON.stringify(value)} ? 'OK' : 'VALUE_MISMATCH';
  })()`);
  if (result !== 'OK') throw new Error(`Could not set ${selector}: ${result}`);
}

async function rowInfo(session, name) {
  return session.eval(`(() => {
    // Stage 3: rows are div[role="row"] elements whose accessible name is the
    // workload name; the name cell (3rd [role="cell"]) carries name + status.
    const row = [...document.querySelectorAll('[role="row"][aria-label]')]
      .find(candidate => candidate.getAttribute('aria-label') === ${JSON.stringify(name)});
    if (!row) return undefined;
    return {
      text: row.innerText,
      status: row.querySelectorAll('[role="cell"]')[2]?.innerText ?? '',
      error: row.querySelector('[data-testid="row-error"]')?.innerText ?? '',
    };
  })()`);
}

async function workloadObservation(session, name, fresh = false) {
  const view = await session.eval(`(() => {
    const row = [...document.querySelectorAll('[role="row"][aria-label]')]
      .find(candidate => candidate.getAttribute('aria-label') === ${JSON.stringify(name)});
    const failedCreate = [...document.querySelectorAll('[data-testid="create-error"]')]
      .find(candidate => candidate.innerText.includes(${JSON.stringify(name)}));
    const pending = [...document.querySelectorAll('[data-testid="create-pending"]')]
      .some(candidate => candidate.innerText.includes(${JSON.stringify(name)}));
    return {
      ready: (${workloadsViewReady.toString()})(document),
      reachable: (${backendReachable.toString()})(document),
      pending,
      failedCreate: failedCreate?.innerText,
      row: row ? {
        text: row.innerText,
        status: row.querySelectorAll('[role="cell"]')[2]?.innerText ?? '',
        error: row.querySelector('[data-testid="row-error"]')?.innerText ?? '',
      } : undefined,
    };
  })()`);
  return { ...view, fresh };
}

async function freshWorkloadObservation(session, name) {
  // Workloads filters names that were deleted in this component instance. A
  // route remount forces a new getWorkloads RPC instead of trusting that view.
  await navigate(session, '#/registry');
  await navigate(session, '#/');
  await waitForWorkloadsView(session);
  return workloadObservation(session, name, true);
}

async function waitForWorkloadsView(session) {
  const loaded = await session.until(`(${workloadsViewReady.toString()})(document)`, {
    timeoutMs: 20_000,
    intervalMs: 500,
  });
  if (!loaded) throw new Error('Workloads view did not finish loading');
}

async function assertWorkloadsBackendReachable(session) {
  const noServer = await session.eval(`document.querySelector('[data-testid="no-server"]') !== null`);
  if (noServer) throw new Error('ToolHive backend is not available (server startup empty state)');
  const reachable = await session.eval(`(${backendReachable.toString()})(document)`);
  if (!reachable) throw new Error('ToolHive backend is not reachable (ErrorBanner is visible)');
}

async function assertNoOpenRunDialog(session, context) {
  const isOpen = await session.eval(`(${runFormDialogOpen.toString()})(document)`);
  if (isOpen) {
    throw new Error(`Refusing to continue: a Run dialog was already open ${context}; close it so retained settings cannot enter the E2E request`);
  }
}

async function assertNameAvailable(session, name) {
  await navigate(session, '#/');
  await waitForWorkloadsView(session);
  await assertWorkloadsBackendReachable(session);
  if (await rowInfo(session, name)) throw new Error(`Generated test name already exists: ${name}`);
}

async function openManualForm(session, image, name, markOpened) {
  await assertNoOpenRunDialog(session, 'before opening the custom-image form');
  await navigate(session, '#/registry');
  await assertNoOpenRunDialog(session, 'after navigating to Registry');
  const opened = await session.eval(`(() => {
    if (document.querySelector('[role="dialog"]')) return 'DIALOG_ALREADY_OPEN';
    const button = [...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Enter image manually');
    if (!button) return 'NOT_FOUND';
    button.click();
    return 'OK';
  })()`);
  if (opened !== 'OK') throw new Error(`Could not open manual image form: ${opened}`);
  markOpened();

  const dialog = await session.until(`document.querySelector('[role="dialog"] input[aria-label="Image"]') !== null`, {
    timeoutMs: 10_000,
    intervalMs: 250,
  });
  if (!dialog) throw new Error('Manual image form did not open');

  await setInput(session, '[role="dialog"] input[aria-label="Image"]', image);
  await setInput(session, '[role="dialog"] input[aria-label="Name"]', name);
  const ready = await session.until(
    `(() => {const b=document.querySelector('[role="dialog"] button[type="submit"]');return !!b&&!b.disabled})()`,
    { timeoutMs: 20_000, intervalMs: 250 },
  );
  if (!ready) {
    const message = await session.eval(`document.querySelector('[role="dialog"]')?.innerText ?? 'dialog missing'`);
    throw new Error(`Manual form never became ready: ${message.slice(-500)}`);
  }
}

async function openRegistryForm(session, name, markOpened) {
  await assertNoOpenRunDialog(session, 'before opening the Registry form');
  await navigate(session, '#/registry');
  await assertNoOpenRunDialog(session, 'after navigating to Registry');
  await setInput(session, 'input[aria-label="Search registry"]', 'memory');
  const ready = await session.until(
    `document.querySelector('button[aria-label=${JSON.stringify(`Run ${REGISTRY_SERVER}`)}]') !== null`,
    { timeoutMs: 45_000, intervalMs: 500 },
  );
  if (!ready) throw new Error(`Registry did not provide a Run ${REGISTRY_SERVER} action`);

  const selected = await session.eval(`(() => {
    if (document.querySelector('[role="dialog"]')) return 'DIALOG_ALREADY_OPEN';
    const button = document.querySelector('button[aria-label=${JSON.stringify(`Run ${REGISTRY_SERVER}`)}]');
    const item = button?.closest('li');
    if (!button || !item || !/server-memory/i.test(item.innerText)) return 'MEMORY_ENTRY_MISSING';
    button.click();
    return 'OK';
  })()`);
  if (selected !== 'OK') throw new Error(`Could not select the Memory registry entry: ${selected}`);
  markOpened();

  const opened = await session.until(`document.querySelector('[role="dialog"] input[aria-label="Image"]') !== null`, {
    timeoutMs: 10_000,
    intervalMs: 250,
  });
  if (!opened) throw new Error('Registry Run action did not open the install form');

  const image = await session.eval(`document.querySelector('[role="dialog"] input[aria-label="Image"]')?.value ?? ''`);
  if (!/server-memory/i.test(image)) throw new Error(`Registry prefill was not the Memory image: ${image}`);
  await setInput(session, '[role="dialog"] input[aria-label="Name"]', name);
  const formReady = await session.until(
    `(() => {const b=document.querySelector('[role="dialog"] button[type="submit"]');return !!b&&!b.disabled})()`,
    { timeoutMs: 20_000, intervalMs: 250 },
  );
  if (!formReady) throw new Error('Registry install form never became ready');
  return image;
}

async function submitDialog(session, name) {
  // Mark it owned before clicking: if the UI submits but the RPC response is
  // delayed or fails, finally still attempts exact-name cleanup.
  submittedNames.add(name);
  const clicked = await session.eval(`(() => {
    const button = document.querySelector('[role="dialog"] button[type="submit"]');
    if (!button) return 'NOT_FOUND';
    if (button.disabled) return 'DISABLED';
    button.click();
    return 'OK';
  })()`);
  if (clicked !== 'OK') throw new Error(`Install submit was not accepted: ${clicked}`);
  const closed = await session.until(`document.querySelector('[role="dialog"]') === null`, {
    timeoutMs: 15_000,
    intervalMs: 250,
  });
  if (!closed) throw new Error('Install form stayed open after submit');
  await navigate(session, '#/');
}

async function waitForRunning(session, name) {
  const deadline = Date.now() + CREATE_TIMEOUT_MS;
  let lastState = '';
  while (Date.now() < deadline) {
    const state = await session.eval(`(() => {
      const row = [...document.querySelectorAll('[role="row"][aria-label]')]
        .find(candidate => candidate.getAttribute('aria-label') === ${JSON.stringify(name)});
      if (row) return 'ROW:' + row.innerText;
      const error = [...document.querySelectorAll('[data-testid="create-error"]')]
        .find(candidate => candidate.innerText.includes(${JSON.stringify(name)}));
      if (error) return 'FAILED:' + error.innerText;
      const pending = [...document.querySelectorAll('[data-testid="create-pending"]')]
        .some(candidate => candidate.innerText.includes(${JSON.stringify(name)}));
      return pending ? 'PENDING' : '';
    })()`);
    if (state !== lastState && state) {
      console.log(`      ${name}: ${state.startsWith('ROW:') ? state.slice(4).replace(/\n/g, ' | ') : state}`);
      lastState = state;
    }
    if (state.startsWith('FAILED:')) throw new Error(state.slice('FAILED:'.length).replace(/\n/g, ' | '));
    if (state.startsWith('ROW:')) {
      const row = state.slice('ROW:'.length);
      if (/\brunning\b/i.test(row) && /server-memory/i.test(row)) return row.replace(/\n/g, ' | ');
      if (/\b(error|failed|unauthenticated)\b/i.test(row)) throw new Error(`Workload entered a failure state: ${row.replace(/\n/g, ' | ')}`);
    }
    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error(`Timed out after ${CREATE_TIMEOUT_MS}ms waiting for ${name} to reach Running`);
}

async function cleanupWorkload(session, name) {
  await navigate(session, '#/');
  await waitForWorkloadsView(session);
  await assertWorkloadsBackendReachable(session);
  const deadline = Date.now() + CLEANUP_TIMEOUT_MS;
  let info;
  while (Date.now() < deadline) {
    const current = await workloadObservation(session, name);
    if (current.ready && current.reachable && current.row) {
      info = current.row;
      break;
    }
    let fresh;
    if (current.failedCreate) {
      const outcome = await refreshFailedCreateForCleanup(
        session,
        name,
        () => freshWorkloadObservation(session, name),
        (_exactName, row) => {
          info = row;
        },
      );
      fresh = outcome.view;
      if (outcome.kind === 'found') break;
      if (outcome.kind === 'gone') {
        console.log(`      cleanup: fresh workload list confirms ${name} is absent`);
        return;
      }
    }
    if (!current.pending) {
      fresh ??= await freshWorkloadObservation(session, name);
      if (fresh.failedCreate) {
        const outcome = await refreshFailedCreateForCleanup(
          session,
          name,
          () => freshWorkloadObservation(session, name),
          (_exactName, row) => {
            info = row;
          },
        );
        fresh = outcome.view;
        if (outcome.kind === 'found') break;
        if (outcome.kind === 'gone') {
          console.log(`      cleanup: fresh workload list confirms ${name} is absent`);
          return;
        }
      }
      if (fresh.ready && fresh.reachable && fresh.row) {
        info = fresh.row;
        break;
      }
      if (isWorkloadConfirmedGone(fresh)) {
        console.log(`      cleanup: fresh workload list confirms ${name} is absent`);
        return;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 2_000));
  }
  if (!info) throw new Error(`Could not safely locate ${name} for cleanup; no other workloads were touched`);

  const deleteAttempt = async () => {
    const clicked = await session.click(`Delete ${name}`);
    if (clicked !== 'OK') throw new Error(`Could not arm delete for ${name}: ${clicked}`);
    const confirming = await session.until(
      `document.querySelector('button[aria-label=${JSON.stringify(`Confirm delete ${name}`)}]') !== null`,
      { timeoutMs: 10_000, intervalMs: 250 },
    );
    if (!confirming) throw new Error(`Delete confirmation did not appear for ${name}`);
    const confirmed = await session.click(`Confirm delete ${name}`);
    if (confirmed !== 'OK') throw new Error(`Could not confirm delete for ${name}: ${confirmed}`);
  };

  const waitForDeleteOutcome = async () => {
    const deadline = Date.now() + CLEANUP_TIMEOUT_MS;
    let current;
    while (Date.now() < deadline) {
      current = await workloadObservation(session, name);
      if (current.ready && current.reachable && !current.pending && !current.row) {
        current = await freshWorkloadObservation(session, name);
      }
      if (isWorkloadConfirmedGone(current)) return { kind: 'gone' };
      const observedRow = current.ready && current.reachable ? current.row : undefined;
      if (observedRow && needsStoppedDeleteRetry(observedRow)) {
        return { kind: 'retry', row: observedRow };
      }
      await new Promise(resolve => setTimeout(resolve, 1_000));
    }
    const observedRow = current?.ready && current.reachable ? current.row : undefined;
    return { kind: 'timeout', row: observedRow };
  };

  await deleteAttempt();
  let outcome = await waitForDeleteOutcome();
  if (outcome.kind === 'retry') {
    console.log(`      cleanup: stop timed out but ${name} is confirmed stopped; retrying exact-name delete`);
    await deleteAttempt();
    outcome = await waitForDeleteOutcome();
  }
  if (outcome.kind !== 'gone') {
    const status = outcome.row?.status?.replace(/\n/g, ' | ') || 'unknown';
    const error = outcome.row?.error?.replace(/\n/g, ' | ');
    const detail = outcome.row
      ? `${name} remained after delete (status: ${status})${error ? ` — ${error}` : ''}`
      : `Could not confirm deletion for ${name}; the workloads view was not reliably reachable before cleanup timed out`;
    throw new Error(detail);
  }
  console.log(`      cleanup: deleted ${name}`);
}

async function runCase(session, label, name, openForm) {
  let casePassed = false;
  try {
    await assertNoOpenRunDialog(session, `before the ${label} case`);
    await assertNameAvailable(session, name);
    await assertNoOpenRunDialog(session, `before opening the ${label} form`);
    await withOwnedRunDialog(session, async markOpened => {
      const detail = await openForm(markOpened);
      if (label === 'custom image') {
        const expected = await session.eval(`document.querySelector('[role="dialog"] input[aria-label="Image"]')?.value ?? ''`);
        if (expected !== IMAGE) throw new Error(`Custom form image mismatch: ${expected}`);
      }
      if (typeof detail === 'string') console.log(`      selected image: ${detail}`);
      await submitDialog(session, name);
    });
    const row = await waitForRunning(session, name);
    casePassed = true;
    report(`${label} server reaches Running`, true, row);
  } catch (error) {
    report(`${label} server reaches Running`, false, error instanceof Error ? error.message : String(error));
  } finally {
    if (submittedNames.has(name)) {
      try {
        await cleanupWorkload(session, name);
      } catch (error) {
        report(`${label} test workload cleanup`, false, error instanceof Error ? error.message : String(error));
        casePassed = false;
      }
      submittedNames.delete(name);
    }
  }
  if (casePassed) report(`${label} flow`, true);
}

let session;
try {
  const sourceCheck = assertNoSourceLoaded();
  report('remote extension process (no source folder)', true, sourceCheck);

  const host = (await targets()).find(target => target.type === 'page' && target.url.includes('app.asar'));
  if (!host?.webSocketDebuggerUrl) throw new Error('Podman Desktop host CDP target not found');
  const hostSession = await Session.open(host.webSocketDebuggerUrl);
  let extensionCard;
  try {
    const opened = await hostSession.eval(`(() => {
      const link = [...document.querySelectorAll('a')].find(a => a.textContent.trim() === 'Extensions');
      if (!link) return 'NOT_FOUND';
      link.click();
      return 'OK';
    })()`);
    if (opened !== 'OK') throw new Error('Podman Desktop Extensions page is unavailable');
    const pageReady = await hostSession.until(`document.body.innerText.includes('Install custom...')`, {
      timeoutMs: 20_000,
      intervalMs: 250,
    });
    if (!pageReady) throw new Error('Podman Desktop Extensions page did not load');
    extensionCard = validateRemoteExtensionCard(await hostSession.text());
  } finally {
    hostSession.close();
  }
  report('ToolHive is installed from OCI, not dev mode', true, extensionCard);

  await openPanel('MCP Servers');
  const target = await findWebview();
  session = await Session.open(target.webSocketDebuggerUrl);
  await assertNoOpenRunDialog(session, 'at E2E startup');
  await navigate(session, '#/');
  await waitForWorkloadsView(session);
  await assertWorkloadsBackendReachable(session);
  report('ToolHive backend is reachable', true);
  const baselineNames = await session.eval(
    `[...document.querySelectorAll('[role="row"][aria-label]')].map(row => row.getAttribute('aria-label'))`,
  );

  await navigate(session, '#/registry');
  const registryReady = await session.until(
    `document.querySelector('button[aria-label=${JSON.stringify(`Run ${REGISTRY_SERVER}`)}]') !== null`,
    { timeoutMs: 45_000, intervalMs: 500 },
  );
  await runIndependentCreationCases({
    registryReady,
    runCustomImage: () =>
      runCase(session, 'custom image', workloadNames.custom, async markOpened => {
        await openManualForm(session, IMAGE, workloadNames.custom, markOpened);
      }),
    runRegistry: () =>
      runCase(session, 'registry', workloadNames.registry, async markOpened => {
        return openRegistryForm(session, workloadNames.registry, markOpened);
      }),
    reportRegistryUnavailable: () =>
      report(`Registry has runnable ${REGISTRY_SERVER} entry`, false, `Registry did not load a runnable ${REGISTRY_SERVER} server`),
  });
  if (registryReady) report(`Registry has runnable ${REGISTRY_SERVER} entry`, true);

  await navigate(session, '#/');
  await waitForWorkloadsView(session);
  await assertWorkloadsBackendReachable(session);
  const remainingNames = new Set(
    await session.eval(`[...document.querySelectorAll('[role="row"][aria-label]')].map(row => row.getAttribute('aria-label'))`),
  );
  const missingExisting = baselineNames.filter(name => !remainingNames.has(name));
  report(
    'pre-existing workloads preserved',
    missingExisting.length === 0,
    missingExisting.length ? `missing: ${missingExisting.join(', ')}` : `${baselineNames.length} existing workload(s) remain`,
  );
  const leftoverTests = Object.values(workloadNames).filter(name => remainingNames.has(name));
  report(
    'test workloads cleaned up',
    leftoverTests.length === 0,
    leftoverTests.length ? `left behind: ${leftoverTests.join(', ')}` : 'both generated names are absent',
  );
} catch (error) {
  report('E2E setup', false, error instanceof Error ? error.message : String(error));
} finally {
  if (session) session.close();
}

console.log(failures === 0 ? '\nAll remote creation checks passed.' : `\n${failures} remote creation check(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
