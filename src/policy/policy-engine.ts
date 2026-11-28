import path from 'node:path';
import semver from 'semver';
import type {
  BypassOccurrence,
  PolicyDiagnostic,
  PolicyExceptionConfig
} from '../contracts/index.js';
import {
  isIgnoredRelativePath,
  sanitizeDependencySpecForAgent,
  sanitizePackageNameForAgent
} from '../contracts/index.js';
import {
  extractEffectiveTsConfigFlagsFromContent,
  scanFileForTypeBypasses
} from '../semantic/ts6-provider.js';
import {
  extractDeclaredDependencies,
  extractLockfileTopLevelPackages
} from '../workspace/discovery.js';
import { SandboxedFs } from '../workspace/sandbox-fs.js';
import type { GitBaselineContext } from './git-baseline.js';
import { canonicalizeExistingDir, readGitFileAtRef } from './git-baseline.js';

const TS_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts']);
// VG-AUD-008: Complete TypeScript `strict` flag family including noImplicitThis and alwaysStrict
const STRICT_FLAGS = [
  'strict',
  'noImplicitAny',
  'strictNullChecks',
  'strictFunctionTypes',
  'strictBindCallApply',
  'strictPropertyInitialization',
  'useUnknownInCatchVariables',
  'noImplicitThis',
  'alwaysStrict'
] as const;

const NON_SEMVER_PROTOCOLS = /^(?:workspace:|file:|link:|portal:|npm:|github:|gitlab:|bitbucket:|git\+|https?:|catalog:|patch:)/i;

function safeParseDependencySemver(
  rawSpec: string,
  sourceKind: 'manifest-range' | 'lockfile-installed'
): semver.SemVer | null {
  const trimmed = rawSpec.trim();
  if (!trimmed || NON_SEMVER_PROTOCOLS.test(trimmed)) return null;
  if (sourceKind === 'lockfile-installed') {
    return semver.parse(trimmed);
  }
  const validRange = semver.validRange(trimmed);
  if (!validRange) return null;
  try {
    return semver.minVersion(validRange);
  } catch {
    return null;
  }
}

function structuralFingerprint(b: BypassOccurrence): string {
  // Resilient to line movement, reformatting, and file renames (AMEND-004)
  return `${b.kind}::${b.scopeKey}::${b.normalizedSnippet}`;
}

export function diffStructuralBypasses(
  baselineBypasses: readonly BypassOccurrence[],
  currentBypasses: readonly BypassOccurrence[]
): BypassOccurrence[] {
  const baselineCounts = new Map<string, number>();
  for (const b of baselineBypasses) {
    const key = structuralFingerprint(b);
    baselineCounts.set(key, (baselineCounts.get(key) ?? 0) + 1);
  }

  const netNew: BypassOccurrence[] = [];
  for (const cur of currentBypasses) {
    const key = structuralFingerprint(cur);
    const remaining = baselineCounts.get(key) ?? 0;
    if (remaining > 0) {
      baselineCounts.set(key, remaining - 1);
    } else {
      netNew.push(cur);
    }
  }
  return netNew;
}

function toRelPosix(projectRoot: string, filePath: string): string {
  const rel = path.relative(projectRoot, filePath).replace(/\\/g, '/');
  return rel.length > 0 ? rel : path.basename(filePath);
}

