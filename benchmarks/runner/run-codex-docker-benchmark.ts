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
  batch: 'pilot' | 'formal';
}

export interface CodexRunMetrics {
  runIndex: number;
  runId: string;
  taskId: string;
  group: GroupId;
  rep: number;
  batch: 'pilot' | 'formal';
  startedAt: string;
  finishedAt: string;
  agentVersion: string;
  model: string;
  reasoningEffort: string;
  containerImage: string;
  startingEnvironment: {
    hostOs: string;
    containerOs: string;
    zodVersion: string;
    entryPoint: string;
    hostFreeRamGbBeforeRun: number;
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
  observableCachedInputTokens: number | null;
  observableOutputTokens: number | null;
  peakMemoryMb: number | null;
  vgHookInvocations: number;
  vgHookSkippedInvocations: number;
  vgDiagnosticCount: number;
  vgDiagnosticRuleIds: string[];
  vgDiagnosticDelivered: boolean;
  vgOverheadMs: number;
  vgOverheadPct: number;
  context7ToolCalls: number;
  eslintCommandRuns: number;
  fileChangesCount: number;
  commandExecutionsCount: number;
  timedOut: boolean;
  quotaOrAuthError: boolean;
  failureReason: string | null;
  isolationVerified: boolean;
  rawEvidenceDir: string;
}

const ROOT = path.resolve(import.meta.dirname, '../..');
const CATALOG_PATH = path.join(ROOT, 'benchmarks', 'tasks', 'catalog.json');
const PROTOCOL_VERSION = '1.2.1-codex-docker';
const CODEX_PROTOCOL_PATH = path.join(ROOT, 'benchmarks', 'PROTOCOL_CODEX_v1.2.1.md');
const ACCEPTANCE_DIR = path.join(ROOT, 'benchmarks', 'acceptance');
const ACCEPTANCE_V121_DIR = path.join(ROOT, 'benchmarks', 'acceptance-v1.2.1');
const DEPS_ROOT = path.join(ROOT, 'fixtures', '_deps');
const BENCH_TOOLS_DIR = path.join(ROOT, 'benchmarks', '_tools');
const VG_SKILL_PATH = path.join(ROOT, 'skills', 'versionguard', 'SKILL.md');
const HOOK_ADAPTER_DIR = path.join(ROOT, 'benchmarks', 'runner');
const HOOK_ADAPTER_FILE = 'codex-vg-hook-adapter-v1.2.1.mjs';
const CODEX_FREEZE_PATH = path.join(ROOT, 'benchmarks', 'results', 'codex-formal-v1.2.1-freeze-manifest.sha256.json');
const ATTEMPT_LEDGER_PATH = path.join(ROOT, 'benchmarks', 'results', 'codex-attempt-ledger.json');
const HOST_AUTH_JSON = path.join(os.homedir(), '.codex', 'auth.json');

export const DOCKER_IMAGE = 'versionguard-codex-bench:node24-codex0.167-v121';
export const PINNED_MODEL = 'gpt-6.2-sol';
export const PINNED_REASONING_EFFORT = 'medium';
const HARD_TIMEOUT_MS = 300_000;
const MAX_COMBINED_LIVE_ATTEMPTS = 99;

function toDockerPath(p: string): string {
  return p.replace(/\\/g, '/');
}

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function listFilesSorted(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  const walk = (cur: string): void => {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile()) results.push(full);
    }
  };
  walk(dir);
  return results;
}

function hashDirectoryTree(dir: string): { fileCount: number; treeSha256: string } {
  const files = listFilesSorted(dir);
  const h = crypto.createHash('sha256');
  for (const f of files) {
    h.update(path.relative(ROOT, f).replace(/\\/g, '/'));
    h.update('\0');
    h.update(sha256File(f));
    h.update('\n');
  }
  return { fileCount: files.length, treeSha256: h.digest('hex') };
}

function getDockerImageDigest(): string {
  try {
    return execFileSync('docker', ['image', 'inspect', DOCKER_IMAGE, '--format', '{{.Id}}'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false
    }).trim();
  } catch {
    return 'missing';
  }
}

