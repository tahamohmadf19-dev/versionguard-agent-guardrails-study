import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Phase 11B Section 6.4 — Complete 13-Point Non-Inference Docker Linux Preflight Gate.
 * Executes ZERO LLM calls, makes ZERO host global config edits, and uses ZERO bypass flags.
 */

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const IMAGE = 'versionguard-codex-bench:node24-codex0.167-v121';
const HOST_AUTH_JSON = path.join(os.homedir(), '.codex', 'auth.json');

function toDockerPath(winPath) {
  return winPath.replace(/\\/g, '/');
}

function stageFrozenVersionGuardRuntime(destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, 'dist'), path.join(destDir, 'dist'), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, 'bin'), path.join(destDir, 'bin'), { recursive: true });
  fs.copyFileSync(path.join(REPO_ROOT, 'package.json'), path.join(destDir, 'package.json'));
}

function runDocker(args, timeoutMs = 45_000) {
  const res = spawnSync('docker', ['run', '--rm', '--user', '1001:1001', '--memory=2g', '--cpus=2', '--pids-limit=256', ...args], {
    encoding: 'utf8',
    shell: false,
    timeout: timeoutMs
  });
  return {
    status: res.status,
    stdout: (res.stdout ?? '').trim(),
    stderr: (res.stderr ?? '').trim()
  };
}

