/**
 * End-to-end smoke test against a real Podman Desktop + real ToolHive server.
 *
 *   npm run build && bash e2e/start-dev.sh && node e2e/smoke.mjs
 *
 * Read-only by default: it opens the panel, checks the workload list and the
 * registry, and asserts the Run form receives a decoded image reference.
 * Pass --create to additionally run, verify and delete a throwaway MCP server
 * (pulls an image; can take a few minutes on a cold cache).
 */

import { findWebview, openPanel, Session } from './cdp.mjs';
import { withOwnedRunDialog } from './create-workloads-utils.mjs';
import {
  backendReachable as backendReachableInDocument,
  generateSmokeName,
  hasSmokeWorkload,
  runOwnedSmokeCreate,
  SMOKE_CREATE_TIMEOUT_MS,
  runSmokeFormCheck,
  setSmokeName,
  submitSmokeCreate,
  SMOKE_SETTLE_TIMEOUT_MS,
  workloadsViewReady as workloadsViewReadyInDocument,
} from './smoke-utils.mjs';

const CREATE = process.argv.includes('--create');
const NAME = generateSmokeName();
const IMAGE_FRAGMENT = 'server-memory';

const sleep = ms => new Promise(r => setTimeout(r, ms));

let failures = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

await openPanel('MCP Servers');
const s = await Session.open((await findWebview()).webSocketDebuggerUrl);
const existingDialog = await s.eval(`document.querySelector('[role="dialog"]') !== null`);
if (existingDialog) {
  throw new Error('Refusing to run smoke checks while a Run dialog is already open; its draft must be preserved');
}
// The panel keeps its route between runs; start from the workload list.
await s.eval(`location.hash = '#/'; 1`);
const workloadsSettled = await s.until(`(${workloadsViewReadyInDocument.toString()})(document)`, {
  timeoutMs: SMOKE_SETTLE_TIMEOUT_MS,
  intervalMs: 250,
});

// ---- panel loads and the RPC round-trip works -----------------------------
const text = await s.text();
check('webview rendered', /MCP Servers/.test(text), text.slice(0, 60).replace(/\n/g, ' '));
check('workloads view settled', workloadsSettled, workloadsSettled ? '' : 'still loading or ToolHive is starting');
// A failed startup renders the no-server card, while a ToolHive REST/API
// connection failure renders ErrorBanner. Neither should be mistaken for a
// reachable backend merely because the copy differs from an old error string.
const backendReachable = workloadsSettled && (await s.eval(`(${backendReachableInDocument.toString()})(document)`));
check('backend reachable (no startup or connection error)', backendReachable);

// The thv server repopulates its workload state asynchronously after a
// Podman Desktop restart; a settled-but-empty list can be a startup race.
// Wait (bounded) for rows to appear before counting; a genuinely empty
// server still passes (the rows>0 gate only guards the Start-button check).
let rows = 0;
for (let i = 0; i < 40 && rows === 0; i += 1) {
  rows = await s.eval(`document.querySelectorAll('[role="row"][aria-label]').length`);
  if (rows === 0) {
    await sleep(500);
    await s.eval(`location.hash = '#/'; 1`); // a navigation nudge re-runs the poll-backed render
  }
}
console.log(`      ${rows} workload row(s)`);

// Stopped workloads must be listed, otherwise their Start action is unreachable.
if (rows > 0) {
  const starts = await s.eval(`document.querySelectorAll('button[aria-label^="Start "]').length`);
  const stopped = await s.eval(
    `[...document.querySelectorAll('[role="row"][aria-label]')].filter(r=>/stopped|error|unauthenticated/.test(r.innerText)).length`,
  );
  check('stopped workloads expose Start', stopped === 0 || starts > 0, `${stopped} stopped, ${starts} Start buttons`);
}

// ---- registry loads from the ToolHive REST API ----------------------------
await s.eval(`location.hash = '#/registry'; 1`);
await sleep(3000);
const regCount = await s.eval(`document.querySelectorAll('[data-testid="registry-card"]').length`);
check('registry lists servers', regCount > 0, `${regCount} entries`);

// ---- the Run form receives a decoded image --------------------------------
// tinro does not decodeURIComponent query values; without lib/queryParam the
// image arrives as "ghcr.io%2F…%3A0.3.0" and the create POST fails with 500.
const formCheck = await runSmokeFormCheck(s);
if (formCheck.formOpened) {
  const image = formCheck.image ?? '';
  check('run form image is decoded', image.length > 0 && !/%2F|%3A/i.test(image), image.slice(0, 70));
  check('run form closed after smoke check', formCheck.dialogClosed, formCheck.dialogClosed ? 'OK' : 'still open');
} else {
  check('run form opens', false, formCheck.detail);
}

