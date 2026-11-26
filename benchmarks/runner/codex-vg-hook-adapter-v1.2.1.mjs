import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

/**
 * Minimal Codex CLI PostToolUse Benchmark Adapter v1.2.1 (benchmarks/runner/ only; separate from src/adapters/claude/).
 * Bounded PILOT_REVISE fix vs v1.2.0:
 * - Fixes shell mutation heuristic so JS arrow functions (`=>`) inside read-only `node --input-type=module` smoke tests
 *   do not falsely trigger a file-mutation hook invocation.
 * - Invokes the frozen, unmodified VersionGuard binary (/opt/vg-ext4/bin/versionguard.js).
 * - Strictly report-only (always exits 0, never modifies workspace source files).
 * - Never injects raw JSDoc or untrusted documentation (relies strictly on VersionGuard's bounded formatter).
 * - Writes execution telemetry to external /run/vg-telemetry/hook.jsonl outside /workspace.
 */

const VG_BIN = process.env.VG_BENCH_BIN ?? '/opt/vg-ext4/bin/versionguard.js';
const TELEMETRY_LOG = process.env.VG_BENCH_TELEMETRY_LOG ?? '/run/vg-telemetry/hook.jsonl';

function extractPatchedFilesFromText(text) {
  const files = [];
  const re = /^\*\*\*\s+(?:Update|Add)\s+File:\s+(.+)$/gm;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[1]) files.push(m[1].trim());
  }
  return files;
}

function isRelevantPath(filePath) {
  const base = path.basename(filePath).toLowerCase();
  const ext = path.extname(base);
  return (
    ext === '.ts' ||
    ext === '.tsx' ||
    ext === '.mts' ||
    ext === '.cts' ||
    base === 'package.json' ||
    base === 'package-lock.json' ||
    base === 'tsconfig.json'
  );
}

function isShellCommandLikelyMutating(cmdStr) {
  // Ignore pure inline node test scripts reading via heredoc without file redirection before heredoc
  const firstLine = cmdStr.split(/\r?\n/, 1)[0] ?? '';
  if (/^\s*node\s+--input-type=module\b/.test(firstLine) && !/(?<![=<>-])>{1,2}\s*\S/.test(firstLine)) {
    return false;
  }
  // Check genuine file redirection (> file or >> file, excluding =>, ->, >=, >&2, /dev/null)
  const hasFileRedirect = /(?<![=<>-])>{1,2}\s*(?!&|\/dev\/null\b)[^\s;|&]+/.test(firstLine);
  const hasMutatingUtility =
    /(?:\btee\b|\bsed\s+-i\b|\bperl\s+-i\b|\bnpm\s+(?:install|i|add|uninstall|rm|pkg)\b|\bcp\s|\bmv\s|\btouch\s)/.test(
      firstLine
    );
  return hasFileRedirect || hasMutatingUtility;
}

