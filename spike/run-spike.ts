import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import ts from 'typescript';

interface LatencyStats {
  coldMs: number;
  warmP50Ms: number;
  warmP95Ms: number;
  warmRunsMs: number[];
  peakRssMb: number;
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number((sorted[idx] ?? 0).toFixed(1));
}

function createSyntheticRepo(rootDir: string, fileCount: number): string[] {
  const srcDir = path.join(rootDir, 'src');
  fs.mkdirSync(srcDir, { recursive: true });
  fs.writeFileSync(
    path.join(rootDir, 'package.json'),
    JSON.stringify({ name: 'spike-synth-repo', version: '1.0.0', type: 'module' }, null, 2)
  );
  fs.writeFileSync(
    path.join(rootDir, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2023',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          strict: true,
          skipLibCheck: true,
          noEmit: true,
          incremental: true,
          tsBuildInfoFile: './.vg-spike.tsbuildinfo'
        },
        include: ['src/**/*.ts']
      },
      null,
      2
    )
  );

  const files: string[] = [];
  // Shared base types file
  const sharedFile = path.join(srcDir, 'shared.ts');
  fs.writeFileSync(
    sharedFile,
    `export interface EntityBase { id: string; createdAt: number; tags: readonly string[]; }\n` +
      `/** @deprecated Use formatEntityV2 instead */\n` +
      `export function formatEntity(e: EntityBase): string { return e.id; }\n` +
      `export function formatEntityV2(e: EntityBase): string { return \`\${e.id}:\${e.createdAt}\`; }\n`
  );
  files.push(sharedFile);

  for (let i = 1; i < fileCount; i++) {
    const prevIdx = i - 1;
    const prevImport =
      prevIdx === 0
        ? `import { type EntityBase, formatEntityV2 } from './shared.js';`
        : `import { type EntityBase, formatEntityV2 } from './shared.js';\nimport { compute${prevIdx} } from './mod_${prevIdx}.js';`;
    const body =
      prevIdx === 0
        ? `export interface Mod${i} extends EntityBase { value${i}: number; }\nexport function compute${i}(x: Mod${i}): string { return formatEntityV2(x) + ':' + x.value${i}; }\n`
        : `export interface Mod${i} extends EntityBase { value${i}: number; }\nexport function compute${i}(x: Mod${i}): string { return compute${prevIdx}({ ...x, value${prevIdx}: x.value${i} }) + formatEntityV2(x); }\n`;
    const fp = path.join(srcDir, `mod_${i}.ts`);
    fs.writeFileSync(fp, `${prevImport}\n${body}`);
    files.push(fp);
  }
  return files;
}

function loadTsConfig(rootDir: string): ts.ParsedCommandLine {
  const configPath = path.join(rootDir, 'tsconfig.json');
  const readRes = ts.readConfigFile(configPath, ts.sys.readFile);
  if (readRes.error) {
    throw new Error(ts.flattenDiagnosticMessageText(readRes.error.messageText, '\n'));
  }
  return ts.parseJsonConfigFileContent(readRes.config, ts.sys, rootDir);
}

function benchCreateProgram(rootDir: string, targetFile: string): LatencyStats {
  const measureOnce = (iter: number): number => {
    fs.appendFileSync(targetFile, `\nexport const touch_${iter} = ${iter};\n`);
    const t0 = performance.now();
    const parsed = loadTsConfig(rootDir);
    const prog = ts.createProgram({
      rootNames: parsed.fileNames,
      options: { ...parsed.options, incremental: false }
    });
    const sf = prog.getSourceFile(targetFile);
    if (sf) {
      prog.getSemanticDiagnostics(sf);
    }
    return performance.now() - t0;
  };

  const coldMs = Number(measureOnce(0).toFixed(1));
  const warmRunsMs: number[] = [];
  let peakRss = process.memoryUsage().rss;
  for (let i = 1; i <= 7; i++) {
    warmRunsMs.push(Number(measureOnce(i).toFixed(1)));
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
  }
  return {
    coldMs,
    warmP50Ms: percentile(warmRunsMs, 50),
    warmP95Ms: percentile(warmRunsMs, 95),
    warmRunsMs,
    peakRssMb: Number((peakRss / (1024 * 1024)).toFixed(1))
  };
}

