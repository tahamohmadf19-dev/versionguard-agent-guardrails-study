import fs from 'node:fs';
import path from 'node:path';
import type {
  EnvironmentNotice,
  InstalledPackageRecord,
  Result,
  WorkspaceInspection
} from '../contracts/index.js';
import { err, isRecord, ok } from '../contracts/index.js';
import { SandboxedFs } from './sandbox-fs.js';

interface RawPackageJson {
  name?: unknown;
  version?: unknown;
  dependencies?: Record<string, unknown>;
  devDependencies?: Record<string, unknown>;
  peerDependencies?: Record<string, unknown>;
  optionalDependencies?: Record<string, unknown>;
  workspaces?: unknown;
}

interface RawPackageLock {
  lockfileVersion?: unknown;
  packages?: Record<string, { version?: unknown }>;
  dependencies?: Record<string, { version?: unknown }>;
}

function matchesWorkspacePattern(relPosix: string, patternRaw: string): boolean {
  const pat = patternRaw.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  if (!pat || pat.startsWith('!')) return false;
  if (pat === relPosix) return true;
  // Convert simple workspace glob (`packages/*`, `apps/**`) to regex
  const escaped = pat
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '::DOUBLE_STAR::')
    .replace(/\*/g, '[^/]+')
    .replace(/::DOUBLE_STAR::/g, '.*');
  return new RegExp(`^${escaped}$`).test(relPosix);
}

function isWorkspaceMember(candidateRoot: string, projectDir: string, workspacesField: unknown): boolean {
  const patterns: string[] = Array.isArray(workspacesField)
    ? workspacesField.filter((x): x is string => typeof x === 'string')
    : isRecord(workspacesField) && Array.isArray(workspacesField.packages)
      ? workspacesField.packages.filter((x): x is string => typeof x === 'string')
      : [];
  if (patterns.length === 0) return false;
  const rel = path.relative(candidateRoot, projectDir).replace(/\\/g, '/');
  if (!rel || rel.startsWith('..')) return false;
  let matched = false;
  for (const p of patterns) {
    if (p.startsWith('!')) {
      if (matchesWorkspacePattern(rel, p.slice(1))) matched = false;
    } else if (matchesWorkspacePattern(rel, p)) {
      matched = true;
    }
  }
  return matched;
}

export function findWorkspaceRoot(projectRoot: string): string {
  const resolved = path.resolve(projectRoot);
  const start = (() => {
    try {
      return fs.realpathSync.native(resolved);
    } catch {
      return resolved;
    }
  })();
  let cur = start;
  while (true) {
    const pkgPath = path.join(cur, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as RawPackageJson;
        if (raw.workspaces !== undefined) {
          // VG-AUD-028: Only expand allowed root when projectRoot is itself the workspace root or a declared member
          if (cur === start || isWorkspaceMember(cur, start, raw.workspaces)) {
            return cur;
          }
        }
      } catch {
        // Ignore malformed parent package.json during root walk
      }
    }
    const parent = path.dirname(cur);
    if (parent === cur) return start;
    cur = parent;
  }
}

export function extractLockfileTopLevelPackages(rawJson: string): Result<Record<string, string>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (e) {
    return err({
      code: 'INVALID_CONFIG',
      message: 'Malformed package-lock.json (invalid JSON).',
      cause: e instanceof Error ? e.message : String(e)
    });
  }
  if (!isRecord(parsed)) {
    return err({ code: 'INVALID_CONFIG', message: 'package-lock.json root must be an object.' });
  }
  const lock = parsed as RawPackageLock;
  const versions: Record<string, string> = {};

  if (isRecord(lock.packages)) {
    for (const [pkgKey, meta] of Object.entries(lock.packages)) {
      if (!pkgKey.startsWith('node_modules/')) continue;
      const pkgName = pkgKey.slice('node_modules/'.length);
      // Top-level node_modules packages only (exclude nested node_modules/.../node_modules/...)
      if (pkgName.includes('node_modules/')) continue;
      if (isRecord(meta) && typeof meta.version === 'string') {
        versions[pkgName] = meta.version;
      }
    }
  } else if (isRecord(lock.dependencies)) {
    for (const [pkgName, meta] of Object.entries(lock.dependencies)) {
      if (isRecord(meta) && typeof meta.version === 'string') {
        versions[pkgName] = meta.version;
      }
    }
  }
  return ok(versions);
}

