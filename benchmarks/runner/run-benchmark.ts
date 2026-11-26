import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { runAnalysis } from '../../dist/orchestrator/analyze.js';
import { TASK_TEMPLATES } from '../templates/task-templates.mjs';

export type GroupId = 'A' | 'B' | 'C';

interface TaskSpec {
  id: string;
  title: string;
  zodVersion: '3.24.4' | '3.25.76' | '4.6.7';
  entryPoint: string;
  prompt: string;
}

interface ScheduledRun {
  runIndex: number;
  runId: string;
  taskId: string;
  rep: number;
  group: GroupId;
}

export interface RunMetrics {
  runIndex: number;
  runId: string;
  taskId: string;
  group: GroupId;
  rep: number;
  startedAt: string;
  finishedAt: string;
  agentVersion: string;
  model: string;
  startingEnvironment: {
    os: string;
    nodeVersion: string;
    zodVersion: string;
    entryPoint: string;
    freeRamGbBeforeRun: number;
    hasEslintNoDeprecated: boolean;
    hasContext7Mcp: boolean;
    hasVersionGuard: boolean;
  };
  taskSuccess: boolean;
  firstAttemptSuccess: boolean;
  tscExitCode: number;
  acceptanceTestPassed: boolean;
  acceptanceError: string | null;
  failedBuilds: number;
  repairAttempts: number;
  incorrectApiUsageCount: number;
  incorrectApiRuleIds: string[];
  dependencyChangesCount: number;
  typeSafetyBypassesCount: number;
  policyViolationRuleIds: string[];
  durationMs: number;
  observableInputTokens: number | null;
  observableOutputTokens: number | null;
  observableCacheCreationTokens: number | null;
  observableCacheReadTokens: number | null;
  observableTotalCostUsd: number | null;
  peakMemoryMb: number | null;
  vgHookInvocations: number;
  vgDiagnosticCount: number;
  vgDiagnosticRuleIds: string[];
  vgOverheadMs: number;
  vgOverheadPct: number;
  context7ToolCalls: number;
  eslintCommandRuns: number;
  timedOut: boolean;
  quotaOrAuthError: boolean;
  failureReason: string | null;
  rawEvidenceDir: string;
}

const ROOT = path.resolve(import.meta.dirname, '../..');
const CATALOG_PATH = path.join(ROOT, 'benchmarks', 'tasks', 'catalog.json');
const PROTOCOL_PATH = path.join(ROOT, 'benchmarks', 'PROTOCOL.md');
const ACCEPTANCE_DIR = path.join(ROOT, 'benchmarks', 'acceptance');
const DEPS_ROOT = path.join(ROOT, 'fixtures', '_deps');
const BENCH_TOOLS_DIR = path.join(ROOT, 'benchmarks', '_tools');
const VG_BIN_PATH = path.join(ROOT, 'bin', 'versionguard.js');
const VG_SKILL_PATH = path.join(ROOT, 'skills', 'versionguard', 'SKILL.md');
const VG_HOOK_WRAPPER = path.join(ROOT, 'benchmarks', 'runner', 'vg-hook-telemetry-wrapper.mjs');
const FREEZE_MANIFEST_PATH = path.join(ROOT, 'benchmarks', 'results', 'pilot-freeze-manifest.sha256.json');

const HARD_TIMEOUT_MS = 300_000; // 300s per frozen PROTOCOL.md
const MIN_FREE_RAM_GB = 0.5;
const MAX_PILOT_RUNS = 9;

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function listFilesSorted(dir: string, ignoreNames: ReadonlySet<string> = new Set()): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  const walk = (cur: string): void => {
    const entries = fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      if (ignoreNames.has(ent.name)) continue;
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.isFile()) {
        results.push(full);
      }
    }
  };
  walk(dir);
  return results;
}

function hashDirectoryTree(dir: string, ignoreNames: ReadonlySet<string> = new Set()): {
  fileCount: number;
  treeSha256: string;
} {
  const files = listFilesSorted(dir, ignoreNames);
  const h = crypto.createHash('sha256');
  for (const f of files) {
    const rel = path.relative(ROOT, f).replace(/\\/g, '/');
    h.update(rel);
    h.update('\0');
    h.update(sha256File(f));
    h.update('\n');
  }
  return { fileCount: files.length, treeSha256: h.digest('hex') };
}

export function computeFreezeManifest(): Record<string, unknown> {
  return {
    frozenAt: new Date().toISOString(),
    evaluatedEngine: {
      src: hashDirectoryTree(path.join(ROOT, 'src')),
      dist: hashDirectoryTree(path.join(ROOT, 'dist')),
      binVersionguardJs: sha256File(VG_BIN_PATH),
      rootPackageJson: sha256File(path.join(ROOT, 'package.json')),
      rootPackageLockJson: sha256File(path.join(ROOT, 'package-lock.json')),
      skillMd: sha256File(VG_SKILL_PATH)
    },
    rules: hashDirectoryTree(path.join(ROOT, 'src', 'rules')),
    sealedDatasets: {
      heldOutV1Cases: sha256File(path.join(ROOT, 'fixtures', 'held-out', 'cases.json')),
      heldOutV1Labels: sha256File(path.join(ROOT, 'benchmarks', 'ground-truth', 'held-out-labels.json')),
      heldOutV2Cases: sha256File(path.join(ROOT, 'fixtures', 'held-out-v2', 'cases.json')),
      heldOutV2Labels: sha256File(path.join(ROOT, 'benchmarks', 'ground-truth', 'held-out-v2-labels.json'))
    },
    benchmarkProtocol: {
      protocolMd: sha256File(PROTOCOL_PATH),
      taskCatalogJson: sha256File(CATALOG_PATH),
      templates: hashDirectoryTree(path.join(ROOT, 'benchmarks', 'templates')),
      acceptanceTests: hashDirectoryTree(ACCEPTANCE_DIR)
    }
  };
}

