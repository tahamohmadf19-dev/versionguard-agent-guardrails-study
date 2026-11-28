import path from 'node:path';
import { performance } from 'node:perf_hooks';
import type {
  AnalysisReport,
  EnvironmentNotice,
  PolicyDiagnostic,
  Result,
  SemanticProvider,
  VersionGuardConfig
} from '../contracts/index.js';
import { err, ok, validateVersionGuardConfig } from '../contracts/index.js';
import {
  deduplicateCompatibilityDiagnostics,
  deduplicatePolicyDiagnostics
} from '../diagnostics/formatter.js';
import {
  canonicalizeExistingDir,
  collectGitBaselineContext,
  readGitFileAtRef
} from '../policy/git-baseline.js';
import { evaluateBaselinePolicies } from '../policy/policy-engine.js';
import { CompatibilityRuleEngine } from '../rules/engine.js';
import { Ts6SemanticProvider } from '../semantic/ts6-provider.js';
import { inspectWorkspace } from '../workspace/discovery.js';
import { SandboxedFs } from '../workspace/sandbox-fs.js';

export const TOOL_VERSION = '0.1.1-poc.0';

export interface RunAnalysisOptions {
  readonly projectRoot: string;
  readonly targetFiles?: readonly string[];
  readonly baselineRef?: string;
  readonly config?: VersionGuardConfig;
  readonly semanticProvider?: SemanticProvider;
  readonly ruleEngine?: CompatibilityRuleEngine;
}

function parseValidatedConfigJson(rawText: string, sourceLabel: string): Result<VersionGuardConfig> {
  try {
    const raw: unknown = JSON.parse(rawText);
    return validateVersionGuardConfig(raw);
  } catch (e) {
    return err({
      code: 'INVALID_CONFIG',
      message: `Failed to parse ${sourceLabel}`,
      cause: e instanceof Error ? e.message : String(e)
    });
  }
}

export function loadProjectConfig(projectRoot: string): Result<VersionGuardConfig> {
  const absRoot = canonicalizeExistingDir(projectRoot);
  const sandbox = new SandboxedFs({ projectRoot: absRoot });
  const cfgPath = path.join(absRoot, 'versionguard.config.json');
  if (!sandbox.fileExists(cfgPath)) return ok({});
  const read = sandbox.readTextFile(cfgPath);
  if (read.content === null) {
    return err({
      code: 'INVALID_CONFIG',
      message: `Failed to read versionguard.config.json (${read.skippedReason ?? 'unreadable'})`
    });
  }
  return parseValidatedConfigJson(read.content, 'versionguard.config.json');
}

function normalizeJsonCanonical(raw: string | null): string | null {
  if (raw === null) return null;
  try {
    return JSON.stringify(JSON.parse(raw));
  } catch {
    return raw.trim();
  }
}

