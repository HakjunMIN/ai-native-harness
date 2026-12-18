import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VSCE_PACKAGE = '@vscode/vsce@3';
const extensionFiles = ['extension.cjs', 'host.cjs', 'README.md'];
const runtimeEntries = ['scripts/dashboard/snapshot.mjs', 'scripts/dashboard/actions.mjs'];
const dashboardAssets = ['index.html', 'app.js', 'styles.css'];
const relativeImport = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g;

// Follows static relative imports so the extension carries only the modules the dashboard reads with.
export function runtimeClosure(root = repositoryRoot, entries = runtimeEntries) {
  const seen = new Set();
  const pending = entries.map(entry => resolve(root, entry));
  while (pending.length) {
    const file = pending.pop();
    const path = relative(root, file);
    if (path.startsWith('..')) throw new Error(`Runtime import escapes the repository: ${file}`);
    if (seen.has(path)) continue;
    seen.add(path);
    for (const match of readFileSync(file, 'utf8').matchAll(relativeImport)) {
      pending.push(resolve(dirname(file), match[1]));
    }
  }
  return [...seen].sort();
}

function copy(source, target) {
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
}

function assertReplaceableStage(target, name) {
  let entries;
  try {
    entries = readdirSync(target);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  if (!entries.length) return;
  let staged;
  try {
    staged = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8')).name;
  } catch {
    staged = undefined;
  }
  if (staged !== name) throw new Error(`Refusing to replace ${target}: it is not a previous ${name} staging directory`);
}

export function stageVscodeExtension({ root = repositoryRoot, outDir = join(root, 'dist/vscode-extension') } = {}) {
  const target = resolve(outDir);
  const repositoryFromTarget = relative(target, resolve(root));
  if (!repositoryFromTarget.startsWith('..') && !isAbsolute(repositoryFromTarget)) {
    throw new Error('The staging directory must not contain the repository');
  }
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const manifest = JSON.parse(readFileSync(join(root, 'vscode-extension/package.json'), 'utf8'));
  assertReplaceableStage(target, manifest.name);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  manifest.version = version;
  writeFileSync(join(target, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  for (const file of extensionFiles) copy(join(root, 'vscode-extension', file), join(target, file));
  const runtime = runtimeClosure(root);
  for (const file of runtime) copy(join(root, file), join(target, 'runtime', file));
  for (const asset of dashboardAssets) copy(join(root, 'dashboard', asset), join(target, 'runtime/dashboard', asset));
  return { outDir: target, name: manifest.name, version, runtime };
}

export function packageVscodeExtension({ outDir, name, version }, vsixDirectory = dirname(outDir)) {
  const vsixPath = join(vsixDirectory, `${name}-${version}.vsix`);
  const windows = process.platform === 'win32';
  const result = spawnSync(windows ? 'npx.cmd' : 'npx', [
    '--yes', VSCE_PACKAGE, 'package', '--no-dependencies', '--skip-license', '--out', vsixPath
  ], { cwd: outDir, stdio: 'inherit', shell: windows });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`vsce package failed with exit code ${result.status}`);
  return vsixPath;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: { out: { type: 'string' }, package: { type: 'boolean' } } });
    const staged = stageVscodeExtension(values.out ? { outDir: values.out } : {});
    console.log(`Staged ${staged.name} ${staged.version} in ${staged.outDir}`);
    if (values.package) console.log(`Packaged ${packageVscodeExtension(staged)}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
