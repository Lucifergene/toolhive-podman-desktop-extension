export function needsStoppedDeleteRetry(row) {
  return (
    !!row &&
    /\bstopped\b/i.test(row.status ?? '') &&
    /did not reach stopped within \d+s/i.test(row.error ?? '')
  );
}

export function runFormDialogOpen(document) {
  return document.querySelector('[role="dialog"]') !== null;
}

export function isWorkloadConfirmedGone(view) {
  return view?.fresh === true && view.ready === true && view.reachable === true && view.pending === false && view.row == null;
}

export async function dismissCreateErrorAndRefresh(session, name, observeFresh) {
  const dismissed = await session.click(`Dismiss create error for ${name}`);
  if (dismissed !== 'OK') throw new Error(`Could not dismiss failed create state for ${name}: ${dismissed}`);
  return observeFresh();
}

export async function refreshFailedCreateForCleanup(session, name, observeFresh, onWorkloadFound) {
  const view = await dismissCreateErrorAndRefresh(session, name, observeFresh);
  if (view.ready && view.reachable && view.row) {
    await onWorkloadFound(name, view.row);
    return { kind: 'found', row: view.row, view };
  }
  if (isWorkloadConfirmedGone(view)) return { kind: 'gone', view };
  return { kind: 'pending', view };
}

export async function closeOwnedRunDialog(session, openedByCase) {
  if (!openedByCase || !(await session.eval(`(${runFormDialogOpen.toString()})(document)`))) return false;

  const clicked = await session.click('Close dialog');
  if (clicked !== 'OK') throw new Error(`Could not close the Run dialog owned by this case: ${clicked}`);
  const closed = await session.until(`!(${runFormDialogOpen.toString()})(document)`, {
    timeoutMs: 10_000,
    intervalMs: 250,
  });
  if (!closed) throw new Error('The Run dialog owned by this case stayed open after closing');
  return true;
}

export async function withOwnedRunDialog(session, run) {
  let openedByCase = false;
  try {
    return await run(() => {
      openedByCase = true;
    });
  } finally {
    await closeOwnedRunDialog(session, openedByCase);
  }
}

export function validateRemoteExtensionCard(text, expectedVersion = process.env.PD_EXPECTED_TOOLHIVE_VERSION) {
  const marker = 'ToolHive MCP Servers extension\nInstalled\n';
  const start = text.indexOf(marker);
  if (start < 0) throw new Error('ToolHive MCP Servers is not shown as an installed extension in Podman Desktop');

  const remainder = text.slice(start);
  const end = remainder.indexOf('\nPodman\n');
  const card = end < 0 ? remainder.slice(0, 500) : remainder.slice(0, end);
  if (/devMode Extension|Bundled extension|Pre-installed/i.test(card)) {
    throw new Error(`ToolHive MCP Servers is not a remote custom OCI extension: ${card.replace(/\n/g, ' | ')}`);
  }

  const version = card.match(/\bv(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(?=$|[\s|])/m)?.[1];
  if (!version) {
    throw new Error(`ToolHive MCP Servers extension version was not visible in the Installed list: ${card.replace(/\n/g, ' | ')}`);
  }

  const expected = expectedVersion?.replace(/^v/, '');
  if (expected && version !== expected) {
    throw new Error(`Expected ToolHive MCP Servers extension v${expected}, found: ${card.replace(/\n/g, ' | ')}`);
  }
  return card.replace(/\n/g, ' | ');
}

export async function runIndependentCreationCases({
  registryReady,
  runCustomImage,
  runRegistry,
  reportRegistryUnavailable,
}) {
  await runCustomImage();
  if (!registryReady) {
    reportRegistryUnavailable();
    return;
  }
  await runRegistry();
}
