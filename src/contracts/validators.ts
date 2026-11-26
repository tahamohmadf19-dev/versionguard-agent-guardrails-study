import type {
  ClaudeHookStdinPayload,
  CompatibilityRule,
  Result,
  VersionGuardConfig,
  VersionGuardError
} from './types.js';

const SAFE_SYMBOL_RE = /^[A-Za-z0-9_.$@/+-]{1,120}$/;
// Matches ANSI CSI/OSC escape sequences to prevent terminal spoofing in human CLI output
const ANSI_ESCAPE_RE = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1B\\))/g;

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function err<T = never>(error: VersionGuardError): Result<T> {
  return { ok: false, error };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function isSafeStructuredIdentifier(value: string): boolean {
  return SAFE_SYMBOL_RE.test(value);
}

export function sanitizeIdentifierForAgent(value: string | null | undefined, fallback = 'unknown'): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (SAFE_SYMBOL_RE.test(trimmed)) {
    return trimmed;
  }
  const stripped = trimmed.replace(/[^A-Za-z0-9_.$@/+-]/g, '').slice(0, 80);
  return stripped.length > 0 ? stripped : fallback;
}

export function stripTerminalControlChars(text: string): string {
  return text.replace(ANSI_ESCAPE_RE, '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

export function validateVersionGuardConfig(raw: unknown): Result<VersionGuardConfig> {
  if (!isRecord(raw)) {
    return err({ code: 'INVALID_CONFIG', message: 'Configuration root must be a JSON object.' });
  }

  const allowedTopKeys = new Set([
    'baseline',
    'enforcePolicy',
    'ignorePaths',
    'exceptions',
    'maxFileBytes',
    'maxFiles'
  ]);
  for (const key of Object.keys(raw)) {
    if (!allowedTopKeys.has(key)) {
      return err({ code: 'INVALID_CONFIG', message: `Unknown configuration key: ${key}` });
    }
  }

  if (raw.baseline !== undefined && typeof raw.baseline !== 'string') {
    return err({ code: 'INVALID_CONFIG', message: 'Config "baseline" must be a string.' });
  }
  if (raw.enforcePolicy !== undefined && typeof raw.enforcePolicy !== 'boolean') {
    return err({ code: 'INVALID_CONFIG', message: 'Config "enforcePolicy" must be a boolean.' });
  }
  if (raw.ignorePaths !== undefined && !isStringArray(raw.ignorePaths)) {
    return err({ code: 'INVALID_CONFIG', message: 'Config "ignorePaths" must be an array of strings.' });
  }
  if (
    raw.maxFileBytes !== undefined &&
    (typeof raw.maxFileBytes !== 'number' || !Number.isInteger(raw.maxFileBytes) || raw.maxFileBytes < 1024)
  ) {
    return err({ code: 'INVALID_CONFIG', message: 'Config "maxFileBytes" must be an integer >= 1024.' });
  }
  if (
    raw.maxFiles !== undefined &&
    (typeof raw.maxFiles !== 'number' || !Number.isInteger(raw.maxFiles) || raw.maxFiles < 1)
  ) {
    return err({ code: 'INVALID_CONFIG', message: 'Config "maxFiles" must be a positive integer.' });
  }

  let exceptions: VersionGuardConfig['exceptions'];
  if (raw.exceptions !== undefined) {
    if (!isRecord(raw.exceptions)) {
      return err({ code: 'INVALID_CONFIG', message: 'Config "exceptions" must be an object.' });
    }
    const { allowedDependencyChanges, allowedBypassFiles, allowedRuleIds } = raw.exceptions;
    if (allowedDependencyChanges !== undefined && !isStringArray(allowedDependencyChanges)) {
      return err({ code: 'INVALID_CONFIG', message: 'exceptions.allowedDependencyChanges must be string[].' });
    }
    if (allowedBypassFiles !== undefined && !isStringArray(allowedBypassFiles)) {
      return err({ code: 'INVALID_CONFIG', message: 'exceptions.allowedBypassFiles must be string[].' });
    }
    if (allowedRuleIds !== undefined && !isStringArray(allowedRuleIds)) {
      return err({ code: 'INVALID_CONFIG', message: 'exceptions.allowedRuleIds must be string[].' });
    }
    exceptions = {
      ...(allowedDependencyChanges ? { allowedDependencyChanges } : {}),
      ...(allowedBypassFiles ? { allowedBypassFiles } : {}),
      ...(allowedRuleIds ? { allowedRuleIds } : {})
    };
  }

  return ok({
    ...(raw.baseline !== undefined ? { baseline: raw.baseline } : {}),
    ...(raw.enforcePolicy !== undefined ? { enforcePolicy: raw.enforcePolicy } : {}),
    ...(raw.ignorePaths !== undefined ? { ignorePaths: raw.ignorePaths } : {}),
    ...(exceptions !== undefined ? { exceptions } : {}),
    ...(raw.maxFileBytes !== undefined ? { maxFileBytes: raw.maxFileBytes } : {}),
    ...(raw.maxFiles !== undefined ? { maxFiles: raw.maxFiles } : {})
  });
}

export function validateClaudeHookPayload(raw: unknown): Result<ClaudeHookStdinPayload> {
  if (!isRecord(raw)) {
    return err({ code: 'INVALID_ARGS', message: 'Hook stdin payload must be a JSON object.' });
  }
  if (raw.hook_event_name !== undefined && typeof raw.hook_event_name !== 'string') {
    return err({ code: 'INVALID_ARGS', message: 'hook_event_name must be a string.' });
  }
  if (raw.tool_name !== undefined && typeof raw.tool_name !== 'string') {
    return err({ code: 'INVALID_ARGS', message: 'tool_name must be a string.' });
  }
  if (raw.cwd !== undefined && typeof raw.cwd !== 'string') {
    return err({ code: 'INVALID_ARGS', message: 'cwd must be a string.' });
  }
  if (raw.session_id !== undefined && typeof raw.session_id !== 'string') {
    return err({ code: 'INVALID_ARGS', message: 'session_id must be a string.' });
  }
  if (raw.tool_input !== undefined && !isRecord(raw.tool_input)) {
    return err({ code: 'INVALID_ARGS', message: 'tool_input must be an object.' });
  }

  return ok({
    ...(raw.hook_event_name !== undefined ? { hook_event_name: raw.hook_event_name } : {}),
    ...(raw.tool_name !== undefined ? { tool_name: raw.tool_name } : {}),
    ...(raw.tool_input !== undefined ? { tool_input: raw.tool_input } : {}),
    ...(raw.cwd !== undefined ? { cwd: raw.cwd } : {}),
    ...(raw.session_id !== undefined ? { session_id: raw.session_id } : {})
  });
}

export function validateCompatibilityRule(rule: CompatibilityRule): Result<CompatibilityRule> {
  if (!/^VG-[A-Z0-9]+-\d{3}$/.test(rule.ruleId)) {
    return err({ code: 'INVALID_CONFIG', message: `Invalid ruleId format: ${rule.ruleId}` });
  }
  if (!isSafeStructuredIdentifier(rule.runtimePackage)) {
    return err({ code: 'INVALID_CONFIG', message: `Invalid runtimePackage: ${rule.runtimePackage}` });
  }
  if (rule.applicableGenerations.length === 0) {
    return err({ code: 'INVALID_CONFIG', message: `Rule ${rule.ruleId} must specify applicableGenerations.` });
  }
  if (!rule.officialEvidenceUrl.startsWith('https://')) {
    return err({ code: 'INVALID_CONFIG', message: `Rule ${rule.ruleId} evidence URL must use https://.` });
  }
  return ok(rule);
}
