import type { ExtensionContext, WebviewPanel } from '@podman-desktop/api';
import * as extensionApi from '@podman-desktop/api';
import fs from 'node:fs';
import { RpcExtension } from '/@shared/src/messages/MessageProxy';
import { ToolHiveApiImpl } from './api-impl';
import { ThvInstaller } from './thv-installer';
import { ServerManager } from './server-manager';

let manager: ServerManager | undefined;

async function createDashboard(ctx: ExtensionContext, mgr: ServerManager): Promise<WebviewPanel> {
  const extensionContext = ctx;
  const panel = extensionApi.window.createWebviewPanel('toolhive', 'MCP Servers', {
    localResourceRoots: [extensionApi.Uri.joinPath(extensionContext.extensionUri, 'media')],
  });
  extensionContext.subscriptions.push(panel);

  // Set the index.html file for the webview.
  const indexHtmlUri = extensionApi.Uri.joinPath(extensionContext.extensionUri, 'media', 'index.html');
  const indexHtmlPath = indexHtmlUri.fsPath;
  let indexHtml = await fs.promises.readFile(indexHtmlPath, 'utf8');

  // TEMPORARY. This is a workaround to replace the src of the script tag in the index.html file so that links work correctly.
  // In the content <script type="module" crossorigin src="./index-RKnfBG18.js"></script> replaces src with webview.asWebviewUri
  const scriptLink = indexHtml.match(/<script[^>]*src="[^"]*"[^>]*>/g);
  if (scriptLink) {
    scriptLink.forEach(link => {
      const src = /src="([^"]*)"/.exec(link);
      if (src) {
        const webviewSrc = panel.webview.asWebviewUri(
          extensionApi.Uri.joinPath(extensionContext.extensionUri, 'media', src[1]),
        );
        indexHtml = indexHtml.replace(src[1], webviewSrc.toString());
      }
    });
  }

  // TEMPORARY. We do the same for the css link
  const cssLink = indexHtml.match(/<link[^>]*href="[^"]*"[^>]*>/g);
  if (cssLink) {
    cssLink.forEach(link => {
      const href = /href="([^"]*)"/.exec(link);
      if (href) {
        const webviewHref = panel.webview.asWebviewUri(
          extensionApi.Uri.joinPath(extensionContext.extensionUri, 'media', href[1]),
        );
        indexHtml = indexHtml.replace(href[1], webviewHref.toString());
      }
    });
  }

  // Update the webview panel with the new index.html file with corrected links.
  panel.webview.html = indexHtml;

  const rpcExtension = new RpcExtension(panel.webview);
  rpcExtension.registerInstance<ToolHiveApiImpl>(
    ToolHiveApiImpl,
    new ToolHiveApiImpl({
      manager: mgr,
      installer: new ThvInstaller({ storageDir: ctx.storagePath }),
      pickHostPath: async () => {
        const selected = await extensionApi.window.showOpenDialog({ selectors: ['openFile', 'openDirectory'] });
        return selected?.[0]?.fsPath;
      },
      // Native container navigation for the ⋮ menu (openContainerView): both APIs exist since
      // Podman Desktop v1.12.0 (the support floor). listContainers returns containers from every
      // registered engine in any state; the navigation calls take the container's Id.
      containerNavigation: {
        listContainers: () => extensionApi.containerEngine.listContainers(),
        navigateToContainer: id => extensionApi.navigation.navigateToContainer(id),
        navigateToContainerLogs: id => extensionApi.navigation.navigateToContainerLogs(id),
        navigateToContainerInspect: id => extensionApi.navigation.navigateToContainerInspect(id),
        navigateToContainerTerminal: id => extensionApi.navigation.navigateToContainerTerminal(id),
      },
      configProvider: {
        get: async section => {
          const cfg = extensionApi.configuration.getConfiguration(section);
          return { connectOnly: !!cfg.get<boolean>('connectOnly') };
        },
        update: async (section, values) => {
          const cfg = extensionApi.configuration.getConfiguration(section);
          for (const [key, value] of Object.entries(values)) await cfg.update(key, value);
        },
      },
    }),
  );
  return panel;
}

export async function activate(ctx: ExtensionContext): Promise<void> {
  const connectOnly = !!extensionApi.configuration.getConfiguration('toolhive').get<boolean>('connectOnly');
  const mgr = new ServerManager({ storageDir: ctx.storagePath, connectOnly });
  manager = mgr;

  // Panel first: never gated on server availability.
  const panel = await createDashboard(ctx, mgr);
  ctx.subscriptions.push(
    extensionApi.commands.registerCommand('toolhive.openDashboard', () => {
      panel.reveal();
    }),
  );

  mgr
    .ensureServer()
    .then(info => {
      if (info.lastError) {
        void extensionApi.window.showNotification({
          title: 'ToolHive',
          body: `ToolHive server unavailable: ${info.lastError}`,
          type: 'error',
        });
      }
    })
    .catch((err: unknown) => {
      void extensionApi.window.showNotification({
        title: 'ToolHive',
        body: `ToolHive server unavailable: ${err instanceof Error ? err.message : String(err)}`,
        type: 'error',
      });
    });
}

export async function deactivate(): Promise<void> {
  await manager?.shutdown();
  manager = undefined;
}
