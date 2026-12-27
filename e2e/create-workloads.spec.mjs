import assert from 'node:assert/strict';
import test from 'node:test';
import * as createWorkloadsUtils from './create-workloads-utils.mjs';

import {
  closeOwnedRunDialog,
  isWorkloadConfirmedGone,
  needsStoppedDeleteRetry,
  runFormDialogOpen,
} from './create-workloads-utils.mjs';

test('retries a timed-out delete only after the UI confirms the workload is stopped', () => {
  assert.equal(
    needsStoppedDeleteRetry({
      status: 'stopped',
      error: 'workload test did not reach stopped within 30s — stop was already issued',
    }),
    true,
  );
  assert.equal(
    needsStoppedDeleteRetry({
      status: 'running',
      error: 'workload test did not reach stopped within 30s — stop was already issued',
    }),
    false,
  );
  assert.equal(needsStoppedDeleteRetry({ status: 'stopped', error: 'network error' }), false);
  assert.equal(needsStoppedDeleteRetry(undefined), false);
});

test('detects an already-open Run dialog so the E2E cannot submit retained settings', () => {
  assert.equal(runFormDialogOpen({ querySelector: () => ({}) }), true);
  assert.equal(runFormDialogOpen({ querySelector: () => null }), false);
});

test('only accepts workload absence after a fresh, settled, reachable view confirms no pending create', () => {
  assert.equal(isWorkloadConfirmedGone({ fresh: true, ready: true, reachable: true, pending: false, row: undefined }), true);
  assert.equal(isWorkloadConfirmedGone({ fresh: false, ready: true, reachable: true, pending: false, row: undefined }), false);
  assert.equal(isWorkloadConfirmedGone({ fresh: true, ready: true, reachable: false, pending: false, row: undefined }), false);
  assert.equal(isWorkloadConfirmedGone({ fresh: true, ready: false, reachable: true, pending: false, row: undefined }), false);
  assert.equal(isWorkloadConfirmedGone({ fresh: true, ready: true, reachable: true, pending: true, row: undefined }), false);
  assert.equal(isWorkloadConfirmedGone({ fresh: true, ready: true, reachable: true, pending: false, row: { status: 'running' } }), false);
});

test('dismissing a failed create refreshes the workload list before cleanup treats it as absent', async () => {
  assert.equal(typeof createWorkloadsUtils.dismissCreateErrorAndRefresh, 'function');

  const name = 'e2e-custom-memory-run-token';
  const calls = [];
  const session = {
    click: async label => {
      calls.push(label);
      return 'OK';
    },
  };
  const freshView = { fresh: true, ready: true, reachable: true, pending: false, row: { status: 'running' } };
  let observed = false;

  const result = await createWorkloadsUtils.dismissCreateErrorAndRefresh(session, name, async () => {
    observed = true;
    return freshView;
  });

  assert.deepEqual(calls, [`Dismiss create error for ${name}`]);
  assert.equal(observed, true);
  assert.equal(result, freshView);
});

// Value: protects=failed-create cleanup never treats an uncertain observation as confirmed absence;
// fails_when=pending/unreachable/not-ready/stale views report gone or a failed dismiss continues cleanup;
// why_new=the existing helper test covered only a late row found after a successful dismiss;
// seam=none; no_claim=runner finally orchestration or upstream create timing (session/observation fixtures).
test('failed-create cleanup distinguishes found, gone and uncertain refreshes and rejects dismiss failure', async () => {
  const name = 'e2e-custom-memory-injected-race';
  const calls = [];
  const session = {
    click: async label => {
      calls.push(label);
      return 'OK';
    },
  };
  const lateRow = { text: `${name}\nrunning`, status: 'running', error: '' };
  const deleted = [];

  assert.equal(typeof createWorkloadsUtils.refreshFailedCreateForCleanup, 'function');
  const outcome = await createWorkloadsUtils.refreshFailedCreateForCleanup(
    session,
    name,
    async () => ({ fresh: true, ready: true, reachable: true, pending: false, row: lateRow }),
    async (exactName, row) => {
      deleted.push({ name: exactName, row });
    },
  );

  assert.deepEqual(calls, [`Dismiss create error for ${name}`]);
  assert.equal(outcome.kind, 'found');
  assert.deepEqual(deleted, [{ name, row: lateRow }]);

  for (const { view, kind } of [
    { view: { fresh: true, ready: true, reachable: true, pending: false }, kind: 'gone' },
    { view: { fresh: true, ready: true, reachable: true, pending: true }, kind: 'pending' },
    { view: { fresh: true, ready: true, reachable: false, pending: false }, kind: 'pending' },
    { view: { fresh: true, ready: true, reachable: false, pending: false, row: lateRow }, kind: 'pending' },
    { view: { fresh: true, ready: false, reachable: true, pending: false, row: lateRow }, kind: 'pending' },
    { view: { fresh: false, ready: true, reachable: true, pending: false }, kind: 'pending' },
  ]) {
    const cleanupCalls = [];
    const result = await createWorkloadsUtils.refreshFailedCreateForCleanup(
      session, name, async () => view, (...args) => cleanupCalls.push(args),
    );
    assert.equal(result.kind, kind, JSON.stringify(view));
    assert.deepEqual(result.view, view);
    assert.deepEqual(cleanupCalls, [], 'uncertain absence must not authorize deletion');
  }

  for (const failure of ['NOT_FOUND', 'DISABLED']) {
    await assert.rejects(createWorkloadsUtils.refreshFailedCreateForCleanup(
      { click: async () => failure }, name,
      async () => assert.fail('failed dismiss must not observe or claim fresh absence'),
      () => assert.fail('failed dismiss must not authorize deletion'),
    ), /Could not dismiss failed create state/);
  }
});

