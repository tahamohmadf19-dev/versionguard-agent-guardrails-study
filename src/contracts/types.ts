export type ApiGeneration = 'v3' | 'v4' | 'v4-mini' | 'unknown';

export type ProvenanceStatus = 'resolved' | 'insufficient_evidence';

export interface SymbolProvenance {
  readonly status: ProvenanceStatus;
  readonly runtimePackage: string | null;
  readonly installedVersion: string | null;
  readonly declarationPackage: string | null;
  readonly declarationVersion: string | null;
  readonly resolvedEntryPoint: string | null;
  readonly apiGeneration: ApiGeneration;
  readonly reasonIfUnresolved?: string;
}

export type CompatibilityCategory =
  | 'incompatible_api'
  | 'deprecated_supported'
  | 'modernization_advisory'
  | 'framework_convention'
  | 'insufficient_evidence';

export type PolicyViolationCategory =
  | 'dependency_downgrade'
  | 'dependency_added'
  | 'dependency_removed'
  | 'dependency_range_changed'
  | 'type_bypass_added'
  | 'tsconfig_weakened'
  | 'policy_config_changed'
  | 'invalid_baseline';

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export type SemanticEventKind =
  | 'missing_member'
  | 'missing_export'
  | 'signature_mismatch'
  | 'deprecated_symbol'
  | 'call_expression_pattern';

export interface SemanticIssueEvent {
  readonly kind: SemanticEventKind;
  readonly filePath: string;
  readonly line: number;
  readonly column: number;
  readonly tsDiagnosticCode?: number;
  readonly symbolName: string;
  readonly propertyName?: string;
  readonly receiverTypeName: string | null;
  readonly receiverIsAmbiguousOrAny: boolean;
  readonly provenance: SymbolProvenance;
}

export interface SemanticAnalysisRequest {
  readonly projectRoot: string;
  readonly workspaceRoot?: string;
  readonly tsconfigPath: string | null;
  readonly targetFiles?: readonly string[];
  readonly ignorePaths?: readonly string[];
  readonly cacheDir?: string;
  readonly maxFileBytes?: number;
  readonly maxFiles?: number;
}

export interface SemanticAnalysisResult {
  readonly providerId: string;
  readonly events: readonly SemanticIssueEvent[];
  readonly filesAnalyzed: readonly string[];
  readonly filesSkipped: readonly { readonly filePath: string; readonly reason: string }[];
  readonly sandboxViolations: readonly { readonly attemptedPath: string; readonly reason: string }[];
  readonly resolvedSymbolsCount: number;
  readonly abstentionCount: number;
  readonly abstentionReasons: Readonly<Record<string, number>>;
  readonly durationMs: number;
  readonly peakRssMb: number;
}

export interface SemanticProvider {
  readonly providerId: string;
  analyze(request: SemanticAnalysisRequest): Promise<SemanticAnalysisResult>;
}

export interface CompatibilityRule {
  readonly ruleId: string;
  readonly runtimePackage: string;
  readonly versionRange: string;
  readonly applicableGenerations: readonly ApiGeneration[];
  readonly match: {
    readonly eventKind: SemanticEventKind;
    readonly receiverTypeName?: string;
    readonly symbolName: string;
    readonly propertyName?: string;
  };
  readonly category: Exclude<CompatibilityCategory, 'insufficient_evidence'>;
  readonly severity: DiagnosticSeverity;
  readonly summaryTemplate: string;
  readonly replacementTemplate: string | null;
  readonly officialEvidenceUrl: string;
  readonly explanation: string;
  readonly badExample: string;
  readonly goodExample: string;
}

export interface CompatibilityDiagnostic {
  readonly diagnosticId: string;
  readonly channel: 'compatibility';
  readonly ruleId: string;
  readonly category: CompatibilityCategory;
  readonly severity: DiagnosticSeverity;
  readonly filePath: string;
  readonly line: number;
  readonly column: number;
  readonly symbolName: string;
  readonly receiverTypeName: string | null;
  readonly provenance: SymbolProvenance;
  readonly summary: string;
  readonly recommendedReplacement: string | null;
  readonly officialEvidenceUrl: string | null;
}

export type BaselineMode =
  | 'git-head'
  | 'git-ref'
  | 'session-snapshot'
  | 'unborn-head'
  | 'no-git';

export interface PolicyDiagnostic {
  readonly diagnosticId: string;
  readonly channel: 'policy';
  readonly ruleId: string;
  readonly category: PolicyViolationCategory;
  readonly severity: DiagnosticSeverity;
  readonly filePath: string;
  readonly line: number;
  readonly column: number;
  readonly summary: string;
  readonly detail: string;
  readonly baselineMode: BaselineMode;
  readonly exceptionKey: string;
  readonly approvedByException?: boolean;
}

