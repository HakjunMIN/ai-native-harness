import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { stageVscodeExtension } from './build-vscode-extension.mjs';

const defaultBinaries = {
  darwin: '/Applications/Visual Studio Code.app/Contents/MacOS/Code',
  win32: join(process.env.LOCALAPPDATA ?? '', 'Programs/Microsoft VS Code/Code.exe'),
  linux: '/usr/share/code/code'
};

// Runs inside the extension host: opens the panel and waits for the Webview's first request,
// which proves the dashboard script loaded under the panel CSP and reached the runtime.
const smokeRunner = `const vscode = require('vscode');
exports.run = async () => {
  const api = await vscode.extensions.getExtension('ai-native-harness.ai-native-harness-dashboard').activate();
  console.log('SMOKE host node=' + process.versions.node + ' vscode=' + vscode.version);
  const controller = await api.openDashboard();
  const event = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The Webview sent no request within 60 seconds')), 60000);
    controller.onDidHandleRequest(value => { clearTimeout(timer); resolve(value); });
  });
  console.log('SMOKE first request ' + JSON.stringify(event));
  if (event.method !== 'snapshot' || event.status !== 200) throw new Error('The first snapshot request failed');
  if (await api.openDashboard() !== controller) throw new Error('A second panel was opened');
  console.log('SMOKE passed');
};
`;

const { values } = parseArgs({ options: { code: { type: 'string' } } });
const binary = values.code ?? process.env.VSCODE_BINARY ?? defaultBinaries[process.platform];
if (!binary || !existsSync(binary)) {
  console.error('VS Code executable not found. Pass --code <path> or set VSCODE_BINARY.');
  process.exit(1);
}

// VS Code's IPC socket lives in the user data directory and Unix sockets allow only ~103-byte paths.
const workDirectory = mkdtempSync(join(process.platform === 'win32' ? tmpdir() : '/tmp', 'anh-vsc-'));
const { outDir } = stageVscodeExtension({ outDir: join(workDirectory, 'extension') });
const runnerPath = join(workDirectory, 'smoke.cjs');
writeFileSync(runnerPath, smokeRunner);

const child = spawn(binary, [
  `--extensionDevelopmentPath=${outDir}`,
  `--extensionTestsPath=${runnerPath}`,
  `--user-data-dir=${join(workDirectory, 'user-data')}`,
  `--extensions-dir=${join(workDirectory, 'extensions')}`,
  '--disable-workspace-trust',
  '--skip-welcome',
  '--skip-release-notes'
], { stdio: ['ignore', 'pipe', 'pipe'] });

let passed = false;
const forward = stream => {
  let buffered = '';
  stream.setEncoding('utf8');
  stream.on('data', chunk => {
    const lines = (buffered + chunk).split('\n');
    buffered = lines.pop();
    for (const line of lines) {
      if (process.env.SMOKE_VERBOSE !== '1' && !line.includes('SMOKE') && !line.includes('smoke.cjs')) continue;
      if (line.includes('SMOKE passed')) passed = true;
      console.log(line);
    }
  });
};
forward(child.stdout);
forward(child.stderr);

child.on('close', code => {
  rmSync(workDirectory, { recursive: true, force: true });
  if (code !== 0 || !passed) {
    console.error(`VS Code extension smoke test failed (exit code ${code})`);
    process.exitCode = 1;
  }
});
