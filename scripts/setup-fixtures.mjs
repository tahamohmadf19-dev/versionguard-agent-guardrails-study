import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Installs pinned offline/reproduction fixture packages (`fixtures/_deps/zod-*` and
 * `examples/zod-v4-demo`, plus optionally `benchmarks/_tools` with `--with-bench-tools`)
 * using `--ignore-scripts` so clean clones and CI runners can execute all tests and
 * offline evaluations without committing `node_modules/` directories.
 */

const ROOT = path.resolve(import.meta.dirname, '..');
const withBenchTools = process.argv.includes('--with-bench-tools');

const targets = [
  'fixtures/_deps/zod-3.24.4',
  'fixtures/_deps/zod-3.25.76',
  'fixtures/_deps/zod-4.6.7',
  'examples/zod-v4-demo'
];
if (withBenchTools) {
  targets.push('benchmarks/_tools');
}

const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');

function runNpmInstall(dir) {
  const lockPath = path.join(dir, 'package-lock.json');
  if (!fs.existsSync(lockPath)) {
    throw new Error(
      `Missing pinned lockfile at ${lockPath}. Refusing unpinned 'npm install' to keep working tree clean and reproducible.`
    );
  }
  const args = ['ci', '--ignore-scripts', '--no-audit', '--no-fund'];
  if (fs.existsSync(npmCli)) {
    execFileSync(process.execPath, [npmCli, ...args], { cwd: dir, stdio: 'inherit', shell: false });
  } else {
    execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
      cwd: dir,
      stdio: 'inherit',
      shell: process.platform === 'win32'
    });
  }
}

for (const rel of targets) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(path.join(abs, 'package.json'))) {
    console.warn(`[setup-fixtures] Skipping missing ${rel}/package.json`);
    continue;
  }
  console.log(`[setup-fixtures] Installing ${rel} (--ignore-scripts)...`);
  runNpmInstall(abs);
}

console.log('[setup-fixtures] All fixture dependencies ready.');