export function extractDeclaredDependencies(rawJson: string): Result<Record<string, string>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (e) {
    return err({
      code: 'INVALID_CONFIG',
      message: 'Malformed package.json (invalid JSON).',
      cause: e instanceof Error ? e.message : String(e)
    });
  }
  if (!isRecord(parsed)) {
    return err({ code: 'INVALID_CONFIG', message: 'package.json root must be an object.' });
  }
  const pkg = parsed as RawPackageJson;
  const merged: Record<string, string> = {};
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const) {
    const map = pkg[field];
    if (isRecord(map)) {
      for (const [name, ver] of Object.entries(map)) {
        if (typeof ver === 'string' && !(name in merged)) {
          merged[name] = ver;
        }
      }
    }
  }
  return ok(merged);
}

function readInstalledVersion(sandbox: SandboxedFs, searchRoots: readonly string[], pkgName: string): {
  version: string | null;
  pkgRoot: string | null;
} {
  for (const root of searchRoots) {
    const pkgDir = path.join(root, 'node_modules', ...pkgName.split('/'));
    const pkgJson = path.join(pkgDir, 'package.json');
    if (sandbox.fileExists(pkgJson)) {
      const read = sandbox.readTextFile(pkgJson);
      if (read.content) {
        try {
          const parsed = JSON.parse(read.content) as { version?: unknown };
          if (typeof parsed.version === 'string') {
            return { version: parsed.version, pkgRoot: sandbox.resolveSafePath(pkgDir, false) };
          }
        } catch {
          return { version: null, pkgRoot: null };
        }
      }
    }
  }
  return { version: null, pkgRoot: null };
}

