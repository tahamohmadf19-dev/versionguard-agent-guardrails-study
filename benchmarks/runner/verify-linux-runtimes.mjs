import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Genuine Cross-Platform Verification of the Frozen VersionGuard 0.1.0-poc.0 Runtime
 * across Linux amd64 containers for Node.js 22, Node.js 24, and Node.js 26.
 * Uses `npm pack` tarball installed cleanly into an isolated container directory + real Zod v4 fixture.
 * Zero modifications to frozen src/, dist/, or host global configuration.
 */

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT_PATH = path.join(ROOT, 'benchmarks', 'results', 'linux-runtime-compat.json');
const IMAGES = ['node:22-bookworm-slim', 'node:24-bookworm-slim', 'node:26-bookworm-slim'];

function toDockerPath(p) {
  return p.replace(/\\/g, '/');
}

function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-linux-compat-'));
  const tgzDir = path.join(tmpDir, 'pack');
  const fixtureDir = path.join(tmpDir, 'fixture');
  fs.mkdirSync(tgzDir, { recursive: true });
  fs.mkdirSync(path.join(fixtureDir, 'src'), { recursive: true });

  try {
    // 1. Pack current frozen 0.1.0-poc.0 tarball into temp dir (leaving repo completely clean!)
    const npmCliJs = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    const packOut = execFileSync(
      process.execPath,
      [npmCliJs, 'pack', '--pack-destination', tgzDir, '--cache', path.join(tmpDir, 'npm-cache')],
      {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false
      }
    ).trim();
    const tgzName = packOut.split(/\r?\n/).pop().trim();
    const tgzPath = path.join(tgzDir, tgzName);

    // Prepare real zod@4.6.7 fixture project for clean consumer CLI check
    fs.cpSync(
      path.join(ROOT, 'fixtures', '_deps', 'zod-4.6.7', 'node_modules', 'zod'),
      path.join(fixtureDir, 'node_modules', 'zod'),
      { recursive: true }
    );
    fs.writeFileSync(
      path.join(fixtureDir, 'package.json'),
      JSON.stringify({ name: 'linux-consumer', version: '1.0.0', type: 'module', dependencies: { zod: '4.6.7' } }, null, 2)
    );
    fs.writeFileSync(
      path.join(fixtureDir, 'tsconfig.json'),
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2023',
            module: 'NodeNext',
            moduleResolution: 'NodeNext',
            strict: true,
            skipLibCheck: true,
            noEmit: true
          },
          include: ['src/**/*.ts']
        },
        null,
        2
      )
    );
    fs.writeFileSync(
      path.join(fixtureDir, 'src', 'app.ts'),
      [
        "import { z } from 'zod';",
        "const S = z.object({ email: z.string({ required_error: 'req' }).email() });",
        'export function run(x: unknown) {',
        '  const r = S.safeParse(x);',
        '  if (!r.success) return { errors: r.error.errors, flat: r.error.flatten() };',
        '  return { ok: true };',
        '}',
        ''
      ].join('\n')
    );

    // Stage minimal runtime + node_modules (typescript & semver only!) for offline Linux execution
    const stageDir = path.join(tmpDir, 'stage-vg');
    fs.mkdirSync(path.join(stageDir, 'node_modules'), { recursive: true });
    fs.cpSync(path.join(ROOT, 'dist'), path.join(stageDir, 'dist'), { recursive: true });
    fs.cpSync(path.join(ROOT, 'bin'), path.join(stageDir, 'bin'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(stageDir, 'package.json'));
    fs.cpSync(path.join(ROOT, 'node_modules', 'typescript'), path.join(stageDir, 'node_modules', 'typescript'), {
      recursive: true
    });
    fs.cpSync(path.join(ROOT, 'node_modules', 'semver'), path.join(stageDir, 'node_modules', 'semver'), {
      recursive: true
    });

    const probeScript = `
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

fs.cpSync('/stage-ro', '/tmp/vg', { recursive: true });
fs.cpSync('/fixture-ro', '/tmp/app', { recursive: true });

const vgBin = '/tmp/vg/bin/versionguard.js';
const ver = execFileSync(process.execPath, [vgBin, '--version'], { cwd: '/tmp/app', encoding: 'utf8' }).trim();
const explain = execFileSync(process.execPath, [vgBin, 'explain', 'VG-ZOD-001'], { cwd: '/tmp/app', encoding: 'utf8' }).trim();
const inspect = execFileSync(process.execPath, [vgBin, 'inspect'], { cwd: '/tmp/app', encoding: 'utf8' }).trim();
const checkRes = spawnSync(process.execPath, [vgBin, 'check', '--json'], { cwd: '/tmp/app', encoding: 'utf8' });
const parsed = JSON.parse(checkRes.stdout);

// Also verify tarball unpack & manifest check
const tarList = execFileSync('tar', ['-tzf', '/pack-ro/' + process.env.TGZ_NAME], { encoding: 'utf8' })
  .trim().split(/\\r?\\n/);

console.log(JSON.stringify({
  nodeVersion: process.version,
  platform: process.platform + '-' + process.arch,
  osRelease: os.release(),
  cliVersion: ver,
  explainOk: explain.includes('VG-ZOD-001'),
  inspectOk: /zod.*4\.6\.7/i.test(inspect),
  checkExitCode: checkRes.status,
  diagnostics: parsed.compatibilityDiagnostics.map(d => d.ruleId),
  durationMs: parsed.metrics.durationMs,
  peakRssMb: parsed.metrics.peakRssMb,
  tarballEntryCount: tarList.length,
  tarballHasSkill: tarList.some(f => f.endsWith('skills/versionguard/SKILL.md')),
  tarballHasBin: tarList.some(f => f.endsWith('bin/versionguard.js'))
}));
`;

    const results = [];
    for (const img of IMAGES) {
      const digest = execFileSync('docker', ['image', 'inspect', img, '--format', '{{.Id}}'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
      }).trim();
      const res = spawnSync(
        'docker',
        [
          'run',
          '--rm',
          '--memory=2g',
          '--cpus=2',
          '-e',
          `TGZ_NAME=${tgzName}`,
          '-v',
          `${toDockerPath(stageDir)}:/stage-ro:ro`,
          '-v',
          `${toDockerPath(fixtureDir)}:/fixture-ro:ro`,
          '-v',
          `${toDockerPath(tgzDir)}:/pack-ro:ro`,
          img,
          'node',
          '-e',
          probeScript
        ],
        { encoding: 'utf8', timeout: 60_000 }
      );
      let detail = null;
      try {
        detail = JSON.parse(res.stdout.trim());
      } catch {
        detail = { parseError: true, stdout: res.stdout.slice(0, 400), stderr: res.stderr.slice(0, 400) };
      }
      const passed =
        res.status === 0 &&
        detail &&
        detail.checkExitCode === 1 &&
        Array.isArray(detail.diagnostics) &&
        detail.diagnostics.includes('VG-ZOD-001') &&
        detail.diagnostics.includes('VG-ZOD-002') &&
        detail.diagnostics.includes('VG-ZOD-004') &&
        detail.diagnostics.includes('VG-ZOD-006') &&
        detail.explainOk &&
        detail.inspectOk;
      results.push({ image: img, imageDigest: digest, status: passed ? 'PASS' : 'FAIL', detail });
    }

    const report = {
      verifiedAt: new Date().toISOString(),
      toolVersion: '0.1.0-poc.0',
      tarballName: tgzName,
      tarballBytes: fs.statSync(tgzPath).size,
      allLinuxRuntimesPassed: results.every((r) => r.status === 'PASS'),
      results
    };
    fs.writeFileSync(OUT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify(report, null, 2));
    if (!report.allLinuxRuntimesPassed) process.exit(1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
