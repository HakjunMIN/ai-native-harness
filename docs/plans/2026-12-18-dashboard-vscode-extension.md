# Dashboard VS Code Extension Plan

**Goal:** Open the local SDLC run dashboard as a native VS Code Webview panel, installed
as a standalone VSIX that does not need a harness checkout at runtime.

**Risk tier:** Behavioral. The dashboard is not part of any installer, plugin manifest,
hook, gate, or customer runtime, so current consumers and pinned tickets are unaffected.
The browser dashboard (`npm run dashboard`) keeps its behavior and security model.

## Design

- **No local port in the extension.** The extension host imports the existing snapshot
  and association modules directly and answers Webview requests over `postMessage`.
  The loopback server's Host/Origin checks and `frame-ancestors 'none'` stay unchanged;
  wrapping the HTTP server in an iframe or Simple Browser is rejected by them on purpose.
- **Shared association logic.** `scripts/dashboard/actions.mjs` owns association input
  validation and the same-workspace check. The HTTP server and the extension both call
  it, so both paths enforce identical rules.
- **One frontend.** `dashboard/app.js` selects a transport: `fetch` in a browser, or a
  `postMessage` bridge when `acquireVsCodeApi` exists. In the Webview, snapshot loading,
  association changes, clipboard copy, VS Code links, and the refresh-interval setting go
  through the bridge (`vscode.env.clipboard`, `vscode.env.openExternal`, Webview state).
- **Host-side validation.** The extension accepts only known request methods, validates
  association bodies through `actions.mjs`, caps copied text, and opens only
  `vscode://file/` links, rewritten to the running product's URI scheme.
- **Webview CSP.** `default-src 'none'`, scripts limited to a per-load nonce, styles and
  images limited to the Webview source, and `localResourceRoots` limited to the bundled
  dashboard assets.
- **Packaging.** `scripts/build-vscode-extension.mjs` stages `vscode-extension/` plus the
  runtime import closure of the dashboard modules and the dashboard assets into
  `dist/vscode-extension/`, stamps the root package version into the manifest, and with
  `--package` runs `@vscode/vsce` to produce `dist/ai-native-harness-dashboard-<version>.vsix`.
  `extensionKind: ["ui"]` keeps the extension on the local machine so it reads local
  session files when a window is connected to a remote.
- **Independent of the harness.** The extension must work for users who never install
  the harness. The dashboard read path imports only modules in the bundled closure;
  `harness.mjs`'s `runtimeRoot` is used only by run-creation CLI paths. Workspaces
  without harness runs are therefore listed (decision: show runless sessions) instead
  of being dropped with a warning. Their sessions keep only the latest event and failed
  events to bound snapshot size, show "하네스 run 없음", and are excluded from the
  run-unlinked filter and the association panel. This applies to the browser dashboard
  too, since both share `snapshot.mjs` and `app.js`.

## Tasks

1. Extract association validation into `scripts/dashboard/actions.mjs`; keep
   `tests/dashboard-server.test.mjs` green.
2. Add the transport to `dashboard/app.js` and route fetch, clipboard, link, and storage
   calls through it; test the Webview transport with a fake `acquireVsCodeApi`.
3. Add `vscode-extension/` (manifest template, `extension.cjs` glue, pure `host.cjs`
   request handler and Webview HTML builder, README); unit-test `host.cjs`.
4. Add the build script and `npm run dashboard:vscode`; test that the staged runtime
   imports and loads a snapshot without the repository.
5. Smoke-test in a real VS Code instance with an isolated user data directory
   (`npm run test:vscode`).
6. Document installation in `docs/vscode-dashboard-extension.md`, link it from both
   READMEs' installation sections, and add a CHANGELOG entry.

## Verification

- VS Code 1.151.0 extension host (Node 24.22.3): the panel's first `snapshot` request
  returned 200 in about 3.5 s, and reopening focused the same panel.
- `vscode.env.openExternal(Uri.parse('vscode://file/tmp/uri%20open-check?windowId=_blank', true))`
  opened that folder in a new window, so the Webview's `vscode://file` links route
  correctly through the extension.
- Real local data: 25 workspaces (21 without runs) and 324 sessions; compacting runless
  session events reduced the snapshot from 30.8 MB to 13.3 MB.

## Rollback

Delete `vscode-extension/`, the build and smoke scripts, and the npm scripts, and restore
the inline association checks in `server.mjs`. To drop runless workspaces, restore the
`!runs.length` skip in `snapshot.mjs`. Users uninstall the VSIX from VS Code.
