import path from 'node:path';
import semver from 'semver';
import type {
  BypassOccurrence,
  PolicyDiagnostic,
  PolicyExceptionConfig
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
import { readGitFileAtRef } from './git-baseline.js';

const TS_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts']);
const STRICT_FLAGS = [
  'strict',
  'noImplicitAny',
  'strictNullChecks',
  'strictFunctionTypes',
  'strictBindCallApply',
  'strictPropertyInitialization',
  'useUnknownInCatchVariables'
] as const;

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

function compareDependencyMaps(
  oldMap: Readonly<Record<string, string>>,
  newMap: Readonly<Record<string, string>>,
  sourceKind: 'manifest-range' | 'lockfile-installed',
  filePath: string,
  baselineMode: GitBaselineContext['mode'],
  allowedDepChanges: ReadonlySet<string>
): PolicyDiagnostic[] {
  const diags: PolicyDiagnostic[] = [];
  const allNames = new Set([...Object.keys(oldMap), ...Object.keys(newMap)]);

  for (const name of [...allNames].sort()) {
    const oldVal = oldMap[name];
    const newVal = newMap[name];
    if (oldVal === newVal) continue;

    const exceptionKey = `dep:${name}`;
    const approvedByException = allowedDepChanges.has(name) || allowedDepChanges.has(exceptionKey);

    if (oldVal !== undefined && newVal === undefined) {
      diags.push({
        diagnosticId: `VG-DEP-003@${filePath}:${name}`,
        channel: 'policy',
        ruleId: 'VG-DEP-003',
        category: 'dependency_removed',
        severity: 'warning',
        filePath,
        line: 1,
        column: 1,
        summary: `Dependency \`${name}\` (${sourceKind}: ${oldVal}) was removed relative to baseline.`,
        detail: `Removed ${sourceKind} entry for ${name} (previously ${oldVal}).`,
        baselineMode,
        exceptionKey,
        ...(approvedByException ? { approvedByException: true } : {})
      });
      continue;
    }

    if (oldVal === undefined && newVal !== undefined) {
      diags.push({
        diagnosticId: `VG-DEP-002@${filePath}:${name}`,
        channel: 'policy',
        ruleId: 'VG-DEP-002',
        category: 'dependency_added',
        severity: 'warning',
        filePath,
        line: 1,
        column: 1,
        summary: `Dependency \`${name}\` (${sourceKind}: ${newVal}) was added relative to baseline.`,
        detail: `Added ${sourceKind} entry for ${name} (${newVal}).`,
        baselineMode,
        exceptionKey,
        ...(approvedByException ? { approvedByException: true } : {})
      });
      continue;
    }

    if (oldVal !== undefined && newVal !== undefined) {
      const oldSemver =
        sourceKind === 'lockfile-installed' ? semver.parse(oldVal) : semver.minVersion(oldVal);
      const newSemver =
        sourceKind === 'lockfile-installed' ? semver.parse(newVal) : semver.minVersion(newVal);

      const isDowngrade = Boolean(oldSemver && newSemver && semver.lt(newSemver, oldSemver));
      if (isDowngrade) {
        diags.push({
          diagnosticId: `VG-DEP-001@${filePath}:${name}`,
          channel: 'policy',
          ruleId: 'VG-DEP-001',
          category: 'dependency_downgrade',
          severity: 'error',
          filePath,
          line: 1,
          column: 1,
          summary: `Dependency \`${name}\` was downgraded (${sourceKind}: ${oldVal} -> ${newVal}) relative to baseline.`,
          detail: `Detected ${sourceKind} downgrade for ${name} from ${oldVal} to ${newVal}.`,
          baselineMode,
          exceptionKey,
          ...(approvedByException ? { approvedByException: true } : {})
        });
      } else if (sourceKind === 'manifest-range') {
        diags.push({
          diagnosticId: `VG-DEP-004@${filePath}:${name}`,
          channel: 'policy',
          ruleId: 'VG-DEP-004',
          category: 'dependency_range_changed',
          severity: 'info',
          filePath,
          line: 1,
          column: 1,
          summary: `Dependency range for \`${name}\` changed (${oldVal} -> ${newVal}) relative to baseline.`,
          detail: `Declared manifest range changed for ${name}.`,
          baselineMode,
          exceptionKey,
          ...(approvedByException ? { approvedByException: true } : {})
        });
      }
    }
  }
  return diags;
}

export function evaluateBaselinePolicies(
  projectRoot: string,
  baseline: GitBaselineContext,
  exceptions?: PolicyExceptionConfig,
  targetFiles?: readonly string[]
): PolicyDiagnostic[] {
  const absProjectRoot = path.resolve(projectRoot);
  const sandbox = new SandboxedFs({ projectRoot: absProjectRoot });
  const allowedDeps = new Set(exceptions?.allowedDependencyChanges ?? []);
  const allowedBypassFiles = new Set((exceptions?.allowedBypassFiles ?? []).map((p) => p.replace(/\\/g, '/')));
  const allowedRuleIds = new Set(exceptions?.allowedRuleIds ?? []);

  const diagnostics: PolicyDiagnostic[] = [];
  const targetRelSet = targetFiles
    ? new Set(targetFiles.map((f) => path.relative(absProjectRoot, path.resolve(absProjectRoot, f)).replace(/\\/g, '/')))
    : null;

  // 1. Evaluate type-safety bypasses (structural diff per AMEND-004)
  if (baseline.mode === 'session-snapshot' && baseline.sessionSnapshot) {
    const snap = baseline.sessionSnapshot;
    const excludeDirs = new Set(['node_modules', 'dist', 'build', '.git', '.next', 'coverage', '.versionguard']);
    const filesToCheck = targetFiles
      ? targetFiles.map((f) => sandbox.resolveSafePath(f, false)).filter((f): f is string => f !== null)
      : sandbox.listFilesRecursive(absProjectRoot, ['.ts', '.tsx', '.mts', '.cts'], excludeDirs, 5000).files;

    for (const absFile of filesToCheck) {
      if (absFile.endsWith('.d.ts')) continue;
      const read = sandbox.readTextFile(absFile);
      if (read.content === null) continue;
      const relPosix = path.relative(absProjectRoot, absFile).replace(/\\/g, '/');
      const baselineOcc = snap.fileBypassCounts[relPosix] ?? [];
      const currentOcc = scanFileForTypeBypasses(absFile, read.content);
      const netNew = diffStructuralBypasses(baselineOcc, currentOcc);
      const fileApproved = allowedBypassFiles.has(relPosix);

      for (const b of netNew) {
        const ruleId = b.kind === 'ts-ignore' || b.kind === 'ts-nocheck' ? 'VG-POL-002' : 'VG-POL-001';
        if (allowedRuleIds.has(ruleId)) continue;
        diagnostics.push({
          diagnosticId: `${ruleId}@${absFile}:${b.line}:${b.column}`,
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
    const gitRoot = baseline.gitRoot;
    for (const change of baseline.changedFiles) {
      if (change.status === 'deleted') continue;
      const absFile = path.resolve(gitRoot, change.currentPath);
      const relToProj = path.relative(absProjectRoot, absFile).replace(/\\/g, '/');
      if (relToProj.startsWith('..')) continue;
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
        const ruleId = b.kind === 'ts-ignore' || b.kind === 'ts-nocheck' ? 'VG-POL-002' : 'VG-POL-001';
        if (allowedRuleIds.has(ruleId)) continue;
        diagnostics.push({
          diagnosticId: `${ruleId}@${absFile}:${b.line}:${b.column}`,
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
          ...compareDependencyMaps(oldDeps.value, newDeps.value, 'manifest-range', pkgJsonAbs, baseline.mode, allowedDeps)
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
            baseline.mode,
            allowedDeps
          )
        );
      }
    }
  } else if (baseline.gitRoot && baseline.baselineRef) {
    const relPkg = path.relative(baseline.gitRoot, pkgJsonAbs).replace(/\\/g, '/');
    const prevPkgContent = readGitFileAtRef(baseline.gitRoot, baseline.baselineRef, relPkg);
    const curPkgRead = sandbox.fileExists(pkgJsonAbs) ? sandbox.readTextFile(pkgJsonAbs) : { content: null };
    if (prevPkgContent !== null && curPkgRead.content !== null && prevPkgContent !== curPkgRead.content) {
      const oldDeps = extractDeclaredDependencies(prevPkgContent);
      const newDeps = extractDeclaredDependencies(curPkgRead.content);
      if (oldDeps.ok && newDeps.ok) {
        diagnostics.push(
          ...compareDependencyMaps(oldDeps.value, newDeps.value, 'manifest-range', pkgJsonAbs, baseline.mode, allowedDeps)
        );
      }
    }

    const relLock = path.relative(baseline.gitRoot, lockAbs).replace(/\\/g, '/');
    const prevLockContent = readGitFileAtRef(baseline.gitRoot, baseline.baselineRef, relLock);
    const curLockRead = sandbox.fileExists(lockAbs) ? sandbox.readTextFile(lockAbs, true) : { content: null };
    if (prevLockContent !== null && curLockRead.content !== null && prevLockContent !== curLockRead.content) {
      const oldLock = extractLockfileTopLevelPackages(prevLockContent);
      const newLock = extractLockfileTopLevelPackages(curLockRead.content);
      if (oldLock.ok && newLock.ok) {
        diagnostics.push(
          ...compareDependencyMaps(oldLock.value, newLock.value, 'lockfile-installed', lockAbs, baseline.mode, allowedDeps)
        );
      }
    }
  }

  // 3. Evaluate effective inherited TypeScript configuration weakening (AMEND-004)
  const tsconfigAbs = path.join(absProjectRoot, 'tsconfig.json');
  if (sandbox.fileExists(tsconfigAbs) && !allowedRuleIds.has('VG-POL-003')) {
    const currentFlags = extractEffectiveTsConfigFlagsFromContent(absProjectRoot, tsconfigAbs);
    let baselineFlags: Readonly<Record<string, boolean | string | undefined>> | null = null;

    if (baseline.mode === 'session-snapshot' && baseline.sessionSnapshot) {
      baselineFlags = baseline.sessionSnapshot.effectiveTsConfigFlags;
    } else if (baseline.gitRoot && baseline.baselineRef) {
      const relTs = path.relative(baseline.gitRoot, tsconfigAbs).replace(/\\/g, '/');
      const prevTsContent = readGitFileAtRef(baseline.gitRoot, baseline.baselineRef, relTs);
      if (prevTsContent !== null) {
        baselineFlags = extractEffectiveTsConfigFlagsFromContent(absProjectRoot, tsconfigAbs, prevTsContent);
      }
    }

    if (baselineFlags) {
      for (const flag of STRICT_FLAGS) {
        if (baselineFlags[flag] === true && currentFlags[flag] === false) {
          diagnostics.push({
            diagnosticId: `VG-POL-003@${tsconfigAbs}:${flag}`,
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

  return diagnostics.filter((d) => !d.approvedByException && !allowedRuleIds.has(d.ruleId));
}
