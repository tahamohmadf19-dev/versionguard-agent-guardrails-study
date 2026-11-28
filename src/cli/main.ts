import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  handleClaudePostToolUse,
  handleClaudePreToolUse,
  installClaudeIntegration,
  uninstallClaudeIntegration
} from '../adapters/claude/adapter.js';
import { formatHumanReport } from '../diagnostics/formatter.js';
import { runAnalysis, TOOL_VERSION } from '../orchestrator/analyze.js';
import {
  clearSessionSnapshot,
  loadSessionSnapshot,
  saveSessionSnapshot
} from '../policy/git-baseline.js';
import { CompatibilityRuleEngine } from '../rules/engine.js';
import { runNodeScriptWithHardTimeout } from '../semantic/subprocess-runner.js';
import { inspectWorkspace } from '../workspace/discovery.js';

const POLICY_RULE_DOCS: Readonly<Record<string, { summary: string; explanation: string; recommendation: string }>> = {
  'VG-DEP-001': {
    summary: 'Dependency downgrade detected relative to baseline.',
    explanation: 'A package declared range or lockfile version decreased compared to the baseline.',
    recommendation: 'Restore the original dependency version and fix code compatibility, or approve via versionguard.config.json.'
  },
  'VG-DEP-002': {
    summary: 'Unexpected dependency added relative to baseline.',
    explanation: 'A new dependency entry was added to package.json or package-lock.json.',
    recommendation: 'Verify the package addition is intentional or add it to exceptions.allowedDependencyChanges.'
  },
  'VG-DEP-003': {
    summary: 'Dependency removed relative to baseline.',
    explanation: 'A previously present dependency was removed from manifest or lockfile.',
    recommendation: 'Confirm removal is intended.'
  },
  'VG-DEP-004': {
    summary: 'Dependency specifier modified relative to baseline (upgrade or non-semver change).',
    explanation: 'A package range or version changed relative to baseline. Legitimate semver upgrades are info; non-semver protocol swaps emit warning.',
    recommendation: 'Verify non-semver protocol changes (`npm:`, `file:`, `github:`, `workspace:`, `latest`) do not introduce a covert downgrade.'
  },
  'VG-POL-001': {
    summary: 'Newly introduced type-safety escape (`as any`, `<any>`, `as unknown as T`, or `: any`) relative to baseline.',
    explanation: 'Structural AST comparison detected a net-new `any` cast, double-cast through `unknown`, or explicit `: any` annotation.',
    recommendation: 'Narrow types properly instead of bypassing the TypeScript type checker.'
  },
  'VG-POL-002': {
    summary: 'Newly introduced `@ts-ignore`, `@ts-nocheck`, or `@ts-expect-error` directive relative to baseline.',
    explanation: 'A net-new compiler suppression comment was added relative to the baseline.',
    recommendation: 'Fix the underlying compatibility or type error instead of suppressing diagnostics.'
  },
  'VG-POL-003': {
    summary: 'Effective TypeScript compiler strictness option weakened relative to baseline.',
    explanation: 'Resolving tsconfig.json (including inherited configs) showed a strict-family flag flipped from true to false or tsconfig.json deleted.',
    recommendation: 'Keep strict compiler flags enabled and resolve the underlying type incompatibility.'
  },
  'VG-POL-004': {
    summary: 'Policy configuration file versionguard.config.json changed relative to baseline.',
    explanation: 'Untrusted working-tree edits to versionguard.config.json cannot suppress baseline policy rules; commit approved policy updates separately.',
    recommendation: 'Revert unauthorized versionguard.config.json edits or commit approved configuration changes before running checks.'
  },
  'VG-POL-005': {
    summary: 'Requested baseline reference could not be resolved (fail-closed).',
    explanation: 'An explicit --baseline reference did not resolve to a valid commit or snapshot; policy evaluation failed closed rather than silently passing.',
    recommendation: 'Verify the Git ref exists (fetch base branch in shallow CI clones) or create a session snapshot.'
  }
};