export function inspectWorkspace(
  projectRootInput: string,
  options?: { maxFileBytes?: number; maxLockfileBytes?: number }
): Result<WorkspaceInspection> {
  const absProjectRoot = path.resolve(projectRootInput);
  if (!fs.existsSync(absProjectRoot) || !fs.statSync(absProjectRoot).isDirectory()) {
    return err({
      code: 'WORKSPACE_NOT_FOUND',
      message: `Project root does not exist or is not a directory: ${absProjectRoot}`
    });
  }

  const workspaceRoot = findWorkspaceRoot(absProjectRoot);
  const sandbox = new SandboxedFs({
    projectRoot: absProjectRoot,
    extraAllowedRoots: workspaceRoot !== absProjectRoot ? [workspaceRoot] : [],
    ...(options?.maxFileBytes !== undefined ? { maxSourceFileBytes: options.maxFileBytes } : {}),
    ...(options?.maxLockfileBytes !== undefined ? { maxLockfileBytes: options.maxLockfileBytes } : {})
  });

  const notices: EnvironmentNotice[] = [];
  const tsconfigCandidate = path.join(absProjectRoot, 'tsconfig.json');
  const tsconfigPath = sandbox.fileExists(tsconfigCandidate)
    ? sandbox.resolveSafePath(tsconfigCandidate, false)
    : null;
  if (!tsconfigPath) {
    notices.push({
      code: 'VG-ENV-003',
      severity: 'info',
      summary: 'No tsconfig.json found at project root; using strict NodeNext defaults in memory.'
    });
  }

  const pkgJsonCandidate = path.join(absProjectRoot, 'package.json');
  const packageJsonPath = sandbox.fileExists(pkgJsonCandidate)
    ? sandbox.resolveSafePath(pkgJsonCandidate, false)
    : null;

  let lockfilePath: string | null = null;
  let lockfileKind: WorkspaceInspection['lockfileKind'] = 'none';
  const searchRoots = workspaceRoot !== absProjectRoot ? [absProjectRoot, workspaceRoot] : [absProjectRoot];

  for (const r of searchRoots) {
    const npmLock = path.join(r, 'package-lock.json');
    if (sandbox.fileExists(npmLock)) {
      lockfilePath = sandbox.resolveSafePath(npmLock, false);
      lockfileKind = 'npm';
      break;
    }
    if (sandbox.fileExists(path.join(r, 'pnpm-lock.yaml'))) {
      lockfileKind = 'pnpm';
      lockfilePath = sandbox.resolveSafePath(path.join(r, 'pnpm-lock.yaml'), false);
      break;
    }
    if (sandbox.fileExists(path.join(r, 'yarn.lock'))) {
      lockfileKind = 'yarn';
      lockfilePath = sandbox.resolveSafePath(path.join(r, 'yarn.lock'), false);
      break;
    }
    if (sandbox.fileExists(path.join(r, 'bun.lock')) || sandbox.fileExists(path.join(r, 'bun.lockb'))) {
      lockfileKind = 'bun';
      break;
    }
  }

  if (lockfileKind !== 'npm' && lockfileKind !== 'none') {
    notices.push({
      code: 'VG-ENV-002',
      severity: 'warning',
      summary: `Detected ${lockfileKind} lockfile. VersionGuard PoC prioritizes npm package-lock.json; lockfile consistency checks degraded.`
    });
  }

  const nodeModulesPresent = searchRoots.some((r) => sandbox.directoryExists(path.join(r, 'node_modules')));
  if (!nodeModulesPresent) {
    notices.push({
      code: 'VG-ENV-001',
      severity: 'warning',
      summary: 'node_modules directory not found; symbol provenance cannot be fully resolved until dependencies are installed.'
    });
  }

  let declared: Record<string, string> = {};
  if (packageJsonPath) {
    const read = sandbox.readTextFile(packageJsonPath);
    if (read.content !== null) {
      const parsed = extractDeclaredDependencies(read.content);
      if (parsed.ok) {
        declared = parsed.value;
      } else {
        notices.push({
          code: 'VG-ENV-004',
          severity: 'warning',
          summary: parsed.error.message,
          filePath: packageJsonPath
        });
      }
    }
  }

  let lockPackages: Record<string, string> = {};
  if (lockfileKind === 'npm' && lockfilePath) {
    const read = sandbox.readTextFile(lockfilePath, true);
    if (read.content !== null) {
      const parsed = extractLockfileTopLevelPackages(read.content);
      if (parsed.ok) {
        lockPackages = parsed.value;
      } else {
        notices.push({
          code: 'VG-ENV-005',
          severity: 'warning',
          summary: parsed.error.message,
          filePath: lockfilePath
        });
      }
    } else if (read.skippedReason) {
      notices.push({
        code: 'VG-ENV-005',
        severity: 'warning',
        summary: `Skipped reading package-lock.json (${read.skippedReason}).`,
        filePath: lockfilePath
      });
    }
  }

  const allPkgNames = new Set([...Object.keys(declared), ...Object.keys(lockPackages)]);
  const packages: InstalledPackageRecord[] = [];
  for (const name of [...allPkgNames].sort()) {
    const declaredRange = declared[name] ?? null;
    const lockfileVersion = lockPackages[name] ?? null;
    const installed = nodeModulesPresent ? readInstalledVersion(sandbox, searchRoots, name) : { version: null, pkgRoot: null };
    const consistentWithLockfile =
      lockfileVersion === null || installed.version === null ? installed.version !== null : lockfileVersion === installed.version;

    if (lockfileVersion && installed.version && lockfileVersion !== installed.version) {
      notices.push({
        code: 'VG-ENV-006',
        severity: 'warning',
        summary: `Dependency drift for ${name}: package-lock.json pins ${lockfileVersion} but node_modules has ${installed.version}.`
      });
    }

    packages.push({
      name,
      declaredRange,
      lockfileVersion,
      installedVersion: installed.version,
      packageRoot: installed.pkgRoot,
      consistentWithLockfile
    });
  }

  return ok({
    projectRoot: sandbox.canonicalProjectRoot,
    workspaceRoot: sandbox.resolveSafePath(workspaceRoot, false) ?? sandbox.canonicalProjectRoot,
    tsconfigPath,
    packageJsonPath,
    lockfilePath,
    lockfileKind,
    nodeModulesPresent,
    packages,
    notices
  });
}
