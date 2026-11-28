import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BaselineMode,
  BypassOccurrence,
  Result,
  SessionSnapshot,
  VersionGuardError
} from '../contracts/index.js';
import { err, ok } from '../contracts/index.js';
import {
  extractEffectiveTsConfigFlagsFromContent,
  scanFileForTypeBypasses
} from '../semantic/ts6-provider.js';
import { extractLockfileTopLevelPackages } from '../workspace/discovery.js';
import { SandboxedFs } from '../workspace/sandbox-fs.js';

export interface ChangedFileRecord {
  readonly status: 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked';
  readonly currentPath: string; // repo-relative POSIX path
  readonly previousPath: string | null; // repo-relative POSIX path (populated for modified/deleted/renamed)
}

export interface GitBaselineContext {
  readonly mode: BaselineMode;
  readonly gitRoot: string | null;
  readonly headSha: string | null;
  readonly baselineRef: string | null;
  readonly changedFiles: readonly ChangedFileRecord[];
  readonly sessionSnapshot: SessionSnapshot | null;
  readonly baselineError?: VersionGuardError;
}

const SNAPSHOT_REL_PATH = path.join('.versionguard', 'baseline.json');

/**
 * VG-AUD-024 (DEFECT-009): Canonicalize directory path using realpathSync.native so Windows
 * DOS 8.3 short paths match Git's canonical `--show-toplevel` path.
 */
export function canonicalizeExistingDir(dirPath: string): string {
  const resolved = path.resolve(dirPath);
  try {
    return fs.realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}

/**
 * SEC-03 / VG-AUD-005: Reject git option injection and malformed ref expressions before invoking git.
 */
export function isSafeGitRefSyntax(ref: string): boolean {
  const trimmed = ref.trim();
  if (trimmed.length === 0 || trimmed.length > 256) return false;
  if (trimmed.startsWith('-')) return false;
  if (/[\0\r\n\t ]/.test(trimmed)) return false;
  if (trimmed.includes('..') || trimmed.includes('@{') || trimmed.includes('\\')) return false;
  return /^[A-Za-z0-9._/~^@+-]+$/.test(trimmed);
}

/**
 * AMEND-004 & SEC-03: Safe git execution using execFileSync (shell: false), disabling fsmonitor,
 * external diff drivers, textconv filters, and local clean/smudge filters.
 */
export function execSafeGit(cwd: string, args: readonly string[]): Result<string> {
  try {
    const out = execFileSync(
      'git',
      [
        '-c',
        'core.fsmonitor=false',
        '-c',
        'diff.external=',
        '-c',
        'core.quotepath=false',
        '-c',
        'filter.lfs.smudge=',
        '-c',
        'filter.lfs.clean=',
        ...args
      ],
      {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false,
        windowsHide: true,
        maxBuffer: 25 * 1024 * 1024
      }
    );
    return ok(out);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return err({ code: 'GIT_ERROR', message: `git ${args[0] ?? ''} failed`, cause: msg });
  }
}

export function readGitFileAtRef(gitRoot: string, ref: string, repoRelPosixPath: string): string | null {
  if (!isSafeGitRefSyntax(ref)) return null;
  if (repoRelPosixPath.includes('\0') || repoRelPosixPath.startsWith('-')) return null;
  const cleanRel = repoRelPosixPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!cleanRel || cleanRel.startsWith('/') || cleanRel.split('/').includes('..')) return null;
  const res = execSafeGit(gitRoot, ['show', '--no-textconv', `${ref}:${cleanRel}`]);
  return res.ok ? res.value : null;
}

function parseNameStatusZ(raw: string): ChangedFileRecord[] {
  const tokens = raw.split('\0').filter((t) => t.length > 0);
  const records: ChangedFileRecord[] = [];
  let i = 0;
  while (i < tokens.length) {
    const statusToken = tokens[i]!;
    i += 1;
    if (statusToken.startsWith('R') || statusToken.startsWith('C')) {
      const oldPath = tokens[i] ?? '';
      const newPath = tokens[i + 1] ?? '';
      i += 2;
      if (newPath) {
        records.push({
          status: statusToken.startsWith('R') ? 'renamed' : 'added',
          currentPath: newPath.replace(/\\/g, '/'),
          previousPath: oldPath.replace(/\\/g, '/')
        });
      }
    } else {
      const filePath = (tokens[i] ?? '').replace(/\\/g, '/');
      i += 1;
      if (!filePath) continue;
      if (statusToken === 'A') {
        records.push({ status: 'added', currentPath: filePath, previousPath: null });
      } else if (statusToken === 'D') {
        records.push({ status: 'deleted', currentPath: filePath, previousPath: filePath });
      } else {
        records.push({ status: 'modified', currentPath: filePath, previousPath: filePath });
      }
    }
  }
  return records;
}

function computeLineSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const linesA = a
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const linesB = b
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (linesA.length === 0 || linesB.length === 0) return 0;
  const countsA = new Map<string, number>();
  for (const l of linesA) countsA.set(l, (countsA.get(l) ?? 0) + 1);
  let shared = 0;
  for (const l of linesB) {
    const rem = countsA.get(l) ?? 0;
    if (rem > 0) {
      shared += 1;
      countsA.set(l, rem - 1);
    }
  }
  return (2 * shared) / (linesA.length + linesB.length);
}

/**
 * VG-AUD-010: Pair unstaged deleted tracked files with newly created untracked files when
 * content similarity >= 50% (matching Git's rename heuristic without modifying the Git index).
 */
function pairUnstagedRenames(
  gitRoot: string,
  targetRef: string,
  records: ChangedFileRecord[],
  sandbox: SandboxedFs
): ChangedFileRecord[] {
  const deleted = records.filter((r) => r.status === 'deleted' && r.previousPath);
  const untracked = records.filter((r) => r.status === 'untracked');
  if (deleted.length === 0 || untracked.length === 0) return records;

  const matchedDeleted = new Set<string>();
  const matchedUntracked = new Set<string>();
  const pairedRenames: ChangedFileRecord[] = [];

  for (const u of untracked) {
    const uAbs = path.resolve(gitRoot, u.currentPath);
    const uExt = path.extname(u.currentPath).toLowerCase();
    const uRead = sandbox.readTextFile(uAbs);
    if (uRead.content === null) continue;

    let bestDel: ChangedFileRecord | null = null;
    let bestScore = 0;
    for (const d of deleted) {
      if (!d.previousPath || matchedDeleted.has(d.previousPath)) continue;
      if (path.extname(d.previousPath).toLowerCase() !== uExt) continue;
      const oldContent = readGitFileAtRef(gitRoot, targetRef, d.previousPath);
      if (oldContent === null) continue;
      const score = computeLineSimilarity(oldContent, uRead.content);
      if (score >= 0.5 && score > bestScore) {
        bestScore = score;
        bestDel = d;
      }
    }

    if (bestDel && bestDel.previousPath) {
      matchedDeleted.add(bestDel.previousPath);
      matchedUntracked.add(u.currentPath);
      pairedRenames.push({
        status: 'renamed',
        currentPath: u.currentPath,
        previousPath: bestDel.previousPath
      });
    }
  }

  if (pairedRenames.length === 0) return records;

  const out: ChangedFileRecord[] = [];
  for (const r of records) {
    if (r.status === 'deleted' && r.previousPath && matchedDeleted.has(r.previousPath)) continue;
    if (r.status === 'untracked' && matchedUntracked.has(r.currentPath)) continue;
    out.push(r);
  }
  out.push(...pairedRenames);
  return out;
}

export function loadSessionSnapshot(projectRoot: string): SessionSnapshot | null {
  const absRoot = canonicalizeExistingDir(projectRoot);
  const sandbox = new SandboxedFs({ projectRoot: absRoot });
  const snapPath = path.join(absRoot, SNAPSHOT_REL_PATH);
  const read = sandbox.readTextFile(snapPath);
  if (read.content === null) return null;
  try {
    const raw = JSON.parse(read.content) as SessionSnapshot;
    if (raw.schemaVersion === '1.0.0') return raw;
    return null;
  } catch {
    return null;
  }
}

