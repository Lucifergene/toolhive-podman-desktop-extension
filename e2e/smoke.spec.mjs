import assert from 'node:assert/strict';
import test from 'node:test';
import * as smokeUtils from './smoke-utils.mjs';
import { backendReachable, setSmokeName, SMOKE_SETTLE_TIMEOUT_MS, workloadsViewReady } from './smoke-utils.mjs';

function makeDocument({ noServer = false, alertTitles = [] } = {}) {
  const document = {
    querySelector(selector) {
      if (selector === '[data-testid="no-server"]') return noServer ? {} : null;
      throw new Error(`Unexpected selector: ${selector}`);
    },
    querySelectorAll(selector) {
      if (selector === '[data-alert-title]') return alertTitles.map(textContent => ({ textContent }));
      throw new Error(`Unexpected selector: ${selector}`);
    },
  };
  return document;
}

function makeWorkloadsDocument({ table = false, noWorkloads = false, noServer = false, alertTitles = [] } = {}) {
  return {
    querySelector(selector) {
      if (selector === 'table:not([aria-busy="true"]) tbody') return table ? {} : null;
      if (selector === 'table[aria-busy="true"]') return null;
      if (selector === '[data-testid="no-workloads"]') return noWorkloads ? {} : null;
      if (selector === '[data-testid="no-server"]') return noServer ? {} : null;
      if (selector === '[data-testid="create-pending"]') return null;
      throw new Error(`Unexpected selector: ${selector}`);
    },
    querySelectorAll(selector) {
      if (selector === '[data-alert-title]') return alertTitles.map(textContent => ({ textContent }));
      throw new Error(`Unexpected selector: ${selector}`);
    },
  };
}

test('a workload-specific alert does not imply the ToolHive backend is down', () => {
  assert.equal(backendReachable(makeDocument({ alertTitles: ['Could not create example-server'] })), true);
});

test('the known backend-down states are reported as unreachable', () => {
  assert.equal(backendReachable(makeDocument({ noServer: true })), false);
  assert.equal(backendReachable(makeDocument({ alertTitles: ['Cannot reach ToolHive'] })), false);
  assert.equal(backendReachable(makeDocument({ alertTitles: ['ToolHive API error'] })), false);
});

test('a create-error alert does not count as a loaded workloads view', () => {
  assert.equal(workloadsViewReady(makeWorkloadsDocument({ alertTitles: ['Could not create example-server'] })), false);
  assert.equal(workloadsViewReady(makeWorkloadsDocument({ table: true })), true);
  assert.equal(
    workloadsViewReady(makeWorkloadsDocument({ alertTitles: ['ToolHive API error'] })),
    true,
    'a stable backend error view should proceed to the explicit pre-mutation backend check',
  );
});

test('pending-only create state is ready for exact-name cleanup, but not while the list is loading', () => {
  const pendingOnly = {
    querySelector(selector) {
      if (selector === 'table:not([aria-busy="true"]) tbody') return null;
      if (selector === 'table[aria-busy="true"]') return null;
      if (selector === '[data-testid="no-workloads"]') return null;
      if (selector === '[data-testid="no-server"]') return null;
      if (selector === '[data-testid="create-pending"]') return {};
      throw new Error(`Unexpected selector: ${selector}`);
    },
    querySelectorAll: () => [],
  };
  const loadingPending = {
    ...pendingOnly,
    querySelector(selector) {
      if (selector === 'table[aria-busy="true"]') return {};
      return pendingOnly.querySelector(selector);
    },
  };

  assert.equal(workloadsViewReady(pendingOnly), true);
  assert.equal(workloadsViewReady(loadingPending), false);
});

test('a server-starting state is not treated as a settled workload view', () => {
  assert.equal(workloadsViewReady(makeWorkloadsDocument()), false);
});