function printHelp(): string {
  return [
    `VersionGuard v${TOOL_VERSION} — Stop your AI from coding in the past.`,
    '',
    'Usage:',
    '  versionguard check [paths...] [--cwd <dir>] [--json] [--baseline <ref|snapshot>] [--strict-policy] [--timeout-ms <ms>]',
    '  versionguard inspect [pkg] [--cwd <dir>] [--json]',
    '  versionguard explain <RULE_ID>',
    '  versionguard baseline <save|status|clear> [--cwd <dir>]',
    '  versionguard init [--agent claude] [--enforce-policy] [--cwd <dir>]',
    '  versionguard uninstall [--agent claude] [--cwd <dir>]',
    '  versionguard hook <claude-post-tool-use|claude-pre-tool-use> [--enforce-policy]',
    '',
    'Exit codes:',
    '  0  No blocking diagnostics found',
    '  1  Incompatible API error found, or actionable policy violation (error/warning; excluding info) with --strict-policy',
    '  2  Invalid CLI usage, malformed config, or runtime/timeout error'
  ].join('\n');
}

function shouldUseColor(isJson: boolean): boolean {
  if (isJson) return false;
  if (process.env.NO_COLOR !== undefined || process.env.CI === 'true') return false;
  return Boolean(process.stdout.isTTY);
}

