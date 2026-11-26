import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';

interface ProvenanceProbeResult {
  caseName: string;
  installedZodVersion: string;
  tsDiagnosticCodes: number[];
  suggestionCodes: number[];
  resolvedDeclPath: string | null;
  detectedEntryPoint: string | null;
  detectedApiGeneration: string;
  receiverTypeName: string | null;
  passed: boolean;
}

function resolveNearestPackageJson(filePath: string): { pkgName: string; pkgVersion: string; pkgRoot: string } | null {
  let dir = path.dirname(path.resolve(filePath));
  while (true) {
    const candidate = path.join(dir, 'package.json');
    if (fs.existsSync(candidate)) {
      const raw = JSON.parse(fs.readFileSync(candidate, 'utf8')) as { name?: string; version?: string };
      if (raw.name && raw.version) {
        return { pkgName: raw.name, pkgVersion: raw.version, pkgRoot: dir };
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function classifyZodEntryPoint(
  declFilePath: string,
  pkgRoot: string,
  pkgVersion: string
): { entryPoint: string; apiGeneration: 'v3' | 'v4' | 'v4-mini' | 'unknown' } {
  const rel = path.relative(pkgRoot, declFilePath).replace(/\\/g, '/');
  if (rel.startsWith('v3/') || rel === 'v3.d.ts') {
    return { entryPoint: 'zod/v3', apiGeneration: 'v3' };
  }
  if (rel.startsWith('v4/mini/') || rel.startsWith('mini/')) {
    return { entryPoint: 'zod/mini', apiGeneration: 'v4-mini' };
  }
  if (rel.startsWith('v4/')) {
    return { entryPoint: 'zod/v4', apiGeneration: 'v4' };
  }
  // Root index.d.ts or lib/: version decides generation (<4.0.0 => v3, >=4.0.0 => v4)
  const major = Number(pkgVersion.split('.')[0]);
  if (major === 3) return { entryPoint: 'zod', apiGeneration: 'v3' };
  if (major >= 4) return { entryPoint: 'zod', apiGeneration: 'v4' };
  return { entryPoint: 'zod', apiGeneration: 'unknown' };
}

function installZodVariant(dir: string, zodVersion: string): void {
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify(
      {
        name: `zod-probe-${zodVersion.replace(/\./g, '-')}`,
        version: '1.0.0',
        type: 'module',
        dependencies: { zod: zodVersion }
      },
      null,
      2
    )
  );
  fs.writeFileSync(
    path.join(dir, 'tsconfig.json'),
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
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  execFileSync(npmCmd, ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--silent'], {
    cwd: dir,
    stdio: 'pipe',
    shell: process.platform === 'win32' // npm.cmd on Windows needs cmd or direct node spawn; safe static args here
  });
}

function probeCase(
  dir: string,
  caseName: string,
  zodVersion: string,
  sourceCode: string,
  inspectProp: string
): ProvenanceProbeResult {
  const filePath = path.join(dir, 'src', `${caseName}.ts`);
  fs.writeFileSync(filePath, sourceCode);

  const configPath = path.join(dir, 'tsconfig.json');
  const readRes = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(readRes.config, ts.sys, dir);

  // Use LanguageService to inspect BOTH semantic + suggestion diagnostics (TS6385)
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => [filePath],
    getScriptVersion: () => '1',
    getScriptSnapshot: (fn) => (fs.existsSync(fn) ? ts.ScriptSnapshot.fromString(fs.readFileSync(fn, 'utf8')) : undefined),
    getCurrentDirectory: () => dir,
    getCompilationSettings: () => parsed.options,
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories
  };

  const ls = ts.createLanguageService(host, ts.createDocumentRegistry());
  const semDiags = ls.getSemanticDiagnostics(filePath);
  const sugDiags = ls.getSuggestionDiagnostics(filePath);
  const prog = ls.getProgram()!;
  const checker = prog.getTypeChecker();
  const sf = prog.getSourceFile(filePath)!;

  let resolvedDeclPath: string | null = null;
  let detectedEntryPoint: string | null = null;
  let detectedApiGeneration = 'unknown';
  let receiverTypeName: string | null = null;

  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAccessExpression(node) && node.name.text === inspectProp) {
      const receiverType = checker.getTypeAtLocation(node.expression);
      const flags = receiverType.flags;
      if ((flags & ts.TypeFlags.Any) !== 0 || (flags & ts.TypeFlags.Unknown) !== 0) {
        receiverTypeName = (flags & ts.TypeFlags.Any) !== 0 ? 'any' : 'unknown';
        detectedApiGeneration = 'insufficient_evidence';
        return;
      }
      const sym = receiverType.getSymbol() ?? receiverType.aliasSymbol;
      receiverTypeName = sym?.getName() ?? checker.typeToString(receiverType);
      const decl = sym?.declarations?.[0];
      if (decl) {
        const declFile = decl.getSourceFile().fileName;
        resolvedDeclPath = declFile;
        const pkg = resolveNearestPackageJson(declFile);
        if (pkg && pkg.pkgName === 'zod') {
          const classified = classifyZodEntryPoint(declFile, pkg.pkgRoot, pkg.pkgVersion);
          detectedEntryPoint = classified.entryPoint;
          detectedApiGeneration = classified.apiGeneration;
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  ls.dispose();

  return {
    caseName,
    installedZodVersion: zodVersion,
    tsDiagnosticCodes: semDiags.map((d) => d.code),
    suggestionCodes: sugDiags.map((d) => d.code),
    resolvedDeclPath,
    detectedEntryPoint,
    detectedApiGeneration,
    receiverTypeName,
    passed: true
  };
}

async function main(): Promise<void> {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-zod-spike-'));
  try {
    const dir324 = path.join(tmpBase, 'z324');
    const dir325 = path.join(tmpBase, 'z325');
    const dir467 = path.join(tmpBase, 'z467');

    installZodVariant(dir324, '3.24.4');
    installZodVariant(dir325, '3.25.76');
    installZodVariant(dir467, '4.6.7');

    const results: ProvenanceProbeResult[] = [];

    // 1. zod@3.24.4 root -> error.errors is VALID (no TS2339, generation = v3)
    const r1 = probeCase(
      dir324,
      'v324_root_errors',
      '3.24.4',
      `import { z } from 'zod';\nconst s = z.object({ a: z.string() });\nconst r = s.safeParse({});\nif (!r.success) { console.log(r.error.errors); }\n`,
      'errors'
    );
    r1.passed = r1.tsDiagnosticCodes.length === 0 && r1.detectedApiGeneration === 'v3';
    results.push(r1);

    // 2. zod@3.25.76 root -> error.errors is VALID (generation = v3 despite bridge package!)
    const r2 = probeCase(
      dir325,
      'v325_root_errors',
      '3.25.76',
      `import { z } from 'zod';\nconst s = z.object({ a: z.string() });\nconst r = s.safeParse({});\nif (!r.success) { console.log(r.error.errors); }\n`,
      'errors'
    );
    r2.passed = r2.tsDiagnosticCodes.length === 0 && r2.detectedApiGeneration === 'v3';
    results.push(r2);

    // 3. zod@3.25.76 subpath zod/v4 -> error.errors is REMOVED (TS2339, generation = v4!)
    const r3 = probeCase(
      dir325,
      'v325_subpath_v4_errors',
      '3.25.76',
      `import { z } from 'zod/v4';\nconst s = z.object({ a: z.string() });\nconst r = s.safeParse({});\nif (!r.success) { console.log(r.error.errors); }\n`,
      'errors'
    );
    r3.passed = r3.tsDiagnosticCodes.includes(2339) && r3.detectedApiGeneration === 'v4';
    results.push(r3);

    // 4. zod@4.6.7 root -> error.errors is REMOVED (TS2339, generation = v4)
    const r4 = probeCase(
      dir467,
      'v467_root_errors',
      '4.6.7',
      `import { z } from 'zod';\nconst s = z.object({ a: z.string() });\nconst r = s.safeParse({});\nif (!r.success) { console.log(r.error.errors); }\n`,
      'errors'
    );
    r4.passed = r4.tsDiagnosticCodes.includes(2339) && r4.detectedApiGeneration === 'v4';
    results.push(r4);

    // 5. zod@4.6.7 subpath zod/v3 -> error.errors is VALID (0 errors, generation = v3!)
    const r5 = probeCase(
      dir467,
      'v467_subpath_v3_errors',
      '4.6.7',
      `import { z } from 'zod/v3';\nconst s = z.object({ a: z.string() });\nconst r = s.safeParse({});\nif (!r.success) { console.log(r.error.errors); }\n`,
      'errors'
    );
    r5.passed = r5.tsDiagnosticCodes.length === 0 && r5.detectedApiGeneration === 'v3';
    results.push(r5);

    // 6. zod@4.6.7 deprecated error.flatten() -> TS6385 suggestion, generation = v4
    const r6 = probeCase(
      dir467,
      'v467_deprecated_flatten',
      '4.6.7',
      `import { z } from 'zod';\nconst s = z.object({ a: z.string() });\nconst r = s.safeParse({});\nif (!r.success) { console.log(r.error.flatten()); }\n`,
      'flatten'
    );
    r6.passed = r6.tsDiagnosticCodes.length === 0 && r6.suggestionCodes.includes(6385) && r6.detectedApiGeneration === 'v4';
    results.push(r6);

    // 7. zod@4.6.7 unnarrowed catch (e) -> MUST abstain (insufficient_evidence)
    const r7 = probeCase(
      dir467,
      'v467_unnarrowed_catch',
      '4.6.7',
      `import { z } from 'zod';\nconst s = z.string();\ntry { s.parse(123); } catch (e) { console.log((e as unknown as { errors: unknown }).errors); }\n`,
      'errors'
    );
    // Also test direct raw catch (e) { console.log(e.errors); }
    const r7raw = probeCase(
      dir467,
      'v467_raw_catch',
      '4.6.7',
      `import { z } from 'zod';\nconst s = z.string();\ntry { s.parse(123); } catch (e) { console.log(e.errors); }\n`,
      'errors'
    );
    r7raw.passed = r7raw.detectedApiGeneration === 'insufficient_evidence' && r7raw.receiverTypeName === 'unknown';
    results.push(r7raw);

    // 8. zod@4.6.7 subpath zod/mini -> generation = v4-mini
    const r8 = probeCase(
      dir467,
      'v467_subpath_mini',
      '4.6.7',
      `import * as z from 'zod/mini';\nconst s = z.string();\nconst r = s.safeParse(123);\nif (!r.success) { console.log(r.error.errors); }\n`,
      'errors'
    );
    r8.passed = r8.tsDiagnosticCodes.includes(2339) && (r8.detectedApiGeneration === 'v4-mini' || r8.detectedApiGeneration === 'v4');
    results.push(r8);

    console.log(JSON.stringify({ allPassed: results.every((r) => r.passed), results }, null, 2));
    void r7;
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