function appendTelemetry(entry) {
  try {
    fs.mkdirSync(path.dirname(TELEMETRY_LOG), { recursive: true });
    fs.appendFileSync(TELEMETRY_LOG, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch {
    // Telemetry logging must never interrupt hook execution
  }
}

function main() {
  const rawStdin = fs.readFileSync(0, 'utf8');
  let payload = {};
  try {
    payload = rawStdin.trim().length > 0 ? JSON.parse(rawStdin) : {};
  } catch {
    process.exit(0);
  }

  const cwd = typeof payload.cwd === 'string' && payload.cwd.length > 0 ? payload.cwd : process.cwd();
  const toolName = String(payload.tool_name ?? payload.toolName ?? 'unknown');
  const toolInput = payload.tool_input ?? payload.toolInput ?? {};

  // Determine candidate target file(s) touched by this tool call
  let targetFile = null;
  if (typeof toolInput === 'object' && toolInput !== null) {
    const direct = toolInput.file_path ?? toolInput.path ?? toolInput.target_file;
    if (typeof direct === 'string' && direct.length > 0) {
      targetFile = direct;
    } else if (typeof toolInput.patch === 'string' || typeof toolInput.input === 'string') {
      const patched = extractPatchedFilesFromText(String(toolInput.patch ?? toolInput.input));
      const relevant = patched.find(isRelevantPath);
      if (relevant) targetFile = relevant;
    }
  } else if (typeof toolInput === 'string') {
    const patched = extractPatchedFilesFromText(toolInput);
    const relevant = patched.find(isRelevantPath);
    if (relevant) targetFile = relevant;
  }

  // Also check tool_response output for apply_patch file paths
  if (!targetFile && payload.tool_response) {
    const respStr =
      typeof payload.tool_response === 'string'
        ? payload.tool_response
        : JSON.stringify(payload.tool_response);
    const m = /(?:^|[\s'"`])(src\/[A-Za-z0-9_./-]+\.(?:ts|tsx|mts|cts)|package\.json|tsconfig\.json)\b/.exec(respStr);
    if (m && m[1]) targetFile = m[1];
  }

  // For Bash commands, skip pure read/test invocations that do not write TS/config files
  if (/^(?:bash|shell|exec_command|run_command)$/i.test(toolName)) {
    const cmdStr =
      typeof toolInput === 'object' && toolInput !== null && typeof toolInput.command === 'string'
        ? toolInput.command
        : '';
    if (!isShellCommandLikelyMutating(cmdStr)) {
      appendTelemetry({
        timestamp: new Date().toISOString(),
        toolName,
        skipped: true,
        reason: 'non_mutating_shell_command',
        durationMs: 0,
        diagnosticCount: 0,
        ruleIds: []
      });
      process.exit(0);
    }
  }

  // If a specific non-TS file (e.g. README.md) was edited, skip cleanly
  if (targetFile && !isRelevantPath(targetFile)) {
    appendTelemetry({
      timestamp: new Date().toISOString(),
      toolName,
      targetFile,
      skipped: true,
      reason: 'non_ts_file',
      durationMs: 0,
      diagnosticCount: 0,
      ruleIds: []
    });
    process.exit(0);
  }

  const normalizedPayload = {
    cwd,
    tool_name: 'Edit',
    tool_input: targetFile ? { file_path: targetFile } : {}
  };

  const t0 = performance.now();
  const res = spawnSync(process.execPath, ['--preserve-symlinks', '--preserve-symlinks-main', VG_BIN, 'hook', 'claude-post-tool-use'], {
    cwd,
    input: JSON.stringify(normalizedPayload),
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
    timeout: 30_000
  });
  const durationMs = Number((performance.now() - t0).toFixed(1));

  const stdout = (res.stdout ?? '').trim();
  const exitCode = res.status ?? 0;

  let hasAdditionalContext = false;
  let diagnosticCount = 0;
  let ruleIds = [];
  let additionalContextPreview = '';

  if (stdout.length > 0) {
    try {
      const parsed = JSON.parse(stdout);
      const ctx = parsed?.hookSpecificOutput?.additionalContext;
      if (typeof ctx === 'string' && ctx.length > 0) {
        hasAdditionalContext = true;
        ruleIds = [...ctx.matchAll(/^-\s+(VG-[A-Z0-9-]+)\b/gm)].map((m) => m[1]);
        diagnosticCount = ruleIds.length;
        additionalContextPreview = ctx.slice(0, 260);
      }
    } catch {
      // fail open
    }
  }

  appendTelemetry({
    timestamp: new Date().toISOString(),
    toolName,
    targetFile: targetFile ?? '<workspace>',
    skipped: false,
    durationMs,
    vgExitCode: exitCode,
    hasAdditionalContext,
    diagnosticCount,
    ruleIds,
    outputBytes: Buffer.byteLength(stdout, 'utf8'),
    additionalContextPreview
  });

  if (stdout.length > 0) {
    process.stdout.write(`${stdout}\n`);
  }
  process.exit(0);
}

main();
