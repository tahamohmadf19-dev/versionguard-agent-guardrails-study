import type { CompatibilityRule } from '../contracts/index.js';

export const ZOD_COMPATIBILITY_RULES: readonly CompatibilityRule[] = [
  {
    ruleId: 'VG-ZOD-001',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4', 'v4-mini'],
    match: {
      eventKind: 'missing_member',
      receiverTypeName: 'ZodError|$ZodError',
      symbolName: 'errors'
    },
    category: 'incompatible_api',
    severity: 'error',
    summaryTemplate: 'ZodError.errors was removed in Zod v4.',
    replacementTemplate: 'Use error.issues instead of error.errors.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation:
      'In Zod v3, ZodError exposed `.errors` as an alias for `.issues`. Zod v4 dropped `.errors`; code targeting the v4 API generation must read `.issues`.',
    badExample: 'if (!result.success) { console.log(result.error.errors); }',
    goodExample: 'if (!result.success) { console.log(result.error.issues); }'
  },
  {
    ruleId: 'VG-ZOD-002',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4', 'v4-mini'],
    match: {
      eventKind: 'signature_mismatch',
      symbolName: '*',
      propertyName: 'required_error'
    },
    category: 'incompatible_api',
    severity: 'error',
    summaryTemplate: 'Schema option `required_error` was removed in Zod v4.',
    replacementTemplate: 'Use the unified `error` parameter: `{ error: (issue) => issue.input === undefined ? "Required" : "Invalid" }`.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation:
      'Zod v4 replaced `required_error`, `invalid_type_error`, and `errorMap` with a single unified `error` customization option.',
    badExample: 'z.string({ required_error: "Name is required" })',
    goodExample: 'z.string({ error: (issue) => issue.input === undefined ? "Name is required" : "Must be a string" })'
  },
  {
    ruleId: 'VG-ZOD-003',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4', 'v4-mini'],
    match: {
      eventKind: 'signature_mismatch',
      symbolName: '*',
      propertyName: 'invalid_type_error'
    },
    category: 'incompatible_api',
    severity: 'error',
    summaryTemplate: 'Schema option `invalid_type_error` was removed in Zod v4.',
    replacementTemplate: 'Use the unified `error` parameter: `{ error: "Expected a valid type" }` or an issue callback.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation:
      'Zod v4 removed `invalid_type_error` in favor of the unified `error` parameter on schema constructors.',
    badExample: 'z.number({ invalid_type_error: "Must be a number" })',
    goodExample: 'z.number({ error: "Must be a number" })'
  },
  {
    ruleId: 'VG-ZOD-004',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4', 'v4-mini'],
    match: {
      eventKind: 'deprecated_symbol',
      receiverTypeName: 'ZodError|$ZodError',
      symbolName: 'flatten'
    },
    category: 'deprecated_supported',
    severity: 'warning',
    summaryTemplate: 'ZodError.flatten() is deprecated in Zod v4.',
    replacementTemplate: 'Use top-level `z.flattenError(error)` instead of `error.flatten()`.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation:
      'Instance formatting helpers on ZodError are deprecated in Zod v4 in favor of tree-shakable top-level helpers.',
    badExample: 'const flat = result.error.flatten();',
    goodExample: 'const flat = z.flattenError(result.error);'
  },
  {
    ruleId: 'VG-ZOD-005',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4', 'v4-mini'],
    match: {
      eventKind: 'deprecated_symbol',
      receiverTypeName: 'ZodError|$ZodError',
      symbolName: 'format'
    },
    category: 'deprecated_supported',
    severity: 'warning',
    summaryTemplate: 'ZodError.format() is deprecated in Zod v4.',
    replacementTemplate: 'Use top-level `z.treeifyError(error)` instead of `error.format()`.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation:
      'ZodError.format() is deprecated in Zod v4; use `z.treeifyError(error)` or `z.prettifyError(error)`.',
    badExample: 'const formatted = result.error.format();',
    goodExample: 'const formatted = z.treeifyError(result.error);'
  },
  {
    ruleId: 'VG-ZOD-006',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4'],
    match: {
      eventKind: 'deprecated_symbol',
      receiverTypeName: 'ZodString',
      symbolName: 'email|uuid|url|datetime|ip|cidr|ulid|cuid|cuid2|emoji|base64'
    },
    category: 'modernization_advisory',
    severity: 'warning',
    summaryTemplate: 'Chained string format method on ZodString is deprecated in Zod v4.',
    replacementTemplate: 'Use top-level string format helpers such as `z.email()`, `z.uuid()`, or `z.url()`.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation:
      'Zod v4 promotes top-level format schemas (`z.email()`, `z.uuid()`, `z.url()`) for better tree-shaking while deprecating chained methods on `z.string()`.',
    badExample: 'const Email = z.string().email();',
    goodExample: 'const Email = z.email();'
  },
  {
    ruleId: 'VG-ZOD-007',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4', 'v4-mini'],
    match: {
      eventKind: 'missing_member',
      receiverTypeName: 'ZodObject|$ZodObject',
      symbolName: 'deepPartial'
    },
    category: 'incompatible_api',
    severity: 'error',
    summaryTemplate: 'ZodObject.deepPartial() was removed in Zod v4.',
    replacementTemplate: 'Apply `.partial()` explicitly to nested object schemas instead of calling `.deepPartial()`.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation:
      '`.deepPartial()` was removed in Zod v4 because recursive partial types were frequently unsound and expensive to type-check.',
    badExample: 'const Patch = UserSchema.deepPartial();',
    goodExample: 'const Patch = UserSchema.partial(); // and apply .partial() on nested sub-schemas'
  },
  {
    ruleId: 'VG-ZOD-008',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4', 'v4-mini'],
    match: {
      eventKind: 'missing_member',
      receiverTypeName: 'ZodObject|$ZodObject',
      symbolName: 'nonstrict'
    },
    category: 'incompatible_api',
    severity: 'error',
    summaryTemplate: 'ZodObject.nonstrict() was removed in Zod v4.',
    replacementTemplate: 'Use `z.object(...)` (strips unknown keys by default) or `z.looseObject(...)` to allow extra keys.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation: '`.nonstrict()` was removed in Zod v4; use `z.object()` or `z.looseObject()`.',
    badExample: 'const Loose = z.object({ a: z.string() }).nonstrict();',
    goodExample: 'const Loose = z.looseObject({ a: z.string() });'
  },
  {
    ruleId: 'VG-ZOD-009',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4', 'v4-mini'],
    match: {
      eventKind: 'signature_mismatch',
      symbolName: 'record'
    },
    category: 'incompatible_api',
    severity: 'error',
    summaryTemplate: 'Single-argument z.record(valueSchema) was removed in Zod v4.',
    replacementTemplate: 'Pass both key and value schemas: `z.record(z.string(), valueSchema)`.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation:
      'Zod v4 requires explicit key and value schemas in `z.record(keySchema, valueSchema)` instead of the single-argument shorthand.',
    badExample: 'const Dict = z.record(z.number());',
    goodExample: 'const Dict = z.record(z.string(), z.number());'
  },
  {
    ruleId: 'VG-ZOD-010',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4', 'v4-mini'],
    match: {
      eventKind: 'deprecated_symbol',
      symbolName: 'nativeEnum'
    },
    category: 'deprecated_supported',
    severity: 'warning',
    summaryTemplate: 'z.nativeEnum() is deprecated in Zod v4.',
    replacementTemplate: 'Use `z.enum(MyEnum)` directly instead of `z.nativeEnum(MyEnum)`.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation: 'In Zod v4, `z.enum()` directly accepts native TypeScript enums and `as const` objects.',
    badExample: 'const RoleSchema = z.nativeEnum(Role);',
    goodExample: 'const RoleSchema = z.enum(Role);'
  },
  {
    ruleId: 'VG-ZOD-011',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4'],
    match: {
      eventKind: 'deprecated_symbol',
      receiverTypeName: 'ZodObject',
      symbolName: 'merge'
    },
    category: 'deprecated_supported',
    severity: 'warning',
    summaryTemplate: 'ZodObject.merge() is deprecated in Zod v4.',
    replacementTemplate: 'Use `baseSchema.extend(otherSchema.shape)` instead of `baseSchema.merge(otherSchema)`.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation: 'Zod v4 deprecates `.merge()` on ZodObject in favor of `.extend(other.shape)` for simpler type inference.',
    badExample: 'const Combined = A.merge(B);',
    goodExample: 'const Combined = A.extend(B.shape);'
  },
  {
    ruleId: 'VG-ZOD-012',
    runtimePackage: 'zod',
    versionRange: '>=3.25.0',
    applicableGenerations: ['v4'],
    match: {
      eventKind: 'call_expression_pattern',
      receiverTypeName: 'ZodObject|$ZodObject',
      symbolName: 'strict|passthrough'
    },
    category: 'modernization_advisory',
    severity: 'warning',
    summaryTemplate: 'Chained ZodObject.strict() / .passthrough() has a preferred top-level equivalent in Zod v4.',
    replacementTemplate: 'Prefer top-level `z.strictObject(...)` or `z.looseObject(...)` in Zod v4.',
    officialEvidenceUrl: 'https://zod.dev/v4/changelog',
    explanation:
      'Zod v4 provides dedicated `z.strictObject()` and `z.looseObject()` constructors instead of chaining `.strict()` or `.passthrough()`.',
    badExample: 'const StrictUser = z.object({ id: z.string() }).strict();',
    goodExample: 'const StrictUser = z.strictObject({ id: z.string() });'
  }
];
