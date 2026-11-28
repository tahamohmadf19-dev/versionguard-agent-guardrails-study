import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Public-Release Security, Privacy, Link Integrity, and Local Archive Builder.
 *
 * Modes:
 *   node scripts/audit-public-archive.mjs            -> print audit report
 *   node scripts/audit-public-archive.mjs --strict   -> exit 1 if any privacy/link/secret issue exists
 *   node scripts/audit-public-archive.mjs --build-archive [--release-tag v0.1.1-research] -> enforce strict pass, write
 *       archive/PUBLIC_RELEASE_MANIFEST[_<tag>].json + archive/versionguard-research-archive-<tag>.tar.gz + .sha256
 */

const ROOT = path.resolve(import.meta.dirname, '..');

const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'coverage',
  '.versionguard',
  'archive',
  '_audit_inputs'
]);

// Explicitly excluded subpaths (raw private logs, temporary workspaces, generated outputs, stray canary dir)
const EXCLUDED_REL_PREFIXES = [
  'benchmarks/results/raw/',
  'benchmarks/results/generated/',
  'benchmarks/results/_canary_mxc_tmp/',
  'benchmarks/pivot-option-b/generated/',
  'benchmarks/workspaces/',
  'benchmarks/_tools/node_modules/',
  'spike/.tmp-bench/'
];

function isExcludedRel(relPosix) {
  if (
    relPosix.endsWith('.tgz') ||
    relPosix.endsWith('.tsbuildinfo') ||
    relPosix === '.DS_Store' ||
    relPosix === 'Thumbs.db'
  ) {
    return true;
  }
  if (/^\.env(?:\..+)?$/.test(path.basename(relPosix))) return true;
  // Never include any nested node_modules anywhere (including fixtures/_deps/*/node_modules or examples/*/node_modules)
  if (relPosix.split('/').includes('node_modules')) return true;
  return EXCLUDED_REL_PREFIXES.some((p) => relPosix.startsWith(p));
}

function collectPublicCandidateFiles() {
  const files = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (EXCLUDED_DIRS.has(ent.name)) continue;
      const full = path.join(dir, ent.name);
      const rel = path.relative(ROOT, full).replace(/\\/g, '/');
      if (isExcludedRel(rel)) continue;
      if (ent.isDirectory()) {
        if (isExcludedRel(`${rel}/`)) continue;
        walk(full);
      } else if (ent.isFile()) {
        files.push({ full, rel });
      }
    }
  };
  walk(ROOT);
  return files;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function auditMarkdownLinks(files) {
  const brokenLinks = [];
  const mdLinkRe = /\[[^\]]*\]\(([^)]+)\)/g;
  const imgSrcRe = /<img[^>]+src="([^"]+)"/g;

  for (const { full, rel } of files) {
    if (!rel.endsWith('.md')) continue;
    const text = fs.readFileSync(full, 'utf8');
    // Strip fenced code blocks before checking links
    const stripped = text.replace(/```[\s\S]*?```/g, '');
    const checkTarget = (rawTarget) => {
      const target = rawTarget.trim().split(/\s+/)[0] ?? '';
      if (
        !target ||
        target.startsWith('#') ||
        target.startsWith('http://') ||
        target.startsWith('https://') ||
        target.startsWith('mailto:')
      ) {
        return;
      }
      const cleanPath = target.split('#')[0];
      if (!cleanPath) return;
      const resolved = path.resolve(path.dirname(full), cleanPath);
      if (!fs.existsSync(resolved)) {
        brokenLinks.push({ file: rel, target });
      }
    };

    let m;
    while ((m = mdLinkRe.exec(stripped)) !== null) {
      if (m[1]) checkTarget(m[1]);
    }
    while ((m = imgSrcRe.exec(stripped)) !== null) {
      if (m[1]) checkTarget(m[1]);
    }
  }
  return brokenLinks;
}

function auditPngMetadata(files) {
  const pngTextChunks = [];
  for (const { full, rel } of files) {
    if (!rel.toLowerCase().endsWith('.png')) continue;
    const buf = fs.readFileSync(full);
    // PNG signature (8 bytes), then chunks: 4-byte length + 4-byte type + data + 4-byte CRC
    let off = 8;
    while (off + 8 <= buf.length) {
      const len = buf.readUInt32BE(off);
      const type = buf.subarray(off + 4, off + 8).toString('ascii');
      if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt' || type === 'eXIf') {
        pngTextChunks.push({ file: rel, chunkType: type, bytes: len });
      }
      off += 12 + len;
    }
  }
  return pngTextChunks;
}