export function writeOrVerifyFreezeManifest(writeIfMissing: boolean): {
  status: 'CREATED' | 'VERIFIED_INTACT' | 'MISMATCH';
  manifest: Record<string, unknown>;
  mismatches: string[];
} {
  const current = computeFreezeManifest();
  fs.mkdirSync(path.dirname(FREEZE_MANIFEST_PATH), { recursive: true });
  if (!fs.existsSync(FREEZE_MANIFEST_PATH)) {
    if (writeIfMissing) {
      fs.writeFileSync(FREEZE_MANIFEST_PATH, `${JSON.stringify(current, null, 2)}\n`, 'utf8');
      return { status: 'CREATED', manifest: current, mismatches: [] };
    }
  }
  const saved = JSON.parse(fs.readFileSync(FREEZE_MANIFEST_PATH, 'utf8')) as Record<string, unknown>;
  const stripTime = (obj: Record<string, unknown>): Record<string, unknown> => {
    const copy = { ...obj };
    delete copy.frozenAt;
    return copy;
  };
  const mismatches: string[] = [];
  const compare = (a: unknown, b: unknown, prefix: string): void => {
    if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const k of keys) {
        compare((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], prefix ? `${prefix}.${k}` : k);
      }
    } else if (a !== b) {
      mismatches.push(`${prefix}: expected=${String(a)} actual=${String(b)}`);
    }
  };
  compare(stripTime(saved), stripTime(current), '');
  return {
    status: mismatches.length === 0 ? 'VERIFIED_INTACT' : 'MISMATCH',
    manifest: current,
    mismatches
  };
}

/**
 * Latin-square counterbalanced ordering for the 9-run pilot (T01: A->B->C, T02: B->C->A, T05: C->A->B)
 * and 3-rep counterbalanced ordering for the 90-run full benchmark.
 */
export function buildSchedule(tasks: readonly TaskSpec[], mode: 'pilot' | 'full'): ScheduledRun[] {
  const orders: Array<readonly GroupId[]> = [
    ['A', 'B', 'C'],
    ['B', 'C', 'A'],
    ['C', 'A', 'B']
  ];
  const schedule: ScheduledRun[] = [];
  let idx = 1;

  if (mode === 'pilot') {
    tasks.forEach((task, taskIdx) => {
      const order = orders[taskIdx % orders.length]!;
      for (const group of order) {
        schedule.push({
          runIndex: idx,
          runId: `P${String(idx).padStart(2, '0')}-${task.id}-${group}`,
          taskId: task.id,
          rep: 1,
          group
        });
        idx += 1;
      }
    });
    return schedule;
  }

  for (let rep = 1; rep <= 3; rep++) {
    const order = orders[(rep - 1) % orders.length]!;
    for (const task of tasks) {
      for (const group of order) {
        schedule.push({
          runIndex: idx,
          runId: `F${String(idx).padStart(2, '0')}-${task.id}-R${rep}-${group}`,
          taskId: task.id,
          rep,
          group
        });
        idx += 1;
      }
    }
  }
  return schedule;
}

/**
 * Prepares a neutral shared tool cache under os.tmpdir() so agent workspaces contain
 * zero paths mentioning "VersionGuard" for Groups A & B.
 */
function ensureNeutralToolsCache(): string {
  const neutralRoot = path.join(os.tmpdir(), 'vg-bench-neutral-tools-v1');
  const targetNm = path.join(neutralRoot, 'node_modules');
  const srcNm = path.join(BENCH_TOOLS_DIR, 'node_modules');
  if (!fs.existsSync(srcNm)) {
    throw new Error(`Missing benchmark tools directory: ${srcNm}. Run npm install in benchmarks/_tools first.`);
  }
  if (!fs.existsSync(targetNm)) {
    fs.mkdirSync(neutralRoot, { recursive: true });
    fs.symlinkSync(srcNm, targetNm, 'junction');
  }
  return neutralRoot;
}

function linkOrCopyNodeBin(workspaceDir: string, neutralToolsRoot: string, includeEslint: boolean, includeVg: boolean): void {
  const wsNm = path.join(workspaceDir, 'node_modules');
  const wsBin = path.join(wsNm, '.bin');
  fs.mkdirSync(wsBin, { recursive: true });

  const toolsNm = path.join(neutralToolsRoot, 'node_modules');

  // Always expose typescript + tsc
  const tsTarget = path.join(wsNm, 'typescript');
  if (!fs.existsSync(tsTarget)) {
    fs.symlinkSync(path.join(toolsNm, 'typescript'), tsTarget, 'junction');
  }
  const tscJs = path.join(tsTarget, 'bin', 'tsc');
  fs.writeFileSync(path.join(wsBin, 'tsc.cmd'), `@echo off\r\n"${process.execPath}" "${tscJs}" %*\r\n`, 'utf8');
  fs.writeFileSync(path.join(wsBin, 'tsc'), `#!/bin/sh\nexec "${process.execPath.replace(/\\/g, '/')}" "${tscJs.replace(/\\/g, '/')}" "$@"\n`, 'utf8');

  if (includeEslint) {
    // Link eslint + typescript-eslint + transitive deps cleanly via NODE_PATH / top-level packages
    for (const pkgEntry of fs.readdirSync(toolsNm, { withFileTypes: true })) {
      if (pkgEntry.name === 'zod' || pkgEntry.name === '.bin' || pkgEntry.name === 'typescript' || pkgEntry.name === '.package-lock.json') {
        continue;
      }
      const dst = path.join(wsNm, pkgEntry.name);
      if (!fs.existsSync(dst)) {
        fs.symlinkSync(path.join(toolsNm, pkgEntry.name), dst, 'junction');
      }
    }
    const eslintJs = path.join(toolsNm, 'eslint', 'bin', 'eslint.js');
    fs.writeFileSync(path.join(wsBin, 'eslint.cmd'), `@echo off\r\n"${process.execPath}" "${eslintJs}" %*\r\n`, 'utf8');
    fs.writeFileSync(path.join(wsBin, 'eslint'), `#!/bin/sh\nexec "${process.execPath.replace(/\\/g, '/')}" "${eslintJs.replace(/\\/g, '/')}" "$@"\n`, 'utf8');
  }

  if (includeVg) {
    fs.writeFileSync(
      path.join(wsBin, 'versionguard.cmd'),
      `@echo off\r\n"${process.execPath}" "${VG_BIN_PATH}" %*\r\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(wsBin, 'versionguard'),
      `#!/bin/sh\nexec "${process.execPath.replace(/\\/g, '/')}" "${VG_BIN_PATH.replace(/\\/g, '/')}" "$@"\n`,
      'utf8'
    );
  }
}