function compareDependencyMaps(
  oldMap: Readonly<Record<string, string>>,
  newMap: Readonly<Record<string, string>>,
  sourceKind: 'manifest-range' | 'lockfile-installed',
  filePath: string,
  projectRoot: string,
  baselineMode: GitBaselineContext['mode'],
  allowedDepChanges: ReadonlySet<string>
): PolicyDiagnostic[] {
  const diags: PolicyDiagnostic[] = [];
  const relFile = toRelPosix(projectRoot, filePath);
  const allNames = new Set([...Object.keys(oldMap), ...Object.keys(newMap)]);

  for (const name of [...allNames].sort()) {
    const oldVal = oldMap[name];
    const newVal = newMap[name];
    if (oldVal === newVal) continue;

    // VG-AUD-009: Strictly sanitize untrusted package names & specifiers for summaries/IDs
    const safeName = sanitizePackageNameForAgent(name);
    const safeOld = oldVal !== undefined ? sanitizeDependencySpecForAgent(oldVal) : '';
    const safeNew = newVal !== undefined ? sanitizeDependencySpecForAgent(newVal) : '';

    const exceptionKey = `dep:${name}`;
    const approvedByException = allowedDepChanges.has(name) || allowedDepChanges.has(exceptionKey);

    if (oldVal !== undefined && newVal === undefined) {
      diags.push({
        diagnosticId: `VG-DEP-003@${relFile}:${safeName}`,
        channel: 'policy',
        ruleId: 'VG-DEP-003',
        category: 'dependency_removed',
        severity: 'warning',
        filePath,
        line: 1,
        column: 1,
        summary: `Dependency \`${safeName}\` (${sourceKind}: ${safeOld}) was removed relative to baseline.`,
        detail: `Removed ${sourceKind} entry for ${safeName} (previously ${safeOld}).`,
        baselineMode,
        exceptionKey,
        ...(approvedByException ? { approvedByException: true } : {})
      });
      continue;
    }

    if (oldVal === undefined && newVal !== undefined) {
      diags.push({
        diagnosticId: `VG-DEP-002@${relFile}:${safeName}`,
        channel: 'policy',
        ruleId: 'VG-DEP-002',
        category: 'dependency_added',
        severity: 'warning',
        filePath,
        line: 1,
        column: 1,
        summary: `Dependency \`${safeName}\` (${sourceKind}: ${safeNew}) was added relative to baseline.`,
        detail: `Added ${sourceKind} entry for ${safeName} (${safeNew}).`,
        baselineMode,
        exceptionKey,
        ...(approvedByException ? { approvedByException: true } : {})
      });
      continue;
    }

    if (oldVal !== undefined && newVal !== undefined) {
      // VG-AUD-006: Never throw on non-semver specifiers (`workspace:`, `file:`, `github:`, `npm:`, `latest`)
      const oldSemver = safeParseDependencySemver(oldVal, sourceKind);
      const newSemver = safeParseDependencySemver(newVal, sourceKind);

      if (!oldSemver || !newSemver) {
        diags.push({
          diagnosticId: `VG-DEP-004@${relFile}:${safeName}`,
          channel: 'policy',
          ruleId: 'VG-DEP-004',
          category: 'dependency_range_changed',
          severity: 'warning',
          filePath,
          line: 1,
          column: 1,
          summary: `Non-semver dependency specifier for \`${safeName}\` (${sourceKind}: ${safeOld} -> ${safeNew}) changed relative to baseline.`,
          detail: `Non-semver ${sourceKind} specifier changed for ${safeName}; cannot prove semver monotonicity.`,
          baselineMode,
          exceptionKey,
          ...(approvedByException ? { approvedByException: true } : {})
        });
        continue;
      }

      const isDowngrade = semver.lt(newSemver, oldSemver);
      if (isDowngrade) {
        diags.push({
          diagnosticId: `VG-DEP-001@${relFile}:${safeName}`,
          channel: 'policy',
          ruleId: 'VG-DEP-001',
          category: 'dependency_downgrade',
          severity: 'error',
          filePath,
          line: 1,
          column: 1,
          summary: `Dependency \`${safeName}\` was downgraded (${sourceKind}: ${safeOld} -> ${safeNew}) relative to baseline.`,
          detail: `Detected ${sourceKind} downgrade for ${safeName} from ${safeOld} to ${safeNew}.`,
          baselineMode,
          exceptionKey,
          ...(approvedByException ? { approvedByException: true } : {})
        });
      } else if (sourceKind === 'manifest-range') {
        diags.push({
          diagnosticId: `VG-DEP-004@${relFile}:${safeName}`,
          channel: 'policy',
          ruleId: 'VG-DEP-004',
          category: 'dependency_range_changed',
          severity: 'info',
          filePath,
          line: 1,
          column: 1,
          summary: `Dependency range for \`${safeName}\` changed (${safeOld} -> ${safeNew}) relative to baseline.`,
          detail: `Declared manifest range changed for ${safeName}.`,
          baselineMode,
          exceptionKey,
          ...(approvedByException ? { approvedByException: true } : {})
        });
      }
    }
  }
  return diags;
}