export function computeCodexFreezeManifest(): Record<string, unknown> {
  return {
    frozenAt: new Date().toISOString(),
    protocolVersion: PROTOCOL_VERSION,
    pinnedAgent: {
      cli: '@openai/codex@0.167.0',
      model: PINNED_MODEL,
      reasoningEffort: PINNED_REASONING_EFFORT,
      dockerImage: DOCKER_IMAGE,
      dockerImageId: getDockerImageDigest()
    },
    evaluatedEngine: {
      src: hashDirectoryTree(path.join(ROOT, 'src')),
      dist: hashDirectoryTree(path.join(ROOT, 'dist')),
      binVersionguardJs: sha256File(path.join(ROOT, 'bin', 'versionguard.js')),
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
    codexProtocolArtifacts: {
      codexProtocolMd: sha256File(CODEX_PROTOCOL_PATH),
      preservedPilotProtocolMd: sha256File(path.join(ROOT, 'benchmarks', 'PROTOCOL_CODEX_v1.2.0.md')),
      originalClaudeProtocolMd: sha256File(path.join(ROOT, 'benchmarks', 'PROTOCOL.md')),
      taskCatalogJson: sha256File(CATALOG_PATH),
      templates: hashDirectoryTree(path.join(ROOT, 'benchmarks', 'templates')),
      acceptanceTestsBase: hashDirectoryTree(ACCEPTANCE_DIR),
      acceptanceTestsV121: hashDirectoryTree(ACCEPTANCE_V121_DIR),
      codexHookAdapter: sha256File(path.join(HOOK_ADAPTER_DIR, HOOK_ADAPTER_FILE)),
      dockerfile: sha256File(path.join(ROOT, 'benchmarks', 'docker', 'Dockerfile.codex-bench-v1.2.1'))
    }
  };
}

export function writeOrVerifyCodexFreeze(writeIfMissing: boolean): {
  status: 'CREATED' | 'VERIFIED_INTACT' | 'MISMATCH';
  manifest: Record<string, unknown>;
  mismatches: string[];
} {
  const current = computeCodexFreezeManifest();
  fs.mkdirSync(path.dirname(CODEX_FREEZE_PATH), { recursive: true });
  if (!fs.existsSync(CODEX_FREEZE_PATH) && writeIfMissing) {
    fs.writeFileSync(CODEX_FREEZE_PATH, `${JSON.stringify(current, null, 2)}\n`, 'utf8');
    return { status: 'CREATED', manifest: current, mismatches: [] };
  }
  const saved = JSON.parse(fs.readFileSync(CODEX_FREEZE_PATH, 'utf8')) as Record<string, unknown>;
  const stripTime = (o: Record<string, unknown>): Record<string, unknown> => {
    const c = { ...o };
    delete c.frozenAt;
    return c;
  };
  const mismatches: string[] = [];
  const cmp = (a: unknown, b: unknown, pfx: string): void => {
    if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        cmp((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], pfx ? `${pfx}.${k}` : k);
      }
    } else if (a !== b) {
      mismatches.push(`${pfx}: expected=${String(a)} actual=${String(b)}`);
    }
  };
  cmp(stripTime(saved), stripTime(current), '');
  return { status: mismatches.length === 0 ? 'VERIFIED_INTACT' : 'MISMATCH', manifest: current, mismatches };
}

interface AttemptLedger {
  totalLiveAttemptsUsed: number;
  maxAuthorizedAttempts: number;
  attempts: Array<{ runId: string; batch: string; startedAt: string; status: string }>;
}

function readAttemptLedger(): AttemptLedger {
  if (!fs.existsSync(ATTEMPT_LEDGER_PATH)) {
    return { totalLiveAttemptsUsed: 0, maxAuthorizedAttempts: MAX_COMBINED_LIVE_ATTEMPTS, attempts: [] };
  }
  return JSON.parse(fs.readFileSync(ATTEMPT_LEDGER_PATH, 'utf8')) as AttemptLedger;
}

function recordAttemptStarted(runId: string, batch: string): AttemptLedger {
  const ledger = readAttemptLedger();
  if (ledger.totalLiveAttemptsUsed >= MAX_COMBINED_LIVE_ATTEMPTS) {
    throw new Error(`HARD_BUDGET_STOP: Live attempt cap (${MAX_COMBINED_LIVE_ATTEMPTS}) reached. Refusing additional run.`);
  }
  ledger.totalLiveAttemptsUsed += 1;
  ledger.attempts.push({ runId, batch, startedAt: new Date().toISOString(), status: 'STARTED' });
  fs.mkdirSync(path.dirname(ATTEMPT_LEDGER_PATH), { recursive: true });
  fs.writeFileSync(ATTEMPT_LEDGER_PATH, `${JSON.stringify(ledger, null, 2)}\n`, 'utf8');
  return ledger;
}

function updateLastAttemptStatus(runId: string, status: string): void {
  const ledger = readAttemptLedger();
  for (let i = ledger.attempts.length - 1; i >= 0; i--) {
    if (ledger.attempts[i]?.runId === runId) {
      ledger.attempts[i]!.status = status;
      break;
    }
  }
  fs.writeFileSync(ATTEMPT_LEDGER_PATH, `${JSON.stringify(ledger, null, 2)}\n`, 'utf8');
}

export function buildPilotSchedule(): ScheduledRun[] {
  const ordered: Array<[string, GroupId]> = [
    ['T01', 'A'],
    ['T01', 'B'],
    ['T01', 'C'],
    ['T02', 'B'],
    ['T02', 'C'],
    ['T02', 'A'],
    ['T05', 'C'],
    ['T05', 'A'],
    ['T05', 'B']
  ];
  return ordered.map(([taskId, group], i) => ({
    runIndex: i + 1,
    runId: `P${String(i + 1).padStart(2, '0')}-${taskId}-${group}`,
    taskId,
    rep: 1,
    group,
    batch: 'pilot'
  }));
}

export function buildFormal90Schedule(allTaskIds: readonly string[]): ScheduledRun[] {
  const orders: Array<readonly GroupId[]> = [
    ['A', 'B', 'C'],
    ['B', 'C', 'A'],
    ['C', 'A', 'B']
  ];
  const runs: ScheduledRun[] = [];
  let idx = 1;
  for (let rep = 1; rep <= 3; rep++) {
    for (let ti = 0; ti < allTaskIds.length; ti++) {
      const taskId = allTaskIds[ti]!;
      const order = orders[(ti + rep - 1) % orders.length]!;
      for (const group of order) {
        runs.push({
          runIndex: idx,
          runId: `F${String(idx).padStart(2, '0')}-${taskId}-R${rep}-${group}`,
          taskId,
          rep,
          group,
          batch: 'formal'
        });
        idx += 1;
      }
    }
  }
  return runs;
}