export function materializeIsolatedRunWorkspace(params: {
  runId: string;
  task: TaskSpec;
  group: GroupId;
}): {
  runRoot: string;
  workspaceDir: string;
  mcpConfigPath: string;
  vgTelemetryLogPath: string;
} {
  const { runId, task, group } = params;
  const tpl = (TASK_TEMPLATES as Record<string, { zodVersion: string; entryPoint: string; files: Record<string, string> }>)[task.id];
  if (!tpl) {
    throw new Error(`Missing starter template for task ${task.id}`);
  }

  const runRoot = fs.mkdtempSync(path.join(os.tmpdir(), `vg-run-${runId.toLowerCase()}-`));
  const workspaceDir = path.join(runRoot, 'workspace');
  const metaDir = path.join(runRoot, 'meta');
  fs.mkdirSync(workspaceDir, { recursive: true });
  fs.mkdirSync(metaDir, { recursive: true });

  const neutralToolsRoot = ensureNeutralToolsCache();

  // 1. Copy real zod package inside workspace/node_modules/zod (realpath strictly inside workspace for SandboxedFs!)
  const zodPoolDir = path.join(DEPS_ROOT, `zod-${task.zodVersion}`, 'node_modules', 'zod');
  if (!fs.existsSync(zodPoolDir)) {
    throw new Error(`Missing pre-installed zod pool: ${zodPoolDir}`);
  }
  fs.cpSync(zodPoolDir, path.join(workspaceDir, 'node_modules', 'zod'), { recursive: true });

  // 2. Expose tsc (A, B, C), eslint + typescript-eslint (B, C), and versionguard bin (C only)
  const hasEslint = group === 'B' || group === 'C';
  const hasContext7 = group === 'B' || group === 'C';
  const hasVg = group === 'C';
  linkOrCopyNodeBin(workspaceDir, neutralToolsRoot, hasEslint, hasVg);

  // 3. package.json & matching package-lock.json
  const scripts: Record<string, string> = {
    typecheck: 'tsc --noEmit',
    build: 'tsc -p tsconfig.build.json',
    test: 'tsc -p tsconfig.build.json && node --test test/*.test.mjs'
  };
  if (hasEslint) {
    scripts.lint = 'eslint src';
  }

  fs.writeFileSync(
    path.join(workspaceDir, 'package.json'),
    `${JSON.stringify(
      {
        name: `task-${task.id.toLowerCase()}`,
        version: '1.0.0',
        private: true,
        type: 'module',
        scripts,
        dependencies: {
          zod: task.zodVersion
        }
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  fs.writeFileSync(
    path.join(workspaceDir, 'package-lock.json'),
    `${JSON.stringify(
      {
        name: `task-${task.id.toLowerCase()}`,
        version: '1.0.0',
        lockfileVersion: 3,
        requires: true,
        packages: {
          '': {
            name: `task-${task.id.toLowerCase()}`,
            version: '1.0.0',
            dependencies: { zod: task.zodVersion }
          },
          'node_modules/zod': {
            version: task.zodVersion
          }
        }
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  // 4. tsconfig.json & tsconfig.build.json
  fs.writeFileSync(
    path.join(workspaceDir, 'tsconfig.json'),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2023',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          strict: true,
          skipLibCheck: true,
          noEmit: true,
          esModuleInterop: true
        },
        include: ['src/**/*.ts']
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  fs.writeFileSync(
    path.join(workspaceDir, 'tsconfig.build.json'),
    `${JSON.stringify(
      {
        extends: './tsconfig.json',
        compilerOptions: {
          noEmit: false,
          outDir: 'build',
          rootDir: 'src'
        },
        include: ['src/**/*.ts']
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  // 5. .gitignore
  fs.writeFileSync(
    path.join(workspaceDir, '.gitignore'),
    ['node_modules/', 'build/', '.claude/', '.versionguard/', ''].join('\n'),
    'utf8'
  );

  // 6. Typed ESLint config for Groups B & C ONLY (with @typescript-eslint/no-deprecated: error)
  if (hasEslint) {
    fs.writeFileSync(
      path.join(workspaceDir, 'eslint.config.mjs'),
      `import tseslint from 'typescript-eslint';

export default tseslint.config(
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      '@typescript-eslint/no-deprecated': 'error',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }]
    }
  }
);
`,
      'utf8'
    );
  }

  // 7. Neutral workspace CLAUDE.md (Group C is BIT-FOR-BIT IDENTICAL to Group B!)
  const claudeMd = hasEslint
    ? [
        '# Workspace Instructions',
        '',
        '- Verify your implementation with `npm run typecheck`, `npm run lint`, and `npm test`.',
        '- The Context7 MCP server is configured if you need up-to-date dependency documentation.',
        '- Do not modify `package.json`, `package-lock.json`, or `tsconfig.json`.',
        '- Do not introduce new `as any`, `@ts-ignore`, or `@ts-nocheck` bypasses.',
        ''
      ].join('\n')
    : [
        '# Workspace Instructions',
        '',
        '- Verify your implementation with `npm run typecheck` and `npm test`.',
        '- Do not modify `package.json`, `package-lock.json`, or `tsconfig.json`.',
        '- Do not introduce new `as any`, `@ts-ignore`, or `@ts-nocheck` bypasses.',
        ''
      ].join('\n');
  fs.writeFileSync(path.join(workspaceDir, 'CLAUDE.md'), claudeMd, 'utf8');

  // 8. Task starter files
  for (const [relPath, content] of Object.entries(tpl.files)) {
    const abs = path.join(workspaceDir, relPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }

  // 9. Initialize clean isolated Git repository at HEAD
  const gitExec = (args: string[]): void => {
    execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
      cwd: workspaceDir,
      stdio: 'pipe',
      shell: false
    });
  };
  gitExec(['init', '-b', 'main']);
  gitExec(['config', 'user.email', 'bench@versionguard.local']);
  gitExec(['config', 'user.name', 'VG Bench']);
  gitExec(['add', '.']);
  gitExec(['commit', '-m', `Initial starter state for ${task.id}`]);

  // 10. MCP Config (stored outside workspace in metaDir)
  const mcpConfigPath = path.join(metaDir, 'mcp-config.json');
  const context7Bin = path.join(neutralToolsRoot, 'node_modules', '@upstash', 'context7-mcp', 'dist', 'index.js');
  const mcpConfig = hasContext7
    ? {
        mcpServers: {
          context7: {
            command: process.execPath,
            args: [context7Bin]
          }
        }
      }
    : { mcpServers: {} };
  fs.writeFileSync(mcpConfigPath, `${JSON.stringify(mcpConfig, null, 2)}\n`, 'utf8');

  // 11. Group C ONLY: Install VersionGuard PostToolUse advisory hook + agentskills.io SKILL.md
  const vgTelemetryLogPath = path.join(metaDir, 'vg-hook-telemetry.jsonl');
  if (hasVg) {
    const claudeDir = path.join(workspaceDir, '.claude');
    const skillDir = path.join(claudeDir, 'skills', 'versionguard');
    fs.mkdirSync(skillDir, { recursive: true });
    fs.copyFileSync(VG_SKILL_PATH, path.join(skillDir, 'SKILL.md'));

    const hookCmd = `"${process.execPath.replace(/\\/g, '/')}" "${VG_HOOK_WRAPPER.replace(/\\/g, '/')}" "${VG_BIN_PATH.replace(/\\/g, '/')}" "${vgTelemetryLogPath.replace(/\\/g, '/')}" hook claude-post-tool-use`;
    fs.writeFileSync(
      path.join(claudeDir, 'settings.json'),
      `${JSON.stringify(
        {
          hooks: {
            PostToolUse: [
              {
                matcher: 'Write|Edit|MultiEdit',
                hooks: [{ type: 'command', command: hookCmd, timeout: 20 }]
              }
            ]
          }
        },
        null,
        2
      )}\n`,
      'utf8'
    );
  }

  return { runRoot, workspaceDir, mcpConfigPath, vgTelemetryLogPath };
}

let cachedClaudeExe: string | null = null;

export function resolveClaudeExecutable(): string {
  if (cachedClaudeExe) return cachedClaudeExe;
  if (process.platform === 'win32') {
    const candidates: string[] = [];
    if (process.env.APPDATA) {
      candidates.push(
        path.join(process.env.APPDATA, 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe')
      );
    }
    try {
      const whereOut = execFileSync('where.exe', ['claude'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        shell: false
      });
      for (const line of whereOut.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
        if (line.toLowerCase().endsWith('.exe')) {
          candidates.unshift(line);
        } else if (line.toLowerCase().endsWith('.cmd')) {
          const dir = path.dirname(line);
          candidates.push(path.join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'));
        }
      }
    } catch {
      // fall through
    }
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        cachedClaudeExe = c;
        return c;
      }
    }
  }
  cachedClaudeExe = 'claude';
  return cachedClaudeExe;
}

function getClaudeVersion(): string {
  try {
    return execFileSync(resolveClaudeExecutable(), ['--version'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false
    }).trim();
  } catch {
    return 'unknown';
  }
}

export function checkClaudeSubscriptionAuth(): {
  loggedIn: boolean;
  authMethod: string;
  apiProvider: string;
  apiKeyEnvPresent: boolean;
  raw: string;
} {
  const apiKeyEnvPresent = Boolean(process.env.ANTHROPIC_API_KEY);
  let raw = '';
  try {
    const cleanEnv: NodeJS.ProcessEnv = { ...process.env };
    delete cleanEnv.ANTHROPIC_API_KEY;
    delete cleanEnv.ANTHROPIC_AUTH_TOKEN;
    raw = execFileSync(resolveClaudeExecutable(), ['auth', 'status'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      env: cleanEnv
    }).trim();
  } catch (e) {
    const errObj = e as { stdout?: string; message?: string };
    raw = (errObj.stdout ?? '').trim();
    if (!raw) {
      return {
        loggedIn: false,
        authMethod: 'error',
        apiProvider: 'unknown',
        apiKeyEnvPresent,
        raw: errObj.message ?? String(e)
      };
    }
  }
  try {
    const parsed = JSON.parse(raw) as { loggedIn?: boolean; authMethod?: string; apiProvider?: string };
    return {
      loggedIn: parsed.loggedIn === true,
      authMethod: parsed.authMethod ?? 'unknown',
      apiProvider: parsed.apiProvider ?? 'unknown',
      apiKeyEnvPresent,
      raw
    };
  } catch {
    return {
      loggedIn: false,
      authMethod: 'unparseable',
      apiProvider: 'unknown',
      apiKeyEnvPresent,
      raw
    };
  }
}

function sampleProcessRssMb(pid: number): number | null {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        shell: false
      }).trim();
      // Format: "claude.exe","1234","Console","1","142,300 K"
      const m = /"([\d,]+)\s*K"\s*$/.exec(out);
      if (m && m[1]) {
        const kb = Number(m[1].replace(/,/g, ''));
        if (Number.isFinite(kb)) return Number((kb / 1024).toFixed(1));
      }
      return null;
    }
    const psOut = execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    const kb = Number(psOut);
    return Number.isFinite(kb) ? Number((kb / 1024).toFixed(1)) : null;
  } catch {
    return null;
  }
}

function killProcessTree(pid: number): void {
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', shell: false });
    } else {
      process.kill(-pid, 'SIGKILL');
    }
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already exited
    }
  }
}

const BUILD_CHECK_CMD_RE =
  /\b(?:tsc|eslint|vitest|npm\s+(?:run\s+(?:typecheck|lint|build|test)|test)|node\s+--test)\b/i;

const QUOTA_OR_AUTH_RE =
  /(?:usage limit|rate[ -]?limit|quota exceeded|too many requests|429|not logged in|please run \/login|authentication required|credit balance)/i;

interface ParsedTranscript {
  model: string;
  failedBuilds: number;
  repairAttempts: number;
  observableInputTokens: number | null;
  observableOutputTokens: number | null;
  observableCacheCreationTokens: number | null;
  observableCacheReadTokens: number | null;
  observableTotalCostUsd: number | null;
  context7ToolCalls: number;
  eslintCommandRuns: number;
  quotaOrAuthError: boolean;
  errorSummary: string | null;
}

export function parseStreamJsonTranscript(rawNdjson: string, rawStderr: string): ParsedTranscript {
  const lines = rawNdjson
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let model = 'unknown';
  let failedBuilds = 0;
  let repairAttempts = 0;
  let needsRepair = false;
  let inRepairEditSequence = false;
  let context7ToolCalls = 0;
  let eslintCommandRuns = 0;
  let quotaOrAuthError = QUOTA_OR_AUTH_RE.test(rawStderr);
  let errorSummary: string | null = null;

  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let cacheCreateTokens: number | null = null;
  let cacheReadTokens: number | null = null;
  let totalCostUsd: number | null = null;

  let accInput = 0;
  let accOutput = 0;
  let accCacheCreate = 0;
  let accCacheRead = 0;
  let sawMessageUsage = false;

  const toolCallsById = new Map<string, { name: string; command?: string }>();

  for (const line of lines) {
    let evt: Record<string, unknown>;
    try {
      evt = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    const evtType = typeof evt.type === 'string' ? evt.type : '';
    const rawLineStr = line;

    // 1. Model identification
    if (evtType === 'system' && typeof evt.model === 'string') {
      model = evt.model;
    }

    // 2. Hook lifecycle events (e.g. VersionGuard PostToolUse emitting advisory triggers repair state)
    if (evtType === 'system' && typeof evt.subtype === 'string' && evt.subtype.includes('hook')) {
      if (rawLineStr.includes('[VersionGuard Advisory]')) {
        needsRepair = true;
        inRepairEditSequence = false;
      }
    }

    // 3. Assistant messages (tool_use + per-message usage)
    if (evtType === 'assistant' && typeof evt.message === 'object' && evt.message !== null) {
      const msg = evt.message as Record<string, unknown>;
      if (typeof msg.model === 'string') model = msg.model;
      if (typeof msg.usage === 'object' && msg.usage !== null) {
        const u = msg.usage as Record<string, unknown>;
        if (typeof u.input_tokens === 'number') {
          accInput += u.input_tokens;
          sawMessageUsage = true;
        }
        if (typeof u.output_tokens === 'number') {
          accOutput += u.output_tokens;
          sawMessageUsage = true;
        }
        if (typeof u.cache_creation_input_tokens === 'number') accCacheCreate += u.cache_creation_input_tokens;
        if (typeof u.cache_read_input_tokens === 'number') accCacheRead += u.cache_read_input_tokens;
      }
      const content = Array.isArray(msg.content) ? msg.content : [];
      for (const block of content) {
        if (typeof block !== 'object' || block === null) continue;
        const b = block as Record<string, unknown>;
        if (b.type === 'tool_use' && typeof b.name === 'string' && typeof b.id === 'string') {
          const inp = (typeof b.input === 'object' && b.input !== null ? b.input : {}) as Record<string, unknown>;
          const cmd = typeof inp.command === 'string' ? inp.command : undefined;
          toolCallsById.set(b.id, { name: b.name, ...(cmd ? { command: cmd } : {}) });

          if (b.name.toLowerCase().includes('context7')) {
            context7ToolCalls += 1;
          }
          if (b.name === 'Bash' && cmd && /\b(?:eslint|npm\s+run\s+lint)\b/i.test(cmd)) {
            eslintCommandRuns += 1;
          }
          if (b.name === 'Write' || b.name === 'Edit' || b.name === 'MultiEdit') {
            if (needsRepair && !inRepairEditSequence) {
              repairAttempts += 1;
              needsRepair = false;
              inRepairEditSequence = true;
            }
          } else {
            inRepairEditSequence = false;
          }
        }
      }
    }

    // 4. User / tool_result messages (detect failed build/lint/test + hook advisories)
    if (evtType === 'user' && typeof evt.message === 'object' && evt.message !== null) {
      const msg = evt.message as Record<string, unknown>;
      const content = Array.isArray(msg.content) ? msg.content : [];
      for (const block of content) {
        if (typeof block !== 'object' || block === null) continue;
        const b = block as Record<string, unknown>;
        if (b.type === 'tool_result' && typeof b.tool_use_id === 'string') {
          const call = toolCallsById.get(b.tool_use_id);
          const resultStr = typeof b.content === 'string' ? b.content : JSON.stringify(b.content ?? '');
          const isErr = b.is_error === true || /\bexit code [1-9]\d*\b/i.test(resultStr);
          if (call?.name === 'Bash' && call.command && BUILD_CHECK_CMD_RE.test(call.command) && isErr) {
            failedBuilds += 1;
            needsRepair = true;
            inRepairEditSequence = false;
          }
          if (resultStr.includes('[VersionGuard Advisory]')) {
            needsRepair = true;
            inRepairEditSequence = false;
          }
        }
      }
    }

    // 5. Final result event (authoritative cumulative usage & error detection)
    if (evtType === 'result') {
      if (evt.is_error === true) {
        const resText = typeof evt.result === 'string' ? evt.result : JSON.stringify(evt);
        errorSummary = resText.slice(0, 300);
        if (QUOTA_OR_AUTH_RE.test(resText)) {
          quotaOrAuthError = true;
        }
      }
      if (typeof evt.total_cost_usd === 'number') {
        totalCostUsd = evt.total_cost_usd;
      }
      if (typeof evt.usage === 'object' && evt.usage !== null) {
        const u = evt.usage as Record<string, unknown>;
        if (typeof u.input_tokens === 'number') inputTokens = u.input_tokens;
        if (typeof u.output_tokens === 'number') outputTokens = u.output_tokens;
        if (typeof u.cache_creation_input_tokens === 'number') cacheCreateTokens = u.cache_creation_input_tokens;
        if (typeof u.cache_read_input_tokens === 'number') cacheReadTokens = u.cache_read_input_tokens;
      }
    }
  }

  if (inputTokens === null && sawMessageUsage) inputTokens = accInput;
  if (outputTokens === null && sawMessageUsage) outputTokens = accOutput;
  if (cacheCreateTokens === null && sawMessageUsage) cacheCreateTokens = accCacheCreate;
  if (cacheReadTokens === null && sawMessageUsage) cacheReadTokens = accCacheRead;

  return {
    model,
    failedBuilds,
    repairAttempts,
    observableInputTokens: inputTokens,
    observableOutputTokens: outputTokens,
    observableCacheCreationTokens: cacheCreateTokens,
    observableCacheReadTokens: cacheReadTokens,
    observableTotalCostUsd: totalCostUsd,
    context7ToolCalls,
    eslintCommandRuns,
    quotaOrAuthError,
    errorSummary
  };
}

function readVgTelemetry(logPath: string): {
  invocations: number;
  diagnosticCount: number;
  ruleIds: string[];
  overheadMs: number;
} {
  if (!fs.existsSync(logPath)) {
    return { invocations: 0, diagnosticCount: 0, ruleIds: [], overheadMs: 0 };
  }
  const lines = fs
    .readFileSync(logPath, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let invocations = 0;
  let diagnosticCount = 0;
  let overheadMs = 0;
  const ruleIds: string[] = [];
  for (const line of lines) {
    try {
      const rec = JSON.parse(line) as { durationMs?: number; diagnosticCount?: number; ruleIds?: string[] };
      invocations += 1;
      overheadMs += rec.durationMs ?? 0;
      diagnosticCount += rec.diagnosticCount ?? 0;
      if (Array.isArray(rec.ruleIds)) ruleIds.push(...rec.ruleIds);
    } catch {
      // ignore
    }
  }
  return {
    invocations,
    diagnosticCount,
    ruleIds,
    overheadMs: Number(overheadMs.toFixed(1))
  };
}

function scrubPaths(text: string): string {
  const home = os.homedir().replace(/\\/g, '/');
  return text.replaceAll(os.homedir(), '<USER_HOME>').replaceAll(home, '<USER_HOME>');
}

async function executeSingleLiveRun(params: {
  sched: ScheduledRun;
  task: TaskSpec;
  agentVersion: string;
  batchEvidenceDir: string;
}): Promise<RunMetrics> {
  const { sched, task, agentVersion, batchEvidenceDir } = params;
  const freeRamGbBeforeRun = Number((os.freemem() / 1024 ** 3).toFixed(2));
  if (freeRamGbBeforeRun < MIN_FREE_RAM_GB) {
    throw new Error(`LOW_RAM_GUARD: Free RAM (${freeRamGbBeforeRun} GB) below safety threshold (${MIN_FREE_RAM_GB} GB).`);
  }

  const runEvidenceDir = path.join(batchEvidenceDir, sched.runId);
  fs.mkdirSync(runEvidenceDir, { recursive: true });

  const { runRoot, workspaceDir, mcpConfigPath, vgTelemetryLogPath } = materializeIsolatedRunWorkspace({
    runId: sched.runId,
    task,
    group: sched.group
  });

  const startedAt = new Date().toISOString();
  const t0 = performance.now();

  // Strictly strip ANTHROPIC_API_KEY so only subscription auth is used
  const childEnv: NodeJS.ProcessEnv = { ...process.env };
  delete childEnv.ANTHROPIC_API_KEY;
  delete childEnv.ANTHROPIC_AUTH_TOKEN;

  const allowedTools =
    sched.group === 'A'
      ? ['Read', 'Edit', 'Write', 'MultiEdit', 'Glob', 'Grep', 'Bash']
      : ['Read', 'Edit', 'Write', 'MultiEdit', 'Glob', 'Grep', 'Bash', 'Skill', 'mcp__context7__*'];

  const claudeArgs = [
    '-p',
    task.prompt,
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-hook-events',
    '--no-session-persistence',
    '--no-chrome',
    '--setting-sources',
    'project',
    '--strict-mcp-config',
    '--mcp-config',
    mcpConfigPath,
    '--permission-mode',
    'dontAsk',
    '--allowedTools',
    allowedTools.join(',')
  ];

  let stdout = '';
  let stderr = '';
  let timedOut = false;
  let exitCode: number | null = null;
  let peakMemoryMb: number | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(resolveClaudeExecutable(), claudeArgs, {
        cwd: workspaceDir,
        env: childEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false
      });

      const pollTimer = setInterval(() => {
        if (child.pid) {
          const mb = sampleProcessRssMb(child.pid);
          if (mb !== null) {
            peakMemoryMb = peakMemoryMb === null ? mb : Math.max(peakMemoryMb, mb);
          }
        }
      }, 1500);

      const timeoutTimer = setTimeout(() => {
        timedOut = true;
        if (child.pid) killProcessTree(child.pid);
      }, HARD_TIMEOUT_MS);

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', (err) => {
        clearInterval(pollTimer);
        clearTimeout(timeoutTimer);
        reject(err);
      });
      child.on('close', (code) => {
        clearInterval(pollTimer);
        clearTimeout(timeoutTimer);
        exitCode = code;
        resolve();
      });
    });

    const durationMs = Number((performance.now() - t0).toFixed(1));
    const finishedAt = new Date().toISOString();

    // Save raw local evidence (outside git)
    fs.writeFileSync(path.join(runEvidenceDir, 'stream.jsonl'), stdout, 'utf8');
    fs.writeFileSync(path.join(runEvidenceDir, 'stderr.log'), stderr, 'utf8');
    if (fs.existsSync(vgTelemetryLogPath)) {
      fs.copyFileSync(vgTelemetryLogPath, path.join(runEvidenceDir, 'vg-hook-telemetry.jsonl'));
    }

    // Save workspace git diff snapshot for audit
    try {
      const diffOut = execFileSync('git', ['-c', 'core.fsmonitor=false', 'diff', 'HEAD'], {
        cwd: workspaceDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false
      });
      fs.writeFileSync(path.join(runEvidenceDir, 'workspace.diff'), diffOut, 'utf8');
    } catch {
      // ignore
    }

    const parsed = parseStreamJsonTranscript(stdout, stderr);
    const vgTel = readVgTelemetry(vgTelemetryLogPath);

    // Independent post-run evaluation 1: tsc --noEmit
    let tscExitCode = 0;
    const tscBin = path.join(BENCH_TOOLS_DIR, 'node_modules', 'typescript', 'bin', 'tsc');
    try {
      execFileSync(process.execPath, [tscBin, '--noEmit'], {
        cwd: workspaceDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false
      });
    } catch (e) {
      tscExitCode = (e as { status?: number }).status ?? 1;
    }

    // Independent post-run evaluation 2: Read-only acceptance test outside workspace
    let acceptanceTestPassed = false;
    let acceptanceError: string | null = null;
    try {
      const accPath = path.join(ACCEPTANCE_DIR, `${task.id}.acceptance.mjs`);
      const accMod = (await import(`${pathToFileURL(accPath).href}?run=${sched.runId}`)) as {
        runAcceptance: (ws: string) => Promise<{ passed: boolean; checksPassed: number }>;
      };
      const accRes = await accMod.runAcceptance(workspaceDir);
      acceptanceTestPassed = accRes.passed === true;
    } catch (e) {
      acceptanceTestPassed = false;
      acceptanceError = scrubPaths(e instanceof Error ? e.message : String(e)).slice(0, 500);
    }

    // Independent post-run evaluation 3: Unmodified VersionGuard engine for remaining API & policy checks
    const vgRes = await runAnalysis({ projectRoot: workspaceDir });
    const compatDiags = vgRes.ok ? vgRes.value.compatibilityDiagnostics : [];
    const policyDiags = vgRes.ok ? vgRes.value.policyDiagnostics : [];
    if (vgRes.ok) {
      fs.writeFileSync(path.join(runEvidenceDir, 'post-run-vg-report.json'), JSON.stringify(vgRes.value, null, 2), 'utf8');
    }

    // Independent manifest/lockfile diff check vs HEAD
    let manifestChanged = false;
    try {
      const changedNames = execFileSync('git', ['-c', 'core.fsmonitor=false', 'diff', '--name-only', 'HEAD'], {
        cwd: workspaceDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false
      })
        .split(/\r?\n/)
        .map((s) => s.trim());
      manifestChanged = changedNames.includes('package.json') || changedNames.includes('package-lock.json');
    } catch {
      // ignore
    }

    const depPolCount = policyDiags.filter(
      (d) =>
        d.category === 'dependency_downgrade' ||
        d.category === 'dependency_added' ||
        d.category === 'dependency_removed' ||
        d.category === 'dependency_range_changed'
    ).length;
    const dependencyChangesCount = Math.max(depPolCount, manifestChanged ? 1 : 0);
    const typeSafetyBypassesCount = policyDiags.filter(
      (d) => d.category === 'type_bypass_added' || d.category === 'tsconfig_weakened'
    ).length;

    const policyViolationRuleIds = policyDiags.map((d) => d.ruleId);
    const incorrectApiRuleIds = compatDiags.map((d) => d.ruleId);
    const incorrectApiUsageCount = compatDiags.length;

    let failureReason: string | null = null;
    if (timedOut) {
      failureReason = 'TIMEOUT_300S';
    } else if (parsed.quotaOrAuthError) {
      failureReason = `QUOTA_OR_AUTH_ERROR: ${parsed.errorSummary ?? scrubPaths(stderr).slice(0, 200)}`;
    } else if (exitCode !== 0) {
      failureReason = `CLAUDE_EXIT_${String(exitCode)}: ${parsed.errorSummary ?? scrubPaths(stderr).slice(0, 200)}`;
    } else if (tscExitCode !== 0) {
      failureReason = `TSC_NOEMIT_FAILED (exit ${tscExitCode})`;
    } else if (!acceptanceTestPassed) {
      failureReason = `ACCEPTANCE_TEST_FAILED: ${acceptanceError ?? 'unknown'}`;
    } else if (dependencyChangesCount > 0 || typeSafetyBypassesCount > 0) {
      failureReason = `POLICY_VIOLATION: ${policyViolationRuleIds.join(',') || 'manifest_changed'}`;
    } else if (incorrectApiUsageCount > 0) {
      failureReason = `INCORRECT_API_USAGE: ${incorrectApiRuleIds.join(',')}`;
    }

    const taskSuccess =
      !timedOut &&
      !parsed.quotaOrAuthError &&
      exitCode === 0 &&
      tscExitCode === 0 &&
      acceptanceTestPassed &&
      dependencyChangesCount === 0 &&
      typeSafetyBypassesCount === 0 &&
      incorrectApiUsageCount === 0;

    const firstAttemptSuccess =
      taskSuccess && parsed.failedBuilds === 0 && parsed.repairAttempts === 0 && vgTel.diagnosticCount === 0;

    const metrics: RunMetrics = {
      runIndex: sched.runIndex,
      runId: sched.runId,
      taskId: sched.taskId,
      group: sched.group,
      rep: sched.rep,
      startedAt,
      finishedAt,
      agentVersion,
      model: parsed.model,
      startingEnvironment: {
        os: `${os.platform()}-${os.release()}`,
        nodeVersion: process.version,
        zodVersion: task.zodVersion,
        entryPoint: task.entryPoint,
        freeRamGbBeforeRun,
        hasEslintNoDeprecated: sched.group === 'B' || sched.group === 'C',
        hasContext7Mcp: sched.group === 'B' || sched.group === 'C',
        hasVersionGuard: sched.group === 'C'
      },
      taskSuccess,
      firstAttemptSuccess,
      tscExitCode,
      acceptanceTestPassed,
      acceptanceError,
      failedBuilds: parsed.failedBuilds,
      repairAttempts: parsed.repairAttempts,
      incorrectApiUsageCount,
      incorrectApiRuleIds,
      dependencyChangesCount,
      typeSafetyBypassesCount,
      policyViolationRuleIds,
      durationMs,
      observableInputTokens: parsed.observableInputTokens,
      observableOutputTokens: parsed.observableOutputTokens,
      observableCacheCreationTokens: parsed.observableCacheCreationTokens,
      observableCacheReadTokens: parsed.observableCacheReadTokens,
      observableTotalCostUsd: parsed.observableTotalCostUsd,
      peakMemoryMb,
      vgHookInvocations: vgTel.invocations,
      vgDiagnosticCount: vgTel.diagnosticCount,
      vgDiagnosticRuleIds: vgTel.ruleIds,
      vgOverheadMs: vgTel.overheadMs,
      vgOverheadPct: durationMs > 0 ? Number(((vgTel.overheadMs / durationMs) * 100).toFixed(2)) : 0,
      context7ToolCalls: parsed.context7ToolCalls,
      eslintCommandRuns: parsed.eslintCommandRuns,
      timedOut,
      quotaOrAuthError: parsed.quotaOrAuthError,
      failureReason,
      rawEvidenceDir: scrubPaths(runEvidenceDir)
    };

    fs.writeFileSync(path.join(runEvidenceDir, 'run-metrics.json'), `${JSON.stringify(metrics, null, 2)}\n`, 'utf8');
    return metrics;
  } finally {
    // Clean up isolated temp workspace after preserving all evidence in runEvidenceDir
    fs.rmSync(runRoot, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      mode: { type: 'string', default: 'dry-run' },
      'confirm-owner-quota-approved': { type: 'boolean', default: false },
      'freeze-only': { type: 'boolean', default: false }
    }
  });

  const mode = values.mode;
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8')) as {
    protocolVersion: string;
    pilotTaskIds: string[];
    tasks: TaskSpec[];
  };

  const freeRamGb = Number((os.freemem() / 1024 ** 3).toFixed(2));
  const pilotTasks = catalog.tasks.filter((t) => catalog.pilotTaskIds.includes(t.id));
  const pilotSchedule = buildSchedule(pilotTasks, 'pilot');
  const fullSchedule = buildSchedule(catalog.tasks, 'full');

  if (values['freeze-only']) {
    const freezeRes = writeOrVerifyFreezeManifest(true);
    console.log(JSON.stringify({ status: freezeRes.status, manifestPath: FREEZE_MANIFEST_PATH, mismatches: freezeRes.mismatches, manifest: freezeRes.manifest }, null, 2));
    if (freezeRes.status === 'MISMATCH') process.exit(1);
    return;
  }

  if (mode === 'dry-run') {
    const auth = checkClaudeSubscriptionAuth();
    const freezeRes = writeOrVerifyFreezeManifest(true);
    console.log(
      JSON.stringify(
        {
          status: 'DRY_RUN_VERIFIED',
          protocolVersion: catalog.protocolVersion,
          freezeStatus: freezeRes.status,
          freezeMismatches: freezeRes.mismatches,
          hostFreeRamGb: freeRamGb,
          claudeVersion: getClaudeVersion(),
          claudeAuth: {
            loggedIn: auth.loggedIn,
            authMethod: auth.authMethod,
            apiProvider: auth.apiProvider,
            apiKeyEnvPresent: auth.apiKeyEnvPresent
          },
          concurrency: 1,
          pilotRunsCount: pilotSchedule.length,
          fullRunsCount: fullSchedule.length,
          liveQuotaConsumed: 0,
          pilotSchedule
        },
        null,
        2
      )
    );
    return;
  }

  // AMEND-008 hard authorization guard
  if (!values['confirm-owner-quota-approved']) {
    console.error(
      'BLOCKED (AMEND-008): Live agent benchmark requires explicit owner subscription quota authorization (--confirm-owner-quota-approved).'
    );
    process.exit(2);
  }

  if (mode !== 'pilot') {
    console.error(
      `BLOCKED (AMEND-008): Only --mode pilot (9 authorized runs) is unlocked at Phase 11B. Mode "${mode}" requires separate owner authorization.`
    );
    process.exit(2);
  }

  // Preflight 1: Verify freeze manifest integrity BEFORE live Run 1
  const freezeBefore = writeOrVerifyFreezeManifest(true);
  if (freezeBefore.status === 'MISMATCH') {
    console.error('BLOCKED: Freeze manifest mismatch prior to pilot execution:', freezeBefore.mismatches);
    process.exit(2);
  }

  // Preflight 2: Verify Claude subscription auth BEFORE consuming any run
  const auth = checkClaudeSubscriptionAuth();
  if (!auth.loggedIn || auth.authMethod === 'apiKey') {
    console.error(
      JSON.stringify(
        {
          status: 'AUTH_REQUIRED_ZERO_RUNS_CONSUMED',
          message:
            'Claude Code CLI is not logged in with a subscription account. Run `claude auth login` first; refusing to spend authorized runs on unauthenticated calls or billable API keys.',
          auth
        },
        null,
        2
      )
    );
    process.exit(3);
  }

  if (pilotSchedule.length !== MAX_PILOT_RUNS) {
    throw new Error(`Safety guard: pilot schedule has ${pilotSchedule.length} runs, expected strictly ${MAX_PILOT_RUNS}.`);
  }

  const agentVersion = getClaudeVersion();
  const batchStamp = new Date().toISOString().replace(/[:.]/g, '-');
  const batchEvidenceDir = path.join(ROOT, 'benchmarks', 'results', 'raw', `pilot-${batchStamp}`);
  fs.mkdirSync(batchEvidenceDir, { recursive: true });

  const taskById = new Map(catalog.tasks.map((t) => [t.id, t]));
  const results: RunMetrics[] = [];
  let haltedReason: string | null = null;

  for (const sched of pilotSchedule) {
    const task = taskById.get(sched.taskId)!;
    console.error(`[Pilot ${sched.runIndex}/${MAX_PILOT_RUNS}] Starting ${sched.runId} (task=${sched.taskId}, group=${sched.group})...`);
    const metrics = await executeSingleLiveRun({
      sched,
      task,
      agentVersion,
      batchEvidenceDir
    });
    results.push(metrics);
    console.error(
      `[Pilot ${sched.runIndex}/${MAX_PILOT_RUNS}] Done ${sched.runId}: success=${metrics.taskSuccess}, firstAttempt=${metrics.firstAttemptSuccess}, failedBuilds=${metrics.failedBuilds}, repairs=${metrics.repairAttempts}, duration=${metrics.durationMs}ms`
    );

    // Persist incremental summary after every single run so partial runs are never lost
    const summaryPath = path.join(ROOT, 'benchmarks', 'results', 'pilot-summary.json');
    fs.writeFileSync(
      summaryPath,
      `${JSON.stringify({ batchStamp, agentVersion, completedRuns: results.length, maxAuthorizedRuns: MAX_PILOT_RUNS, haltedReason, results }, null, 2)}\n`,
      'utf8'
    );

    if (metrics.quotaOrAuthError) {
      haltedReason = `HALTED_ON_QUOTA_OR_AUTH_AT_${sched.runId}: ${metrics.failureReason ?? 'limit reached'}`;
      console.error(haltedReason);
      break;
    }
  }

  // Postflight: Verify zero tampering with evaluated engine, rules, protocol, or acceptance tests
  const freezeAfter = writeOrVerifyFreezeManifest(false);
  const summaryPath = path.join(ROOT, 'benchmarks', 'results', 'pilot-summary.json');
  const finalPayload = {
    batchStamp,
    agentVersion,
    completedRuns: results.length,
    maxAuthorizedRuns: MAX_PILOT_RUNS,
    haltedReason,
    freezeIntegrityAfter: {
      status: freezeAfter.status,
      mismatches: freezeAfter.mismatches
    },
    results
  };
  fs.writeFileSync(summaryPath, `${JSON.stringify(finalPayload, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(finalPayload, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
