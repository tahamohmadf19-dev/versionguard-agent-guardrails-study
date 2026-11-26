import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BaselineMode,
  BypassOccurrence,
  Result,
  SessionSnapshot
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
}

const SNAPSHOT_REL_PATH = path.join('.versionguard', 'baseline.json');

/**
 * AMEND-004: Safe git execution using execFileSync (shell: false), disabling fsmonitor,
 * external diff drivers (--no-ext-diff), and textconv filters (--no-textconv).
 */
export function execSafeGit(cwd: string, args: readonly string[]): Result<string> {
  try {
    const out = execFileSync(
      'git',
      ['-c', 'core.fsmonitor=false', '-c', 'diff.external=', ...args],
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
  if (repoRelPosixPath.includes('\0') || ref.includes('\0')) return null;
  // Use `--` / explicit object syntax; --no-textconv avoids running repo-defined textconv filters
  const res = execSafeGit(gitRoot, ['show', '--no-textconv', `${ref}:${repoRelPosixPath}`]);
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

export function loadSessionSnapshot(projectRoot: string): SessionSnapshot | null {
  const snapPath = path.join(projectRoot, SNAPSHOT_REL_PATH);
  if (!fs.existsSync(snapPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(snapPath, 'utf8')) as SessionSnapshot;
    if (raw.schemaVersion === '1.0.0') return raw;
    return null;
  } catch {
    return null;
  }
}

export function saveSessionSnapshot(projectRoot: string): Result<string> {
  const absRoot = path.resolve(projectRoot);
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

  const tsconfigPath = path.join(absRoot, 'tsconfig.json');
  const effectiveTsConfigFlags = sandbox.fileExists(tsconfigPath)
    ? extractEffectiveTsConfigFlagsFromContent(absRoot, tsconfigPath)
    : {};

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
  const snapPath = path.join(path.resolve(projectRoot), SNAPSHOT_REL_PATH);
  if (!fs.existsSync(snapPath)) return false;
  fs.unlinkSync(snapPath);
  return true;
}

export function collectGitBaselineContext(
  projectRoot: string,
  requestedBaseline?: string
): GitBaselineContext {
  const absRoot = path.resolve(projectRoot);
  const savedSnap = loadSessionSnapshot(absRoot);

  // Explicit session snapshot or auto-detected snapshot when no explicit git ref was forced
  if (requestedBaseline === 'snapshot' || (!requestedBaseline && savedSnap)) {
    const topRes = execSafeGit(absRoot, ['rev-parse', '--show-toplevel']);
    const gitRoot = topRes.ok ? path.resolve(topRes.value.trim()) : null;
    if (savedSnap) {
      return {
        mode: 'session-snapshot',
        gitRoot,
        headSha: savedSnap.gitHeadSha,
        baselineRef: null,
        changedFiles: [],
        sessionSnapshot: savedSnap
      };
    }
  }

  const topRes = execSafeGit(absRoot, ['rev-parse', '--show-toplevel']);
  if (!topRes.ok) {
    return {
      mode: 'no-git',
      gitRoot: null,
      headSha: null,
      baselineRef: null,
      changedFiles: [],
      sessionSnapshot: null
    };
  }
  const gitRoot = path.resolve(topRes.value.trim());

  const targetRef = requestedBaseline && requestedBaseline !== 'snapshot' ? requestedBaseline : 'HEAD';
  const refRes = execSafeGit(gitRoot, ['rev-parse', '--verify', targetRef]);
  const untrackedRes = execSafeGit(gitRoot, ['ls-files', '--others', '--exclude-standard', '-z']);
  const untrackedPaths = untrackedRes.ok
    ? untrackedRes.value
        .split('\0')
        .filter((p) => p.length > 0)
        .map((p) => p.replace(/\\/g, '/'))
    : [];

  if (!refRes.ok) {
    // Unborn HEAD (repository initialized with 0 commits)
    const stagedRes = execSafeGit(gitRoot, ['diff', '--cached', '--no-ext-diff', '--no-textconv', '--name-status', '-M', '-z']);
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
  // `git diff --no-ext-diff --no-textconv --name-status -M30% -z <ref>` covers BOTH staged AND unstaged vs <ref>
  const diffRes = execSafeGit(gitRoot, [
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--name-status',
    '-M30%',
    '-z',
    targetRef
  ]);
  const diffRecords = diffRes.ok ? parseNameStatusZ(diffRes.value) : [];
  const seen = new Set(diffRecords.map((r) => r.currentPath));
  const combined: ChangedFileRecord[] = [...diffRecords];
  for (const u of untrackedPaths) {
    if (!seen.has(u)) {
      combined.push({ status: 'untracked', currentPath: u, previousPath: null });
    }
  }

  return {
    mode: targetRef === 'HEAD' ? 'git-head' : 'git-ref',
    gitRoot,
    headSha,
    baselineRef: targetRef,
    changedFiles: combined,
    sessionSnapshot: null
  };
}
