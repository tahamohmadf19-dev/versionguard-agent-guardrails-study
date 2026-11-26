import semver from 'semver';
import type {
  CompatibilityDiagnostic,
  CompatibilityRule,
  SemanticIssueEvent
} from '../contracts/index.js';
import { sanitizeIdentifierForAgent, validateCompatibilityRule } from '../contracts/index.js';
import { ZOD_COMPATIBILITY_RULES } from './zod-pack.js';

function matchesAlternation(pattern: string, actual: string | null | undefined): boolean {
  if (pattern === '*') return true;
  if (!actual) return false;
  const parts = pattern.split('|');
  return parts.some((p) => p === actual);
}

export class CompatibilityRuleEngine {
  private readonly rules: readonly CompatibilityRule[];

  constructor(customRules?: readonly CompatibilityRule[]) {
    const rawRules = customRules ?? ZOD_COMPATIBILITY_RULES;
    for (const rule of rawRules) {
      const checked = validateCompatibilityRule(rule);
      if (!checked.ok) {
        throw new Error(checked.error.message);
      }
    }
    this.rules = rawRules;
  }

  getSupportedPackNames(): readonly string[] {
    return [...new Set(this.rules.map((r) => r.runtimePackage))].sort();
  }

  getAllRules(): readonly CompatibilityRule[] {
    return this.rules;
  }

  findRuleById(ruleId: string): CompatibilityRule | undefined {
    return this.rules.find((r) => r.ruleId === ruleId);
  }

  evaluate(
    events: readonly SemanticIssueEvent[],
    allowedRuleIds?: readonly string[]
  ): {
    diagnostics: CompatibilityDiagnostic[];
    unmatchedEventsCount: number;
  } {
    const allowedSet = new Set(allowedRuleIds ?? []);
    const diagnostics: CompatibilityDiagnostic[] = [];
    let unmatchedEventsCount = 0;

    for (const ev of events) {
      // AMEND-006: Never fire reviewed compatibility diagnostics without verified provenance
      if (ev.provenance.status !== 'resolved' || !ev.provenance.runtimePackage) {
        unmatchedEventsCount += 1;
        continue;
      }

      const installedVer = ev.provenance.installedVersion ?? ev.provenance.declarationVersion;
      const matchedRule = this.rules.find((rule) => {
        if (rule.runtimePackage !== ev.provenance.runtimePackage) return false;
        if (!rule.applicableGenerations.includes(ev.provenance.apiGeneration)) return false;
        if (installedVer && !semver.satisfies(installedVer, rule.versionRange, { includePrerelease: true })) {
          return false;
        }
        if (rule.match.eventKind !== ev.kind) return false;
        if (rule.match.receiverTypeName && !matchesAlternation(rule.match.receiverTypeName, ev.receiverTypeName)) {
          return false;
        }
        if (!matchesAlternation(rule.match.symbolName, ev.symbolName)) return false;
        if (rule.match.propertyName && !matchesAlternation(rule.match.propertyName, ev.propertyName)) {
          return false;
        }
        return true;
      });

      if (matchedRule) {
        if (allowedSet.has(matchedRule.ruleId)) continue;
        diagnostics.push({
          diagnosticId: `${matchedRule.ruleId}@${ev.filePath}:${ev.line}:${ev.column}`,
          channel: 'compatibility',
          ruleId: matchedRule.ruleId,
          category: matchedRule.category,
          severity: matchedRule.severity,
          filePath: ev.filePath,
          line: ev.line,
          column: ev.column,
          symbolName: sanitizeIdentifierForAgent(ev.propertyName ?? ev.symbolName),
          receiverTypeName: ev.receiverTypeName ? sanitizeIdentifierForAgent(ev.receiverTypeName) : null,
          provenance: ev.provenance,
          summary: matchedRule.summaryTemplate,
          recommendedReplacement: matchedRule.replacementTemplate,
          officialEvidenceUrl: matchedRule.officialEvidenceUrl
        });
        continue;
      }

      // Structured fallback ONLY for verified TypeScript @deprecated symbols (TS6385/TS6387)
      // NEVER infer a removed-API diagnostic from an unreviewed TS2339 typo (AMEND-006)
      if (ev.kind === 'deprecated_symbol' && !allowedSet.has('VG-COMPAT-DEP')) {
        const pkg = sanitizeIdentifierForAgent(ev.provenance.runtimePackage);
        const ver = sanitizeIdentifierForAgent(installedVer, 'unknown');
        const sym = sanitizeIdentifierForAgent(ev.symbolName);
        diagnostics.push({
          diagnosticId: `VG-COMPAT-DEP@${ev.filePath}:${ev.line}:${ev.column}`,
          channel: 'compatibility',
          ruleId: 'VG-COMPAT-DEP',
          category: 'deprecated_supported',
          severity: 'warning',
          filePath: ev.filePath,
          line: ev.line,
          column: ev.column,
          symbolName: sym,
          receiverTypeName: ev.receiverTypeName ? sanitizeIdentifierForAgent(ev.receiverTypeName) : null,
          provenance: ev.provenance,
          summary: `Symbol \`${sym}\` from \`${pkg}@${ver}\` is marked deprecated in installed type declarations.`,
          recommendedReplacement: null,
          officialEvidenceUrl: null
        });
        continue;
      }

      unmatchedEventsCount += 1;
    }

    return { diagnostics, unmatchedEventsCount };
  }
}