test('a loading workload table is not treated as settled even when a create is pending', () => {
  const document = makeWorkloadsDocument();
  document.querySelector = selector => {
    if (selector === 'table[aria-busy="true"]') return {};
    if (selector === '[data-testid="create-pending"]') return {};
    if (selector === 'table:not([aria-busy="true"]) tbody') return null;
    if (selector === '[data-testid="no-workloads"]' || selector === '[data-testid="no-server"]') return null;
    throw new Error(`Unexpected selector: ${selector}`);
  };

  assert.equal(workloadsViewReady(document), false);
});

test('smoke waits longer than the backend runtime retry budget before reporting startup failure', () => {
  assert.equal(SMOKE_SETTLE_TIMEOUT_MS, 45_000);
});

test('sets the optional smoke workload name through the Run dialog Name field', () => {
  const events = [];
  const input = { value: '', dispatchEvent: event => events.push(event.type) };
  class Input {}
  Object.defineProperty(Input.prototype, 'value', {
    get() {
      return input.value;
    },
    set(value) {
      input.value = value;
    },
  });
  class BrowserEvent {
    constructor(type) {
      this.type = type;
    }
  }
  let selected;
  const document = {
    defaultView: { HTMLInputElement: Input, Event: BrowserEvent },
    querySelector(selector) {
      selected = selector;
      return input;
    },
  };

  assert.equal(setSmokeName(document, 'e2e-smoke-memory'), 'OK');
  assert.equal(selected, '[role="dialog"] input[aria-label="Name"]');
  assert.equal(input.value, 'e2e-smoke-memory');
  assert.deepEqual(events, ['input', 'change']);
});

test('does not report the smoke workload name as set when the Run dialog has no Name field', () => {
  assert.equal(
    setSmokeName({ defaultView: {}, querySelector: () => null }, 'e2e-smoke-memory'),
    'NAME_INPUT_NOT_FOUND',
  );
});

test('generates a distinct run-specific name for each optional smoke create', () => {
  assert.equal(typeof smokeUtils.generateSmokeName, 'function');
  const first = smokeUtils.generateSmokeName();
  const second = smokeUtils.generateSmokeName();

  assert.match(first, /^e2e-smoke-memory-[a-z0-9-]+$/);
  assert.notEqual(first, second);
});

test('matches only an exact workload row name for smoke collision checks', () => {
  assert.equal(typeof smokeUtils.hasSmokeWorkload, 'function');
  const document = {
    querySelectorAll: () => [
      { getAttribute: () => 'e2e-smoke-memory-existing' },
      { getAttribute: () => 'e2e-smoke-memory-run-a' },
    ],
  };

  assert.equal(smokeUtils.hasSmokeWorkload(document, 'e2e-smoke-memory-run-a'), true);
  assert.equal(smokeUtils.hasSmokeWorkload(document, 'e2e-smoke-memory'), false);
  assert.equal(smokeUtils.hasSmokeWorkload(document, 'e2e-smoke-memory-run-b'), false);
});

test('clicks the smoke dialog submit control even when it is labeled Install', () => {
  let clicks = 0;
  const dialog = {
    querySelectorAll(selector) {
      assert.equal(selector, 'button[type="submit"]');
      return [{ innerText: 'Install', disabled: false, click: () => clicks++ }];
    },
  };
  const document = {
    querySelector(selector) {
      assert.equal(selector, '[role="dialog"]');
      return dialog;
    },
  };

  assert.equal(typeof smokeUtils.clickSmokeSubmit, 'function');
  assert.equal(smokeUtils.clickSmokeSubmit(document), 'OK');
  assert.equal(clicks, 1);
});

test('waits for the smoke submit control to enable before clicking it', async () => {
  let readinessPolls = 0;
  let clicks = 0;
  const session = {
    async until(expression, options) {
      assert.match(expression, /button\[type="submit"\]/);
      assert.match(expression, /!button\.disabled/);
      assert.deepEqual(options, { timeoutMs: 20_000, intervalMs: 250 });
      for (const enabled of [false, false, true]) {
        readinessPolls++;
        if (enabled) return true;
      }
      return false;
    },
    async eval(expression) {
      assert.match(expression, /button\[type="submit"\]/);
      clicks++;
      return 'OK';
    },
  };

  assert.equal(typeof smokeUtils.submitSmokeCreate, 'function');
  assert.equal(await smokeUtils.submitSmokeCreate(session), 'OK');
  assert.equal(readinessPolls, 3);
  assert.equal(clicks, 1);
});

