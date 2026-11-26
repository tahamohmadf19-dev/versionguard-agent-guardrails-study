import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import type {
  AnalysisReport,
  EnvironmentNotice,
  Result,
  SemanticProvider,
  VersionGuardConfig
} from '../contracts/index.js';
import { err, ok, validateVersionGuardConfig } from '../contracts/index.js';
import {
  deduplicateCompatibilityDiagnostics,
  deduplicatePolicyDiagnostics
} from '../diagnostics/formatter.js';
import { collectGitBaselineContext } from '../policy/git-baseline.js';
import { evaluateBaselinePolicies } from '../policy/policy-engine.js';
import { CompatibilityRuleEngine } from '../rules/engine.js';
import { Ts6SemanticProvider } from '../semantic/ts6-provider.js';
import { inspectWorkspace } from '../workspace/discovery.js';

export const TOOL_VERSION = '0.1.0-poc.0';

export interface RunAnalysisOptions {
  readonly projectRoot: string;
  readonly targetFiles?: readonly string[];
  readonly baselineRef?: string;
  readonly config?: VersionGuardConfig;
  readonly semanticProvider?: SemanticProvider;
  readonly ruleEngine?: CompatibilityRuleEngine;
}

export function loadProjectConfig(projectRoot: string): Result<VersionGuardConfig> {
  const cfgPath = path.join(path.resolve(projectRoot), 'versionguard.config.json');
  if (!fs.existsSync(cfgPath)) return ok({});
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    return validateVersionGuardConfig(raw);
  } catch (e) {
    return err({
      code: 'INVALID_CONFIG',
      message: `Failed to parse versionguard.config.json`,
      cause: e instanceof Error ? e.message : String(e)
    });
  }
}

export async function runAnalysis(options: RunAnalysisOptions): Promise<Result<AnalysisReport>> {
  const t0 = performance.now();

  let config = options.config;
  if (!config) {
    const cfgRes = loadProjectConfig(options.projectRoot);
    if (!cfgRes.ok) return cfgRes;
    config = cfgRes.value;
  }

  const wsRes = inspectWorkspace(options.projectRoot, {
    ...(config.maxFileBytes !== undefined ? { maxFileBytes: config.maxFileBytes } : {})
  });
  if (!wsRes.ok) return wsRes;
  const ws = wsRes.value;

  const provider = options.semanticProvider ?? new Ts6SemanticProvider();
  const ruleEngine = options.ruleEngine ?? new CompatibilityRuleEngine();

  const semanticRes = await provider.analyze({
    projectRoot: ws.projectRoot,
    workspaceRoot: ws.workspaceRoot,
    tsconfigPath: ws.tsconfigPath,
    ...(options.targetFiles ? { targetFiles: options.targetFiles } : {}),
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

  const ruleEval = ruleEngine.evaluate(semanticRes.events, config.exceptions?.allowedRuleIds);
  const compatDiagnostics = deduplicateCompatibilityDiagnostics(ruleEval.diagnostics);

  const baselineCtx = collectGitBaselineContext(ws.projectRoot, options.baselineRef ?? config.baseline);
  const rawPolicyDiags = evaluateBaselinePolicies(
    ws.projectRoot,
    baselineCtx,
    config.exceptions,
    options.targetFiles
  );
  const policyDiagnostics = deduplicatePolicyDiagnostics(rawPolicyDiags);

  const durationMs = Number((performance.now() - t0).toFixed(1));
  const peakRssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));

  return ok({
    schemaVersion: '1.0.0',
    toolVersion: TOOL_VERSION,
    providerId: semanticRes.providerId,
    projectRoot: ws.projectRoot,
    baselineMode: baselineCtx.mode,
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
