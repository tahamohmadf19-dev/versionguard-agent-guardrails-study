import { describe, expect, it } from 'vitest';
import {
  isSafeStructuredIdentifier,
  sanitizeIdentifierForAgent,
  stripTerminalControlChars,
  validateClaudeHookPayload,
  validateCompatibilityRule,
  validateVersionGuardConfig
} from '../../src/contracts/index.js';
import { ZOD_COMPATIBILITY_RULES } from '../../src/rules/index.js';

describe('Core Contracts & Runtime Validators', () => {
  it('validates clean VersionGuardConfig and rejects unknown keys', () => {
    const valid = validateVersionGuardConfig({
      baseline: 'HEAD',
      enforcePolicy: false,
      maxFileBytes: 1024 * 1024,
      exceptions: { allowedDependencyChanges: ['zod'] }
    });
    expect(valid.ok).toBe(true);

    const invalid = validateVersionGuardConfig({ unknownFlag: true });
    expect(invalid.ok).toBe(false);
  });

  it('validates Claude Hook stdin payloads strictly', () => {
    expect(validateClaudeHookPayload({ tool_name: 'Edit', tool_input: { file_path: 'src/a.ts' } }).ok).toBe(true);
    expect(validateClaudeHookPayload('not-an-object').ok).toBe(false);
    expect(validateClaudeHookPayload({ tool_name: 123 }).ok).toBe(false);
  });

  it('validates all built-in Zod compatibility rules against schema', () => {
    expect(ZOD_COMPATIBILITY_RULES.length).toBeGreaterThanOrEqual(10);
    for (const rule of ZOD_COMPATIBILITY_RULES) {
      const checked = validateCompatibilityRule(rule);
      expect(checked.ok, `Rule ${rule.ruleId} failed validation`).toBe(true);
    }
  });

  it('sanitizes identifiers and strips ANSI escape sequences', () => {
    expect(isSafeStructuredIdentifier('ZodError.errors')).toBe(true);
    expect(isSafeStructuredIdentifier('foo; rm -rf /')).toBe(false);
    expect(sanitizeIdentifierForAgent('foo; rm -rf /')).toBe('foorm-rf/');
    expect(stripTerminalControlChars('\x1b[31mRED\x1b[0m text')).toBe('RED text');
  });
});
