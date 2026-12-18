'use strict';

const { pathToFileURL } = require('node:url');
const path = require('node:path');

const MAX_COPY_LENGTH = 4096;
const MAX_LINK_LENGTH = 8192;
const STYLE_TAG = '<link rel="stylesheet" href="/assets/styles.css">';
const SCRIPT_TAG = '<script type="module" src="/assets/app.js"></script>';

const escapeAttribute = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function buildWebviewHtml(indexHtml, { styleUri, scriptUri, cspSource, nonce }) {
  if (!/^[A-Za-z0-9+/=]{16,}$/.test(nonce)) throw new Error('A random nonce is required');
  for (const tag of [STYLE_TAG, SCRIPT_TAG, '<head>']) {
    if (indexHtml.split(tag).length !== 2) throw new Error(`Dashboard page must contain ${tag} exactly once`);
  }
  const csp = [
    "default-src 'none'",
    `img-src ${cspSource} data:`,
    `style-src ${cspSource}`,
    `font-src ${cspSource}`,
    `script-src 'nonce-${nonce}'`,
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'"
  ].join('; ');
  return indexHtml
    .replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${escapeAttribute(csp)}">`)
    .replace(STYLE_TAG, `<link rel="stylesheet" href="${escapeAttribute(styleUri)}">`)
    .replace(SCRIPT_TAG, `<script type="module" nonce="${nonce}" src="${escapeAttribute(scriptUri)}"></script>`);
}

function loadRuntime(runtimeRoot) {
  const load = relative => import(pathToFileURL(path.join(runtimeRoot, relative)).href);
  return Promise.all([load('scripts/dashboard/snapshot.mjs'), load('scripts/dashboard/actions.mjs')])
    .then(([snapshot, actions]) => ({
      loadDashboardSnapshot: snapshot.loadDashboardSnapshot,
      linkSession: actions.linkSession,
      unlinkSession: actions.unlinkSession
    }));
}

const isPlainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Messages come from Webview script, so every method validates its input as untrusted.
function createRequestHandler({ runtime, homeDir, env, uriScheme, copyText, openExternal }) {
  let loaded;
  const getRuntime = () => (loaded ??= runtime());
  return async function handle(message) {
    if (!isPlainObject(message) || message.type !== 'request' || !Number.isSafeInteger(message.id)) return null;
    const respond = (status, value, error) => ({
      type: 'response',
      id: message.id,
      ok: status === 200,
      status,
      ...(value === undefined ? {} : { value }),
      ...(error === undefined ? {} : { error })
    });
    const params = message.params;
    try {
      switch (message.method) {
        case 'snapshot':
          return respond(200, await (await getRuntime()).loadDashboardSnapshot({ homeDir, env }));
        case 'link': {
          if (!isPlainObject(params)) return respond(400, undefined, 'Invalid association');
          const result = await (await getRuntime()).linkSession({ homeDir, env, body: params });
          return respond(result.status, result.value, result.message);
        }
        case 'unlink': {
          if (!isPlainObject(params)) return respond(400, undefined, 'Invalid association identity');
          const result = await (await getRuntime()).unlinkSession({
            homeDir, env, host: params.host, sessionId: params.sessionId
          });
          return respond(result.status, result.value, result.message);
        }
        case 'copyText': {
          const text = params?.text;
          if (typeof text !== 'string' || !text || text.length > MAX_COPY_LENGTH) return respond(400, undefined, 'Invalid text to copy');
          await copyText(text);
          return respond(200, true);
        }
        case 'openExternal': {
          const href = params?.href;
          if (typeof href !== 'string' || href.length > MAX_LINK_LENGTH || !/^vscode:\/\/file\/\S*$/.test(href)) {
            return respond(400, undefined, 'Only VS Code file links can be opened');
          }
          // The page builds links for stable VS Code; Insiders and forks register their own scheme.
          return respond(200, await openExternal(`${uriScheme}${href.slice('vscode'.length)}`));
        }
        default:
          return respond(400, undefined, 'Unknown request');
      }
    } catch {
      // A failed import is not cached, so the next request retries loading the runtime.
      loaded = undefined;
      return respond(500, undefined, 'The dashboard request failed in the extension host');
    }
  };
}

module.exports = { buildWebviewHtml, createRequestHandler, loadRuntime, MAX_COPY_LENGTH };