// ---- optional: full create → running → delete -----------------------------
if (CREATE) {
  try {
    const result = await withOwnedRunDialog(s, async markOpened =>
      runOwnedSmokeCreate({
        name: NAME,
        prepare: async name => {
          await s.eval(`location.hash = '#/'; 1`);
          const settled = await s.until(`(${workloadsViewReadyInDocument.toString()})(document)`, {
            timeoutMs: SMOKE_SETTLE_TIMEOUT_MS,
            intervalMs: 250,
          });
          if (!settled) throw new Error('Workloads view did not settle before checking the smoke name');
          if (!(await s.eval(`(${backendReachableInDocument.toString()})(document)`))) {
            throw new Error('ToolHive backend is not reachable before optional smoke creation');
          }
          if (await s.eval(`(${hasSmokeWorkload.toString()})(document, ${JSON.stringify(name)})`)) return false;

          await s.eval(`location.hash = '#/registry'; 1`);
          const registryReady = await s.until(
            `(() => [...document.querySelectorAll('button[aria-label^="Run "]')].some(button => {
              let node = button;
              for (let i = 0; i < 8 && node; i++, node = node.parentElement) {
                if ((node.innerText || '').includes(${JSON.stringify(IMAGE_FRAGMENT)})) return true;
                if (node.parentElement?.querySelectorAll('button[aria-label^="Run "]').length > 1) break;
              }
              return false;
            }))()`,
            { timeoutMs: SMOKE_SETTLE_TIMEOUT_MS, intervalMs: 500 },
          );
          if (!registryReady) throw new Error(`Registry has no runnable ${IMAGE_FRAGMENT} entry`);
          const opened = await s.eval(`(() => {
            const buttons = [...document.querySelectorAll('button[aria-label^="Run "]')];
            for (const button of buttons) {
              let node = button;
              for (let i = 0; i < 8 && node; i++, node = node.parentElement) {
                if ((node.innerText || '').includes(${JSON.stringify(IMAGE_FRAGMENT)})) { button.click(); return 'OK'; }
                if (node.parentElement?.querySelectorAll('button[aria-label^="Run "]').length > 1) break;
              }
            }
            return 'NOT_FOUND';
          })()`);
          if (opened !== 'OK') throw new Error(`Could not open the ${IMAGE_FRAGMENT} Run form: ${opened}`);
          markOpened();

          const formReady = await s.until(
            `document.querySelector('[role="dialog"] input[aria-label="Name"]') !== null`,
            {
              timeoutMs: 10_000,
              intervalMs: 250,
            },
          );
          if (!formReady) throw new Error('Memory Run form did not open');
          const nameResult = await s.eval(`(${setSmokeName.toString()})(document, ${JSON.stringify(name)})`);
          if (nameResult !== 'OK') throw new Error(`Could not set unique smoke workload name: ${nameResult}`);
          return true;
        },
        submit: async () => (await submitSmokeCreate(s)) === 'OK',
        waitForCreated: async name => {
          await s.eval(`location.hash = '#/'; 1`);
          const settled = await s.until(`(${workloadsViewReadyInDocument.toString()})(document)`, {
            timeoutMs: SMOKE_SETTLE_TIMEOUT_MS,
            intervalMs: 250,
          });
          if (!settled || !(await s.eval(`(${backendReachableInDocument.toString()})(document)`))) return false;
          const outcomeObserved = await s.until(
            `(${hasSmokeWorkload.toString()})(document, ${JSON.stringify(name)}) ||
              [...document.querySelectorAll('[data-testid="create-error"]')].some(error => error.innerText.includes(${JSON.stringify(name)}))`,
            {
              timeoutMs: SMOKE_CREATE_TIMEOUT_MS,
              intervalMs: 2_000,
            },
          );
          if (!outcomeObserved) return false;
          return s.eval(`(${hasSmokeWorkload.toString()})(document, ${JSON.stringify(name)})`);
        },
        waitForRunning: name =>
          s.until(
            `(() => {
              const row = document.querySelector('[role="row"][aria-label=${JSON.stringify(name)}]');
              return !!row && /\\brunning\\b/i.test(row.innerText);
            })()`,
            { timeoutMs: SMOKE_CREATE_TIMEOUT_MS, intervalMs: 5_000 },
          ),
        cleanup: async name => {
          if (!(await s.eval(`(${hasSmokeWorkload.toString()})(document, ${JSON.stringify(name)})`))) return;
          const armed = await s.click(`Delete ${name}`);
          if (armed !== 'OK') throw new Error(`Could not arm delete for owned smoke workload ${name}: ${armed}`);
          const confirming = await s.until(
            `document.querySelector('button[aria-label=${JSON.stringify(`Confirm delete ${name}`)}]') !== null`,
            { timeoutMs: 10_000, intervalMs: 250 },
          );
          if (!confirming) throw new Error(`Delete confirmation did not appear for owned smoke workload ${name}`);
          const confirmed = await s.click(`Confirm delete ${name}`);
          if (confirmed !== 'OK')
            throw new Error(`Could not confirm delete for owned smoke workload ${name}: ${confirmed}`);
          const gone = await s.until(`!(${hasSmokeWorkload.toString()})(document, ${JSON.stringify(name)})`, {
            timeoutMs: 180_000,
            intervalMs: 5_000,
          });
          if (!gone) throw new Error(`Could not confirm deletion of owned smoke workload ${name}`);
        },
      }),
    );

    check(
      'smoke workload name is available',
      result.nameAvailable,
      result.reason === 'name-collision' ? NAME : 'unique name',
    );
    check('smoke workload submit is accepted', result.submitted, result.reason);
    check('smoke workload reaches running', result.running, result.created ? NAME : result.reason);
    if (result.created) check('smoke workload deleted', result.deleted, NAME);
  } catch (error) {
    check('optional smoke create lifecycle', false, error instanceof Error ? error.message : String(error));
  }
}

s.close();
console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