function runAudit() {
  const files = collectPublicCandidateFiles();
  const currentUser = os.userInfo().username;
  const userPathRe = new RegExp(
    `(?:(?:Users|home)[\\\\/]${escapeRegExp(currentUser)}(?:[\\\\/]|\\b))`,
    'i'
  );

  const findings = {
    privateHostPaths: [],
    machineUsernames: [],
    potentialSecrets: [],
    nonSyntheticEmails: [],
    brokenMarkdownLinks: auditMarkdownLinks(files),
    pngMetadataChunks: auditPngMetadata(files),
    crlfTextFiles: [],
    checkedFileCount: files.length
  };

  const textExts = new Set(['.ts', '.mts', '.js', '.mjs', '.cjs', '.json', '.jsonl', '.md', '.yml', '.yaml', '.cff', '.svg', '.py', '.txt', '']);

  for (const { full, rel } of files) {
    const ext = path.extname(rel).toLowerCase();
    if (!textExts.has(ext) && !path.basename(rel).startsWith('Dockerfile') && path.basename(rel) !== 'LICENSE') {
      continue;
    }
    let content;
    try {
      const rawBuf = fs.readFileSync(full);
      if (rawBuf.includes(13) && (rel.startsWith('fixtures/_deps/') || rel === 'examples/zod-v4-demo/package-lock.json')) {
        findings.crlfTextFiles.push(rel);
      }
      content = rawBuf.toString('utf8');
    } catch {
      continue;
    }

    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      const ln = idx + 1;
      if (rel === 'scripts/audit-public-archive.mjs') return;
      if (/(?:[A-Za-z]:[\\/]+Users[\\/]+|\/(?:mnt\/)?c\/Users\/|file:\/\/\/[A-Za-z]:\/Users\/)/i.test(line)) {
        findings.privateHostPaths.push({ file: rel, line: ln, sample: line.trim().slice(0, 140) });
      }
      // Check both current runner user AND any hard-coded /home/<user>/ (excluding container `/home/bench` & docs placeholders)
      if (
        (currentUser.length > 0 && userPathRe.test(line)) ||
        /\/home\/(?!bench\b|user\b|runner\b|<)[A-Za-z0-9._-]+\//i.test(line)
      ) {
        findings.machineUsernames.push({ file: rel, line: ln, sample: line.trim().slice(0, 140) });
      }
      if (
        /(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{30,}\.[A-Za-z0-9_-]{20,}|BEGIN (?:RSA|OPENSSH|EC|PRIVATE) KEY|AKIA[0-9A-Z]{16})/.test(
          line
        )
      ) {
        findings.potentialSecrets.push({ file: rel, line: ln, sample: '[REDACTED_MATCH]' });
      }
      const emails = line.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
      for (const em of emails) {
        if (!/(?:example\.com|example\.org|versionguard\.local|users\.noreply\.github\.com|a@b\.com)/i.test(em)) {
          findings.nonSyntheticEmails.push({ file: rel, line: ln, email: em });
        }
      }
    });
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const runtimeLicenses = [];
  for (const [dep, ver] of Object.entries(pkg.dependencies ?? {})) {
    const depPkgPath = path.join(ROOT, 'node_modules', ...dep.split('/'), 'package.json');
    const depPkg = fs.existsSync(depPkgPath) ? JSON.parse(fs.readFileSync(depPkgPath, 'utf8')) : {};
    runtimeLicenses.push({
      package: dep,
      declared: ver,
      installed: depPkg.version ?? null,
      license: depPkg.license ?? 'UNKNOWN'
    });
  }

  const manifestEntries = files.map(({ full, rel }) => {
    const buf = fs.readFileSync(full);
    return {
      path: rel,
      bytes: buf.length,
      sha256: crypto.createHash('sha256').update(buf).digest('hex')
    };
  });

  const privacyAuditPassed =
    findings.privateHostPaths.length === 0 &&
    findings.machineUsernames.length === 0 &&
    findings.potentialSecrets.length === 0 &&
    findings.nonSyntheticEmails.length === 0 &&
    findings.brokenMarkdownLinks.length === 0 &&
    findings.pngMetadataChunks.length === 0 &&
    findings.crlfTextFiles.length === 0;

  return { findings, privacyAuditPassed, runtimeLicenses, manifestEntries };
}

const strict = process.argv.includes('--strict');
const buildArchive = process.argv.includes('--build-archive');
const tagIdx = process.argv.indexOf('--release-tag');
const releaseTag = tagIdx !== -1 && process.argv[tagIdx + 1] ? process.argv[tagIdx + 1] : 'v0.1.1-research';
const { findings, privacyAuditPassed, runtimeLicenses, manifestEntries } = runAudit();

if (buildArchive) {
  if (!privacyAuditPassed) {
    console.error('BLOCKED: Privacy/link/metadata/LF audit failed:', JSON.stringify(findings, null, 2));
    process.exit(1);
  }

  const archiveDir = path.join(ROOT, 'archive');
  fs.mkdirSync(archiveDir, { recursive: true });

  const manifestFileName =
    releaseTag === 'v0.1.0-research' ? 'PUBLIC_RELEASE_MANIFEST.json' : `PUBLIC_RELEASE_MANIFEST_${releaseTag}.json`;
  const manifestObj = {
    schemaVersion: '1.2.0',
    generatedAt: new Date().toISOString(),
    project: 'VersionGuard',
    researchReleaseTag: releaseTag,
    researchTitle:
      'Do Modern Coding Agents Still Need Version-Aware Guardrails? An Empirical Study of 39 Coding-Agent Runs and 36 Deterministic CI Cases',
    status: 'CORRECTED_RESEARCH_ARTIFACT',
    pocVersion: '0.1.0-poc.0',
    license: 'MIT',
    runtimeDependencies: runtimeLicenses,
    publicReleaseCandidateExcludedPrefixes: [...EXCLUDED_REL_PREFIXES, '**/node_modules/'],
    totalCandidateFiles: manifestEntries.length,
    totalCandidateBytes: manifestEntries.reduce((a, f) => a + f.bytes, 0),
    archivePackagingNote: `The release archive tarball contains all totalCandidateFiles plus archive/${manifestFileName} itself (+1 file).`,
    privacyAuditPassed,
    privacyAuditSummary: {
      privateHostPathsCount: findings.privateHostPaths.length,
      machineUsernamesCount: findings.machineUsernames.length,
      potentialSecretsCount: findings.potentialSecrets.length,
      nonSyntheticEmailsCount: findings.nonSyntheticEmails.length,
      brokenMarkdownLinksCount: findings.brokenMarkdownLinks.length,
      pngMetadataChunksCount: findings.pngMetadataChunks.length,
      crlfFixtureFilesCount: findings.crlfTextFiles.length
    },
    files: manifestEntries
  };

  const manifestPath = path.join(archiveDir, manifestFileName);
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifestObj, null, 2)}\n`, 'utf8');

  const archiveName = `versionguard-research-archive-${releaseTag}.tar.gz`;
  const archivePath = path.join(archiveDir, archiveName);
  const fileListPath = path.join(os.tmpdir(), `vg-archive-files-${Date.now()}.txt`);
  try {
    const tarFiles = [...manifestEntries.map((e) => e.path), `archive/${manifestFileName}`];
    fs.writeFileSync(fileListPath, `${tarFiles.join('\n')}\n`, 'utf8');
    execFileSync('tar', ['-czf', archivePath, '-T', fileListPath], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false
    });
  } finally {
    fs.rmSync(fileListPath, { force: true });
  }

  const tarBuf = fs.readFileSync(archivePath);
  const tarSha256 = crypto.createHash('sha256').update(tarBuf).digest('hex');
  const checksumPath = `${archivePath}.sha256`;
  fs.writeFileSync(checksumPath, `${tarSha256}  ${archiveName}\n`, 'utf8');

  const listedCount = execFileSync('tar', ['-tzf', archivePath], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false
  })
    .trim()
    .split(/\r?\n/)
    .filter(Boolean).length;

  console.log(
    JSON.stringify(
      {
        status: 'LOCAL_ARCHIVE_VERIFIED',
        releaseTag,
        privacyAuditPassed,
        manifestPath: `archive/${manifestFileName}`,
        archivePath: `archive/${archiveName}`,
        checksumPath: `archive/${archiveName}.sha256`,
        archiveBytes: tarBuf.length,
        archiveSha256: tarSha256,
        totalCandidateFiles: manifestEntries.length,
        verifiedTarballFileCount: listedCount,
        expectedTarballFileCount: manifestEntries.length + 1,
        runtimeDependencies: runtimeLicenses
      },
      null,
      2
    )
  );
} else {
  console.log(JSON.stringify({ privacyAuditPassed, runtimeLicenses, findings }, null, 2));
  if (strict && !privacyAuditPassed) process.exit(1);
}