function benchIncrementalProgram(rootDir: string, targetFile: string): LatencyStats & { cacheInvalidationVerified: boolean } {
  const buildInfoPath = path.join(rootDir, '.vg-spike.tsbuildinfo');
  if (fs.existsSync(buildInfoPath)) fs.unlinkSync(buildInfoPath);

  const runOnce = (codeSuffix: string): { ms: number; diagCount: number } => {
    fs.writeFileSync(targetFile, codeSuffix);
    const t0 = performance.now();
    const parsed = loadTsConfig(rootDir);
    const opts: ts.CompilerOptions = {
      ...parsed.options,
      incremental: true,
      noEmit: false,
      tsBuildInfoFile: buildInfoPath
    };
    const host = ts.createIncrementalCompilerHost(opts);
    const originalWrite = host.writeFile.bind(host);
    // Only persist .tsbuildinfo; never emit .js/.d.ts into the inspected repository
    host.writeFile = (fileName, data, writeByteOrderMark, onError, sourceFiles) => {
      if (fileName.endsWith('.tsbuildinfo')) {
        originalWrite(fileName, data, writeByteOrderMark, onError, sourceFiles);
      }
    };
    const builder = ts.createIncrementalProgram({
      rootNames: parsed.fileNames,
      options: opts,
      host
    });
    const prog = builder.getProgram();
    const sf = prog.getSourceFile(targetFile);
    const diags = sf ? prog.getSemanticDiagnostics(sf) : [];
    builder.emit();
    return { ms: Number((performance.now() - t0).toFixed(1)), diagCount: diags.length };
  };

  const baseValid = `import { type EntityBase, formatEntityV2 } from './shared.js';\nexport interface Mod199 extends EntityBase { value199: number; }\nexport function compute199(x: Mod199): string { return formatEntityV2(x) + ':' + x.value199; }\n`;
  const coldRes = runOnce(baseValid);

  const warmRunsMs: number[] = [];
  let peakRss = process.memoryUsage().rss;
  for (let i = 1; i <= 7; i++) {
    const res = runOnce(`${baseValid}export const warm_${i} = ${i};\n`);
    warmRunsMs.push(res.ms);
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
  }

  // Cache invalidation check: introduce a real type error, confirm detected, then fix and confirm cleared
  const brokenRes = runOnce(`${baseValid}export const broken: number = "not-a-number";\n`);
  const fixedRes = runOnce(baseValid);
  const cacheInvalidationVerified = brokenRes.diagCount >= 1 && fixedRes.diagCount === 0 && fs.existsSync(buildInfoPath);

  return {
    coldMs: coldRes.ms,
    warmP50Ms: percentile(warmRunsMs, 50),
    warmP95Ms: percentile(warmRunsMs, 95),
    warmRunsMs,
    peakRssMb: Number((peakRss / (1024 * 1024)).toFixed(1)),
    cacheInvalidationVerified
  };
}