export function saveSessionSnapshot(projectRoot: string): Result<string> {
  const absRoot = canonicalizeExistingDir(projectRoot);
  const sandbox = new SandboxedFs({ projectRoot: absRoot });

  let headSha: string | null = null;
  const rev = execSafeGit(absRoot, ['rev-parse', '--verify', 'HEAD']);
  if (rev.ok) headSha = rev.value.trim();

  const pkgPath = path.join(absRoot, 'package.json');
  const packageJsonContent = sandbox.fileExists(pkgPath) ? sandbox.readTextFile(pkgPath).content : null;

  const lockPath = path.join(absRoot, 'package-lock.json');
  let lockfilePackages: Record<string, string> = {};
  if (sandbox.fileExists(lockPath)) {
    const lockRead = sandbox.readTextFile(lockPath, true);
    if (lockRead.content) {
      const parsed = extractLockfileTopLevelPackages(lockRead.content);
      if (parsed.ok) lockfilePackages = parsed.value;
    }
  }

  const topForSnap = execSafeGit(absRoot, ['rev-parse', '--show-toplevel']);
  const snapGitRoot = topForSnap.ok ? canonicalizeExistingDir(topForSnap.value.trim()) : null;
  const snapExtraRoots = snapGitRoot && snapGitRoot !== absRoot ? [snapGitRoot] : [];

  const tsconfigPath = path.join(absRoot, 'tsconfig.json');
  const effectiveTsConfigFlags = sandbox.fileExists(tsconfigPath)
    ? extractEffectiveTsConfigFlagsFromContent(absRoot, tsconfigPath, undefined, snapExtraRoots)
    : {};

  const vgConfigPath = path.join(absRoot, 'versionguard.config.json');
  const versionguardConfigContent = sandbox.fileExists(vgConfigPath)
    ? sandbox.readTextFile(vgConfigPath).content
    : null;

  const excludeDirs = new Set(['node_modules', 'dist', 'build', '.git', '.next', 'coverage', '.versionguard']);
  const listed = sandbox.listFilesRecursive(absRoot, ['.ts', '.tsx', '.mts', '.cts'], excludeDirs, 5000);
  const fileBypassCounts: Record<string, readonly BypassOccurrence[]> = {};

  for (const absFile of listed.files) {
    const read = sandbox.readTextFile(absFile);
    if (read.content === null) continue;
    const relPosix = path.relative(absRoot, absFile).replace(/\\/g, '/');
    const occurrences = scanFileForTypeBypasses(absFile, read.content);
    if (occurrences.length > 0) {
      fileBypassCounts[relPosix] = occurrences;
    }
  }

  const snapshot: SessionSnapshot = {
    schemaVersion: '1.0.0',
    createdAt: new Date().toISOString(),
    projectRoot: sandbox.canonicalProjectRoot,
    gitHeadSha: headSha,
    packageJsonContent,
    versionguardConfigContent,
    lockfilePackages,
    effectiveTsConfigFlags,
    fileBypassCounts
  };

  const snapPath = path.join(absRoot, SNAPSHOT_REL_PATH);
  fs.mkdirSync(path.dirname(snapPath), { recursive: true });
  const tmpPath = `${snapPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
  fs.renameSync(tmpPath, snapPath);
  return ok(snapPath);
}

export function clearSessionSnapshot(projectRoot: string): boolean {
  const absRoot = canonicalizeExistingDir(projectRoot);
  const snapPath = path.join(absRoot, SNAPSHOT_REL_PATH);
  if (!fs.existsSync(snapPath)) return false;
  fs.unlinkSync(snapPath);
  return true;
}

export function collectGitBaselineContext(
  projectRoot: string,
  requestedBaseline?: string
): GitBaselineContext {
  const absRoot = canonicalizeExistingDir(projectRoot);
  const savedSnap = loadSessionSnapshot(absRoot);

  // VG-AUD-004: Explicit `--baseline snapshot` requires an existing snapshot; never auto-prefer
  // an agent-writable `.versionguard/baseline.json` over Git HEAD in a Git repository.
  if (requestedBaseline === 'snapshot') {
    const topRes = execSafeGit(absRoot, ['rev-parse', '--show-toplevel']);
    const gitRoot = topRes.ok ? canonicalizeExistingDir(topRes.value.trim()) : null;
    if (!savedSnap) {
      return {
        mode: 'no-git',
        gitRoot,
        headSha: null,
        baselineRef: null,
        changedFiles: [],
        sessionSnapshot: null,
        baselineError: {
          code: 'INVALID_ARGS',
          message: 'Requested --baseline snapshot, but no valid .versionguard/baseline.json snapshot was found.'
        }
      };
    }
    return {
      mode: 'session-snapshot',
      gitRoot,
      headSha: savedSnap.gitHeadSha,
      baselineRef: null,
      changedFiles: [],
      sessionSnapshot: savedSnap
    };
  }

  const topRes = execSafeGit(absRoot, ['rev-parse', '--show-toplevel']);
  if (!topRes.ok) {
    if (requestedBaseline) {
      return {
        mode: 'no-git',
        gitRoot: null,
        headSha: null,
        baselineRef: null,
        changedFiles: [],
        sessionSnapshot: null,
        baselineError: {
          code: 'INVALID_ARGS',
          message: `Requested --baseline "${requestedBaseline}", but project is not inside a Git repository.`
        }
      };
    }
    if (savedSnap) {
      return {
        mode: 'session-snapshot',
        gitRoot: null,
        headSha: savedSnap.gitHeadSha,
        baselineRef: null,
        changedFiles: [],
        sessionSnapshot: savedSnap
      };
    }
    return {
      mode: 'no-git',
      gitRoot: null,
      headSha: null,
      baselineRef: null,
      changedFiles: [],
      sessionSnapshot: null
    };
  }
  const gitRoot = canonicalizeExistingDir(topRes.value.trim());

  // Reject explicit empty baseline string (fail-closed rather than silently falling back to HEAD)
  if (requestedBaseline !== undefined && requestedBaseline.trim().length === 0) {
    return {
      mode: 'git-ref',
      gitRoot,
      headSha: null,
      baselineRef: null,
      changedFiles: [],
      sessionSnapshot: null,
      baselineError: {
        code: 'INVALID_ARGS',
        message: 'Requested --baseline reference cannot be empty.'
      }
    };
  }

  const explicitRefProvided = typeof requestedBaseline === 'string' && requestedBaseline.length > 0;
  const targetRef = explicitRefProvided ? requestedBaseline : 'HEAD';

  // VG-AUD-005 & SEC-03: Validate ref syntax strictly before invoking git
  if (!isSafeGitRefSyntax(targetRef)) {
    return {
      mode: 'git-ref',
      gitRoot,
      headSha: null,
      baselineRef: null,
      changedFiles: [],
      sessionSnapshot: null,
      baselineError: {
        code: 'INVALID_ARGS',
        message: `Invalid Git baseline reference syntax: "${targetRef}".`
      }
    };
  }

  const refRes = execSafeGit(gitRoot, ['rev-parse', '--verify', '--end-of-options', `${targetRef}^{commit}`]);
  const untrackedRes = execSafeGit(gitRoot, ['ls-files', '--others', '--exclude-standard', '-z']);
  const untrackedPaths = untrackedRes.ok
    ? untrackedRes.value
        .split('\0')
        .filter((p) => p.length > 0)
        .map((p) => p.replace(/\\/g, '/'))
    : [];

  if (!refRes.ok) {
    // VG-AUD-005: Fail CLOSED whenever an explicit --baseline ref does not resolve!
    if (explicitRefProvided) {
      return {
        mode: 'git-ref',
        gitRoot,
        headSha: null,
        baselineRef: null,
        changedFiles: [],
        sessionSnapshot: null,
        baselineError: {
          code: 'INVALID_ARGS',
          message: `Git baseline reference "${targetRef}" could not be resolved in ${gitRoot} (check ref name or shallow clone depth).`
        }
      };
    }

    // Only classify as unborn-head when repository genuinely has 0 commits
    const countRes = execSafeGit(gitRoot, ['rev-list', '--all', '--count']);
    const commitCount = countRes.ok ? Number(countRes.value.trim()) : 0;
    if (countRes.ok && commitCount > 0) {
      return {
        mode: 'git-head',
        gitRoot,
        headSha: null,
        baselineRef: null,
        changedFiles: [],
        sessionSnapshot: null,
        baselineError: {
          code: 'GIT_ERROR',
          message: 'HEAD could not be resolved even though repository contains commits.'
        }
      };
    }

    const stagedRes = execSafeGit(gitRoot, [
      'diff',
      '--cached',
      '--no-ext-diff',
      '--no-textconv',
      '--name-status',
      '-M',
      '-z',
      '--'
    ]);
    const stagedRecords = stagedRes.ok ? parseNameStatusZ(stagedRes.value) : [];
    const seen = new Set(stagedRecords.map((r) => r.currentPath));
    const combined: ChangedFileRecord[] = [...stagedRecords];
    for (const u of untrackedPaths) {
      if (!seen.has(u)) {
        combined.push({ status: 'untracked', currentPath: u, previousPath: null });
      }
    }
    return {
      mode: 'unborn-head',
      gitRoot,
      headSha: null,
      baselineRef: null,
      changedFiles: combined,
      sessionSnapshot: null
    };
  }

  const headSha = refRes.value.trim();
  // SEC-03: Explicit `--` separator after ref
  const diffRes = execSafeGit(gitRoot, [
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--name-status',
    '-M30%',
    '-z',
    targetRef,
    '--'
  ]);
  const diffRecords = diffRes.ok ? parseNameStatusZ(diffRes.value) : [];
  const seen = new Set(diffRecords.map((r) => r.currentPath));
  const combined: ChangedFileRecord[] = [...diffRecords];
  for (const u of untrackedPaths) {
    if (!seen.has(u)) {
      combined.push({ status: 'untracked', currentPath: u, previousPath: null });
    }
  }

  const sandbox = new SandboxedFs({
    projectRoot: absRoot,
    extraAllowedRoots: gitRoot !== absRoot ? [gitRoot] : []
  });
  const paired = pairUnstagedRenames(gitRoot, targetRef, combined, sandbox);

  return {
    mode: targetRef === 'HEAD' ? 'git-head' : 'git-ref',
    gitRoot,
    headSha,
    baselineRef: targetRef,
    changedFiles: paired,
    sessionSnapshot: null
  };
}