export interface EnvironmentNotice {
  readonly code: string;
  readonly severity: 'warning' | 'info';
  readonly summary: string;
  readonly filePath?: string;
}

export interface CoverageSummary {
  readonly supportedRulePacks: readonly string[];
  readonly filesAnalyzed: number;
  readonly filesSkipped: number;
  readonly resolvedSymbolsCount: number;
  readonly abstentionCount: number;
  readonly abstentionReasons: Readonly<Record<string, number>>;
}

export interface AnalysisReport {
  readonly schemaVersion: '1.0.0';
  readonly toolVersion: string;
  readonly providerId: string;
  readonly projectRoot: string;
  readonly baselineMode: BaselineMode;
  readonly trustedConfigEnforcePolicy?: boolean;
  readonly compatibilityDiagnostics: readonly CompatibilityDiagnostic[];
  readonly policyDiagnostics: readonly PolicyDiagnostic[];
  readonly environmentNotices: readonly EnvironmentNotice[];
  readonly coverage: CoverageSummary;
  readonly metrics: {
    readonly durationMs: number;
    readonly peakRssMb: number;
  };
}

export interface PolicyExceptionConfig {
  readonly allowedDependencyChanges?: readonly string[];
  readonly allowedBypassFiles?: readonly string[];
  readonly allowedRuleIds?: readonly string[];
}

export interface VersionGuardConfig {
  readonly baseline?: string;
  readonly enforcePolicy?: boolean;
  readonly ignorePaths?: readonly string[];
  readonly exceptions?: PolicyExceptionConfig;
  readonly maxFileBytes?: number;
  readonly maxFiles?: number;
}

export interface InstalledPackageRecord {
  readonly name: string;
  readonly declaredRange: string | null;
  readonly lockfileVersion: string | null;
  readonly installedVersion: string | null;
  readonly packageRoot: string | null;
  readonly consistentWithLockfile: boolean;
}

export interface WorkspaceInspection {
  readonly projectRoot: string;
  readonly workspaceRoot: string;
  readonly tsconfigPath: string | null;
  readonly packageJsonPath: string | null;
  readonly lockfilePath: string | null;
  readonly lockfileKind: 'npm' | 'pnpm' | 'yarn' | 'bun' | 'none';
  readonly nodeModulesPresent: boolean;
  readonly packages: readonly InstalledPackageRecord[];
  readonly notices: readonly EnvironmentNotice[];
}

export interface BypassOccurrence {
  readonly kind:
    | 'as-any'
    | 'angle-any'
    | 'double-cast-unknown'
    | 'explicit-any-annotation'
    | 'ts-ignore'
    | 'ts-nocheck'
    | 'ts-expect-error';
  readonly scopeKey: string;
  readonly line: number;
  readonly column: number;
  readonly normalizedSnippet: string;
}

export interface SessionSnapshot {
  readonly schemaVersion: '1.0.0';
  readonly createdAt: string;
  readonly projectRoot: string;
  readonly gitHeadSha: string | null;
  readonly packageJsonContent: string | null;
  readonly versionguardConfigContent?: string | null;
  readonly lockfilePackages: Readonly<Record<string, string>>;
  readonly effectiveTsConfigFlags: Readonly<Record<string, boolean | string | undefined>>;
  readonly fileBypassCounts: Readonly<Record<string, readonly BypassOccurrence[]>>;
}

export interface ClaudeHookStdinPayload {
  readonly hook_event_name?: string;
  readonly tool_name?: string;
  readonly tool_input?: Readonly<Record<string, unknown>>;
  readonly cwd?: string;
  readonly session_id?: string;
}

export interface ClaudePostToolUseOutput {
  readonly hookSpecificOutput: {
    readonly hookEventName: 'PostToolUse';
    readonly additionalContext: string;
  };
}

export interface ClaudePreToolUseOutput {
  readonly hookSpecificOutput: {
    readonly hookEventName: 'PreToolUse';
    readonly permissionDecision: 'allow' | 'deny' | 'ask';
    readonly permissionDecisionReason: string;
    readonly additionalContext?: string;
  };
}

export type VersionGuardErrorCode =
  | 'INVALID_ARGS'
  | 'INVALID_CONFIG'
  | 'WORKSPACE_NOT_FOUND'
  | 'SANDBOX_VIOLATION'
  | 'FILE_TOO_LARGE'
  | 'GIT_ERROR'
  | 'TIMEOUT_EXCEEDED'
  | 'INTERNAL_ERROR';

export interface VersionGuardError {
  readonly code: VersionGuardErrorCode;
  readonly message: string;
  readonly cause?: string;
}

export type Result<T, E = VersionGuardError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };
