'use strict';

const vscode = require('vscode');
const { randomBytes } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const { homedir } = require('node:os');
const { buildWebviewHtml, createRequestHandler, loadRuntime } = require('./host.cjs');

const VIEW_TYPE = 'aiNativeHarness.dashboard';

function activate(context) {
  const runtimeRoot = vscode.Uri.joinPath(context.extensionUri, 'runtime');
  const assetRoot = vscode.Uri.joinPath(runtimeRoot, 'dashboard');
  let current = null;

  async function openDashboard() {
    if (current) {
      current.panel.reveal();
      return current;
    }
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, 'SDLC 대시보드', vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [assetRoot]
    });
    const handled = new vscode.EventEmitter();
    const controller = { panel, onDidHandleRequest: handled.event };
    current = controller;
    const handle = createRequestHandler({
      runtime: () => loadRuntime(runtimeRoot.fsPath),
      homeDir: homedir(),
      env: process.env,
      uriScheme: vscode.env.uriScheme,
      copyText: text => vscode.env.clipboard.writeText(text),
      openExternal: href => vscode.env.openExternal(vscode.Uri.parse(href, true))
    });
    const subscriptions = [
      panel.webview.onDidReceiveMessage(async message => {
        const response = await handle(message);
        if (!response || current !== controller) return;
        await panel.webview.postMessage(response);
        handled.fire({ method: message.method, status: response.status });
      }),
      panel.onDidDispose(() => {
        if (current === controller) current = null;
        for (const subscription of subscriptions) subscription.dispose();
        handled.dispose();
      })
    ];
    const indexHtml = await readFile(vscode.Uri.joinPath(assetRoot, 'index.html').fsPath, 'utf8');
    panel.webview.html = buildWebviewHtml(indexHtml, {
      styleUri: panel.webview.asWebviewUri(vscode.Uri.joinPath(assetRoot, 'styles.css')).toString(),
      scriptUri: panel.webview.asWebviewUri(vscode.Uri.joinPath(assetRoot, 'app.js')).toString(),
      cspSource: panel.webview.cspSource,
      nonce: randomBytes(18).toString('base64')
    });
    return controller;
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('aiNativeHarness.openDashboard', () => openDashboard()),
    { dispose: () => current?.panel.dispose() }
  );
  return { openDashboard };
}

function deactivate() {}

module.exports = { activate, deactivate };
