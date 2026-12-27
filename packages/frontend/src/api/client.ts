import type { ToolHiveApi, ToolHiveRedesignApi } from '/@shared/src/toolhive-api';
import { withHydratedErrors } from './hydrate';
import { selectToolHiveClient } from './mock/mock-client';
import { RpcBrowser } from '/@shared/src/messages/MessageProxy';

/**
 * This file is the client side of the API. It is used to communicate with the backend, which allows
 * cross-communication between the frontend and backend through an RPC-like communication.
 *
 */

/**
 * Mock-mode wiring (E0 handoff): when the webview runs with `?mockApi=1` (or
 * localStorage['toolhive.mockApi'] === '1'), every consumer of `toolhiveClient` transparently
 * receives the fixture-backed mock client instead of the real RPC proxy, so the whole UI runs
 * end-to-end without a ToolHive backend. Outside a Podman Desktop webview the host API is not
 * injected, so guard the acquisition: the mock never touches the RPC proxy anyway.
 */
function acquirePodmanDesktopApiSafe(): PodmanDesktopApi | undefined {
  return typeof acquirePodmanDesktopApi === 'function' ? acquirePodmanDesktopApi() : undefined;
}

export interface RouterState {
  url: string;
}
const podmanDesktopApi = acquirePodmanDesktopApiSafe();
export const rpcBrowser: RpcBrowser = new RpcBrowser(window, podmanDesktopApi as PodmanDesktopApi);
/** RPC proxy whose rejections are rehydrated into the shared typed error classes. */
const realClient: ToolHiveApi = withHydratedErrors(rpcBrowser.getProxy<ToolHiveApi>());

/** The API every consumer uses: the fixture-backed mock when mock mode is requested, else the real RPC client. */
export const toolhiveClient: ToolHiveRedesignApi = selectToolHiveClient(realClient);

// The below code is used to save the state of the router in the podmanDesktopApi, so
// that we can determine the correct route to display when the extension is reloaded.
export const saveRouterState = (state: RouterState) => {
  podmanDesktopApi?.setState(state);
};

const isRouterState = (value: unknown): value is RouterState => {
  return typeof value === 'object' && !!value && 'url' in value;
};

export const getRouterState = (): RouterState => {
  const state = podmanDesktopApi?.getState();
  if (isRouterState(state)) return state;
  return { url: '/' };
};
