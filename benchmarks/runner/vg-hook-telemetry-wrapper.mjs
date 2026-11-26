import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';

/**
 * Transparent pass-through telemetry wrapper for Group C PostToolUse hook.
 * Forwards stdin -> unmodified bin/versionguard.js -> stdout/stderr/exitCode verbatim.
 * Appends exact hook latency & diagnostic counts to an external log file outside the workspace.
 */
const vgBin = process.argv[2];
const telemetryLogPath = process.argv[3];
const hookArgs = process.argv.slice(4);

if (!vgBin || !telemetryLogPath) {
  process.exit(0);
}

const stdinBuf = fs.readFileSync(0);
const t0 = performance.now();
const res = spawnSync(process.execPath, [vgBin, ...hookArgs], {
  input: stdinBuf,
  encoding: 'utf8',
  stdio: ['pipe', 'pipe', 'pipe'],
  shell: false
});
const durationMs = Number((performance.now() - t0).toFixed(1));

const stdout = res.stdout ?? '';
const stderr = res.stderr ?? '';
const exitCode = res.status ?? 0;

let diagnosticCount = 0;
let ruleIds = [];
let hasAdditionalContext = false;
try {
  if (stdout.trim().length > 0) {
    const parsed = JSON.parse(stdout);
    const ctx = parsed?.hookSpecificOutput?.additionalContext;
    if (typeof ctx === 'string' && ctx.length > 0) {
      hasAdditionalContext = true;
      const matches = [...ctx.matchAll(/^-\s+(VG-[A-Z0-9-]+)\b/gm)].map((m) => m[1]);
      ruleIds = matches;
      diagnosticCount = matches.length;
    }
  }
} catch {
  // leave defaults
}

let toolName = null;
let targetFile = null;
try {
  const payload = JSON.parse(stdinBuf.toString('utf8'));
  toolName = payload?.tool_name ?? null;
  targetFile = payload?.tool_input?.file_path ?? null;
} catch {
  // ignore
}

try {
  fs.appendFileSync(
    telemetryLogPath,
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      toolName,
      targetFile,
      durationMs,
      exitCode,
      hasAdditionalContext,
      diagnosticCount,
      ruleIds,
      outputBytes: Buffer.byteLength(stdout, 'utf8')
    })}\n`,
    'utf8'
  );
} catch {
  // never break hook execution
}

if (stdout.length > 0) process.stdout.write(stdout);
if (stderr.length > 0) process.stderr.write(stderr);
process.exit(exitCode);
