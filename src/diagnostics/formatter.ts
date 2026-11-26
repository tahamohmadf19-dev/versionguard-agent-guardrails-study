import path from 'node:path';
import type {
  AnalysisReport,
  CompatibilityDiagnostic,
  PolicyDiagnostic
} from '../contracts/index.js';
import { sanitizeIdentifierForAgent, stripTerminalControlChars } from '../contracts/index.js';

export function deduplicateCompatibilityDiagnostics(
  items: readonly CompatibilityDiagnostic[]
): CompatibilityDiagnostic[] {
  const seen = new Set<string>();
  const out: CompatibilityDiagnostic[] = [];
  for (const d of items) {
    const key = `${d.ruleId}|${d.filePath}|${d.line}|${d.column}|${d.symbolName}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  out.sort(
    (a, b) =>
      a.filePath.localeCompare(b.filePath) ||
      a.line - b.line ||
      a.column - b.column ||
      a.ruleId.localeCompare(b.ruleId)
  );
  return out;
}

export function deduplicatePolicyDiagnostics(items: readonly PolicyDiagnostic[]): PolicyDiagnostic[] {
  const seen = new Set<string>();
  const out: PolicyDiagnostic[] = [];
  for (const d of items) {
    const key = `${d.ruleId}|${d.filePath}|${d.line}|${d.column}|${d.summary}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  out.sort(
    (a, b) =>
      a.filePath.localeCompare(b.filePath) ||
      a.line - b.line ||
      a.column - b.column ||
      a.ruleId.localeCompare(b.ruleId)
  );
  return out;
}

function relDisplayPath(projectRoot: string, filePath: string): string {
  const rel = path.relative(projectRoot, filePath).replace(/\\/g, '/');
  return stripTerminalControlChars(rel.length > 0 ? rel : path.basename(filePath));
}

export function formatHumanReport(report: AnalysisReport, useColor: boolean): string {
  const red = useColor ? '\x1b[31m' : '';
  const yellow = useColor ? '\x1b[33m' : '';
  const cyan = useColor ? '\x1b[36m' : '';
  const dim = useColor ? '\x1b[2m' : '';
  const reset = useColor ? '\x1b[0m' : '';

  const lines: string[] = [];
  lines.push(`${cyan}VersionGuard v${report.toolVersion}${reset} ${dim}(${report.providerId}, baseline: ${report.baselineMode})${reset}`);

  if (report.environmentNotices.length > 0) {
    lines.push('');
    lines.push('Environment Notices:');
    for (const n of report.environmentNotices) {
      lines.push(`  ${yellow}[${n.code}]${reset} ${stripTerminalControlChars(n.summary)}`);
    }
  }

  lines.push('');
  lines.push(`Compatibility Diagnostics (${report.compatibilityDiagnostics.length}):`);
  if (report.compatibilityDiagnostics.length === 0) {
    lines.push('  None.');
  } else {
    for (const d of report.compatibilityDiagnostics) {
      const sevColor = d.severity === 'error' ? red : yellow;
      const loc = `${relDisplayPath(report.projectRoot, d.filePath)}:${d.line}:${d.column}`;
      const pkgLabel = `${d.provenance.runtimePackage ?? 'unknown'}@${d.provenance.installedVersion ?? '?'} [${d.provenance.resolvedEntryPoint ?? '?'} | ${d.provenance.apiGeneration}]`;
      lines.push(`  ${sevColor}${d.severity.toUpperCase()}${reset} ${d.ruleId} (${d.category}) at ${loc}`);
      lines.push(`    Resolved: ${stripTerminalControlChars(pkgLabel)}`);
      lines.push(`    Issue:    ${stripTerminalControlChars(d.summary)}`);
      if (d.recommendedReplacement) {
        lines.push(`    Fix:      ${stripTerminalControlChars(d.recommendedReplacement)}`);
      }
      if (d.officialEvidenceUrl) {
        lines.push(`    Evidence: ${d.officialEvidenceUrl}`);
      }
    }
  }

  lines.push('');
  lines.push(`Policy Diagnostics (${report.policyDiagnostics.length}):`);
  if (report.policyDiagnostics.length === 0) {
    lines.push('  None.');
  } else {
    for (const p of report.policyDiagnostics) {
      const sevColor = p.severity === 'error' ? red : yellow;
      const loc = `${relDisplayPath(report.projectRoot, p.filePath)}:${p.line}:${p.column}`;
      lines.push(`  ${sevColor}${p.severity.toUpperCase()}${reset} ${p.ruleId} (${p.category}) at ${loc}`);
      lines.push(`    Detail:   ${stripTerminalControlChars(p.summary)}`);
    }
  }

  lines.push('');
  lines.push(
    `${dim}Coverage: packs=[${report.coverage.supportedRulePacks.join(', ')}], files=${report.coverage.filesAnalyzed}, skipped=${report.coverage.filesSkipped}, resolved=${report.coverage.resolvedSymbolsCount}, abstained=${report.coverage.abstentionCount}, duration=${report.metrics.durationMs}ms, rss=${report.metrics.peakRssMb}MB${reset}`
  );
  return lines.join('\n');
}

/**
 * AMEND-009 & NFR-05: Generates bounded, structured, trusted-template agent feedback.
 * NEVER passes raw dependency JSDoc, README, or free-form package metadata.
 */
export function formatBoundedAgentFeedback(report: AnalysisReport, maxChars = 1200): string {
  const totalCompat = report.compatibilityDiagnostics.length;
  const totalPolicy = report.policyDiagnostics.length;
  if (totalCompat === 0 && totalPolicy === 0) return '';

  const lines: string[] = ['[VersionGuard Advisory]'];
  const maxItems = 5;
  let emitted = 0;

  for (const d of report.compatibilityDiagnostics) {
    if (emitted >= maxItems) break;
    const rel = sanitizeIdentifierForAgent(relDisplayPath(report.projectRoot, d.filePath), 'file');
    const pkg = sanitizeIdentifierForAgent(d.provenance.runtimePackage);
    const ver = sanitizeIdentifierForAgent(d.provenance.installedVersion);
    const gen = sanitizeIdentifierForAgent(d.provenance.apiGeneration);
    const entry = sanitizeIdentifierForAgent(d.provenance.resolvedEntryPoint);
    const fixPart = d.recommendedReplacement ? ` Fix: ${d.recommendedReplacement}` : '';
    const evPart = d.officialEvidenceUrl ? ` (${d.officialEvidenceUrl})` : '';
    lines.push(`- ${d.ruleId} [${d.category}] ${rel}:${d.line} (${pkg}@${ver} via ${entry}, gen=${gen}): ${d.summary}${fixPart}${evPart}`);
    emitted += 1;
  }

  for (const p of report.policyDiagnostics) {
    if (emitted >= maxItems) break;
    const rel = sanitizeIdentifierForAgent(relDisplayPath(report.projectRoot, p.filePath), 'file');
    lines.push(`- ${p.ruleId} [policy:${p.category}] ${rel}:${p.line}: ${p.summary}`);
    emitted += 1;
  }

  const remaining = totalCompat + totalPolicy - emitted;
  if (remaining > 0) {
    lines.push(`(+${remaining} additional findings; run \`versionguard check\` for full report)`);
  }

  const joined = lines.join('\n');
  return joined.length <= maxChars ? joined : `${joined.slice(0, maxChars - 3)}...`;
}