export async function runAnalysis(options: RunAnalysisOptions): Promise<Result<AnalysisReport>> {
  const t0 = performance.now();

  const wsRes = inspectWorkspace(options.projectRoot);
  if (!wsRes.ok) return wsRes;
  const preliminaryRoot = wsRes.value.projectRoot;

  // VG-AUD-004 & VG-AUD-005: Resolve Git baseline BEFORE trusting working-tree versionguard.config.json
  const initialBaselineRef = options.baselineRef ?? options.config?.baseline;
  const baselineCtx = collectGitBaselineContext(preliminaryRoot, initialBaselineRef);
  if (baselineCtx.baselineError) {
    return err(baselineCtx.baselineError);
  }

  let config: VersionGuardConfig;
  const configTamperDiagnostics: PolicyDiagnostic[] = [];

  if (options.config) {
    config = options.config;
  } else if (baselineCtx.gitRoot && baselineCtx.baselineRef) {
    // Trusted policy authority in Git mode: read versionguard.config.json from baselineRef!
    const sandbox = new SandboxedFs({ projectRoot: preliminaryRoot });
    const cfgAbs = path.join(preliminaryRoot, 'versionguard.config.json');
    const relCfg = path.relative(baselineCtx.gitRoot, cfgAbs).replace(/\\/g, '/');
    const baselineCfgRaw = readGitFileAtRef(baselineCtx.gitRoot, baselineCtx.baselineRef, relCfg);
    const workingCfgRaw = sandbox.fileExists(cfgAbs) ? sandbox.readTextFile(cfgAbs).content : null;

    if (baselineCfgRaw !== null) {
      const parsed = parseValidatedConfigJson(baselineCfgRaw, `versionguard.config.json@${baselineCtx.baselineRef}`);
      if (!parsed.ok) return parsed;
      config = parsed.value;
    } else {
      config = {};
    }

    // Flag any untracked creation, deletion, or modification of versionguard.config.json relative to baseline
    if (normalizeJsonCanonical(baselineCfgRaw) !== normalizeJsonCanonical(workingCfgRaw)) {
      const changeKind =
        baselineCfgRaw === null && workingCfgRaw !== null
          ? 'created (untrusted working-tree policy config ignored)'
          : baselineCfgRaw !== null && workingCfgRaw === null
            ? 'deleted relative to baseline'
            : 'modified relative to baseline (untrusted working-tree overrides ignored)';
      configTamperDiagnostics.push({
        diagnosticId: 'VG-POL-004@versionguard.config.json',
        channel: 'policy',
        ruleId: 'VG-POL-004',
        category: 'policy_config_changed',
        severity: 'error',
        filePath: cfgAbs,
        line: 1,
        column: 1,
        summary: `Policy configuration file \`versionguard.config.json\` was ${changeKind}.`,
        detail: `Untrusted working-tree versionguard.config.json differs from ${baselineCtx.baselineRef}; baseline authority was enforced.`,
        baselineMode: baselineCtx.mode,
        exceptionKey: 'policy-config:versionguard.config.json'
      });
    }
  } else if (baselineCtx.mode === 'session-snapshot' && baselineCtx.sessionSnapshot) {
    // VG-AUD-004: In session-snapshot mode, trust ONLY the snapshot's captured config, never post-snapshot edits
    const sandbox = new SandboxedFs({ projectRoot: preliminaryRoot });
    const cfgAbs = path.join(preliminaryRoot, 'versionguard.config.json');
    const snapCfgRaw = baselineCtx.sessionSnapshot.versionguardConfigContent ?? null;
    const workingCfgRaw = sandbox.fileExists(cfgAbs) ? sandbox.readTextFile(cfgAbs).content : null;

    if (snapCfgRaw !== null) {
      const parsed = parseValidatedConfigJson(snapCfgRaw, 'versionguard.config.json@session-snapshot');
      if (!parsed.ok) return parsed;
      config = parsed.value;
    } else {
      config = {};
    }

    if (normalizeJsonCanonical(snapCfgRaw) !== normalizeJsonCanonical(workingCfgRaw)) {
      configTamperDiagnostics.push({
        diagnosticId: 'VG-POL-004@versionguard.config.json',
        channel: 'policy',
        ruleId: 'VG-POL-004',
        category: 'policy_config_changed',
        severity: 'error',
        filePath: cfgAbs,
        line: 1,
        column: 1,
        summary: 'Policy configuration file `versionguard.config.json` changed after session snapshot (untrusted edits ignored).',
        detail: 'Untrusted working-tree versionguard.config.json differs from session snapshot; snapshot authority was enforced.',
        baselineMode: baselineCtx.mode,
        exceptionKey: 'policy-config:versionguard.config.json'
      });
    }
  } else if (baselineCtx.mode === 'unborn-head') {
    // VG-AUD-004: In an unborn Git repo (0 commits), never allow untracked versionguard.config.json to suppress policy rules
    const sandbox = new SandboxedFs({ projectRoot: preliminaryRoot });
    const cfgAbs = path.join(preliminaryRoot, 'versionguard.config.json');
    config = {};
    if (sandbox.fileExists(cfgAbs)) {
      configTamperDiagnostics.push({
        diagnosticId: 'VG-POL-004@versionguard.config.json',
        channel: 'policy',
        ruleId: 'VG-POL-004',
        category: 'policy_config_changed',
        severity: 'error',
        filePath: cfgAbs,
        line: 1,
        column: 1,
        summary: 'Untracked policy configuration file `versionguard.config.json` in unborn repository was ignored.',
        detail: 'Commit an initial baseline before relying on versionguard.config.json exceptions.',
        baselineMode: baselineCtx.mode,
        exceptionKey: 'policy-config:versionguard.config.json'
      });
    }
  } else {
    const cfgRes = loadProjectConfig(preliminaryRoot);
    if (!cfgRes.ok) return cfgRes;
    config = cfgRes.value;
  }

  // Re-inspect workspace if trusted baseline config specifies custom maxFileBytes
  const wsFinalRes =
    config.maxFileBytes !== undefined
      ? inspectWorkspace(preliminaryRoot, { maxFileBytes: config.maxFileBytes })
      : wsRes;
  if (!wsFinalRes.ok) return wsFinalRes;
  const ws = wsFinalRes.value;

  // If trusted baseline config specifies a baseline ref and caller did not override it, resolve that ref too
  let effectiveBaseline = baselineCtx;
  if (!options.baselineRef && config.baseline && config.baseline !== baselineCtx.baselineRef) {
    effectiveBaseline = collectGitBaselineContext(ws.projectRoot, config.baseline);
    if (effectiveBaseline.baselineError) {
      return err(effectiveBaseline.baselineError);
    }
  }

  const provider = options.semanticProvider ?? new Ts6SemanticProvider();
  const ruleEngine = options.ruleEngine ?? new CompatibilityRuleEngine();

  const semanticRes = await provider.analyze({
    projectRoot: ws.projectRoot,
    workspaceRoot: ws.workspaceRoot,
    tsconfigPath: ws.tsconfigPath,
    ...(options.targetFiles ? { targetFiles: options.targetFiles } : {}),
    ...(config.ignorePaths ? { ignorePaths: config.ignorePaths } : {}),
    ...(config.maxFileBytes !== undefined ? { maxFileBytes: config.maxFileBytes } : {}),
    ...(config.maxFiles !== undefined ? { maxFiles: config.maxFiles } : {})
  });

  const notices: EnvironmentNotice[] = [...ws.notices];
  for (const violation of semanticRes.sandboxViolations) {
    notices.push({
      code: 'VG-SEC-BOUNDARY',
      severity: 'warning',
      summary: `Blocked unsafe path access (${violation.reason}).`,
      filePath: violation.attemptedPath
    });
  }

  const ruleEval = ruleEngine.evaluate(semanticRes.events, config.exceptions?.allowedRuleIds, ws.projectRoot);
  const compatDiagnostics = deduplicateCompatibilityDiagnostics(ruleEval.diagnostics);

  const rawPolicyDiags = evaluateBaselinePolicies(
    ws.projectRoot,
    effectiveBaseline,
    config.exceptions,
    options.targetFiles,
    config.ignorePaths
  );
  // VG-POL-004 tamper diagnostics are never suppressible by working-tree changes
  const policyDiagnostics = deduplicatePolicyDiagnostics([...rawPolicyDiags, ...configTamperDiagnostics]);

  const durationMs = Number((performance.now() - t0).toFixed(1));
  const peakRssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));

  return ok({
    schemaVersion: '1.0.0',
    toolVersion: TOOL_VERSION,
    providerId: semanticRes.providerId,
    projectRoot: ws.projectRoot,
    baselineMode: effectiveBaseline.mode,
    ...(config.enforcePolicy !== undefined ? { trustedConfigEnforcePolicy: config.enforcePolicy } : {}),
    compatibilityDiagnostics: compatDiagnostics,
    policyDiagnostics,
    environmentNotices: notices,
    coverage: {
      supportedRulePacks: ruleEngine.getSupportedPackNames(),
      filesAnalyzed: semanticRes.filesAnalyzed.length,
      filesSkipped: semanticRes.filesSkipped.length,
      resolvedSymbolsCount: semanticRes.resolvedSymbolsCount,
      abstentionCount: semanticRes.abstentionCount,
      abstentionReasons: semanticRes.abstentionReasons
    },
    metrics: {
      durationMs,
      peakRssMb
    }
  });
}
