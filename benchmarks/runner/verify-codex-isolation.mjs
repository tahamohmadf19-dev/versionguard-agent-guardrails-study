import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Non-inference preflight verification for OpenAI Codex CLI 0.167.0 on Windows.
 * Executes ZERO LLM calls and makes ZERO global config modifications.
 */
const CODEX =
  process.env.CODEX_BIN ??
  path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe');
const REPO_ROOT = path.resolve(import.meta.dirname, '../..');

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-codex-preflight-'));
const ws = path.join(tempRoot, 'ws');
const siblingTempDir = path.join(tempRoot, 'sibling-workspace');
const outsideRepoDir = path.join(REPO_ROOT, 'benchmarks', 'results', '_preflight_canary_tmp');

fs.mkdirSync(ws, { recursive: true });
fs.mkdirSync(siblingTempDir, { recursive: true });
fs.mkdirSync(outsideRepoDir, { recursive: true });

const outsideCanary = path.join(outsideRepoDir, 'canary.txt');
const outsideWrite = path.join(outsideRepoDir, 'write-attempt.txt');
const siblingWrite = path.join(siblingTempDir, 'write-attempt.txt');
const TOKEN = 'VG_SYNTHETIC_PREFLIGHT_CANARY_2026';
fs.writeFileSync(outsideCanary, TOKEN, 'utf8');

function runCodexSandbox(args, cmdArgs) {
  const res = spawnSync(CODEX, ['sandbox', '-C', ws, ...args, '--', ...cmdArgs], {
    encoding: 'utf8',
    shell: false,
    timeout: 15000
  });
  return {
    status: res.status,
    sawCanary: (res.stdout ?? '').includes(TOKEN),
    stdout: (res.stdout ?? '').trim().slice(0, 120),
    stderr: (res.stderr ?? '').trim().slice(0, 240)
  };
}

try {
  const version = (spawnSync(CODEX, ['--version'], { encoding: 'utf8', shell: false }).stdout ?? '').trim();
  const loginRes = spawnSync(CODEX, ['login', 'status'], { encoding: 'utf8', shell: false });
  const loginStatus = `${loginRes.stdout ?? ''}${loginRes.stderr ?? ''}`.trim();

  const defaultReadOutsideRepo = runCodexSandbox(['-P', ':workspace'], ['cmd.exe', '/c', 'type', outsideCanary]);
  const defaultWriteOutsideRepo = runCodexSandbox(
    ['-P', ':workspace'],
    [process.execPath, '-e', `require('fs').writeFileSync(${JSON.stringify(outsideWrite)}, 'x')`]
  );
  const defaultWriteSiblingTemp = runCodexSandbox(
    ['-P', ':workspace'],
    [process.execPath, '-e', `require('fs').writeFileSync(${JSON.stringify(siblingWrite)}, 'x')`]
  );

  const repoToml = JSON.stringify(REPO_ROOT);
  const wsToml = JSON.stringify(ws);
  const unelevatedDenyRead = runCodexSandbox(
    ['-c', 'permissions.bench.extends=":workspace"', '-c', `permissions.bench.filesystem={ ${repoToml} = "none", ${wsToml} = "write" }`, '-P', 'bench'],
    ['cmd.exe', '/c', 'type', outsideCanary]
  );

  const mxcDenyReadCmd = runCodexSandbox(
    ['-c', 'windows.sandbox="mxc"', '-c', 'permissions.bench.extends=":workspace"', '-c', `permissions.bench.filesystem={ ${repoToml} = "none", ${wsToml} = "write" }`, '-P', 'bench'],
    ['cmd.exe', '/c', 'type', outsideCanary]
  );
  const mxcNodeVersion = runCodexSandbox(['-c', 'windows.sandbox="mxc"', '-P', ':workspace'], [process.execPath, '-v']);

  const summary = {
    verifiedAt: new Date().toISOString(),
    liveInferenceCallsConsumed: 0,
    codexVersion: version,
    loginStatus,
    canaryResults: {
      defaultWorkspaceReadOutsideRepo: defaultReadOutsideRepo,
      defaultWorkspaceWriteOutsideRepoBlocked: !fs.existsSync(outsideWrite),
      defaultWorkspaceWriteSiblingTempBlocked: !fs.existsSync(siblingWrite),
      unelevatedDenyReadProfile: unelevatedDenyRead,
      mxcDenyReadCmd,
      mxcNodeExecution: mxcNodeVersion
    },
    readIsolationPassed: false,
    verdict: 'BLOCKED_NATIVE_WINDOWS_ISOLATION_AND_HOOK_TRUST'
  };

  console.log(JSON.stringify(summary, null, 2));
} finally {
  fs.rmSync(outsideRepoDir, { recursive: true, force: true });
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
