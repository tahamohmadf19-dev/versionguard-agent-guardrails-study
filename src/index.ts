export { TOOL_VERSION as VERSIONGUARD_VERSION, runAnalysis, loadProjectConfig } from './orchestrator/analyze.js';
export type { RunAnalysisOptions } from './orchestrator/analyze.js';
export * from './contracts/index.js';
export { inspectWorkspace } from './workspace/discovery.js';
export { CompatibilityRuleEngine, ZOD_COMPATIBILITY_RULES } from './rules/index.js';
export {
  collectGitBaselineContext,
  evaluateBaselinePolicies,
  saveSessionSnapshot,
  loadSessionSnapshot,
  clearSessionSnapshot
} from './policy/index.js';
export { formatHumanReport, formatBoundedAgentFeedback } from './diagnostics/formatter.js';
export {
  handleClaudePostToolUse,
  handleClaudePreToolUse,
  installClaudeIntegration,
  uninstallClaudeIntegration
} from './adapters/claude/adapter.js';