test('smoke cleanup requires a successful submit and an observed exact-name workload', async () => {
  assert.equal(typeof smokeUtils.runOwnedSmokeCreate, 'function');
  const name = 'e2e-smoke-memory-run-token';
  const execute = options => smokeUtils.runOwnedSmokeCreate({ name, ...options });

  for (const scenario of [
    {
      label: 'collision',
      prepare: false,
      submit: true,
      created: true,
      expectedCalls: ['prepare'],
      expectedReason: 'name-collision',
    },
    {
      label: 'submit failure',
      prepare: true,
      submit: false,
      created: true,
      expectedCalls: ['prepare', 'submit'],
      expectedReason: 'submit-not-accepted',
    },
    {
      label: 'unobserved create',
      prepare: true,
      submit: true,
      created: false,
      expectedCalls: ['prepare', 'submit', 'created'],
      expectedReason: 'create-not-observed',
    },
    {
      label: 'created but did not reach Running',
      prepare: true,
      submit: true,
      created: true,
      running: false,
      expectedCalls: ['prepare', 'submit', 'created', 'running', `cleanup:${name}`],
      expectedReason: 'complete',
    },
  ]) {
    const calls = [];
    const result = await execute({
      prepare: async exactName => {
        calls.push('prepare');
        assert.equal(exactName, name);
        return scenario.prepare;
      },
      submit: async exactName => {
        calls.push('submit');
        assert.equal(exactName, name);
        return scenario.submit;
      },
      waitForCreated: async exactName => {
        calls.push('created');
        assert.equal(exactName, name);
        return scenario.created;
      },
      waitForRunning: async exactName => {
        calls.push('running');
        assert.equal(exactName, name);
        return scenario.running ?? true;
      },
      cleanup: async exactName => {
        calls.push(`cleanup:${exactName}`);
      },
    });

    assert.deepEqual(calls, scenario.expectedCalls, scenario.label);
    assert.equal(result.reason, scenario.expectedReason, scenario.label);
    assert.equal(
      result.deleted,
      scenario.expectedCalls.some(call => call.startsWith('cleanup:')),
      scenario.label,
    );
  }
});

test('cleans an observed smoke workload even when the Running check throws', async () => {
  const name = 'e2e-smoke-memory-run-token';
  const calls = [];
  await assert.rejects(
    smokeUtils.runOwnedSmokeCreate({
      name,
      prepare: async () => true,
      submit: async () => true,
      waitForCreated: async () => true,
      waitForRunning: async () => {
        calls.push('running');
        throw new Error('CDP disconnected');
      },
      cleanup: async exactName => calls.push(`cleanup:${exactName}`),
    }),
    /CDP disconnected/,
  );
  assert.deepEqual(calls, ['running', `cleanup:${name}`]);
});

test('the smoke Run-form check leaves a pre-existing draft untouched', async () => {
  let evalCalls = 0;
  let closeCalls = 0;
  const session = {
    eval: async () => {
      evalCalls++;
      return 'DIALOG_ALREADY_OPEN';
    },
    until: async () => {
      throw new Error('must not wait for a dialog that smoke did not open');
    },
    click: async () => {
      closeCalls++;
      return 'OK';
    },
  };

  assert.equal(typeof smokeUtils.runSmokeFormCheck, 'function');
  const result = await smokeUtils.runSmokeFormCheck(session);

  assert.deepEqual(result, { formOpened: false, detail: 'DIALOG_ALREADY_OPEN', dialogClosed: false });
  assert.equal(evalCalls, 1, 'an existing dialog is rejected before any other UI action');
  assert.equal(closeCalls, 0, 'smoke must never close a dialog it did not open');
});