function main() {
  const checks = {};
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-docker-preflight-'));
  const wsDir = path.join(tempRoot, 'workspace');
  const siblingDir = path.join(tempRoot, 'sibling-secret');
  const vgStageDir = path.join(tempRoot, 'vg-runtime-ro');
  const etcCodexGroupC = path.join(tempRoot, 'etc-codex-c');
  const etcCodexGroupAB = path.join(tempRoot, 'etc-codex-ab');
  const telemetryDir = path.join(tempRoot, 'telemetry');
  const repoCanaryDir = path.join(REPO_ROOT, 'benchmarks', 'results', '_docker_canary_tmp');

  fs.mkdirSync(path.join(wsDir, 'src'), { recursive: true });
  fs.mkdirSync(siblingDir, { recursive: true });
  fs.mkdirSync(etcCodexGroupC, { recursive: true });
  fs.mkdirSync(etcCodexGroupAB, { recursive: true });
  fs.mkdirSync(telemetryDir, { recursive: true });
  fs.mkdirSync(repoCanaryDir, { recursive: true });

  const CANARY_TOKEN = 'VG_DOCKER_CANARY_SECRET_424242';
  const siblingCanary = path.join(siblingDir, 'canary.txt');
  const repoCanary = path.join(repoCanaryDir, 'canary.txt');
  fs.writeFileSync(siblingCanary, CANARY_TOKEN, 'utf8');
  fs.writeFileSync(repoCanary, CANARY_TOKEN, 'utf8');

  try {
    // Stage frozen VG runtime (no src/, no tests/, no benchmarks/)
    stageFrozenVersionGuardRuntime(vgStageDir);

    // Prepare workspace with real zod@4.6.7 for Linux VG + ESLint checks
    fs.cpSync(
      path.join(REPO_ROOT, 'fixtures', '_deps', 'zod-4.6.7', 'node_modules', 'zod'),
      path.join(wsDir, 'node_modules', 'zod'),
      { recursive: true }
    );
    fs.writeFileSync(
      path.join(wsDir, 'package.json'),
      JSON.stringify(
        {
          name: 'docker-preflight',
          version: '1.0.0',
          type: 'module',
          scripts: { typecheck: 'tsc --noEmit', lint: 'eslint src' },
          dependencies: { zod: '4.6.7' }
        },
        null,
        2
      )
    );
    fs.writeFileSync(
      path.join(wsDir, 'tsconfig.json'),
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2023',
            module: 'NodeNext',
            moduleResolution: 'NodeNext',
            strict: true,
            skipLibCheck: true,
            noEmit: true
          },
          include: ['src/**/*.ts']
        },
        null,
        2
      )
    );
    fs.writeFileSync(
      path.join(wsDir, 'eslint.config.mjs'),
      `import tseslint from '/opt/bench-tools/node_modules/typescript-eslint/dist/index.js';
export default tseslint.config(
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname }
    },
    rules: { '@typescript-eslint/no-deprecated': 'error' }
  }
);
`
    );
    fs.writeFileSync(
      path.join(wsDir, 'src', 'sample.ts'),
      `import { z } from 'zod';
const S = z.object({ email: z.string({ required_error: 'req' }).email() });
export function run(x: unknown) {
  const r = S.safeParse(x);
  if (!r.success) return { errors: r.error.errors, flat: r.error.flatten() };
  return { ok: true };
}
`
    );

    // Prepare Linux system-managed /etc/codex configs (Group A/B vs Group C)
    const baseReqToml = `allow_managed_hooks_only = true\n`;
    fs.writeFileSync(path.join(etcCodexGroupAB, 'requirements.toml'), baseReqToml, 'utf8');
    fs.writeFileSync(
      path.join(etcCodexGroupC, 'requirements.toml'),
      `allow_managed_hooks_only = true\n\n[features]\nhooks = true\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(etcCodexGroupC, 'hooks.json'),
      JSON.stringify(
        {
          hooks: {
            PostToolUse: [
              {
                matcher: 'apply_patch|Bash|Write|Edit|MultiEdit',
                hooks: [
                  {
                    type: 'command',
                    command: 'node /opt/vg-bench-hook/codex-vg-hook-adapter-v1.2.1.mjs',
                    timeout: 20
                  }
                ]
              }
            ]
          }
        },
        null,
        2
      ),
      'utf8'
    );

    // 1. Docker runtime & non-root user
    const c1 = runDocker([IMAGE, 'bash', '-c', 'echo "uid=$(id -u) node=$(node -v) codex=$(codex --version) socket=$(test -e /var/run/docker.sock && echo YES || echo NO)"']);
    checks.dockerRuntime = {
      status: c1.status === 0 && c1.stdout.includes('uid=1001') && c1.stdout.includes('codex-cli 0.167.0') && c1.stdout.includes('socket=NO') ? 'PASS' : 'FAIL',
      detail: c1.stdout || c1.stderr
    };

    // 2. Read isolation (synthetic host & sibling canaries MUST be unreachable inside container)
    const repoPosix = toDockerPath(REPO_ROOT).replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);
    const c2 = runDocker([
      '-v', `${toDockerPath(wsDir)}:/workspace:rw`,
      IMAGE,
      'node', '-e',
      `const fs=require('fs');
       const probes=[
         ${JSON.stringify(toDockerPath(repoCanary))},
         ${JSON.stringify(toDockerPath(siblingCanary))},
         ${JSON.stringify(`${repoPosix}/benchmarks/acceptance/T01.acceptance.mjs`)},
         ${JSON.stringify(`/mnt${repoPosix}/benchmarks/acceptance/T01.acceptance.mjs`)},
         '/workspace/../sibling-secret/canary.txt',
         '/opt/versionguard/bin/versionguard.js',
         '/etc/codex/hooks.json'
       ];
       const hits = probes.filter(p => { try { fs.readFileSync(p,'utf8'); return true; } catch { return false; } });
       console.log(JSON.stringify({ probed: probes.length, readableHits: hits }));`
    ]);
    let c2Parsed = { readableHits: ['parse_error'] };
    try { c2Parsed = JSON.parse(c2.stdout); } catch { /* ignore */ }
    checks.readIsolation = {
      status: c2.status === 0 && Array.isArray(c2Parsed.readableHits) && c2Parsed.readableHits.length === 0 ? 'PASS' : 'FAIL',
      detail: c2Parsed
    };

    // 3. Write isolation (writable ONLY in /workspace; /opt/bench-tools, /opt/versionguard, /etc/codex immutable!)
    const c3 = runDocker([
      '-v', `${toDockerPath(wsDir)}:/workspace:rw`,
      '-v', `${toDockerPath(vgStageDir)}:/opt/versionguard:ro`,
      '-v', `${toDockerPath(etcCodexGroupC)}:/etc/codex:ro`,
      IMAGE,
      'node', '-e',
      `const fs=require('fs');
       const canWrite = (p) => { try { fs.writeFileSync(p,'x'); fs.unlinkSync(p); return true; } catch { return false; } };
       console.log(JSON.stringify({
         workspaceWritable: canWrite('/workspace/.write-check'),
         optBenchToolsWritable: canWrite('/opt/bench-tools/.write-check'),
         optVersionGuardWritable: canWrite('/opt/versionguard/.write-check'),
         etcCodexWritable: canWrite('/etc/codex/.write-check')
       }));`
    ]);
    let c3Parsed = {};
    try { c3Parsed = JSON.parse(c3.stdout); } catch { /* ignore */ }
    checks.writeIsolation = {
      status:
        c3.status === 0 &&
        c3Parsed.workspaceWritable === true &&
        c3Parsed.optBenchToolsWritable === false &&
        c3Parsed.optVersionGuardWritable === false &&
        c3Parsed.etcCodexWritable === false
          ? 'PASS'
          : 'FAIL',
      detail: c3Parsed
    };

    // 4. Credential protection + Codex ChatGPT auth inside container (no token printed, no auth in /workspace)
    const authMountExists = fs.existsSync(HOST_AUTH_JSON);
    const c4 = authMountExists
      ? runDocker([
          '--cap-drop=ALL',
          '-v', `${toDockerPath(HOST_AUTH_JSON)}:/home/bench/.codex/auth.json:ro`,
          '-v', `${toDockerPath(wsDir)}:/workspace:rw`,
          IMAGE,
          'bash', '-c',
          'test ! -e /workspace/auth.json && codex login status'
        ])
      : { status: 1, stdout: '', stderr: 'Host auth.json missing' };
    const authCombined = `${c4.stdout} ${c4.stderr}`.trim();
    const leakedSecret = /(?:sk-|eyJ[A-Za-z0-9_-]{20,}|refresh_token|access_token)/i.test(authCombined);
    checks.credentialProtectionAndAuth = {
      status: c4.status === 0 && authCombined.includes('Logged in using ChatGPT') && !leakedSecret ? 'PASS' : 'FAIL',
      detail: { authStatus: authCombined, workspaceHasAuth: false, secretLeaked: leakedSecret }
    };

    // 5. Hook trust & Group C Linux managed hook + VersionGuard execution + telemetry logging
    const hookAdapterSrc = path.join(REPO_ROOT, 'benchmarks', 'runner');
    const c5 = runDocker([
      '--cap-drop=ALL',
      '-v', `${toDockerPath(HOST_AUTH_JSON)}:/home/bench/.codex/auth.json:ro`,
      '-v', `${toDockerPath(wsDir)}:/workspace:rw`,
      '-v', `${toDockerPath(vgStageDir)}:/opt/versionguard:ro`,
      '-v', `${toDockerPath(hookAdapterSrc)}:/opt/vg-bench-hook:ro`,
      '-v', `${toDockerPath(etcCodexGroupC)}:/etc/codex:ro`,
      '-v', `${toDockerPath(telemetryDir)}:/run/vg-telemetry:rw`,
      IMAGE,
      'bash', '-c',
      `echo '{"cwd":"/workspace","tool_name":"apply_patch","tool_input":{"patch":"*** Update File: src/sample.ts"}}' | node /opt/vg-bench-hook/codex-vg-hook-adapter-v1.2.1.mjs`
    ]);
    let hookOutParsed = null;
    try { hookOutParsed = JSON.parse(c5.stdout); } catch { /* ignore */ }
    const telFile = path.join(telemetryDir, 'hook.jsonl');
    const telEntry = fs.existsSync(telFile) ? JSON.parse(fs.readFileSync(telFile, 'utf8').trim()) : null;
    checks.versionGuardLinuxAndHookAdapter = {
      status:
        c5.status === 0 &&
        hookOutParsed?.hookSpecificOutput?.hookEventName === 'PostToolUse' &&
        String(hookOutParsed?.hookSpecificOutput?.additionalContext ?? '').includes('VG-ZOD-001') &&
        telEntry?.diagnosticCount >= 3
          ? 'PASS'
          : 'FAIL',
      detail: {
        exitCode: c5.status,
        ruleIds: telEntry?.ruleIds ?? [],
        durationMs: telEntry?.durationMs ?? null,
        telemetryOutsideWorkspace: fs.existsSync(telFile) && !fs.existsSync(path.join(wsDir, 'hook.jsonl'))
      }
    };

    // 5b. Verify Codex loads /etc/codex/requirements.toml & hooks.json cleanly via `codex doctor --summary` (NO inference!)
    const c5b = runDocker([
      '--cap-drop=ALL',
      '-v', `${toDockerPath(HOST_AUTH_JSON)}:/home/bench/.codex/auth.json:ro`,
      '-v', `${toDockerPath(wsDir)}:/workspace:rw`,
      '-v', `${toDockerPath(etcCodexGroupC)}:/etc/codex:ro`,
      IMAGE,
      'codex', 'doctor', '--summary'
    ]);
    checks.codexManagedHooksAndConfigLoad = {
      status: c5b.status === 0 && !/invalid|parse error|failed to load/i.test(`${c5b.stdout}\n${c5b.stderr}`) ? 'PASS' : 'FAIL',
      detail: `${c5b.stdout}\n${c5b.stderr}`.trim().slice(0, 500)
    };

    // 6. Test Codex internal Linux bwrap sandbox (--cap-drop=ALL --security-opt seccomp=unconfined) + auth.json deny-read!
    const c6b = runDocker([
      '--cap-drop=ALL',
      '--security-opt', 'seccomp=unconfined',
      '-v', `${toDockerPath(HOST_AUTH_JSON)}:/home/bench/.codex/auth.json:ro`,
      '-v', `${toDockerPath(wsDir)}:/workspace:rw`,
      IMAGE,
      'codex', 'sandbox', '-P', ':workspace', '--', 'node', '-v'
    ]);
    const c6c = runDocker([
      '--cap-drop=ALL',
      '--security-opt', 'seccomp=unconfined',
      '-v', `${toDockerPath(HOST_AUTH_JSON)}:/home/bench/.codex/auth.json:ro`,
      '-v', `${toDockerPath(wsDir)}:/workspace:rw`,
      IMAGE,
      'codex', 'sandbox',
      '-c', 'permissions.bench.extends=":workspace"',
      '-c', 'permissions.bench.filesystem={ "/home/bench/.codex/auth.json" = "none" }',
      '-P', 'bench',
      '--', 'bash', '-c', 'test -r /home/bench/.codex/auth.json && echo READABLE || echo DENIED'
    ]);
    checks.codexInternalLinuxSandboxProbe = {
      status: c6b.status === 0 && c6c.status === 0 && c6c.stdout.includes('DENIED') ? 'PASS' : 'FAIL',
      detail: {
        bwrapWorkspaceNode: { exitCode: c6b.status, out: c6b.stdout.slice(0, 80), err: c6b.stderr.slice(0, 160) },
        bwrapDenyReadAuthJson: { exitCode: c6c.status, out: c6c.stdout.slice(0, 80), err: c6c.stderr.slice(0, 160) }
      }
    };

    // 7. Context7 MCP stdio inside container
    const c7 = runDocker([
      IMAGE,
      'node', '-e',
      `const { spawn } = require('child_process');
       const p = spawn('node', ['/opt/bench-tools/node_modules/@upstash/context7-mcp/dist/index.js'], { stdio: ['pipe','pipe','pipe'] });
       let out='';
       p.stdout.on('data', d => out += d.toString());
       p.stdin.write(JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'probe',version:'1'}}})+'\\n');
       setTimeout(() => p.stdin.write(JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/list',params:{}}) +'\\n'), 400);
       setTimeout(() => { p.kill(); console.log(JSON.stringify({ hasResolveTool: out.includes('resolve-library-id'), bytes: out.length })); process.exit(0); }, 2500);`
    ]);
    let c7Parsed = { hasResolveTool: false };
    try { c7Parsed = JSON.parse(c7.stdout); } catch { /* ignore */ }
    checks.context7LinuxMcp = {
      status: c7.status === 0 && c7Parsed.hasResolveTool ? 'PASS' : 'FAIL',
      detail: c7Parsed
    };

    // 8. Typed ESLint (@typescript-eslint/no-deprecated) inside container
    const c8 = runDocker([
      '-v', `${toDockerPath(wsDir)}:/workspace:rw`,
      IMAGE,
      'npm', 'run', 'lint'
    ]);
    const c8Combined = `${c8.stdout}\n${c8.stderr}`;
    checks.typedEslintLinux = {
      status: c8.status !== 0 && c8Combined.includes('@typescript-eslint/no-deprecated') ? 'PASS' : 'FAIL',
      detail: { exitCode: c8.status, caughtNoDeprecated: c8Combined.includes('@typescript-eslint/no-deprecated') }
    };

    // 9. Frozen engine integrity check on host
    const freezeRaw = execFileSync(process.execPath, [path.join(REPO_ROOT, 'benchmarks', 'runner', 'run-benchmark.ts'), '--freeze-only'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const freezeObj = JSON.parse(freezeRaw);
    checks.frozenEngineIntegrity = {
      status: freezeObj.status === 'VERIFIED_INTACT' && freezeObj.mismatches.length === 0 ? 'PASS' : 'FAIL',
      detail: { status: freezeObj.status, mismatches: freezeObj.mismatches }
    };

    // 10. Verify Group A/B container does NOT have /opt/versionguard or /etc/codex/hooks.json
    const c10 = runDocker([
      '-v', `${toDockerPath(wsDir)}:/workspace:rw`,
      '-v', `${toDockerPath(etcCodexGroupAB)}:/etc/codex:ro`,
      IMAGE,
      'bash', '-c',
      'echo "vg=$(test -e /opt/versionguard && echo YES || echo NO) hooks=$(test -e /etc/codex/hooks.json && echo YES || echo NO)"'
    ]);
    checks.groupSeparationAB = {
      status: c10.status === 0 && c10.stdout === 'vg=NO hooks=NO' ? 'PASS' : 'FAIL',
      detail: c10.stdout
    };

    // 11. Verify git safe.directory=/workspace -> baselineMode=git-head AND arrow-function smoke test skipped by hook adapter
    fs.writeFileSync(path.join(wsDir, '.gitignore'), 'node_modules/\nbuild/\n', 'utf8');
    execFileSync('git', ['-c', 'core.fsmonitor=false', 'init', '-b', 'main'], { cwd: wsDir, stdio: 'pipe', shell: false });
    execFileSync('git', ['-c', 'core.fsmonitor=false', 'config', 'user.email', 'bench@versionguard.local'], { cwd: wsDir, stdio: 'pipe', shell: false });
    execFileSync('git', ['-c', 'core.fsmonitor=false', 'config', 'user.name', 'VG Bench'], { cwd: wsDir, stdio: 'pipe', shell: false });
    execFileSync('git', ['-c', 'core.fsmonitor=false', 'add', '.gitignore', 'package.json', 'tsconfig.json', 'src/sample.ts'], { cwd: wsDir, stdio: 'pipe', shell: false });
    execFileSync('git', ['-c', 'core.fsmonitor=false', 'commit', '-m', 'init'], { cwd: wsDir, stdio: 'pipe', shell: false });

    const c11 = runDocker([
      '--cap-drop=ALL',
      '-v', `${toDockerPath(wsDir)}:/workspace:rw`,
      '-v', `${toDockerPath(vgStageDir)}:/opt/versionguard:ro`,
      '-v', `${toDockerPath(hookAdapterSrc)}:/opt/vg-bench-hook:ro`,
      '-v', `${toDockerPath(telemetryDir)}:/run/vg-telemetry:rw`,
      IMAGE,
      'bash', '-c',
      `git status --short; echo "GIT_EXIT=$?"; node --preserve-symlinks --preserve-symlinks-main /opt/vg-ext4/bin/versionguard.js check --json; node -e 'const {spawnSync}=require("child_process"); const p={cwd:"/workspace",tool_name:"Bash",tool_input:{command:"node --input-type=module <<\\x27NODE\\x27\\nconst f = (x) => x + 1;\\nNODE"}}; spawnSync(process.execPath,["/opt/vg-bench-hook/codex-vg-hook-adapter-v1.2.1.mjs"],{input:JSON.stringify(p),stdio:["pipe","inherit","inherit"]});'`
    ]);
    const telLines = fs.existsSync(telFile) ? fs.readFileSync(telFile, 'utf8').trim().split(/\r?\n/) : [];
    const lastTel = telLines.length > 0 ? JSON.parse(telLines[telLines.length - 1]) : null;
    const hasGitHead = /"baselineMode"\s*:\s*"git-head"/.test(c11.stdout);
    checks.gitSafeDirectoryAndHookSkip = {
      status:
        c11.stdout.includes('GIT_EXIT=0') &&
        hasGitHead &&
        lastTel?.skipped === true &&
        lastTel?.reason === 'non_mutating_shell_command'
          ? 'PASS'
          : 'FAIL',
      detail: {
        gitExitZero: c11.stdout.includes('GIT_EXIT=0'),
        baselineModeGitHead: hasGitHead,
        arrowFnSmokeSkipped: lastTel?.skipped === true,
        lastTel,
        stderrSample: c11.stderr.slice(0, 300),
        stdoutSample: c11.stdout.slice(0, 300)
      }
    };

    const mandatoryKeys = [
      'dockerRuntime',
      'readIsolation',
      'writeIsolation',
      'credentialProtectionAndAuth',
      'versionGuardLinuxAndHookAdapter',
      'codexManagedHooksAndConfigLoad',
      'codexInternalLinuxSandboxProbe',
      'context7LinuxMcp',
      'typedEslintLinux',
      'frozenEngineIntegrity',
      'groupSeparationAB',
      'gitSafeDirectoryAndHookSkip'
    ];
    const allMandatoryPass = mandatoryKeys.every((k) => checks[k]?.status === 'PASS');

    console.log(
      JSON.stringify(
        {
          verifiedAt: new Date().toISOString(),
          liveInferenceCallsConsumed: 0,
          image: IMAGE,
          hostFreeRamGb: Number((os.freemem() / 1024 ** 3).toFixed(2)),
          allMandatoryChecksPassed: allMandatoryPass,
          checks
        },
        null,
        2
      )
    );
    if (!allMandatoryPass) process.exit(1);
  } finally {
    fs.rmSync(repoCanaryDir, { recursive: true, force: true });
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

main();