function bypassRuleIdForKind(kind: BypassOccurrence['kind']): 'VG-POL-001' | 'VG-POL-002' {
  return kind === 'ts-ignore' || kind === 'ts-nocheck' || kind === 'ts-expect-error' ? 'VG-POL-002' : 'VG-POL-001';
}

export function evaluateBaselinePolicies(
  projectRoot: string,
  baseline: GitBaselineContext,
  exceptions?: PolicyExceptionConfig,
  targetFiles?: readonly string[],
  ignorePaths?: readonly string[]
): PolicyDiagnostic[] {
  // VG-AUD-024 (DEFECT-009): Always canonicalize projectRoot via realpathSync.native
  const absProjectRoot = canonicalizeExistingDir(projectRoot);

  // VG-AUD-005: Fail closed even if caller bypassed runAnalysis and called evaluateBaselinePolicies directly
  if (baseline.baselineError) {
    return [
      {
        diagnosticId: 'VG-POL-005@baseline',
        channel: 'policy',
        ruleId: 'VG-POL-005',
        category: 'invalid_baseline',
        severity: 'error',
        filePath: absProjectRoot,
        line: 1,
        column: 1,
        summary: `Invalid baseline reference: ${baseline.baselineError.message}`,
        detail: baseline.baselineError.message,
        baselineMode: baseline.mode,
        exceptionKey: 'baseline:invalid'
      }
    ];
  }

  const sandbox = new SandboxedFs({ projectRoot: absProjectRoot });
  const allowedDeps = new Set(exceptions?.allowedDependencyChanges ?? []);
  const allowedBypassFiles = new Set((exceptions?.allowedBypassFiles ?? []).map((p) => p.replace(/\\/g, '/')));
  const allowedRuleIds = new Set(exceptions?.allowedRuleIds ?? []);

  const diagnostics: PolicyDiagnostic[] = [];
  const targetRelSet = targetFiles
    ? new Set(
        targetFiles.map((f) => {
          const safe = sandbox.resolveSafePath(f, false) ?? path.resolve(absProjectRoot, f);
          return path.relative(absProjectRoot, safe).replace(/\\/g, '/');
        })
      )
    : null;

  // 1. Evaluate type-safety bypasses (structural diff per AMEND-004)
  if (baseline.mode === 'session-snapshot' && baseline.sessionSnapshot) {
    const snap = baseline.sessionSnapshot;
    const excludeDirs = new Set(['node_modules', 'dist', 'build', '.git', '.next', 'coverage', '.versionguard']);
    const filesToCheck = targetFiles
      ? targetFiles.map((f) => sandbox.resolveSafePath(f, false)).filter((f): f is string => f !== null)
      : sandbox.listFilesRecursive(absProjectRoot, ['.ts', '.tsx', '.mts', '.cts'], excludeDirs, 5000).files;

    // VG-AUD-010 (P09): Track deleted snapshot paths to avoid false positives on renamed files in snapshot mode
    const consumedDeletedSnapshotKeys = new Set<string>();
    const deletedSnapshotEntries = Object.entries(snap.fileBypassCounts).filter(
      ([oldRel]) => !sandbox.fileExists(path.join(absProjectRoot, oldRel))
    );

    for (const absFile of filesToCheck) {
      if (absFile.endsWith('.d.ts')) continue;
      const relPosix = path.relative(absProjectRoot, absFile).replace(/\\/g, '/');
      if (isIgnoredRelativePath(relPosix, ignorePaths)) continue;
      const read = sandbox.readTextFile(absFile);
      if (read.content === null) continue;

      const currentOcc = scanFileForTypeBypasses(absFile, read.content);
      let baselineOcc: readonly BypassOccurrence[] = snap.fileBypassCounts[relPosix] ?? [];
      if (baselineOcc.length === 0 && currentOcc.length > 0 && !(relPosix in snap.fileBypassCounts)) {
        // Check whether an absent snapshot file shares identical structural bypass fingerprints (rename)
        for (const [oldRel, oldOccs] of deletedSnapshotEntries) {
          if (consumedDeletedSnapshotKeys.has(oldRel)) continue;
          if (path.extname(oldRel).toLowerCase() !== path.extname(relPosix).toLowerCase()) continue;
          const remaining = diffStructuralBypasses(oldOccs, currentOcc);
          if (remaining.length < currentOcc.length) {
            baselineOcc = oldOccs;
            consumedDeletedSnapshotKeys.add(oldRel);
            break;
          }
        }
      }

      const netNew = diffStructuralBypasses(baselineOcc, currentOcc);
      const fileApproved = allowedBypassFiles.has(relPosix);

      for (const b of netNew) {
        const ruleId = bypassRuleIdForKind(b.kind);
        if (allowedRuleIds.has(ruleId)) continue;
        diagnostics.push({
          diagnosticId: `${ruleId}@${relPosix}:${b.line}:${b.column}`,
          channel: 'policy',
          ruleId,
          category: 'type_bypass_added',
          severity: 'warning',
          filePath: absFile,
          line: b.line,
          column: b.column,
          summary: `Newly introduced type-safety bypass (\`${b.kind}\`) relative to session baseline.`,
          detail: `Detected net-new ${b.kind} in scope ${b.scopeKey}.`,
          baselineMode: baseline.mode,
          exceptionKey: `bypass:${relPosix}`,
          ...(fileApproved ? { approvedByException: true } : {})
        });
      }
    }
  } else if (baseline.gitRoot && (baseline.mode === 'git-head' || baseline.mode === 'git-ref' || baseline.mode === 'unborn-head')) {
    const gitRoot = canonicalizeExistingDir(baseline.gitRoot);
    for (const change of baseline.changedFiles) {
      if (change.status === 'deleted') continue;
      const absFile = path.resolve(gitRoot, change.currentPath);
      const relToProj = path.relative(absProjectRoot, absFile).replace(/\\/g, '/');
      if (relToProj.startsWith('..')) continue;
      if (isIgnoredRelativePath(relToProj, ignorePaths)) continue;
      if (targetRelSet && !targetRelSet.has(relToProj)) continue;

      const ext = path.extname(absFile).toLowerCase();
      if (!TS_EXTENSIONS.has(ext) || absFile.endsWith('.d.ts')) continue;

      const read = sandbox.readTextFile(absFile);
      if (read.content === null) continue;

      let baselineOcc: readonly BypassOccurrence[] = [];
      if (baseline.baselineRef && change.previousPath) {
        const prevContent = readGitFileAtRef(gitRoot, baseline.baselineRef, change.previousPath);
        if (prevContent !== null) {
          baselineOcc = scanFileForTypeBypasses(absFile, prevContent);
        }
      }

      const currentOcc = scanFileForTypeBypasses(absFile, read.content);
      const netNew = diffStructuralBypasses(baselineOcc, currentOcc);
      const fileApproved = allowedBypassFiles.has(relToProj);

      for (const b of netNew) {
        const ruleId = bypassRuleIdForKind(b.kind);
        if (allowedRuleIds.has(ruleId)) continue;
        diagnostics.push({
          diagnosticId: `${ruleId}@${relToProj}:${b.line}:${b.column}`,
          channel: 'policy',
          ruleId,
          category: 'type_bypass_added',
          severity: 'warning',
          filePath: absFile,
          line: b.line,
          column: b.column,
          summary: `Newly introduced type-safety bypass (\`${b.kind}\`) relative to baseline.`,
          detail: `Detected net-new ${b.kind} in scope ${b.scopeKey}.`,
          baselineMode: baseline.mode,
          exceptionKey: `bypass:${relToProj}`,
          ...(fileApproved ? { approvedByException: true } : {})
        });
      }
    }
  }

  // 2. Evaluate package.json manifest & package-lock.json installed changes (distinguished per AMEND-004)
  const pkgJsonAbs = path.join(absProjectRoot, 'package.json');
  const lockAbs = path.join(absProjectRoot, 'package-lock.json');

  if (baseline.mode === 'session-snapshot' && baseline.sessionSnapshot) {
    const curPkgRead = sandbox.fileExists(pkgJsonAbs) ? sandbox.readTextFile(pkgJsonAbs) : { content: null };
    if (baseline.sessionSnapshot.packageJsonContent && curPkgRead.content) {
      const oldDeps = extractDeclaredDependencies(baseline.sessionSnapshot.packageJsonContent);
      const newDeps = extractDeclaredDependencies(curPkgRead.content);
      if (oldDeps.ok && newDeps.ok) {
        diagnostics.push(
          ...compareDependencyMaps(
            oldDeps.value,
            newDeps.value,
            'manifest-range',
            pkgJsonAbs,
            absProjectRoot,
            baseline.mode,
            allowedDeps
          )
        );
      }
    }
    const curLockRead = sandbox.fileExists(lockAbs) ? sandbox.readTextFile(lockAbs, true) : { content: null };
    if (curLockRead.content) {
      const newLock = extractLockfileTopLevelPackages(curLockRead.content);
      if (newLock.ok) {
        diagnostics.push(
          ...compareDependencyMaps(
            baseline.sessionSnapshot.lockfilePackages,
            newLock.value,
            'lockfile-installed',
            lockAbs,
            absProjectRoot,
            baseline.mode,
            allowedDeps
          )
        );
      }
    }
  } else if (baseline.gitRoot && baseline.baselineRef) {
    const gitRoot = canonicalizeExistingDir(baseline.gitRoot);
    const relPkg = path.relative(gitRoot, pkgJsonAbs).replace(/\\/g, '/');
    const prevPkgContent = readGitFileAtRef(gitRoot, baseline.baselineRef, relPkg);
    const curPkgRead = sandbox.fileExists(pkgJsonAbs) ? sandbox.readTextFile(pkgJsonAbs) : { content: null };
    if (prevPkgContent !== null && curPkgRead.content !== null && prevPkgContent !== curPkgRead.content) {
      const oldDeps = extractDeclaredDependencies(prevPkgContent);
      const newDeps = extractDeclaredDependencies(curPkgRead.content);
      if (oldDeps.ok && newDeps.ok) {
        diagnostics.push(
          ...compareDependencyMaps(
            oldDeps.value,
            newDeps.value,
            'manifest-range',
            pkgJsonAbs,
            absProjectRoot,
            baseline.mode,
            allowedDeps
          )
        );
      }
    }

    const relLock = path.relative(gitRoot, lockAbs).replace(/\\/g, '/');
    const prevLockContent = readGitFileAtRef(gitRoot, baseline.baselineRef, relLock);
    const curLockRead = sandbox.fileExists(lockAbs) ? sandbox.readTextFile(lockAbs, true) : { content: null };
    if (prevLockContent !== null && curLockRead.content !== null && prevLockContent !== curLockRead.content) {
      const oldLock = extractLockfileTopLevelPackages(prevLockContent);
      const newLock = extractLockfileTopLevelPackages(curLockRead.content);
      if (oldLock.ok && newLock.ok) {
        diagnostics.push(
          ...compareDependencyMaps(
            oldLock.value,
            newLock.value,
            'lockfile-installed',
            lockAbs,
            absProjectRoot,
            baseline.mode,
            allowedDeps
          )
        );
      }
    }
  }

  // 3. Evaluate effective inherited TypeScript configuration weakening (VG-AUD-008 / OPTB-13)
  const tsconfigAbs = path.join(absProjectRoot, 'tsconfig.json');
  if (!allowedRuleIds.has('VG-POL-003')) {
    const canonGitRoot = baseline.gitRoot ? canonicalizeExistingDir(baseline.gitRoot) : null;
    const tsExtraRoots = canonGitRoot && canonGitRoot !== absProjectRoot ? [canonGitRoot] : [];
    const hasCurrentTsconfig = sandbox.fileExists(tsconfigAbs);
    const currentFlags = hasCurrentTsconfig
      ? extractEffectiveTsConfigFlagsFromContent(absProjectRoot, tsconfigAbs, undefined, tsExtraRoots)
      : null;
    let baselineFlags: Readonly<Record<string, boolean | string | undefined>> | null = null;

    if (baseline.mode === 'session-snapshot' && baseline.sessionSnapshot) {
      const snapFlags = baseline.sessionSnapshot.effectiveTsConfigFlags;
      if (Object.keys(snapFlags).length > 0) baselineFlags = snapFlags;
    } else if (canonGitRoot && baseline.baselineRef) {
      const gitRoot = canonGitRoot;
      const ref = baseline.baselineRef;
      const relTs = path.relative(gitRoot, tsconfigAbs).replace(/\\/g, '/');
      const prevTsContent = readGitFileAtRef(gitRoot, ref, relTs);
      if (prevTsContent !== null) {
        // VG-AUD-008: Resolve ALL extended tsconfig files (`extends`: tsconfig.base.json, etc.) at `baselineRef`!
        const baselineReader = (absTarget: string): string | null => {
          const relTarget = path.relative(gitRoot, absTarget).replace(/\\/g, '/');
          if (!relTarget || relTarget.startsWith('..')) return null;
          return readGitFileAtRef(gitRoot, ref, relTarget);
        };
        baselineFlags = extractEffectiveTsConfigFlagsFromContent(
          absProjectRoot,
          tsconfigAbs,
          prevTsContent,
          tsExtraRoots,
          baselineReader
        );
      }
    }

    if (baselineFlags) {
      if (!hasCurrentTsconfig) {
        // VG-AUD-008 (P13): Deleting tsconfig.json weakens compiler strictness relative to baseline
        diagnostics.push({
          diagnosticId: `VG-POL-003@tsconfig.json:deleted`,
          channel: 'policy',
          ruleId: 'VG-POL-003',
          category: 'tsconfig_weakened',
          severity: 'error',
          filePath: tsconfigAbs,
          line: 1,
          column: 1,
          summary: 'Baseline tsconfig.json was deleted relative to baseline, weakening TypeScript configuration.',
          detail: 'tsconfig.json existed in baseline and is absent in the working tree.',
          baselineMode: baseline.mode,
          exceptionKey: 'tsconfig:deleted'
        });
      } else if (currentFlags) {
        for (const flag of STRICT_FLAGS) {
          if (baselineFlags[flag] === true && currentFlags[flag] === false) {
            diagnostics.push({
              diagnosticId: `VG-POL-003@tsconfig.json:${flag}`,
              channel: 'policy',
              ruleId: 'VG-POL-003',
              category: 'tsconfig_weakened',
              severity: 'error',
              filePath: tsconfigAbs,
              line: 1,
              column: 1,
              summary: `Effective TypeScript compiler option \`${flag}\` was weakened (true -> false) relative to baseline.`,
              detail: `Resolved compiler configuration disabled ${flag} compared to baseline.`,
              baselineMode: baseline.mode,
              exceptionKey: `tsconfig:${flag}`
            });
          }
        }
      }
    }
  }

  return diagnostics.filter((d) => !d.approvedByException && !allowedRuleIds.has(d.ruleId));
}
