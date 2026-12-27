/**
 * Minimal Chrome DevTools Protocol client for Podman Desktop webviews.
 *
 * Podman Desktop renders extension webviews in an Electron <webview>, which
 * becomes its own CDP target of type "webview". Playwright's connectOverCDP
 * only surfaces `page` targets, so the extension UI is invisible to it — we
 * talk to the webview target directly instead.
 *
 * Requires Podman Desktop to be running with --remote-debugging-port (see
 * start-dev.sh).
 */

const PORT = process.env.PD_CDP_PORT ?? '9222';

export async function targets() {
  const r = await fetch(`http://localhost:${PORT}/json`);
  return r.json();
}

/**
 * Click the extension's left-nav entry in the Podman Desktop host window.
 *
 * The webview target does not exist until its panel has been opened at least
 * once, so every run has to do this before findWebview can succeed.
 */
export async function openPanel(name = 'MCP Servers', tries = 30) {
  for (let i = 0; i < tries; i++) {
    const host = (await targets().catch(() => [])).find(t => t.type === 'page' && t.url.includes('app.asar'));
    if (host?.webSocketDebuggerUrl) {
      const s = await Session.open(host.webSocketDebuggerUrl);
      try {
        const r = await s.eval(`(() => {
          const a = [...document.querySelectorAll('a')]
            .find(a => (a.textContent || '').trim().includes(${JSON.stringify(name)}));
          if (!a) return 'NOT_IN_NAV';
          a.click();
          return 'OK';
        })()`);
        if (r === 'OK') return r;
        // The extension may still be activating; the nav entry appears late.
      } finally {
        s.close();
      }
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`"${name}" never appeared in the Podman Desktop nav — is the extension loaded?`);
}

/** Wait for the extension's webview target to exist and return it. */
export async function findWebview(titleRe = /ToolHive/i, tries = 30) {
  for (let i = 0; i < tries; i++) {
    const t = (await targets().catch(() => [])).find(t => t.type === 'webview' && titleRe.test(t.title ?? ''));
    if (t?.webSocketDebuggerUrl) return t;
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`no webview target matching ${titleRe} after ${tries}s`);
}

export class Session {
  #ws;
  #id = 0;
  #pending = new Map();

  static async open(wsUrl) {
    const s = new Session();
    s.#ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      s.#ws.onopen = res;
      s.#ws.onerror = () => rej(new Error(`cannot open CDP socket ${wsUrl}`));
    });
    s.#ws.onmessage = e => {
      const m = JSON.parse(e.data);
      const p = s.#pending.get(m.id);
      if (!p) return;
      s.#pending.delete(m.id);
      m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
    };
    await s.send('Runtime.enable');
    return s;
  }

  send(method, params = {}, timeoutMs = 15000) {
    const id = ++this.#id;
    this.#ws.send(JSON.stringify({ id, method, params }));
    return new Promise((res, rej) => {
      // Without this, a call that reloads or closes the page never settles.
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        rej(new Error(`CDP timeout: ${method}`));
      }, timeoutMs);
      this.#pending.set(id, {
        res: v => (clearTimeout(timer), res(v)),
        rej: e => (clearTimeout(timer), rej(e)),
      });
    });
  }

  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    }
    return r.result.value;
  }

  text() {
    return this.eval('document.body.innerText');
  }

  /**
   * Click by accessible name. Scoped to <button> on purpose: a wrapper element
   * can share an aria-label with the control inside it, and document order
   * would otherwise resolve the wrapper and click nothing.
   */
  click(ariaLabel) {
    return this.eval(`(() => {
      const b = document.querySelector('button[aria-label=${JSON.stringify(ariaLabel)}]');
      if (!b) return 'NOT_FOUND';
      if (b.disabled) return 'DISABLED';
      b.click();
      return 'OK';
    })()`);
  }

  /** Poll `expression` until it returns a truthy value. */
  async until(expression, { timeoutMs = 120000, intervalMs = 2000 } = {}) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await this.eval(expression)) return true;
      await new Promise(r => setTimeout(r, intervalMs));
    }
    return false;
  }

  close() {
    this.#ws.close();
  }
}
