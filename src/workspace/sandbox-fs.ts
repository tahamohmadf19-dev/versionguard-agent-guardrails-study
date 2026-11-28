import fs from 'node:fs';
import path from 'node:path';

export interface SandboxViolation {
  readonly attemptedPath: string;
  readonly reason: string;
}

export interface SandboxedFsOptions {
  readonly projectRoot: string;
  readonly extraAllowedRoots?: readonly string[];
  readonly maxSourceFileBytes?: number;
  readonly maxLockfileBytes?: number;
}

const DEFAULT_MAX_SOURCE_BYTES = 5 * 1024 * 1024; // 5 MB
const DEFAULT_MAX_LOCKFILE_BYTES = 50 * 1024 * 1024; // 50 MB

export function normalizeComparePath(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isSensitiveBasename(filePath: string): boolean {
  const base = path.basename(filePath).toLowerCase();
  if (base === '.env' || base.startsWith('.env.')) {
    return true;
  }
  return false;
}

function containsGitDirSegment(filePath: string): boolean {
  const parts = path.resolve(filePath).split(path.sep);
  return parts.some((seg) => seg.toLowerCase() === '.git');
}

export class SandboxedFs {
  readonly canonicalProjectRoot: string;
  private readonly allowedCanonicalRoots: readonly string[];
  private readonly maxSourceFileBytes: number;
  private readonly maxLockfileBytes: number;
  private readonly violations: SandboxViolation[] = [];
  private readonly violationDedup = new Set<string>();

  constructor(options: SandboxedFsOptions) {
    this.canonicalProjectRoot = this.tryRealpath(options.projectRoot) ?? path.resolve(options.projectRoot);
    const roots = [this.canonicalProjectRoot];
    for (const extra of options.extraAllowedRoots ?? []) {
      const canon = this.tryRealpath(extra);
      if (canon) roots.push(canon);
    }
    this.allowedCanonicalRoots = roots.map((r) => normalizeComparePath(r));
    this.maxSourceFileBytes = options.maxSourceFileBytes ?? DEFAULT_MAX_SOURCE_BYTES;
    this.maxLockfileBytes = options.maxLockfileBytes ?? DEFAULT_MAX_LOCKFILE_BYTES;
  }

  getViolations(): readonly SandboxViolation[] {
    return this.violations;
  }

  private recordViolation(attemptedPath: string, reason: string): void {
    const key = `${attemptedPath}::${reason}`;
    if (!this.violationDedup.has(key)) {
      this.violationDedup.add(key);
      this.violations.push({ attemptedPath, reason });
    }
  }

  private tryRealpath(targetPath: string): string | null {
    if (targetPath.includes('\0')) {
      this.recordViolation(targetPath, 'nul_byte_in_path');
      return null;
    }
    try {
      return fs.realpathSync.native(targetPath);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'ELOOP') {
        this.recordViolation(targetPath, 'circular_symlink');
      }
      return null;
    }
  }

  private isInsideAllowedRoots(canonicalPath: string): boolean {
    const cmp = normalizeComparePath(canonicalPath);
    for (const root of this.allowedCanonicalRoots) {
      if (cmp === root || cmp.startsWith(root + path.sep)) {
        return true;
      }
    }
    return false;
  }

  resolveSafePath(targetPath: string, recordOnEscape = true): string | null {
    if (!targetPath || targetPath.includes('\0')) {
      if (recordOnEscape) this.recordViolation(targetPath, 'malformed_path');
      return null;
    }
    if (isSensitiveBasename(targetPath)) {
      if (recordOnEscape) this.recordViolation(targetPath, 'sensitive_env_file_blocked');
      return null;
    }
    if (containsGitDirSegment(targetPath)) {
      return null;
    }
    const resolved = path.resolve(this.canonicalProjectRoot, targetPath);
    const canonical = this.tryRealpath(resolved);
    if (!canonical) {
      // Path does not exist yet or circular symlink
      return null;
    }
    // VG-AUD-016: Re-verify sensitive file & .git containment AFTER realpath resolution (blocks symlinks to .env/.git)
    if (isSensitiveBasename(canonical)) {
      if (recordOnEscape) this.recordViolation(targetPath, 'sensitive_env_file_blocked');
      return null;
    }
    if (containsGitDirSegment(canonical)) {
      if (recordOnEscape) this.recordViolation(targetPath, 'git_internal_path_blocked');
      return null;
    }
    if (!this.isInsideAllowedRoots(canonical)) {
      if (recordOnEscape) {
        this.recordViolation(targetPath, 'path_outside_allowed_boundary');
      }
      return null;
    }
    return canonical;
  }

  fileExists(targetPath: string): boolean {
    const safe = this.resolveSafePath(targetPath, false);
    if (!safe) return false;
    try {
      return fs.statSync(safe).isFile();
    } catch {
      return false;
    }
  }

  directoryExists(targetPath: string): boolean {
    const safe = this.resolveSafePath(targetPath, false);
    if (!safe) return false;
    try {
      return fs.statSync(safe).isDirectory();
    } catch {
      return false;
    }
  }

  readTextFile(targetPath: string, isLockfile = false): { content: string | null; skippedReason?: string } {
    const safe = this.resolveSafePath(targetPath, true);
    if (!safe) {
      return { content: null, skippedReason: 'outside_boundary_or_missing' };
    }
    try {
      const stat = fs.statSync(safe);
      if (!stat.isFile()) {
        return { content: null, skippedReason: 'not_a_file' };
      }
      const limit = isLockfile ? this.maxLockfileBytes : this.maxSourceFileBytes;
      if (stat.size > limit) {
        this.recordViolation(targetPath, `file_exceeds_max_bytes_${limit}`);
        return { content: null, skippedReason: `exceeds_max_bytes_${limit}` };
      }
      return { content: fs.readFileSync(safe, 'utf8') };
    } catch {
      return { content: null, skippedReason: 'read_error' };
    }
  }

  getDirectories(targetPath: string): string[] {
    const safe = this.resolveSafePath(targetPath, false);
    if (!safe) return [];
    try {
      const entries = fs.readdirSync(safe, { withFileTypes: true });
      const dirs: string[] = [];
      for (const entry of entries) {
        if (entry.name.toLowerCase() === '.git') continue;
        const childPath = path.join(safe, entry.name);
        if (this.directoryExists(childPath)) {
          dirs.push(entry.name);
        }
      }
      return dirs;
    } catch {
      return [];
    }
  }

  listFilesRecursive(
    baseDir: string,
    extensions: readonly string[],
    excludeDirNames: ReadonlySet<string>,
    maxFiles: number
  ): { files: string[]; truncated: boolean } {
    const safeBase = this.resolveSafePath(baseDir, true);
    if (!safeBase) return { files: [], truncated: false };
    const visitedDirs = new Set<string>();
    const results: string[] = [];
    let truncated = false;

    const walk = (dir: string): void => {
      if (truncated) return;
      const canonDir = this.resolveSafePath(dir, false);
      if (!canonDir) return;
      const key = normalizeComparePath(canonDir);
      if (visitedDirs.has(key)) return;
      visitedDirs.add(key);

      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(canonDir, { withFileTypes: true });
      } catch {
        return;
      }

      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (truncated) return;
        const full = path.join(canonDir, entry.name);
        if (entry.name.toLowerCase() === '.git' || isSensitiveBasename(full)) continue;
        if (entry.isDirectory() || entry.isSymbolicLink()) {
          if (excludeDirNames.has(entry.name)) continue;
          const safeChild = this.resolveSafePath(full, true);
          if (!safeChild) continue;
          try {
            const st = fs.statSync(safeChild);
            if (st.isDirectory()) {
              walk(safeChild);
              continue;
            }
            if (st.isFile() && extensions.some((ext) => safeChild.endsWith(ext))) {
              if (results.length >= maxFiles) {
                truncated = true;
                return;
              }
              results.push(safeChild);
            }
          } catch {
            // Skip broken symlinks
          }
        } else if (entry.isFile()) {
          if (extensions.some((ext) => full.endsWith(ext))) {
            if (results.length >= maxFiles) {
              truncated = true;
              return;
            }
            results.push(full);
          }
        }
      }
    };

    walk(safeBase);
    return { files: results, truncated };
  }
}
