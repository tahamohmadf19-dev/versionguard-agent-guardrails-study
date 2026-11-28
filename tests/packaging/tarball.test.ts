import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');

function runNpmPackDryRunJson(): string {
  const npmCacheDir = path.join(os.tmpdir(), 'vg-npm-pack-cache');
  fs.mkdirSync(npmCacheDir, { recursive: true });
  const env = { ...process.env, npm_config_cache: npmCacheDir };
  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')
  ];
  const npmCli = candidates.find((p) => fs.existsSync(p));
  if (npmCli) {
    return execFileSync(process.execPath, [npmCli, 'pack', '--dry-run', '--json', '--cache', npmCacheDir], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      env
    });
  }
  return execFileSync('npm', ['pack', '--dry-run', '--json', '--cache', npmCacheDir], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    env
  });
}

describe('Local npm Tarball Content Verification (AMEND-010 / DIST-02)', () => {
  it('includes runtime dist, bin, skills/SKILL.md, LICENSE, notices and excludes fixtures/benchmarks/tests', () => {
    const raw = runNpmPackDryRunJson();
    const parsed = JSON.parse(raw) as Array<{ files: Array<{ path: string }> }>;
    const filePaths = (parsed[0]?.files ?? []).map((f) => f.path.replace(/\\/g, '/'));

    expect(filePaths).toContain('bin/versionguard.js');
    expect(filePaths).toContain('dist/index.js');
    expect(filePaths).toContain('dist/cli/main.js');
    expect(filePaths).toContain('skills/versionguard/SKILL.md');
    expect(filePaths).toContain('LICENSE');
    expect(filePaths).toContain('THIRD_PARTY_NOTICES.md');
    expect(filePaths).toContain('README.md');

    expect(filePaths.some((p) => p.startsWith('fixtures/'))).toBe(false);
    expect(filePaths.some((p) => p.startsWith('benchmarks/'))).toBe(false);
    expect(filePaths.some((p) => p.startsWith('tests/'))).toBe(false);
    expect(filePaths.some((p) => p.startsWith('spike/'))).toBe(false);
  });
});
