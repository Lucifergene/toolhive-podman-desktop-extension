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
import {
  backendReachable as backendReachableInDocument,
  runSmokeFormCheck,
  setSmokeName,
  SMOKE_SETTLE_TIMEOUT_MS,
  workloadsViewReady as workloadsViewReadyInDocument,
} from './smoke-utils.mjs';

const CREATE = process.argv.includes('--create');
const NAME = 'e2e-smoke-memory';
const IMAGE_FRAGMENT = 'server-memory';

const sleep = ms => new Promise(r => setTimeout(r, ms));

let failures = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

await openPanel('ToolHive');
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

const rows = await s.eval(`document.querySelectorAll('tbody tr').length`);
console.log(`      ${rows} workload row(s)`);

// Stopped workloads must be listed, otherwise their Start action is unreachable.
if (rows > 0) {
  const starts = await s.eval(`document.querySelectorAll('button[aria-label^="Start "]').length`);
  const stopped = await s.eval(
    `[...document.querySelectorAll('tbody tr')].filter(r=>/stopped|error|unauthenticated/.test(r.innerText)).length`,
  );
  check('stopped workloads expose Start', stopped === 0 || starts > 0, `${stopped} stopped, ${starts} Start buttons`);
}

// ---- registry loads from the ToolHive REST API ----------------------------
await s.eval(`location.hash = '#/registry'; 1`);
await sleep(3000);
const regCount = await s.eval(`document.querySelectorAll('button[aria-label^="Run "]').length`);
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
  await s.eval(`location.hash = '#/registry'; 1`);
  await sleep(2500);
  const clicked = await s.eval(`(() => {
    const btns = [...document.querySelectorAll('button[aria-label^="Run "]')];
    for (const b of btns) {
      let n = b;
      for (let i = 0; i < 8 && n; i++) {
        if ((n.innerText || '').includes(${JSON.stringify(IMAGE_FRAGMENT)})) { b.click(); return 'OK'; }
        const p = n.parentElement;
        if (p && p.querySelectorAll('button[aria-label^="Run "]').length > 1) break;
        n = p;
      }
    }
    return 'NOT_FOUND';
  })()`);
  check(`registry has ${IMAGE_FRAGMENT}`, clicked === 'OK', clicked);

  if (clicked === 'OK') {
    await sleep(2000);
    const nameResult = await s.eval(`(${setSmokeName.toString()})(document, ${JSON.stringify(NAME)})`);
    const nameSet = nameResult === 'OK';
    check('run form name set', nameSet, nameSet ? '' : nameResult);

    if (nameSet) {
      await sleep(500);
      await s.eval(`(() => {
        const dialog = document.querySelector('[role="dialog"]');
        const button = [...(dialog?.querySelectorAll('button') ?? [])].find(x => /^run$/i.test(x.innerText.trim()));
        if (button) button.click();
        return !!button;
      })()`);

      const running = await s.until(
        `[...document.querySelectorAll('tbody tr')].some(r => r.innerText.includes(${JSON.stringify(NAME)}) && /running/.test(r.innerText))`,
        { timeoutMs: 300000, intervalMs: 5000 },
      );
      check('workload reaches running', running);

      // Two-step confirm: the first Delete arms it, the second commits.
      console.log('      delete:', await s.click(`Delete ${NAME}`));
      await sleep(1200);
      console.log('      confirm:', await s.click(`Confirm delete ${NAME}`));
      const gone = await s.until(
        `![...document.querySelectorAll('tbody tr')].some(r => r.innerText.includes(${JSON.stringify(NAME)}))`,
        { timeoutMs: 180000, intervalMs: 5000 },
      );
      check('workload deleted', gone);
    }
  }
}

s.close();
console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