// Value: protects=owned-dialog cleanup explicitly fails when close is rejected or the dialog remains open;
// fails_when=failed clicks or a close timeout silently succeed or trigger a fallback click;
// why_new=the existing close test covered only success and the unowned guard;
// seam=none; no_claim=actual browser click or dialog behavior (session fixture).
test('closes a Run dialog only when it was opened by the current case', async () => {
  let open = true;
  let clicks = 0;
  const session = {
    eval: async () => open,
    click: async label => {
      assert.equal(label, 'Close dialog');
      clicks++;
      open = false;
      return 'OK';
    },
    until: async () => !open,
  };

  await closeOwnedRunDialog(session, true);
  assert.equal(clicks, 1);
  await closeOwnedRunDialog(session, false);
  assert.equal(clicks, 1);

  for (const clicked of ['NOT_FOUND', 'DISABLED', 'OK']) {
    const closeCalls = [];
    const failedSession = {
      eval: async () => true,
      click: async label => {
        closeCalls.push(label);
        return clicked;
      },
      until: async () => {
        assert.equal(clicked, 'OK', 'failed click must not wait as if it succeeded');
        return false;
      },
    };
    await assert.rejects(
      closeOwnedRunDialog(failedSession, true),
      clicked === 'OK' ? /stayed open after closing/ : /Could not close the Run dialog/,
    );
    assert.deepEqual(closeCalls, ['Close dialog'], 'no fallback target may be clicked');
  }
});

test('keeps a pre-existing Run dialog open when a case rejects it before opening its own form', async () => {
  const closeCalls = [];
  const session = {
    eval: async () => true,
    click: async label => {
      closeCalls.push(label);
      return 'OK';
    },
  };

  assert.equal(typeof createWorkloadsUtils.withOwnedRunDialog, 'function');
  await assert.rejects(
    createWorkloadsUtils.withOwnedRunDialog(session, async () => {
      throw new Error('Refusing a pre-existing Run dialog');
    }),
    /pre-existing Run dialog/,
  );

  assert.deepEqual(closeCalls, [], 'failed precheck must not close a dialog the case did not open');
});

test('closes the Run dialog when later case work fails after this case opened it', async () => {
  let dialogOpen = true;
  const closeCalls = [];
  const session = {
    eval: async () => dialogOpen,
    click: async label => {
      closeCalls.push(label);
      dialogOpen = false;
      return 'OK';
    },
    until: async () => !dialogOpen,
  };

  assert.equal(typeof createWorkloadsUtils.withOwnedRunDialog, 'function');
  await assert.rejects(
    createWorkloadsUtils.withOwnedRunDialog(session, async markOpened => {
      markOpened();
      throw new Error('form validation failed');
    }),
    /form validation failed/,
  );

  assert.deepEqual(closeCalls, ['Close dialog']);
});

// Value: protects=extension provenance validation rejects absent, uninstalled and non-OCI cards before submission;
// fails_when=devMode/bundled/pre-installed/missing-version cards pass validation;
// why_new=the existing version test covered only prerelease identity;
// seam=none; no_claim=authenticity or layout of the host Extensions DOM (text fixtures).
test('remote extension validation rejects unsafe provenance and requires the exact visible version', () => {
  const card = 'ToolHive MCP Servers extension\nInstalled\nv0.1.0-rc.1\nPodman\n';

  assert.equal(typeof createWorkloadsUtils.validateRemoteExtensionCard, 'function');
  assert.throws(
    () => createWorkloadsUtils.validateRemoteExtensionCard(card, '0.1.0'),
    /Expected ToolHive MCP Servers extension v0\.1\.0/,
  );
  assert.match(createWorkloadsUtils.validateRemoteExtensionCard(card, '0.1.0-rc.1'), /v0\.1\.0-rc\.1/);

  for (const { text, error } of [
    { text: '', error: /not shown as an installed extension/ },
    { text: 'ToolHive MCP Servers extension\nInstall\nv0.1.0\nPodman\n', error: /not shown as an installed extension/ },
    ...['devMode Extension', 'Bundled extension', 'Pre-installed'].map(provenance => ({
      text: `ToolHive MCP Servers extension\nInstalled\nv0.1.0\n${provenance}\nPodman\n`,
      error: /not a remote custom OCI extension/,
    })),
    { text: 'ToolHive MCP Servers extension\nInstalled\nPodman\n', error: /version was not visible/ },
  ]) {
    assert.throws(() => createWorkloadsUtils.validateRemoteExtensionCard(text, '0.1.0'), error);
  }
  assert.equal(
    createWorkloadsUtils.validateRemoteExtensionCard('ToolHive MCP Servers extension\nInstalled\nv0.1.0\nPodman\n', 'v0.1.0'),
    'ToolHive MCP Servers extension | Installed | v0.1.0',
  );
});

test('a missing Registry entry does not skip the independent custom-image case', async () => {
  let customRuns = 0;
  let registryRuns = 0;
  let unavailableReports = 0;

  assert.equal(typeof createWorkloadsUtils.runIndependentCreationCases, 'function');
  await createWorkloadsUtils.runIndependentCreationCases({
    registryReady: false,
    runCustomImage: async () => {
      customRuns++;
    },
    runRegistry: async () => {
      registryRuns++;
    },
    reportRegistryUnavailable: () => {
      unavailableReports++;
    },
  });

  assert.equal(customRuns, 1);
  assert.equal(registryRuns, 0);
  assert.equal(unavailableReports, 1);
});

test('does not click Close when the current case dialog has already closed', async () => {
  let clicks = 0;
  const session = {
    eval: async () => false,
    click: async () => {
      clicks++;
      return 'OK';
    },
    until: async () => true,
  };

  assert.equal(await closeOwnedRunDialog(session, true), false);
  assert.equal(clicks, 0);
});