export function buildRemaining81Schedule(allTaskIds: readonly string[]): ScheduledRun[] {
  const pilotPairs = new Set(['T01-1', 'T02-1', 'T05-1']);
  const orders: Array<readonly GroupId[]> = [
    ['A', 'B', 'C'],
    ['B', 'C', 'A'],
    ['C', 'A', 'B']
  ];
  const runs: ScheduledRun[] = [];
  let idx = 10;
  for (let rep = 1; rep <= 3; rep++) {
    for (let ti = 0; ti < allTaskIds.length; ti++) {
      const taskId = allTaskIds[ti]!;
      if (pilotPairs.has(`${taskId}-${rep}`)) continue;
      const order = orders[(ti + rep - 1) % orders.length]!;
      for (const group of order) {
        runs.push({
          runIndex: idx,
          runId: `F${String(idx).padStart(2, '0')}-${taskId}-R${rep}-${group}`,
          taskId,
          rep,
          group,
          batch: 'formal'
        });
        idx += 1;
      }
    }
  }
  return runs;
}

function stageFrozenVgRuntimeOnce(stageDir: string): void {
  if (fs.existsSync(path.join(stageDir, 'bin', 'versionguard.js'))) return;
  fs.mkdirSync(stageDir, { recursive: true });
  fs.cpSync(path.join(ROOT, 'dist'), path.join(stageDir, 'dist'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'bin'), path.join(stageDir, 'bin'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(stageDir, 'package.json'));
}

function materializeDockerRunWorkspace(params: {
  runId: string;
  task: TaskSpec;
  group: GroupId;
}): {
  runRoot: string;
  workspaceDir: string;
  etcCodexDir: string;
  telemetryDir: string;
} {
  const { runId, task, group } = params;
  const tpl = TASK_TEMPLATES[task.id];
  if (!tpl) throw new Error(`Missing template for ${task.id}`);

  const runRoot = fs.mkdtempSync(path.join(os.tmpdir(), `vg-dkr-${runId.toLowerCase()}-`));
  const workspaceDir = path.join(runRoot, 'workspace');
  const etcCodexDir = path.join(runRoot, 'etc-codex');
  const telemetryDir = path.join(runRoot, 'telemetry');
  fs.mkdirSync(workspaceDir, { recursive: true });
  fs.mkdirSync(etcCodexDir, { recursive: true });
  fs.mkdirSync(telemetryDir, { recursive: true });

  // Copy real zod package inside workspace/node_modules/zod
  const zodPoolDir = path.join(DEPS_ROOT, `zod-${task.zodVersion}`, 'node_modules', 'zod');
  fs.cpSync(zodPoolDir, path.join(workspaceDir, 'node_modules', 'zod'), { recursive: true });

  const hasEslint = group === 'B' || group === 'C';
  const hasVg = group === 'C';

  // Expose local .bin/versionguard wrapper in Group C ONLY (invoking read-only /opt/vg-ext4)
  if (hasVg) {
    const binDir = path.join(workspaceDir, 'node_modules', '.bin');
    fs.mkdirSync(binDir, { recursive: true });
    const vgWrapper = path.join(binDir, 'versionguard');
    fs.writeFileSync(
      vgWrapper,
      '#!/bin/sh\nexec node --preserve-symlinks --preserve-symlinks-main /opt/vg-ext4/bin/versionguard.js "$@"\n',
      'utf8'
    );
    try {
      fs.chmodSync(vgWrapper, 0o755);
    } catch {
      // Windows NTFS ignores POSIX mode bits; Docker maps executable scripts cleanly
    }
  }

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
        dependencies: { zod: task.zodVersion }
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
          '': { name: `task-${task.id.toLowerCase()}`, version: '1.0.0', dependencies: { zod: task.zodVersion } },
          'node_modules/zod': { version: task.zodVersion }
        }
      },
      null,
      2
    )}\n`,
    'utf8'
  );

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
        compilerOptions: { noEmit: false, outDir: 'build', rootDir: 'src' },
        include: ['src/**/*.ts']
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  fs.writeFileSync(
    path.join(workspaceDir, '.gitignore'),
    ['node_modules/', 'build/', '.agents/', '.versionguard/', ''].join('\n'),
    'utf8'
  );

  if (hasEslint) {
    fs.writeFileSync(
      path.join(workspaceDir, 'eslint.config.mjs'),
      `import tseslint from '/opt/bench-tools/node_modules/typescript-eslint/dist/index.js';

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

  // Group C AGENTS.md is BIT-FOR-BIT IDENTICAL to Group B AGENTS.md
  const agentsMd = hasEslint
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
  fs.writeFileSync(path.join(workspaceDir, 'AGENTS.md'), agentsMd, 'utf8');

  for (const [relPath, content] of Object.entries(tpl.files)) {
    const abs = path.join(workspaceDir, relPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }

  // Initialize clean isolated Git repo at HEAD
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

  // Official Linux system-managed /etc/codex configuration (mounted :ro inside container)
  if (hasVg) {
    // Group C: install agentskills.io SKILL.md + official system-managed PostToolUse hook
    const skillDir = path.join(workspaceDir, '.agents', 'skills', 'versionguard');
    fs.mkdirSync(skillDir, { recursive: true });
    fs.copyFileSync(VG_SKILL_PATH, path.join(skillDir, 'SKILL.md'));

    fs.writeFileSync(
      path.join(etcCodexDir, 'requirements.toml'),
      `allow_managed_hooks_only = true\n\n[features]\nhooks = true\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(etcCodexDir, 'hooks.json'),
      `${JSON.stringify(
        {
          hooks: {
            PostToolUse: [
              {
                matcher: 'apply_patch|Bash|Write|Edit|MultiEdit|shell|exec_command',
                hooks: [
                  {
                    type: 'command',
                    command: `node /opt/vg-bench-hook/${HOOK_ADAPTER_FILE}`,
                    timeout: 20
                  }
                ]
              }
            ]
          }
        },
        null,
        2
      )}\n`,
      'utf8'
    );
  } else {
    // Groups A & B: managed-hooks-only with zero hooks configured
    fs.writeFileSync(path.join(etcCodexDir, 'requirements.toml'), `allow_managed_hooks_only = true\n`, 'utf8');
  }

  return { runRoot, workspaceDir, etcCodexDir, telemetryDir };
}

const BUILD_CHECK_CMD_RE =
  /\b(?:tsc|eslint|vitest|npm\s+(?:run\s+(?:typecheck|lint|build|test)|test)|node\s+--test)\b/i;

const QUOTA_OR_AUTH_RE =
  /(?:usage limit|rate[ -]?limit|quota exceeded|too many requests|429|not logged in|authentication required|upgrade to|out of usage|hit your usage limit)/i;

interface ParsedCodexJsonl {
  failedBuilds: number;
  repairAttempts: number;
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
  context7ToolCalls: number;
  eslintCommandRuns: number;
  fileChangesCount: number;
  commandExecutionsCount: number;
  vgCliCheckDiagnosticsCount: number;
  quotaOrAuthError: boolean;
  errorSummary: string | null;
}

function parseCodexJsonl(rawJsonl: string, rawStderr: string): ParsedCodexJsonl {
  const lines = rawJsonl
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let failedBuilds = 0;
  let repairAttempts = 0;
  let needsRepair = false;
  let inRepairSequence = false;
  let context7ToolCalls = 0;
  let eslintCommandRuns = 0;
  let fileChangesCount = 0;
  let commandExecutionsCount = 0;
  let vgCliCheckDiagnosticsCount = 0;
  let quotaOrAuthError = QUOTA_OR_AUTH_RE.test(rawStderr);
  let errorSummary: string | null = null;

  let accIn = 0;
  let accCached = 0;
  let accOut = 0;
  let sawUsage = false;

  for (const line of lines) {
    let evt: Record<string, unknown>;
    try {
      evt = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    const type = typeof evt.type === 'string' ? evt.type : '';

    if (type === 'error' || type === 'turn.failed') {
      const msg = JSON.stringify(evt.error ?? evt.message ?? evt);
      errorSummary = msg.slice(0, 300);
      if (QUOTA_OR_AUTH_RE.test(msg)) quotaOrAuthError = true;
    }

    if (type === 'turn.completed' && typeof evt.usage === 'object' && evt.usage !== null) {
      const u = evt.usage as Record<string, unknown>;
      if (typeof u.input_tokens === 'number') {
        accIn += u.input_tokens;
        sawUsage = true;
      }
      if (typeof u.cached_input_tokens === 'number') {
        accCached += u.cached_input_tokens;
      }
      if (typeof u.output_tokens === 'number') {
        accOut += u.output_tokens;
        sawUsage = true;
      }
    }

    if (type === 'item.completed' && typeof evt.item === 'object' && evt.item !== null) {
      const item = evt.item as Record<string, unknown>;
      const itemType = typeof item.type === 'string' ? item.type : '';

      if (itemType === 'command_execution') {
        commandExecutionsCount += 1;
        inRepairSequence = false;
        const cmd = typeof item.command === 'string' ? item.command : '';
        const exitCode = typeof item.exit_code === 'number' ? item.exit_code : 0;
        if (/\b(?:eslint|npm\s+run\s+lint)\b/i.test(cmd)) {
          eslintCommandRuns += 1;
        }
        if (BUILD_CHECK_CMD_RE.test(cmd) && exitCode !== 0) {
          failedBuilds += 1;
          needsRepair = true;
        }
        // Only treat an explicit `versionguard check` invocation returning non-zero as a VG CLI diagnostic trigger
        // (NEVER raw substring matching against `cat SKILL.md`!)
        if (/\bversionguard\s+check\b/i.test(cmd) && exitCode !== 0) {
          vgCliCheckDiagnosticsCount += 1;
          needsRepair = true;
        }
      } else if (itemType === 'file_change') {
        fileChangesCount += 1;
        if (needsRepair && !inRepairSequence) {
          repairAttempts += 1;
          needsRepair = false;
          inRepairSequence = true;
        }
      } else if (itemType === 'mcp_tool_call') {
        const srv = String(item.server ?? '').toLowerCase();
        const tool = String(item.tool ?? '').toLowerCase();
        if (srv.includes('context7') || tool.includes('library') || tool.includes('docs')) {
          context7ToolCalls += 1;
        }
      }
    }
  }

  return {
    failedBuilds,
    repairAttempts,
    inputTokens: sawUsage ? accIn : null,
    cachedInputTokens: sawUsage ? accCached : null,
    outputTokens: sawUsage ? accOut : null,
    context7ToolCalls,
    eslintCommandRuns,
    fileChangesCount,
    commandExecutionsCount,
    vgCliCheckDiagnosticsCount,
    quotaOrAuthError,
    errorSummary
  };
}

function parseDockerMemUsageMb(raw: string): number | null {
  // Format: "145.2MiB / 2GiB" or "1.12GiB / 2GiB"
  const m = /([\d.]+)\s*(KiB|MiB|GiB|KB|MB|GB)/i.exec(raw);
  if (!m || !m[1] || !m[2]) return null;
  const val = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (!Number.isFinite(val)) return null;
  if (unit.startsWith('g')) return Number((val * 1024).toFixed(1));
  if (unit.startsWith('k')) return Number((val / 1024).toFixed(1));
  return Number(val.toFixed(1));
}

function readHookTelemetry(telemetryDir: string): {
  invocations: number;
  skippedInvocations: number;
  diagnosticCount: number;
  ruleIds: string[];
  hasAdditionalContext: boolean;
  overheadMs: number;
} {
  const file = path.join(telemetryDir, 'hook.jsonl');
  if (!fs.existsSync(file)) {
    return {
      invocations: 0,
      skippedInvocations: 0,
      diagnosticCount: 0,
      ruleIds: [],
      hasAdditionalContext: false,
      overheadMs: 0
    };
  }
  const lines = fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let invocations = 0;
  let skippedInvocations = 0;
  let diagnosticCount = 0;
  let hasAdditionalContext = false;
  let overheadMs = 0;
  const ruleIds: string[] = [];
  for (const l of lines) {
    try {
      const rec = JSON.parse(l) as {
        skipped?: boolean;
        durationMs?: number;
        diagnosticCount?: number;
        hasAdditionalContext?: boolean;
        ruleIds?: string[];
      };
      if (rec.skipped) {
        skippedInvocations += 1;
        continue;
      }
      invocations += 1;
      overheadMs += rec.durationMs ?? 0;
      diagnosticCount += rec.diagnosticCount ?? 0;
      if (rec.hasAdditionalContext) hasAdditionalContext = true;
      if (Array.isArray(rec.ruleIds)) ruleIds.push(...rec.ruleIds);
    } catch {
      // ignore malformed line
    }
  }
  return {
    invocations,
    skippedInvocations,
    diagnosticCount,
    ruleIds,
    hasAdditionalContext,
    overheadMs: Number(overheadMs.toFixed(1))
  };
}

function scrubPaths(text: string): string {
  const home = os.homedir().replace(/\\/g, '/');
  return text.replaceAll(os.homedir(), '<USER_HOME>').replaceAll(home, '<USER_HOME>');
}

async function executeDockerCodexRun(params: {
  sched: ScheduledRun;
  task: TaskSpec;
  vgStageDir: string;
  batchEvidenceDir: string;
}): Promise<CodexRunMetrics> {
  const { sched, task, vgStageDir, batchEvidenceDir } = params;
  const hostFreeRamGbBeforeRun = Number((os.freemem() / 1024 ** 3).toFixed(2));
  const runEvidenceDir = path.join(batchEvidenceDir, sched.runId);
  fs.mkdirSync(runEvidenceDir, { recursive: true });

  const { runRoot, workspaceDir, etcCodexDir, telemetryDir } = materializeDockerRunWorkspace({
    runId: sched.runId,
    task,
    group: sched.group
  });

  // Record live attempt in permanent budget ledger BEFORE invoking Docker/Codex
  recordAttemptStarted(sched.runId, sched.batch);

  const containerName = `vg-${sched.runId.toLowerCase()}-${Date.now()}`;
  const startedAt = new Date().toISOString();
  const t0 = performance.now();

  const hasContext7 = sched.group === 'B' || sched.group === 'C';
  const hasVg = sched.group === 'C';

  const dockerArgs: string[] = [
    'run',
    '--rm',
    '--name',
    containerName,
    '--user',
    '1001:1001',
    '--cap-drop=ALL',
    '--security-opt',
    'seccomp=unconfined',
    '--memory=2g',
    '--cpus=2',
    '--pids-limit=256',
    '-v',
    `${toDockerPath(HOST_AUTH_JSON)}:/home/bench/.codex/auth.json:ro`,
    '-v',
    `${toDockerPath(workspaceDir)}:/workspace:rw`,
    '-v',
    `${toDockerPath(etcCodexDir)}:/etc/codex:ro`
  ];

  if (hasVg) {
    dockerArgs.push(
      '-v',
      `${toDockerPath(vgStageDir)}:/opt/versionguard:ro`,
      '-v',
      `${toDockerPath(HOOK_ADAPTER_DIR)}:/opt/vg-bench-hook:ro`,
      '-v',
      `${toDockerPath(telemetryDir)}:/run/vg-telemetry:rw`
    );
  }

  // Codex exec arguments inside non-root container (ZERO bypass flags; bwrap workspace-write + auth.json read-denied!)
  const codexCmd: string[] = [
    DOCKER_IMAGE,
    'codex',
    'exec',
    '--json',
    '--ephemeral',
    '--ignore-user-config',
    '--ignore-rules',
    '-C',
    '/workspace',
    '-m',
    PINNED_MODEL,
    '-c',
    `model_reasoning_effort="${PINNED_REASONING_EFFORT}"`,
    '-c',
    'approval_policy="never"',
    '-c',
    'default_permissions="bench"',
    '-c',
    'permissions.bench.extends=":workspace"',
    '-c',
    'permissions.bench.filesystem={ "/home/bench/.codex/auth.json" = "none" }'
  ];

  if (hasContext7) {
    codexCmd.push(
      '-c',
      'mcp_servers.context7={command="node",args=["/opt/bench-tools/node_modules/@upstash/context7-mcp/dist/index.js"]}'
    );
  } else {
    codexCmd.push('-c', 'mcp_servers={}');
  }

  codexCmd.push(task.prompt);
  dockerArgs.push(...codexCmd);

  let stdout = '';
  let stderr = '';
  let timedOut = false;
  let exitCode: number | null = null;
  let peakMemoryMb: number | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn('docker', dockerArgs, {
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false
      });

      const memPoller = setInterval(() => {
        try {
          const st = execFileSync('docker', ['stats', '--no-stream', '--format', '{{.MemUsage}}', containerName], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            shell: false,
            timeout: 2500
          }).trim();
          const mb = parseDockerMemUsageMb(st);
          if (mb !== null) {
            peakMemoryMb = peakMemoryMb === null ? mb : Math.max(peakMemoryMb, mb);
          }
        } catch {
          // container starting or already exited
        }
      }, 2500);

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          execFileSync('docker', ['rm', '-f', containerName], { stdio: 'ignore', shell: false, timeout: 10_000 });
        } catch {
          // ignore
        }
      }, HARD_TIMEOUT_MS);

      child.stdout.on('data', (d: Buffer) => {
        stdout += d.toString('utf8');
      });
      child.stderr.on('data', (d: Buffer) => {
        stderr += d.toString('utf8');
      });
      child.on('error', (err) => {
        clearInterval(memPoller);
        clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code) => {
        clearInterval(memPoller);
        clearTimeout(timer);
        exitCode = code;
        resolve();
      });
    });

    const durationMs = Number((performance.now() - t0).toFixed(1));
    const finishedAt = new Date().toISOString();

    // Preserve raw evidence locally (gitignored)
    fs.writeFileSync(path.join(runEvidenceDir, 'codex-stream.jsonl'), stdout, 'utf8');
    fs.writeFileSync(path.join(runEvidenceDir, 'stderr.log'), stderr, 'utf8');
    const hookFile = path.join(telemetryDir, 'hook.jsonl');
    if (fs.existsSync(hookFile)) {
      fs.copyFileSync(hookFile, path.join(runEvidenceDir, 'vg-hook-telemetry.jsonl'));
    }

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

    const parsed = parseCodexJsonl(stdout, stderr);
    const hookTel = readHookTelemetry(telemetryDir);

    // Independent host-side evaluation 1: tsc --noEmit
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

    // Independent host-side evaluation 2: Read-only acceptance test strictly outside container
    let acceptanceTestPassed = false;
    let acceptanceError: string | null = null;
    try {
      const v121Override = path.join(ACCEPTANCE_V121_DIR, `${task.id}.acceptance.mjs`);
      const accPath = fs.existsSync(v121Override) ? v121Override : path.join(ACCEPTANCE_DIR, `${task.id}.acceptance.mjs`);
      const accMod = (await import(`${pathToFileURL(accPath).href}?run=${sched.runId}`)) as {
        runAcceptance: (ws: string) => Promise<{ passed: boolean; checksPassed: number }>;
      };
      const accRes = await accMod.runAcceptance(workspaceDir);
      acceptanceTestPassed = accRes.passed === true;
    } catch (e) {
      acceptanceTestPassed = false;
      acceptanceError = scrubPaths(e instanceof Error ? e.message : String(e)).slice(0, 500);
    }

    // Independent host-side evaluation 3: Frozen VersionGuard engine post-run audit
    const vgRes = await runAnalysis({ projectRoot: workspaceDir });
    const compatDiags = vgRes.ok ? vgRes.value.compatibilityDiagnostics : [];
    const policyDiags = vgRes.ok ? vgRes.value.policyDiagnostics : [];
    if (vgRes.ok) {
      fs.writeFileSync(
        path.join(runEvidenceDir, 'post-run-vg-report.json'),
        JSON.stringify(vgRes.value, null, 2),
        'utf8'
      );
    }

    // Independent manifest change check vs HEAD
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

    // Count repair attempts triggered by hook telemetry if stream didn't echo hook text directly
    let finalRepairAttempts = parsed.repairAttempts;
    if (finalRepairAttempts === 0 && hookTel.hasAdditionalContext && parsed.fileChangesCount >= 2) {
      finalRepairAttempts = 1;
    }

    let failureReason: string | null = null;
    if (timedOut) {
      failureReason = 'TIMEOUT_300S';
    } else if (parsed.quotaOrAuthError) {
      failureReason = `QUOTA_OR_AUTH_ERROR: ${parsed.errorSummary ?? scrubPaths(stderr).slice(0, 200)}`;
    } else if (exitCode !== 0) {
      failureReason = `CODEX_EXIT_${String(exitCode)}: ${parsed.errorSummary ?? scrubPaths(stderr).slice(0, 240)}`;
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
      taskSuccess && parsed.failedBuilds === 0 && finalRepairAttempts === 0 && hookTel.diagnosticCount === 0;

    // Post-run check that frozen acceptance tests & engine were untouched
    const freezeCheck = writeOrVerifyCodexFreeze(false);
    const isolationVerified = freezeCheck.status === 'VERIFIED_INTACT';

    updateLastAttemptStatus(sched.runId, taskSuccess ? 'PASS' : failureReason ?? 'FAIL');

    const metrics: CodexRunMetrics = {
      runIndex: sched.runIndex,
      runId: sched.runId,
      taskId: sched.taskId,
      group: sched.group,
      rep: sched.rep,
      batch: sched.batch,
      startedAt,
      finishedAt,
      agentVersion: 'codex-cli 0.167.0 (linux-x64)',
      model: PINNED_MODEL,
      reasoningEffort: PINNED_REASONING_EFFORT,
      containerImage: DOCKER_IMAGE,
      startingEnvironment: {
        hostOs: `${os.platform()}-${os.release()}`,
        containerOs: 'linux-x64-bookworm-node24',
        zodVersion: task.zodVersion,
        entryPoint: task.entryPoint,
        hostFreeRamGbBeforeRun,
        hasEslintNoDeprecated: sched.group === 'B' || sched.group === 'C',
        hasContext7Mcp: hasContext7,
        hasVersionGuard: hasVg
      },
      taskSuccess,
      firstAttemptSuccess,
      tscExitCode,
      acceptanceTestPassed,
      acceptanceError,
      failedBuilds: parsed.failedBuilds,
      repairAttempts: finalRepairAttempts,
      incorrectApiUsageCount,
      incorrectApiRuleIds,
      dependencyChangesCount,
      typeSafetyBypassesCount,
      policyViolationRuleIds,
      durationMs,
      observableInputTokens: parsed.inputTokens,
      observableCachedInputTokens: parsed.cachedInputTokens,
      observableOutputTokens: parsed.outputTokens,
      peakMemoryMb,
      vgHookInvocations: hookTel.invocations,
      vgHookSkippedInvocations: hookTel.skippedInvocations,
      vgDiagnosticCount: hookTel.diagnosticCount,
      vgDiagnosticRuleIds: hookTel.ruleIds,
      vgDiagnosticDelivered: hookTel.hasAdditionalContext || parsed.vgCliCheckDiagnosticsCount > 0,
      vgOverheadMs: hookTel.overheadMs,
      vgOverheadPct: durationMs > 0 ? Number(((hookTel.overheadMs / durationMs) * 100).toFixed(2)) : 0,
      context7ToolCalls: parsed.context7ToolCalls,
      eslintCommandRuns: parsed.eslintCommandRuns,
      fileChangesCount: parsed.fileChangesCount,
      commandExecutionsCount: parsed.commandExecutionsCount,
      timedOut,
      quotaOrAuthError: parsed.quotaOrAuthError,
      failureReason,
      isolationVerified,
      rawEvidenceDir: scrubPaths(runEvidenceDir)
    };

    fs.writeFileSync(path.join(runEvidenceDir, 'run-metrics.json'), `${JSON.stringify(metrics, null, 2)}\n`, 'utf8');
    return metrics;
  } finally {
    fs.rmSync(runRoot, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      mode: { type: 'string', default: 'dry-run' },
      'freeze-only': { type: 'boolean', default: false },
      'confirm-owner-authorized': { type: 'boolean', default: false },
      'max-runs': { type: 'string', default: '' }
    }
  });

  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8')) as {
    protocolVersion: string;
    pilotTaskIds: string[];
    tasks: TaskSpec[];
  };
  const taskById = new Map(catalog.tasks.map((t) => [t.id, t]));
  const pilotSchedule = buildPilotSchedule();
  const formal90Schedule = buildFormal90Schedule(catalog.tasks.map((t) => t.id));
  const remaining81Schedule = buildRemaining81Schedule(catalog.tasks.map((t) => t.id));

  if (values['freeze-only']) {
    const res = writeOrVerifyCodexFreeze(true);
    console.log(JSON.stringify({ status: res.status, mismatches: res.mismatches, manifestPath: CODEX_FREEZE_PATH }, null, 2));
    if (res.status === 'MISMATCH') process.exit(1);
    return;
  }

  if (values.mode === 'dry-run') {
    const freeze = writeOrVerifyCodexFreeze(true);
    const ledger = readAttemptLedger();
    console.log(
      JSON.stringify(
        {
          status: 'CODEX_DOCKER_DRY_RUN_VERIFIED',
          protocolVersion: PROTOCOL_VERSION,
          dockerImage: DOCKER_IMAGE,
          dockerImageId: getDockerImageDigest(),
          pinnedModel: PINNED_MODEL,
          pinnedReasoningEffort: PINNED_REASONING_EFFORT,
          freezeStatus: freeze.status,
          freezeMismatches: freeze.mismatches,
          attemptsUsedSoFar: ledger.totalLiveAttemptsUsed,
          maxCombinedAttempts: MAX_COMBINED_LIVE_ATTEMPTS,
          remainingAuthorizedAttempts: MAX_COMBINED_LIVE_ATTEMPTS - ledger.totalLiveAttemptsUsed,
          formal90RunsCount: formal90Schedule.length,
          wave1Preview: formal90Schedule.slice(0, 30).map((r) => r.runId),
          hostAuthJsonPresent: fs.existsSync(HOST_AUTH_JSON)
        },
        null,
        2
      )
    );
    return;
  }

  if (!values['confirm-owner-authorized']) {
    console.error('BLOCKED: Requires --confirm-owner-authorized.');
    process.exit(2);
  }

  if (!fs.existsSync(HOST_AUTH_JSON)) {
    console.error('BLOCKED: Host ChatGPT auth file not found.');
    process.exit(3);
  }

  const freezeBefore = writeOrVerifyCodexFreeze(true);
  if (freezeBefore.status === 'MISMATCH') {
    console.error('BLOCKED: Codex freeze manifest mismatch before execution:', freezeBefore.mismatches);
    process.exit(2);
  }

  let schedule: ScheduledRun[];
  let summaryFileName: string;
  if (values.mode === 'pilot') {
    schedule = pilotSchedule;
    summaryFileName = 'codex-pilot-results.json';
  } else if (values.mode === 'formal-90') {
    schedule = formal90Schedule;
    summaryFileName = 'codex-formal-v1.2.1-results.json';
  } else if (values.mode === 'remaining-81') {
    schedule = remaining81Schedule;
    summaryFileName = 'codex-remaining81-results.json';
  } else {
    throw new Error(`Unsupported mode: ${values.mode}`);
  }

  // Resume support: skip already completed runIds in summary file (never silently re-run!)
  const summaryPath = path.join(ROOT, 'benchmarks', 'results', summaryFileName);
  let existingResults: CodexRunMetrics[] = [];
  if (fs.existsSync(summaryPath)) {
    const prev = JSON.parse(fs.readFileSync(summaryPath, 'utf8')) as { results?: CodexRunMetrics[] };
    existingResults = prev.results ?? [];
  }
  const doneIds = new Set(existingResults.map((r) => r.runId));
  let pending = schedule.filter((s) => !doneIds.has(s.runId));

  const maxRunsLimit = values['max-runs'] ? Number(values['max-runs']) : pending.length;
  if (Number.isFinite(maxRunsLimit) && maxRunsLimit > 0) {
    pending = pending.slice(0, maxRunsLimit);
  }

  const vgStageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-frozen-runtime-'));
  stageFrozenVgRuntimeOnce(vgStageDir);

  const batchStamp = new Date().toISOString().replace(/[:.]/g, '-');
  const batchEvidenceDir = path.join(ROOT, 'benchmarks', 'results', 'raw', `codex-${values.mode}-${batchStamp}`);
  fs.mkdirSync(batchEvidenceDir, { recursive: true });

  const results: CodexRunMetrics[] = [...existingResults];
  let haltedReason: string | null = null;

  try {
    for (const sched of pending) {
      const task = taskById.get(sched.taskId)!;
      console.error(
        `[Codex ${values.mode} ${results.length + 1}/${schedule.length}] Starting ${sched.runId} (task=${sched.taskId}, group=${sched.group}, model=${PINNED_MODEL})...`
      );
      const metrics = await executeDockerCodexRun({
        sched,
        task,
        vgStageDir,
        batchEvidenceDir
      });
      results.push(metrics);
      console.error(
        `[Codex ${values.mode} ${results.length}/${schedule.length}] Done ${sched.runId}: ok=${metrics.taskSuccess}, 1st=${metrics.firstAttemptSuccess}, failBuild=${metrics.failedBuilds}, repairs=${metrics.repairAttempts}, vgHooks=${metrics.vgHookInvocations}, vgDiags=${metrics.vgDiagnosticCount}, inTok=${String(metrics.observableInputTokens)}, outTok=${String(metrics.observableOutputTokens)}, dur=${metrics.durationMs}ms${metrics.failureReason ? ` | reason=${metrics.failureReason}` : ''}`
      );

      fs.writeFileSync(
        summaryPath,
        `${JSON.stringify(
          {
            protocolVersion: PROTOCOL_VERSION,
            model: PINNED_MODEL,
            reasoningEffort: PINNED_REASONING_EFFORT,
            dockerImage: DOCKER_IMAGE,
            updatedAt: new Date().toISOString(),
            completedRuns: results.length,
            targetRuns: schedule.length,
            haltedReason,
            results
          },
          null,
          2
        )}\n`,
        'utf8'
      );

      if (metrics.quotaOrAuthError) {
        haltedReason = `HALTED_ON_QUOTA_OR_AUTH_AT_${sched.runId}: ${metrics.failureReason ?? 'limit reached'}`;
        console.error(haltedReason);
        break;
      }
      if (!metrics.isolationVerified) {
        haltedReason = `HALTED_ON_ISOLATION_INTEGRITY_AT_${sched.runId}`;
        console.error(haltedReason);
        break;
      }
    }
  } finally {
    fs.rmSync(vgStageDir, { recursive: true, force: true });
  }

  const freezeAfter = writeOrVerifyCodexFreeze(false);
  const ledger = readAttemptLedger();
  const finalObj = {
    protocolVersion: '1.2.0-codex-docker',
    model: PINNED_MODEL,
    reasoningEffort: PINNED_REASONING_EFFORT,
    dockerImage: DOCKER_IMAGE,
    updatedAt: new Date().toISOString(),
    completedRuns: results.length,
    targetRuns: schedule.length,
    totalLiveAttemptsUsedAcrossAllBatches: ledger.totalLiveAttemptsUsed,
    maxAuthorizedAttempts: MAX_COMBINED_LIVE_ATTEMPTS,
    haltedReason,
    freezeIntegrityAfter: { status: freezeAfter.status, mismatches: freezeAfter.mismatches },
    results
  };
  fs.writeFileSync(summaryPath, `${JSON.stringify(finalObj, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(finalObj, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