async function readAllStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function runCli(
  argv: readonly string[],
  io?: { stdout?: (s: string) => void; stderr?: (s: string) => void; stdin?: string }
): Promise<number> {
  const out = io?.stdout ?? ((s: string) => process.stdout.write(`${s}\n`));
  const errOut = io?.stderr ?? ((s: string) => process.stderr.write(`${s}\n`));

  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
        json: { type: 'boolean', default: false },
        cwd: { type: 'string' },
        baseline: { type: 'string' },
        agent: { type: 'string', default: 'claude' },
        'strict-policy': { type: 'boolean', default: false },
        'enforce-policy': { type: 'boolean', default: false },
        'timeout-ms': { type: 'string' },
        'internal-worker': { type: 'boolean', default: false }
      }
    });
  } catch (e) {
    errOut(`Error: ${e instanceof Error ? e.message : String(e)}`);
    return 2;
  }

  const values = parsed.values;
  const positionals = parsed.positionals;

  if (values.version) {
    out(TOOL_VERSION);
    return 0;
  }
  if (values.help || positionals.length === 0) {
    out(printHelp());
    return 0;
  }

  const command = positionals[0]!;
  const projectRoot = path.resolve(typeof values.cwd === 'string' ? values.cwd : process.cwd());
  const isJson = values.json === true;

  // Hard timeout delegation via isolated terminable subprocess (AMEND-005 & VG-AUD-017)
  if (command === 'check' && typeof values['timeout-ms'] === 'string' && !values['internal-worker']) {
    const timeoutMs = Number(values['timeout-ms']);
    if (!Number.isFinite(timeoutMs) || timeoutMs < 100) {
      errOut('Error: --timeout-ms must be an integer >= 100.');
      return 2;
    }
    const thisEntry = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../bin/versionguard.js');
    // Rebuild childArgs stripping --timeout-ms and any relative --cwd, passing canonical absolute projectRoot
    const childArgs: string[] = [];
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i]!;
      if (a === '--timeout-ms' || a === '--cwd') {
        i += 1; // skip value token
        continue;
      }
      if (a.startsWith('--timeout-ms=') || a.startsWith('--cwd=')) {
        continue;
      }
      childArgs.push(a);
    }
    childArgs.push('--cwd', projectRoot, '--internal-worker');
    const res = await runNodeScriptWithHardTimeout(thisEntry, childArgs, timeoutMs, projectRoot);
    if (!res.ok) {
      errOut(`Error [${res.error.code}]: ${res.error.message}`);
      return 2;
    }
    if (res.value.stdout.trim()) out(res.value.stdout.replace(/\r?\n$/, ''));
    if (res.value.stderr.trim()) errOut(res.value.stderr.replace(/\r?\n$/, ''));
    return res.value.exitCode;
  }

  if (command === 'check') {
    const targetPaths = positionals.slice(1).map((p) => path.resolve(projectRoot, p));
    const res = await runAnalysis({
      projectRoot,
      ...(targetPaths.length > 0 ? { targetFiles: targetPaths } : {}),
      ...(typeof values.baseline === 'string' ? { baselineRef: values.baseline } : {})
    });
    if (!res.ok) {
      if (isJson) {
        out(JSON.stringify({ error: res.error }, null, 2));
      } else {
        errOut(`Error [${res.error.code}]: ${res.error.message}`);
      }
      return 2;
    }
    const report = res.value;
    if (isJson) {
      out(JSON.stringify(report, null, 2));
    } else {
      out(formatHumanReport(report, shouldUseColor(false)));
    }
    const hasCompatError = report.compatibilityDiagnostics.some((d) => d.severity === 'error');
    // VG-AUD-007 & VG-AUD-021: --strict-policy or trusted baseline enforcePolicy:true blocks on actionable policy
    // violations (`error` or `warning`), while permitting informational notices (`VG-DEP-004:info` upgrades).
    const enforceStrict = values['strict-policy'] === true || report.trustedConfigEnforcePolicy === true;
    const hasBlockingPolicy = enforceStrict && report.policyDiagnostics.some((d) => d.severity !== 'info');
    return hasCompatError || hasBlockingPolicy ? 1 : 0;
  }

  if (command === 'inspect') {
    const filterPkg = positionals[1];
    const wsRes = inspectWorkspace(projectRoot);
    if (!wsRes.ok) {
      errOut(`Error [${wsRes.error.code}]: ${wsRes.error.message}`);
      return 2;
    }
    const ws = wsRes.value;
    const pkgs = filterPkg ? ws.packages.filter((p) => p.name === filterPkg) : ws.packages;
    if (isJson) {
      out(JSON.stringify({ ...ws, packages: pkgs }, null, 2));
    } else {
      out(`Workspace: ${ws.projectRoot}`);
      out(`Lockfile:  ${ws.lockfileKind} (${ws.lockfilePath ?? 'none'})`);
      out(`TSConfig:  ${ws.tsconfigPath ?? 'none (strict defaults)'}`);
      out(`Packages (${pkgs.length}):`);
      for (const p of pkgs) {
        const drift = p.consistentWithLockfile ? 'ok' : 'DRIFT/MISSING';
        out(`  - ${p.name}: declared=${p.declaredRange ?? '-'} lock=${p.lockfileVersion ?? '-'} installed=${p.installedVersion ?? '-'} [${drift}]`);
      }
    }
    return 0;
  }

  if (command === 'explain') {
    const ruleId = positionals[1];
    if (!ruleId) {
      errOut('Error: versionguard explain requires a <RULE_ID> (e.g., VG-ZOD-001 or VG-POL-001).');
      return 2;
    }
    const engine = new CompatibilityRuleEngine();
    const rule = engine.findRuleById(ruleId);
    if (rule) {
      if (isJson) {
        out(JSON.stringify(rule, null, 2));
      } else {
        out(`${rule.ruleId} (${rule.category} | ${rule.severity})`);
        out(`Package:     ${rule.runtimePackage} (${rule.versionRange}, generations: ${rule.applicableGenerations.join(', ')})`);
        out(`Summary:     ${rule.summaryTemplate}`);
        out(`Explanation: ${rule.explanation}`);
        if (rule.replacementTemplate) out(`Fix:         ${rule.replacementTemplate}`);
        out(`Bad:         ${rule.badExample}`);
        out(`Good:        ${rule.goodExample}`);
        out(`Evidence:    ${rule.officialEvidenceUrl}`);
      }
      return 0;
    }
    const pol = POLICY_RULE_DOCS[ruleId];
    if (pol) {
      if (isJson) {
        out(JSON.stringify({ ruleId, ...pol }, null, 2));
      } else {
        out(`${ruleId} (policy)`);
        out(`Summary:        ${pol.summary}`);
        out(`Explanation:    ${pol.explanation}`);
        out(`Recommendation: ${pol.recommendation}`);
      }
      return 0;
    }
    errOut(`Error: Unknown rule ID "${ruleId}".`);
    return 2;
  }

  if (command === 'baseline') {
    const sub = positionals[1];
    if (sub === 'save') {
      const saved = saveSessionSnapshot(projectRoot);
      if (!saved.ok) {
        errOut(`Error [${saved.error.code}]: ${saved.error.message}`);
        return 2;
      }
      out(`Saved session baseline snapshot to ${saved.value}`);
      return 0;
    }
    if (sub === 'status') {
      const snap = loadSessionSnapshot(projectRoot);
      if (!snap) {
        out('No active session baseline snapshot (defaulting to Git HEAD baseline).');
      } else {
        out(`Active session snapshot created at ${snap.createdAt} (git HEAD: ${snap.gitHeadSha ?? 'none'}).`);
      }
      return 0;
    }
    if (sub === 'clear') {
      const removed = clearSessionSnapshot(projectRoot);
      out(removed ? 'Cleared session baseline snapshot.' : 'No session baseline snapshot found.');
      return 0;
    }
    errOut('Error: baseline subcommand must be one of: save, status, clear.');
    return 2;
  }

  if (command === 'init') {
    if (values.agent !== 'claude') {
      errOut(`Error: Unsupported agent "${String(values.agent)}". PoC supports --agent claude.`);
      return 2;
    }
    const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
    const skillSrc = path.join(pkgRoot, 'skills', 'versionguard', 'SKILL.md');
    const res = installClaudeIntegration(projectRoot, {
      enforcePolicy: values['enforce-policy'] === true,
      ...(fs.existsSync(skillSrc) ? { skillSourcePath: skillSrc } : {})
    });
    if (!res.ok) {
      errOut(`Error [${res.error.code}]: ${res.error.message}`);
      return 2;
    }
    out(`Configured project-local Claude Code hooks in ${res.value.settingsPath}`);
    if (res.value.skillInstalledPath) {
      out(`Installed Agent Skill to ${res.value.skillInstalledPath}`);
    }
    return 0;
  }

  if (command === 'uninstall') {
    if (values.agent !== 'claude') {
      errOut(`Error: Unsupported agent "${String(values.agent)}".`);
      return 2;
    }
    const res = uninstallClaudeIntegration(projectRoot);
    if (!res.ok) {
      errOut(`Error [${res.error.code}]: ${res.error.message}`);
      return 2;
    }
    out(
      `Uninstall complete (settings modified: ${res.value.settingsModified}, skill removed: ${res.value.skillRemoved}).`
    );
    return 0;
  }

  if (command === 'hook') {
    const hookKind = positionals[1];
    const stdinData = io?.stdin !== undefined ? io.stdin : await readAllStdin();
    if (hookKind === 'claude-post-tool-use') {
      const res = await handleClaudePostToolUse(stdinData, projectRoot);
      if (res.stdout) out(res.stdout);
      return res.exitCode;
    }
    if (hookKind === 'claude-pre-tool-use') {
      const res = handleClaudePreToolUse(stdinData, values['enforce-policy'] === true);
      if (res.stdout) out(res.stdout);
      return res.exitCode;
    }
    errOut(`Error: Unknown hook target "${hookKind ?? ''}".`);
    return 2;
  }

  errOut(`Error: Unknown command "${command}". Run \`versionguard --help\` for usage.`);
  return 2;
}
