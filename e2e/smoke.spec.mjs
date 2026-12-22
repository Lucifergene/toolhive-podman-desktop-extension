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