function benchLanguageService(rootDir: string, targetFile: string): LatencyStats & { suggestionDiagWorks: boolean } {
  const parsed = loadTsConfig(rootDir);
  const versions = new Map<string, number>();
  for (const f of parsed.fileNames) versions.set(path.resolve(f), 1);

  const tCold0 = performance.now();
  const servicesHost: ts.LanguageServiceHost = {
    getScriptFileNames: () => parsed.fileNames,
    getScriptVersion: (fileName) => String(versions.get(path.resolve(fileName)) ?? 1),
    getScriptSnapshot: (fileName) => {
      if (!fs.existsSync(fileName)) return undefined;
      return ts.ScriptSnapshot.fromString(fs.readFileSync(fileName, 'utf8'));
    },
    getCurrentDirectory: () => rootDir,
    getCompilationSettings: () => parsed.options,
    getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories
  };

  const ls = ts.createLanguageService(servicesHost, ts.createDocumentRegistry());
  ls.getSemanticDiagnostics(targetFile);
  const coldMs = Number((performance.now() - tCold0).toFixed(1));

  // Verify suggestion diagnostics (TS6385 @deprecated)
  const baseWithDeprecated = `import { type EntityBase, formatEntity } from './shared.js';\nexport function useDep(x: EntityBase): string { return formatEntity(x); }\n`;
  fs.writeFileSync(targetFile, baseWithDeprecated);
  versions.set(path.resolve(targetFile), 2);
  const suggestions = ls.getSuggestionDiagnostics(targetFile);
  const suggestionDiagWorks = suggestions.some((d) => d.code === 6385);

  const warmRunsMs: number[] = [];
  let peakRss = process.memoryUsage().rss;
  for (let i = 1; i <= 7; i++) {
    fs.writeFileSync(targetFile, `${baseWithDeprecated}export const ls_${i} = ${i};\n`);
    versions.set(path.resolve(targetFile), i + 2);
    const t0 = performance.now();
    ls.getSemanticDiagnostics(targetFile);
    ls.getSuggestionDiagnostics(targetFile);
    warmRunsMs.push(Number((performance.now() - t0).toFixed(1)));
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
  }
  ls.dispose();

  return {
    coldMs,
    warmP50Ms: percentile(warmRunsMs, 50),
    warmP95Ms: percentile(warmRunsMs, 95),
    warmRunsMs,
    peakRssMb: Number((peakRss / (1024 * 1024)).toFixed(1)),
    suggestionDiagWorks
  };
}

function verifyGitBaselineSafety(): Record<string, unknown> {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-spike-git-'));
  try {
    const git = (args: string[]): string =>
      execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
        cwd: repoDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
      });

    git(['init', '-b', 'main']);
    git(['config', 'user.email', 'spike@versionguard.local']);
    git(['config', 'user.name', 'Spike Runner']);

    // Check unborn HEAD detection
    let unbornDetected = false;
    try {
      git(['rev-parse', '--verify', 'HEAD']);
    } catch {
      unbornDetected = true;
    }

    fs.writeFileSync(path.join(repoDir, 'a.ts'), 'export const a = 1 as any;\n');
    const untrackedBeforeCommit = git(['ls-files', '--others', '--exclude-standard', '-z'])
      .split('\0')
      .filter(Boolean);

    git(['add', 'a.ts']);
    git(['commit', '-m', 'initial']);

    // Create staged, unstaged, renamed, and untracked files
    fs.writeFileSync(path.join(repoDir, 'a.ts'), 'export const a = 1 as any;\nexport const b = 2 as any;\n');
    fs.writeFileSync(path.join(repoDir, 'new-file.ts'), 'export const c = 3 as any;\n');

    const diffOut = git(['diff', '--no-ext-diff', '--no-textconv', '--name-status', '-M', '-z', 'HEAD']);
    const untrackedOut = git(['ls-files', '--others', '--exclude-standard', '-z'])
      .split('\0')
      .filter(Boolean);

    return {
      unbornDetected,
      untrackedBeforeCommit,
      diffContainsA: diffOut.includes('a.ts'),
      untrackedAfterCommit: untrackedOut
    };
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const freeRamBefore = Number((os.freemem() / (1024 * 1024 * 1024)).toFixed(2));
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-spike-perf-'));
  try {
    const files = createSyntheticRepo(tmpRoot, 200);
    const targetFile = files[files.length - 1]!;

    const progStats = benchCreateProgram(tmpRoot, targetFile);
    const incStats = benchIncrementalProgram(tmpRoot, targetFile);
    const lsStats = benchLanguageService(tmpRoot, targetFile);
    const gitCheck = verifyGitBaselineSafety();

    const report = {
      observedAt: new Date().toISOString(),
      nodeVersion: process.version,
      tsVersion: ts.version,
      platform: `${os.platform()} ${os.release()}`,
      freeRamBeforeGb: freeRamBefore,
      syntheticFileCount: files.length,
      strategies: {
        createProgram: progStats,
        createIncrementalProgram: incStats,
        languageServiceInProcess: lsStats
      },
      gitBaselineVerification: gitCheck
    };
    console.log(JSON.stringify(report, null, 2));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
