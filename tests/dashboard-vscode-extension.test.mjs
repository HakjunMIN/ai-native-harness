import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { stageVscodeExtension } from '../scripts/build-vscode-extension.mjs';

const require = createRequire(import.meta.url);
const { buildWebviewHtml, createRequestHandler } = require('../vscode-extension/host.cjs');
const indexHtml = readFileSync(new URL('../dashboard/index.html', import.meta.url), 'utf8');
const nonce = 'abcdefghijklmnopqrstuvwx';

function temporaryDirectory(t, prefix) {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('the Webview page loads only bundled assets under a nonce-based CSP', () => {
  const html = buildWebviewHtml(indexHtml, {
    styleUri: 'https://file+.vscode-resource.vscode-cdn.net/ext/runtime/dashboard/styles.css',
    scriptUri: 'https://file+.vscode-resource.vscode-cdn.net/ext/runtime/dashboard/app.js',
    cspSource: 'https://*.vscode-cdn.net',
    nonce
  });
  assert.ok(!html.includes('"/assets/'), 'server asset paths are replaced');
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none';[^"]*script-src 'nonce-abcdefghijklmnopqrstuvwx'[^"]*connect-src 'none'/);
  assert.ok(html.includes(`<script type="module" nonce="${nonce}" src="https://file+.vscode-resource.vscode-cdn.net/ext/runtime/dashboard/app.js"></script>`));
  assert.throws(() => buildWebviewHtml(indexHtml.replace('<script type="module" src="/assets/app.js"></script>', ''), {
    styleUri: 's', scriptUri: 'a', cspSource: 'c', nonce
  }), /exactly once/);
  assert.throws(() => buildWebviewHtml(indexHtml, { styleUri: 's', scriptUri: 'a', cspSource: 'c', nonce: 'short' }), /nonce/);
});

test('the extension host answers Webview requests and rejects untrusted input', async () => {
  const calls = [];
  let failures = 1;
  const handle = createRequestHandler({
    runtime: async () => {
      if (failures-- > 0) throw new Error('runtime not ready');
      return {
        loadDashboardSnapshot: async options => { calls.push(['snapshot', options]); return { workspaces: [], warnings: [] }; },
        linkSession: async ({ body }) => ({ status: 409, message: `no run ${body.runId}` }),
        unlinkSession: async ({ host, sessionId }) => ({ status: 200, value: { removed: `${host}/${sessionId}` } })
      };
    },
    homeDir: '/home/test',
    env: { A: '1' },
    uriScheme: 'vscode-insiders',
    copyText: async text => calls.push(['copy', text]),
    openExternal: async href => { calls.push(['open', href]); return true; }
  });
  const request = (method, params) => handle({ type: 'request', id: 7, method, params });

  assert.deepEqual(await request('snapshot'), {
    type: 'response', id: 7, ok: false, status: 500, error: 'The dashboard request failed in the extension host'
  });
  assert.deepEqual(await request('snapshot'), {
    type: 'response', id: 7, ok: true, status: 200, value: { workspaces: [], warnings: [] }
  });
  assert.deepEqual(calls.shift(), ['snapshot', { homeDir: '/home/test', env: { A: '1' } }]);
  assert.equal((await request('link', { host: 'copilot', sessionId: 's', runId: 'r' })).error, 'no run r');
  assert.equal((await request('link', ['copilot'])).status, 400);
  assert.deepEqual((await request('unlink', { host: 'codex', sessionId: 'x' })).value, { removed: 'codex/x' });

  assert.equal((await request('openExternal', { href: 'vscode://file/work/app?windowId=_blank' })).status, 200);
  assert.deepEqual(calls.shift(), ['open', 'vscode-insiders://file/work/app?windowId=_blank']);
  for (const href of ['https://example.com/', 'command:workbench.action.terminal.new', 'vscode://ms-vscode.extension/x', 'vscode://file/a b']) {
    assert.equal((await request('openExternal', { href })).status, 400, href);
  }

  assert.equal((await request('copyText', { text: 'codex resume x' })).status, 200);
  assert.deepEqual(calls.shift(), ['copy', 'codex resume x']);
  assert.equal((await request('copyText', { text: 'x'.repeat(4097) })).status, 400);
  assert.equal((await request('runCommand', {})).status, 400);
  assert.equal(await handle({ type: 'request', id: '7', method: 'snapshot' }), null);
  assert.deepEqual(calls, []);
});

test('staging replaces only a previous staging directory', t => {
  const parent = temporaryDirectory(t, 'vscode-extension-out-');
  writeFileSync(join(parent, 'keep.txt'), 'user data');
  assert.throws(() => stageVscodeExtension({ outDir: parent }), /Refusing to replace/);
  assert.equal(readFileSync(join(parent, 'keep.txt'), 'utf8'), 'user data');

  const outDir = join(parent, 'extension');
  stageVscodeExtension({ outDir });
  assert.doesNotThrow(() => stageVscodeExtension({ outDir }));
});

test('the staged extension runs the dashboard without the harness repository', async t => {
  const outDir = join(temporaryDirectory(t, 'vscode-extension-stage-'), 'extension');
  const staged = stageVscodeExtension({ outDir });
  const rootVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  const manifest = JSON.parse(readFileSync(join(outDir, 'package.json'), 'utf8'));
  assert.equal(manifest.version, rootVersion);
  assert.deepEqual(manifest.extensionKind, ['ui']);
  assert.ok(staged.runtime.includes('scripts/state.mjs'), 'transitive imports are bundled');

  const { createRequestHandler: stagedHandler, loadRuntime } = require(join(outDir, 'host.cjs'));
  const homeDir = temporaryDirectory(t, 'vscode-extension-home-');
  const handle = stagedHandler({
    runtime: () => loadRuntime(join(outDir, 'runtime')),
    homeDir,
    env: { AI_NATIVE_HARNESS_CONFIG_HOME: join(homeDir, 'config') },
    uriScheme: 'vscode',
    copyText: async () => {},
    openExternal: async () => true
  });
  const snapshot = await handle({ type: 'request', id: 1, method: 'snapshot' });
  assert.equal(snapshot.status, 200);
  assert.deepEqual(snapshot.value.workspaces, []);
  const link = await handle({ type: 'request', id: 2, method: 'link', params: { host: 'copilot', sessionId: 's', runId: 'r' } });
  assert.deepEqual([link.status, link.error], [409, 'Session and run must belong to the same current workspace']);
});
