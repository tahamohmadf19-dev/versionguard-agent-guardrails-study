import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT_PATH = path.join(ROOT, 'benchmarks', 'results', 'poc-perf-windows.json');

function runPerfWorkload(fileCount, iterations) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `vg-perf-${fileCount}-`));
  try {
    fs.cpSync(
      path.join(ROOT, 'fixtures', '_deps', 'zod-4.6.7', 'node_modules', 'zod'),
      path.join(tmp, 'node_modules', 'zod'),
      { recursive: true }
    );
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ name: `perf-${fileCount}`, version: '1.0.0', type: 'module', dependencies: { zod: '4.6.7' } }, null, 2),
      'utf8'
    );
    fs.writeFileSync(
      path.join(tmp, 'tsconfig.json'),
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
      ),
      'utf8'
    );
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    for (let i = 0; i < fileCount; i++) {
      const code = [
        "import { z } from 'zod';",
        `export const schema${i} = z.object({ email: z.string({ required_error: 'req' }).email() });`,
        `export function run${i}(x: unknown) {`,
        `  const r = schema${i}.safeParse(x);`,
        '  return r.success ? r.data : r.error.errors;',
        '}',
        ''
      ].join('\n');
      fs.writeFileSync(path.join(tmp, 'src', `mod${i}.ts`), code, 'utf8');
    }

    const wallMs = [];
    const engineMs = [];
    const peakRssMb = [];
    let diagCount = 0;

    for (let i = 0; i < iterations; i++) {
      const t0 = performance.now();
      const res = spawnSync(process.execPath, [path.join(ROOT, 'bin', 'versionguard.js'), 'check', '--json'], {
        cwd: tmp,
        encoding: 'utf8',
        shell: false
      });
      const dt = Number((performance.now() - t0).toFixed(1));
      wallMs.push(dt);
      const parsed = JSON.parse(res.stdout);
      engineMs.push(parsed.metrics.durationMs);
      peakRssMb.push(parsed.metrics.peakRssMb);
      diagCount = parsed.compatibilityDiagnostics.length;
    }

    const warmWall = wallMs.slice(1).sort((a, b) => a - b);
    const warmEngine = engineMs.slice(1).sort((a, b) => a - b);
    const p = (arr, q) => arr[Math.min(arr.length - 1, Math.floor(arr.length * q))];

    return {
      fileCount,
      iterations,
      diagnosticsDetected: diagCount,
      coldWallMs: wallMs[0],
      warmWallP50Ms: p(warmWall, 0.5),
      warmWallP95Ms: p(warmWall, 0.95),
      coldEngineMs: engineMs[0],
      warmEngineP50Ms: p(warmEngine, 0.5),
      warmEngineP95Ms: p(warmEngine, 0.95),
      maxSingleCliPeakRssMb: Math.max(...peakRssMb),
      rawWallMs: wallMs,
      rawPeakRssMb: peakRssMb
    };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const report = {
  measuredAt: new Date().toISOString(),
  toolVersion: '0.1.0-poc.0',
  platform: `${process.platform}-${process.arch}`,
  osRelease: os.release(),
  cpuModel: os.cpus()[0]?.model ?? 'unknown',
  cpuCores: os.cpus().length,
  totalRamGb: Number((os.totalmem() / 1024 ** 3).toFixed(2)),
  nodeVersion: process.version,
  workloads: [runPerfWorkload(1, 6), runPerfWorkload(10, 6), runPerfWorkload(25, 6)]
};

fs.writeFileSync(OUT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(report, null, 2));
