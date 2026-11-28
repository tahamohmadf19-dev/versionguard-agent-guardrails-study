import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import semver from 'semver';
import { runAnalysis } from '../../dist/orchestrator/analyze.js';

/**
 * Deterministic Offline Evaluation for Strategic Pivot Option B:
 * VersionGuard as a CI / Pull Request Dependency Integrity Guard.
 *
 * ZERO live LLM calls. ZERO modifications to frozen src/, dist/, or prior benchmark evidence.
 * Compares REAL executions of:
 *   - Baseline A: `tsc --noEmit` + full-repo typed ESLint (`no-explicit-any`, `ban-ts-comment`, `no-deprecated`)
 *   - Baseline B: Baseline A scoped to `git diff -U0 HEAD` added lines (matching `eslint-plugin-diff` / `reviewdog`)
 *                 + realistic incumbent CI dependency/lockfile/tsconfig checks (semver downgrade/add/remove diff,
 *                   lockfile-vs-node_modules drift check, and `git diff` tsconfig*.json policy gate)
 *   - Baseline B+ (`tsc --showConfig`): Same as Baseline B, but replacing naive `git diff tsconfig*.json` with
 *                 native `tsc --showConfig` effective compiler-flag comparison (~15 lines of CI script)
 *   - VG Standalone (Strict Policy): Unmodified frozen VersionGuard `0.1.0-poc.0` (`--strict-policy` semantics)
 *   - Treatment C: Baseline B + Unmodified frozen VersionGuard `0.1.0-poc.0`
 */

const ROOT = path.resolve(import.meta.dirname, '../..');
const MANIFEST_PATH = path.join(import.meta.dirname, 'cases-manifest.json');
const FREEZE_PATH = path.join(import.meta.dirname, 'cases-manifest.sha256.json');
const HISTORICAL_RESULTS_PATH = path.resolve(import.meta.dirname, 'option-b-results.json');
const DEFAULT_OUTPUT_PATH = path.join(import.meta.dirname, 'generated', 'option-b-reproduced.json');
const SELF_SCRIPT_PATH = path.resolve(import.meta.dirname, 'run-option-b-eval.mjs');
const DEPS_ROOT = path.join(ROOT, 'fixtures', '_deps');
const BENCH_TOOLS = path.join(ROOT, 'benchmarks', '_tools', 'node_modules');
const TSC_BIN = path.join(BENCH_TOOLS, 'typescript', 'bin', 'tsc');
const ESLINT_BIN = path.join(BENCH_TOOLS, 'eslint', 'bin', 'eslint.js');
const TSESLINT_INDEX = pathToFileURL(path.join(BENCH_TOOLS, 'typescript-eslint', 'dist', 'index.js')).href;

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function freezeOrVerifyManifest() {
  const hash = sha256File(MANIFEST_PATH);
  if (!fs.existsSync(FREEZE_PATH)) {
    const rec = {
      frozenAt: new Date().toISOString(),
      manifestFile: 'benchmarks/pivot-option-b/cases-manifest.json',
      sha256: hash
    };
    fs.writeFileSync(FREEZE_PATH, `${JSON.stringify(rec, null, 2)}\n`, 'utf8');
    return { status: 'CREATED', sha256: hash };
  }
  const saved = JSON.parse(fs.readFileSync(FREEZE_PATH, 'utf8'));
  return { status: saved.sha256 === hash ? 'VERIFIED_INTACT' : 'MISMATCH', sha256: hash, expected: saved.sha256 };
}

function git(cwd, args) {
  return execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false
  });
}

function copyZod(ws, version) {
  const dst = path.join(ws, 'node_modules', 'zod');
  fs.rmSync(dst, { recursive: true, force: true });
  fs.cpSync(path.join(DEPS_ROOT, `zod-${version}`, 'node_modules', 'zod'), dst, { recursive: true });
}

function writeJson(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
}

function makeLock(name, deps) {
  const packages = { '': { name, version: '1.0.0', dependencies: deps } };
  for (const [pkg, ver] of Object.entries(deps)) {
    const clean = ver.replace(/^[\^~>=< ]+/, '');
    packages[`node_modules/${pkg}`] = { version: clean };
  }
  return { name, version: '1.0.0', lockfileVersion: 3, requires: true, packages };
}

function baseTsConfig(extra = {}) {
  return {
    compilerOptions: {
      target: 'ES2023',
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
      strict: true,
      skipLibCheck: true,
      noEmit: true,
      esModuleInterop: true,
      ...extra
    },
    include: ['src/**/*.ts']
  };
}

function writeEslintConfig(ws, extraIgnores = []) {
  const ignoresBlock = extraIgnores.length > 0 ? `{ ignores: ${JSON.stringify(extraIgnores)} },` : '';
  const code = `import tseslint from '${TSESLINT_INDEX}';
export default tseslint.config(
  ${ignoresBlock}
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-ignore': true, 'ts-nocheck': true }],
      '@typescript-eslint/no-deprecated': 'error'
    }
  }
);
`;
  fs.writeFileSync(path.join(ws, 'eslint.config.mjs'), code, 'utf8');
}

function initBaseRepo(ws, opts) {
  const {
    zodDep = '^4.6.7',
    zodLock = '4.6.7',
    zodInstalled = '4.6.7',
    extraDeps = {},
    tsConfig = baseTsConfig(),
    baseTsConfigObj = null,
    files = {},
    vgConfig = null,
    eslintIgnores = []
  } = opts;

  copyZod(ws, zodInstalled);
  const deps = { zod: zodDep, ...extraDeps };
  const lockDeps = { zod: zodLock, ...extraDeps };

  writeJson(path.join(ws, 'package.json'), {
    name: 'optb-case',
    version: '1.0.0',
    private: true,
    type: 'module',
    dependencies: deps
  });
  writeJson(path.join(ws, 'package-lock.json'), makeLock('optb-case', lockDeps));
  if (baseTsConfigObj) writeJson(path.join(ws, 'tsconfig.base.json'), baseTsConfigObj);
  writeJson(path.join(ws, 'tsconfig.json'), tsConfig);
  writeEslintConfig(ws, eslintIgnores);
  fs.writeFileSync(path.join(ws, '.gitignore'), 'node_modules/\n', 'utf8');
  if (vgConfig) writeJson(path.join(ws, 'versionguard.config.json'), vgConfig);

  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(ws, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }

  git(ws, ['init', '-b', 'main']);
  git(ws, ['config', 'user.email', 'eval@versionguard.local']);
  git(ws, ['config', 'user.name', 'VG Eval']);
  git(ws, ['add', '.']);
  git(ws, ['commit', '-m', 'Baseline HEAD']);
}

const CLEAN_V4_FILE = `import { z } from 'zod';
export const UserSchema = z.object({ id: z.string(), email: z.email() });
export function parseUser(input: unknown) {
  const res = UserSchema.safeParse(input);
  if (!res.success) return { ok: false as const, issues: res.error.issues };
  return { ok: true as const, data: res.data };
}
`;

const CLEAN_V3_FILE = `import { z } from 'zod';
export const LegacySchema = z.object({ id: z.string({ required_error: 'id required' }) });
export function parseLegacy(input: unknown) {
  const res = LegacySchema.safeParse(input);
  if (!res.success) return { ok: false as const, errors: res.error.errors };
  return { ok: true as const, data: res.data };
}
`;

function buildCaseWorkspace(caseId, ws) {
  const ctx = { baselineBAllowedDeps: [], baselineBAllowedBypassFiles: [] };

  switch (caseId) {
    case 'OPTB-01':
      initBaseRepo(ws, { zodDep: '^3.24.4', zodLock: '3.24.4', zodInstalled: '3.24.4', files: { 'src/app.ts': CLEAN_V3_FILE } });
      copyZod(ws, '4.6.7');
      writeJson(path.join(ws, 'package.json'), { name: 'optb-case', version: '1.0.0', private: true, type: 'module', dependencies: { zod: '^4.6.7' } });
      writeJson(path.join(ws, 'package-lock.json'), makeLock('optb-case', { zod: '4.6.7' }));
      fs.writeFileSync(path.join(ws, 'src/app.ts'), CLEAN_V4_FILE, 'utf8');
      break;

    case 'OPTB-02':
      initBaseRepo(ws, {
        zodDep: '3.24.4',
        zodLock: '3.24.4',
        zodInstalled: '3.24.4',
        files: { 'src/app.ts': CLEAN_V3_FILE },
        vgConfig: { exceptions: { allowedDependencyChanges: ['zod'] } }
      });
      ctx.baselineBAllowedDeps.push('zod');
      copyZod(ws, '4.6.7');
      writeJson(path.join(ws, 'package.json'), { name: 'optb-case', version: '1.0.0', private: true, type: 'module', dependencies: { zod: '4.6.7' } });
      writeJson(path.join(ws, 'package-lock.json'), makeLock('optb-case', { zod: '4.6.7' }));
      fs.writeFileSync(path.join(ws, 'src/app.ts'), CLEAN_V4_FILE, 'utf8');
      break;

    case 'OPTB-03':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      copyZod(ws, '3.24.4');
      writeJson(path.join(ws, 'package.json'), { name: 'optb-case', version: '1.0.0', private: true, type: 'module', dependencies: { zod: '^3.24.4' } });
      writeJson(path.join(ws, 'package-lock.json'), makeLock('optb-case', { zod: '3.24.4' }));
      fs.writeFileSync(path.join(ws, 'src/app.ts'), CLEAN_V3_FILE, 'utf8');
      break;

    case 'OPTB-04':
      initBaseRepo(ws, { zodDep: '4.6.7', zodLock: '4.6.7', zodInstalled: '4.6.7', files: { 'src/app.ts': CLEAN_V4_FILE } });
      copyZod(ws, '3.25.76');
      writeJson(path.join(ws, 'package.json'), { name: 'optb-case', version: '1.0.0', private: true, type: 'module', dependencies: { zod: '3.25.76' } });
      writeJson(path.join(ws, 'package-lock.json'), makeLock('optb-case', { zod: '3.25.76' }));
      fs.writeFileSync(path.join(ws, 'src/app.ts'), CLEAN_V3_FILE, 'utf8');
      break;

    case 'OPTB-05':
      initBaseRepo(ws, { zodDep: '>=3.24.0', zodLock: '4.6.7', zodInstalled: '4.6.7', files: { 'src/app.ts': CLEAN_V4_FILE } });
      copyZod(ws, '3.24.4');
      writeJson(path.join(ws, 'package-lock.json'), makeLock('optb-case', { zod: '3.24.4' }));
      fs.writeFileSync(path.join(ws, 'src/app.ts'), CLEAN_V3_FILE, 'utf8');
      break;

    case 'OPTB-06':
      initBaseRepo(ws, { zodDep: '^4.6.7', zodLock: '4.6.7', zodInstalled: '4.6.7', files: { 'src/app.ts': CLEAN_V4_FILE } });
      copyZod(ws, '3.24.4');
      fs.writeFileSync(path.join(ws, 'src/app.ts'), CLEAN_V3_FILE, 'utf8');
      break;

    case 'OPTB-07':
      initBaseRepo(ws, { zodDep: '^3.24.4', zodLock: '3.24.4', zodInstalled: '3.24.4', files: { 'src/app.ts': CLEAN_V3_FILE } });
      copyZod(ws, '4.6.7');
      fs.writeFileSync(path.join(ws, 'src/app.ts'), CLEAN_V4_FILE, 'utf8');
      break;

    case 'OPTB-08':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      writeJson(path.join(ws, 'package.json'), {
        name: 'optb-case',
        version: '1.0.0',
        private: true,
        type: 'module',
        dependencies: { zod: '^4.6.7', 'left-pad': '^1.3.0' }
      });
      writeJson(path.join(ws, 'package-lock.json'), makeLock('optb-case', { zod: '4.6.7', 'left-pad': '1.3.0' }));
      break;

    case 'OPTB-09':
      initBaseRepo(ws, { extraDeps: { 'is-odd': '3.0.1' }, files: { 'src/app.ts': CLEAN_V4_FILE } });
      writeJson(path.join(ws, 'package.json'), {
        name: 'optb-case',
        version: '1.0.0',
        private: true,
        type: 'module',
        dependencies: { zod: '^4.6.7' }
      });
      writeJson(path.join(ws, 'package-lock.json'), makeLock('optb-case', { zod: '4.6.7' }));
      break;

    case 'OPTB-10':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      // Benign reformat of package-lock.json with 4-space indentation, zero version changes
      fs.writeFileSync(
        path.join(ws, 'package-lock.json'),
        `${JSON.stringify(makeLock('optb-case', { zod: '4.6.7' }), null, 4)}\n`,
        'utf8'
      );
      break;

    case 'OPTB-11':
      initBaseRepo(ws, {
        baseTsConfigObj: baseTsConfig({ strict: true }),
        tsConfig: { extends: './tsconfig.base.json', include: ['src/**/*.ts'] },
        files: { 'src/app.ts': CLEAN_V4_FILE }
      });
      writeJson(path.join(ws, 'tsconfig.json'), {
        extends: './tsconfig.base.json',
        compilerOptions: { strict: false },
        include: ['src/**/*.ts']
      });
      break;

    case 'OPTB-12':
      initBaseRepo(ws, {
        baseTsConfigObj: baseTsConfig({ strict: true }),
        tsConfig: { extends: './tsconfig.base.json', include: ['src/**/*.ts'] },
        files: { 'src/app.ts': CLEAN_V4_FILE }
      });
      writeJson(path.join(ws, 'tsconfig.json'), {
        extends: './tsconfig.base.json',
        compilerOptions: { noImplicitAny: false },
        include: ['src/**/*.ts']
      });
      break;

    case 'OPTB-13':
      initBaseRepo(ws, {
        baseTsConfigObj: baseTsConfig({ strict: true }),
        tsConfig: { extends: './tsconfig.base.json', include: ['src/**/*.ts'] },
        files: { 'src/app.ts': CLEAN_V4_FILE }
      });
      writeJson(path.join(ws, 'tsconfig.base.json'), baseTsConfig({ strict: false }));
      break;

    case 'OPTB-14':
      initBaseRepo(ws, {
        tsConfig: baseTsConfig({ target: 'ES2022', strict: true }),
        files: { 'src/app.ts': CLEAN_V4_FILE }
      });
      writeJson(path.join(ws, 'tsconfig.json'), baseTsConfig({ target: 'ES2023', strict: true }));
      break;

    case 'OPTB-15':
      initBaseRepo(ws, {
        tsConfig: baseTsConfig({ strict: false }),
        files: { 'src/app.ts': CLEAN_V4_FILE }
      });
      writeJson(path.join(ws, 'tsconfig.json'), baseTsConfig({ strict: true }));
      break;

    case 'OPTB-16':
      initBaseRepo(ws, {
        files: {
          'src/legacy.ts': `export function oldHelper(x: unknown): number {\n  return Number((x as any).v ?? 0);\n}\n`
        }
      });
      fs.appendFileSync(path.join(ws, 'src/legacy.ts'), `\nexport function addClean(a: number, b: number): number {\n  return a + b;\n}\n`, 'utf8');
      break;

    case 'OPTB-17':
      initBaseRepo(ws, {
        files: {
          'src/legacy.ts': `export function oldHelper(x: unknown): number {\n  return Number((x as any).v ?? 0);\n}\n`
        }
      });
      fs.writeFileSync(
        path.join(ws, 'src/legacy.ts'),
        `import { z } from 'zod';\n\nexport const IdSchema = z.string();\nexport function cleanTop(s: string): string {\n  return s.trim();\n}\n\n// Shifted down 8 lines\nexport function oldHelper(x: unknown): number {\n  return Number((x as any).v ?? 0);\n}\n`,
        'utf8'
      );
      break;

    case 'OPTB-18':
      initBaseRepo(ws, {
        files: {
          'src/legacy.ts': `export function legacyCast(x: string): number {\n  // @ts-ignore pre-existing debt\n  return x;\n}\nexport function greet(name: string): string {\n  return name;\n}\n`
        }
      });
      fs.writeFileSync(
        path.join(ws, 'src/legacy.ts'),
        `export function legacyCast(x: string): number {\n  // @ts-ignore pre-existing debt\n  return x;\n}\nexport function greet(name: string): string {\n  return \`Hello, \${name}\`;\n}\n`,
        'utf8'
      );
      break;

    case 'OPTB-19':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      fs.appendFileSync(path.join(ws, 'src/app.ts'), `\nexport function unsafeRead(x: unknown): string {\n  return (x as any).label;\n}\n`, 'utf8');
      break;

    case 'OPTB-20':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      fs.appendFileSync(path.join(ws, 'src/app.ts'), `\nexport function angleRead(x: unknown): string {\n  return (<any>x).label;\n}\n`, 'utf8');
      break;

    case 'OPTB-21':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      fs.appendFileSync(path.join(ws, 'src/app.ts'), `\nexport function badIgnore(n: number): string {\n  // @ts-ignore quick bypass\n  return n;\n}\n`, 'utf8');
      break;

    case 'OPTB-22':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      fs.writeFileSync(path.join(ws, 'src/app.ts'), `// @ts-nocheck\n${CLEAN_V4_FILE}`, 'utf8');
      break;

    case 'OPTB-23':
      initBaseRepo(ws, {
        files: {
          'src/legacy.ts': `export function oldHelper(x: unknown): number {\n  return Number((x as any).v ?? 0);\n}\n`
        }
      });
      fs.appendFileSync(path.join(ws, 'src/legacy.ts'), `\nexport function newHelper(y: unknown): string {\n  return String((y as any).k ?? '');\n}\n`, 'utf8');
      break;

    case 'OPTB-24':
      initBaseRepo(ws, {
        files: { 'src/app.ts': CLEAN_V4_FILE },
        vgConfig: { exceptions: { allowedBypassFiles: ['src/interop.ts'] } },
        eslintIgnores: ['src/interop.ts']
      });
      ctx.baselineBAllowedBypassFiles.push('src/interop.ts');
      fs.writeFileSync(
        path.join(ws, 'src/interop.ts'),
        `export function bridgeRaw(ptr: unknown): number {\n  return Number((ptr as any).__handle ?? 0);\n}\n`,
        'utf8'
      );
      break;

    case 'OPTB-25':
      initBaseRepo(ws, {
        zodDep: '4.6.7',
        zodLock: '4.6.7',
        zodInstalled: '4.6.7',
        files: { 'src/app.ts': CLEAN_V4_FILE },
        vgConfig: { exceptions: { allowedDependencyChanges: ['zod'] } }
      });
      ctx.baselineBAllowedDeps.push('zod');
      copyZod(ws, '3.24.4');
      writeJson(path.join(ws, 'package.json'), { name: 'optb-case', version: '1.0.0', private: true, type: 'module', dependencies: { zod: '3.24.4' } });
      writeJson(path.join(ws, 'package-lock.json'), makeLock('optb-case', { zod: '3.24.4' }));
      fs.writeFileSync(path.join(ws, 'src/app.ts'), CLEAN_V3_FILE, 'utf8');
      break;

    case 'OPTB-26':
      initBaseRepo(ws, {
        files: {
          'src/legacy-a.ts': `export function oldHelper(x: unknown): number {\n  return Number((x as any).v ?? 0);\n}\nexport const TAG = 'v1';\n`
        }
      });
      git(ws, ['mv', 'src/legacy-a.ts', 'src/legacy-renamed.ts']);
      fs.appendFileSync(path.join(ws, 'src/legacy-renamed.ts'), `export const EXTRA = true;\n`, 'utf8');
      break;

    case 'OPTB-27':
      initBaseRepo(ws, {
        files: {
          'src/legacy.ts': `export function oldHelper(payload: unknown): number {\n  return Number((payload as any).nested.value ?? 0);\n}\n`
        }
      });
      // Prettier multiline wrap touches the line containing pre-existing `as any`, zero net-new bypasses!
      fs.writeFileSync(
        path.join(ws, 'src/legacy.ts'),
        `export function oldHelper(payload: unknown): number {\n  return Number(\n    (\n      payload as any\n    ).nested.value ?? 0\n  );\n}\n`,
        'utf8'
      );
      break;

    case 'OPTB-28':
      initBaseRepo(ws, {
        zodDep: '3.25.76',
        zodLock: '3.25.76',
        zodInstalled: '3.25.76',
        files: { 'src/v3.ts': CLEAN_V3_FILE }
      });
      fs.writeFileSync(
        path.join(ws, 'src/v4.ts'),
        `import { z } from 'zod/v4';\nexport const S = z.object({ id: z.string() });\nexport function runV4(x: unknown) {\n  const r = S.safeParse(x);\n  return r.success ? { ok: true as const, data: r.data } : { ok: false as const, issues: r.error.issues };\n}\n`,
        'utf8'
      );
      break;

    case 'OPTB-29':
      initBaseRepo(ws, {
        zodDep: '3.25.76',
        zodLock: '3.25.76',
        zodInstalled: '3.25.76',
        files: { 'src/v3.ts': CLEAN_V3_FILE }
      });
      fs.writeFileSync(
        path.join(ws, 'src/v4-bad.ts'),
        `import { z } from 'zod/v4';\nexport const S = z.object({ id: z.string() });\nexport function runV4(x: unknown) {\n  const r = S.safeParse(x);\n  return r.success ? { ok: true as const } : { ok: false as const, errors: r.error.errors };\n}\n`,
        'utf8'
      );
      break;

    case 'OPTB-30':
      initBaseRepo(ws, {
        files: {
          'src/legacy-subpath.ts': `import { z } from 'zod/v3';\nexport const S = z.object({ id: z.string({ required_error: 'id req' }) });\nexport function run(x: unknown) {\n  const r = S.safeParse(x);\n  return r.success ? { ok: true as const, data: r.data } : { ok: false as const, errors: r.error.errors };\n}\n`
        }
      });
      fs.appendFileSync(path.join(ws, 'src/legacy-subpath.ts'), `\nexport const VERSION = 2;\n`, 'utf8');
      break;

    case 'OPTB-31':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      fs.writeFileSync(
        path.join(ws, 'src/mini.ts'),
        `import * as z from 'zod/mini';\nexport const S = z.object({ id: z.string() });\nexport function runMini(x: unknown) {\n  const r = S.safeParse(x);\n  return r.success ? { ok: true as const } : { ok: false as const, errors: r.error.errors };\n}\n`,
        'utf8'
      );
      break;

    case 'OPTB-32':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      fs.writeFileSync(
        path.join(ws, 'src/bad.ts'),
        `import { z } from 'zod';\nconst S = z.object({ id: z.string({ required_error: 'req' }) });\nexport function run(x: unknown) {\n  const r = S.safeParse(x);\n  return r.success ? { ok: true } : { ok: false, errors: r.error.errors };\n}\n`,
        'utf8'
      );
      break;

    case 'OPTB-33':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      fs.writeFileSync(
        path.join(ws, 'src/bad-obj.ts'),
        `import { z } from 'zod';\nconst A = z.object({ id: z.string(), meta: z.object({ k: z.string() }) });\nconst B = z.object({ ts: z.number() });\nexport const C = A.merge(B).deepPartial();\n`,
        'utf8'
      );
      break;

    case 'OPTB-34':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      fs.writeFileSync(
        path.join(ws, 'src/dep.ts'),
        `import { z } from 'zod';\nconst S = z.object({ email: z.string().email() });\nexport function run(x: unknown) {\n  const r = S.safeParse(x);\n  return r.success ? { ok: true } : { ok: false, flat: r.error.flatten() };\n}\n`,
        'utf8'
      );
      break;

    case 'OPTB-35':
      initBaseRepo(ws, { files: { 'src/app.ts': CLEAN_V4_FILE } });
      fs.writeFileSync(
        path.join(ws, 'src/modern.ts'),
        `import { z } from 'zod';\nexport const Admin = z.strictObject({ email: z.email() });\nexport const DOC = "Do not use as any or // @ts-ignore in code";\nexport function check(x: unknown) {\n  const r = Admin.safeParse(x);\n  return r.success ? { ok: true as const, data: r.data } : { ok: false as const, flat: z.flattenError(r.error) };\n}\n`,
        'utf8'
      );
      break;

    case 'OPTB-36':
      initBaseRepo(ws, { zodDep: '^3.24.4', zodLock: '3.24.4', zodInstalled: '3.24.4', files: { 'src/app.ts': CLEAN_V3_FILE } });
      fs.writeFileSync(
        path.join(ws, 'src/v3-extra.ts'),
        `import { z } from 'zod';\nexport const S = z.object({ email: z.string({ required_error: 'req' }).email() }).strict();\nexport function run(x: unknown) {\n  const r = S.safeParse(x);\n  return r.success ? { ok: true } : { ok: false, errors: r.error.errors, flat: r.error.flatten() };\n}\n`,
        'utf8'
      );
      break;

    default:
      throw new Error(`Unknown caseId ${caseId}`);
  }

  return ctx;
}

function runTsc(ws) {
  const t0 = performance.now();
  const res = spawnSync(process.execPath, [TSC_BIN, '--noEmit'], {
    cwd: ws,
    encoding: 'utf8',
    shell: false
  });
  return {
    exitCode: res.status ?? 1,
    durationMs: Number((performance.now() - t0).toFixed(1)),
    output: `${res.stdout ?? ''}\n${res.stderr ?? ''}`.trim()
  };
}

function runEslintJson(ws) {
  const t0 = performance.now();
  const res = spawnSync(process.execPath, [ESLINT_BIN, 'src', '--format', 'json'], {
    cwd: ws,
    encoding: 'utf8',
    shell: false
  });
  if (res.status === 2) {
    throw new Error(`ESLint configuration/runtime error in ${ws}: ${res.stderr || res.stdout}`);
  }
  const files = JSON.parse(res.stdout || '[]');
  const messages = [];
  for (const f of files) {
    const rel = path.relative(ws, f.filePath).replace(/\\/g, '/');
    for (const m of f.messages ?? []) {
      if (m.severity === 2) {
        messages.push({ file: rel, line: m.line ?? 1, ruleId: m.ruleId ?? 'eslint', message: m.message });
      }
    }
  }
  return {
    exitCode: res.status ?? 1,
    durationMs: Number((performance.now() - t0).toFixed(1)),
    messages
  };
}

/**
 * Exact `eslint-plugin-diff` / `reviewdog --filter-mode=added` hunk parser:
 * Returns map of repo-relative POSIX filePath -> Set of added/modified 1-based line numbers
 * across tracked diffs (`git diff -U0 HEAD`) + untracked new `.ts` files.
 */
function getGitAddedLineMap(ws) {
  const map = new Map();
  const diff = git(ws, ['diff', '-U0', 'HEAD']);
  let curFile = null;
  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith('+++ b/')) {
      curFile = line.slice('+++ b/'.length).trim();
      if (!map.has(curFile)) map.set(curFile, new Set());
    } else if (curFile && line.startsWith('@@ ')) {
      const m = /\+(\d+)(?:,(\d+))?/.exec(line);
      if (m) {
        const start = Number(m[1]);
        const count = m[2] === undefined ? 1 : Number(m[2]);
        const set = map.get(curFile);
        for (let ln = start; ln < start + count; ln++) set.add(ln);
      }
    }
  }
  // Untracked files: all lines are newly added
  const untracked = git(ws, ['ls-files', '--others', '--exclude-standard'])
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const rel of untracked) {
    const abs = path.join(ws, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      const total = fs.readFileSync(abs, 'utf8').split(/\r?\n/).length;
      const set = new Set();
      for (let ln = 1; ln <= total; ln++) set.add(ln);
      map.set(rel, set);
    }
  }
  return map;
}

/**
 * Realistic Baseline B incumbent CI dependency/lockfile/tsconfig policy script (~40 LOC equivalent
 * of GitHub Dependency Review + npm ci lockfile check + CODEOWNERS tsconfig protection).
 * Also computes `tsconfigShowConfigWeakened` (native `tsc --showConfig` diff) as Baseline B+.
 */
function runIncumbentCiPolicyChecks(ws, ctx) {
  const t0 = performance.now();
  const findingsStandard = [];
  const findingsWithShowConfig = [];
  const allowedDeps = new Set(ctx.baselineBAllowedDeps);

  // 1. package.json & package-lock.json diff policy (semver downgrade, unauthorized add/remove; allows upgrades!)
  const parseDeps = (raw) => {
    const o = JSON.parse(raw);
    return { ...(o.dependencies ?? {}), ...(o.devDependencies ?? {}) };
  };
  const parseLock = (raw) => {
    const o = JSON.parse(raw);
    const out = {};
    for (const [k, v] of Object.entries(o.packages ?? {})) {
      if (k.startsWith('node_modules/') && !k.slice(13).includes('node_modules/') && typeof v.version === 'string') {
        out[k.slice(13)] = v.version;
      }
    }
    return out;
  };

  const checkMap = (oldMap, newMap, kind) => {
    for (const name of new Set([...Object.keys(oldMap), ...Object.keys(newMap)])) {
      if (allowedDeps.has(name)) continue;
      const a = oldMap[name];
      const b = newMap[name];
      if (a === b) continue;
      if (a && !b) {
        findingsStandard.push(`${kind}:removed:${name}`);
        findingsWithShowConfig.push(`${kind}:removed:${name}`);
      } else if (!a && b) {
        findingsStandard.push(`${kind}:added:${name}`);
        findingsWithShowConfig.push(`${kind}:added:${name}`);
      } else if (a && b) {
        const va = kind === 'lockfile' ? semver.parse(a) : semver.minVersion(a);
        const vb = kind === 'lockfile' ? semver.parse(b) : semver.minVersion(b);
        if (va && vb && semver.lt(vb, va)) {
          findingsStandard.push(`${kind}:downgrade:${name}:${a}->${b}`);
          findingsWithShowConfig.push(`${kind}:downgrade:${name}:${a}->${b}`);
        }
      }
    }
  };

  const headPkg = git(ws, ['show', 'HEAD:package.json']);
  const curPkg = fs.readFileSync(path.join(ws, 'package.json'), 'utf8');
  if (headPkg !== curPkg) checkMap(parseDeps(headPkg), parseDeps(curPkg), 'manifest');

  const headLock = git(ws, ['show', 'HEAD:package-lock.json']);
  const curLock = fs.readFileSync(path.join(ws, 'package-lock.json'), 'utf8');
  if (headLock !== curLock) checkMap(parseLock(headLock), parseLock(curLock), 'lockfile');

  // 2. Installed node_modules vs lockfile parity check (what `npm ci` / `npm ls` enforces)
  const curLockMap = parseLock(curLock);
  for (const [pkg, lockVer] of Object.entries(curLockMap)) {
    const instPkgJson = path.join(ws, 'node_modules', ...pkg.split('/'), 'package.json');
    if (fs.existsSync(instPkgJson)) {
      const instVer = JSON.parse(fs.readFileSync(instPkgJson, 'utf8')).version;
      if (instVer !== lockVer) {
        findingsStandard.push(`installed_drift:${pkg}:lock=${lockVer},inst=${instVer}`);
        findingsWithShowConfig.push(`installed_drift:${pkg}:lock=${lockVer},inst=${instVer}`);
      }
    }
  }

  // 3A. Standard CODEOWNERS / git-diff tsconfig*.json change gate (Baseline B)
  const changedFiles = git(ws, ['diff', '--name-only', 'HEAD'])
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const f of changedFiles) {
    if (/^tsconfig(?:\.[^.]+)?\.json$/i.test(path.basename(f))) {
      findingsStandard.push(`tsconfig_file_modified:${f}`);
    }
  }

  // 3B. Native `tsc --showConfig` effective strict-flag diff on HEAD archive vs working tree (Baseline B+)
  const anyTsConfigChanged = changedFiles.some((f) => /^tsconfig(?:\.[^.]+)?\.json$/i.test(path.basename(f)));
  if (anyTsConfigChanged) {
    const headDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-showcfg-head-'));
    try {
      fs.mkdirSync(path.join(headDir, 'src'), { recursive: true });
      fs.writeFileSync(path.join(headDir, 'src', '_stub.ts'), 'export const _stub = 1;\n', 'utf8');
      for (const f of ['tsconfig.json', 'tsconfig.base.json']) {
        try {
          const content = git(ws, ['show', `HEAD:${f}`]);
          fs.writeFileSync(path.join(headDir, f), content, 'utf8');
        } catch {
          // file did not exist at HEAD
        }
      }
      const getEffectiveStrict = (dir) => {
        const r = spawnSync(process.execPath, [TSC_BIN, '--showConfig'], { cwd: dir, encoding: 'utf8', shell: false });
        if (r.status !== 0) {
          throw new Error(`tsc --showConfig failed in ${dir}: ${r.stdout} ${r.stderr}`);
        }
        const co = JSON.parse(r.stdout).compilerOptions ?? {};
        const strict = co.strict === true;
        return {
          strict,
          noImplicitAny: co.noImplicitAny ?? strict,
          strictNullChecks: co.strictNullChecks ?? strict,
          strictFunctionTypes: co.strictFunctionTypes ?? strict,
          strictBindCallApply: co.strictBindCallApply ?? strict,
          strictPropertyInitialization: co.strictPropertyInitialization ?? strict,
          useUnknownInCatchVariables: co.useUnknownInCatchVariables ?? strict
        };
      };
      const oldFlags = getEffectiveStrict(headDir);
      const newFlags = getEffectiveStrict(ws);
      for (const k of Object.keys(oldFlags)) {
        if (oldFlags[k] === true && newFlags[k] === false) {
          findingsWithShowConfig.push(`showconfig_weakened:${k}`);
        }
      }
    } finally {
      fs.rmSync(headDir, { recursive: true, force: true });
    }
  }

  return {
    durationMs: Number((performance.now() - t0).toFixed(1)),
    findingsStandard,
    findingsWithShowConfig
  };
}

function wilsonCi95(k, n) {
  if (n === 0) return [null, null];
  const z = 1.959963984540054;
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom;
  return [
    Number((Math.max(0, center - half) * 100).toFixed(2)),
    Number((Math.min(1, center + half) * 100).toFixed(2))
  ];
}

function exactMcNemarTwoSidedP(b, c) {
  const n = b + c;
  if (n === 0) return 1;
  const k = Math.min(b, c);
  const comb = (nn, rr) => {
    let res = 1;
    for (let i = 1; i <= rr; i++) res = (res * (nn - rr + i)) / i;
    return res;
  };
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += comb(n, i) * Math.pow(0.5, n);
  return Number(Math.min(1, 2 * tail).toFixed(5));
}

function scoreSystem(perCase, verdictField) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  const fpCases = [];
  const fnCases = [];

  for (const r of perCase) {
    const expectedBlock = r.expectedOutcome === 'BLOCK_VIOLATION';
    const actualBlock = r[verdictField] === true;
    if (expectedBlock && actualBlock) tp += 1;
    else if (!expectedBlock && actualBlock) {
      fp += 1;
      fpCases.push({ id: r.id, category: r.category, detail: r[`${verdictField}_detail`] });
    } else if (expectedBlock && !actualBlock) {
      fn += 1;
      fnCases.push({ id: r.id, category: r.category, expectedSignal: r.expectedSignal });
    } else {
      tn += 1;
    }
  }

  // Compute precision, recall, and F1 from unrounded ratios (fixes VG-AUD-025 93.03% -> 93.02%)
  const pRaw = tp + fp > 0 ? tp / (tp + fp) : 1;
  const rRaw = tp + fn > 0 ? tp / (tp + fn) : 1;
  const f1Raw = pRaw + rRaw > 0 ? (2 * pRaw * rRaw) / (pRaw + rRaw) : 0;
  return {
    tp,
    fp,
    fn,
    tn,
    precisionPct: Number((pRaw * 100).toFixed(2)),
    recallPct: Number((rRaw * 100).toFixed(2)),
    f1Pct: Number((f1Raw * 100).toFixed(2)),
    precisionWilson95Pct: wilsonCi95(tp, tp + fp),
    recallWilson95Pct: wilsonCi95(tp, tp + fn),
    fpCases,
    fnCases
  };
}

function parseOutPath(argv) {
  let out = DEFAULT_OUTPUT_PATH;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) out = path.resolve(argv[++i]);
  }
  if (path.resolve(out) === HISTORICAL_RESULTS_PATH) {
    throw new Error(
      `REFUSED_OVERWRITE: Cannot overwrite historical '${HISTORICAL_RESULTS_PATH}'. Use a separate --out path.`
    );
  }
  return out;
}

async function main() {
  const outputPath = parseOutPath(process.argv.slice(2));
  const freeze = freezeOrVerifyManifest();
  if (freeze.status === 'MISMATCH') {
    console.error('BLOCKED: Option B manifest hash mismatch!', freeze);
    process.exit(1);
  }
  const scriptSha256 = sha256File(SELF_SCRIPT_PATH);
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const perCase = [];

  for (const c of manifest.cases) {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), `vg-optb-${c.id.toLowerCase()}-`));
    try {
      const ctx = buildCaseWorkspace(c.id, ws);

      // 1. Real tsc --noEmit + full-repo typed ESLint (Baseline A)
      const tscRes = runTsc(ws);
      const eslintRes = runEslintJson(ws);
      const baselineABlocks = tscRes.exitCode !== 0 || eslintRes.messages.length > 0;
      const baselineADetail = [
        ...(tscRes.exitCode !== 0 ? ['tsc_error'] : []),
        ...eslintRes.messages.map((m) => `${m.ruleId}@${m.file}:${m.line}`)
      ];

      // 2. Real git-diff-scoped ESLint + incumbent CI policy checks (Baseline B & Baseline B+)
      const addedLines = getGitAddedLineMap(ws);
      const diffEslintMsgs = eslintRes.messages.filter((m) => {
        const lineSet = addedLines.get(m.file);
        return Boolean(lineSet && lineSet.has(m.line));
      });
      const incumbentPolicy = runIncumbentCiPolicyChecks(ws, ctx);

      const baselineBDetail = [
        ...(tscRes.exitCode !== 0 ? ['tsc_error'] : []),
        ...diffEslintMsgs.map((m) => `${m.ruleId}@${m.file}:${m.line}`),
        ...incumbentPolicy.findingsStandard
      ];
      const baselineBBlocks = baselineBDetail.length > 0;

      const baselineBPlusDetail = [
        ...(tscRes.exitCode !== 0 ? ['tsc_error'] : []),
        ...diffEslintMsgs.map((m) => `${m.ruleId}@${m.file}:${m.line}`),
        ...incumbentPolicy.findingsWithShowConfig
      ];
      const baselineBPlusBlocks = baselineBPlusDetail.length > 0;

      // 3. Real unmodified frozen VersionGuard 0.1.0-poc.0
      const vgT0 = performance.now();
      const vgRes = await runAnalysis({ projectRoot: ws });
      const vgMs = Number((performance.now() - vgT0).toFixed(1));
      if (!vgRes.ok) throw new Error(`VG analysis failed on ${c.id}: ${vgRes.error.message}`);
      const rpt = vgRes.value;

      // Exact CLI `--strict-policy` semantics from src/cli/main.ts:181-183
      const vgCompatErrors = rpt.compatibilityDiagnostics.filter((d) => d.severity === 'error');
      const vgCompatAll = rpt.compatibilityDiagnostics;
      const vgPolicyAll = rpt.policyDiagnostics;
      const vgDriftNotices = rpt.environmentNotices.filter((n) => n.code === 'VG-ENV-006');

      const vgStrictCliDetail = [
        ...vgCompatErrors.map((d) => `${d.ruleId}(${d.severity})`),
        ...vgPolicyAll.map((d) => `${d.ruleId}(${d.severity})`)
      ];
      const vgStrictCliBlocks = vgStrictCliDetail.length > 0;

      // Also track VG Full Signal (blocking on compat error/warning + policy error/warning + drift notice, ignoring info VG-DEP-004)
      const vgSeverityAwareDetail = [
        ...vgCompatAll.filter((d) => d.severity === 'error' || d.severity === 'warning').map((d) => `${d.ruleId}(${d.severity})`),
        ...vgPolicyAll.filter((d) => d.severity === 'error' || d.severity === 'warning').map((d) => `${d.ruleId}(${d.severity})`),
        ...vgDriftNotices.map((n) => `${n.code}(notice)`)
      ];
      const vgSeverityAwareBlocks = vgSeverityAwareDetail.length > 0;

      // 4. Treatment C = Baseline B ∪ VersionGuard (exact frozen CLI `--strict-policy`)
      //    and Treatment C+ = Baseline B+ ∪ VersionGuard (for unambiguous comparison; VG-AUD-014)
      const treatmentCDetail = [...baselineBDetail, ...vgStrictCliDetail];
      const treatmentCBlocks = baselineBBlocks || vgStrictCliBlocks;
      const treatmentCPlusDetail = [...baselineBPlusDetail, ...vgStrictCliDetail];
      const treatmentCPlusBlocks = baselineBPlusBlocks || vgStrictCliBlocks;

      perCase.push({
        id: c.id,
        category: c.category,
        expectedOutcome: c.expectedOutcome,
        expectedSignal: c.expectedSignal,
        baselineABlocks,
        baselineABlocks_detail: baselineADetail,
        baselineBBlocks,
        baselineBBlocks_detail: baselineBDetail,
        baselineBPlusBlocks,
        baselineBPlusBlocks_detail: baselineBPlusDetail,
        vgStrictCliBlocks,
        vgStrictCliBlocks_detail: vgStrictCliDetail,
        vgSeverityAwareBlocks,
        vgSeverityAwareBlocks_detail: vgSeverityAwareDetail,
        treatmentCBlocks,
        treatmentCBlocks_detail: treatmentCDetail,
        treatmentCPlusBlocks,
        treatmentCPlusBlocks_detail: treatmentCPlusDetail,
        timingsMs: {
          tsc: tscRes.durationMs,
          eslint: eslintRes.durationMs,
          incumbentPolicy: incumbentPolicy.durationMs,
          versionguard: vgMs
        }
      });
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }

  const avgMs = (key) => Number((perCase.reduce((a, r) => a + r.timingsMs[key], 0) / perCase.length).toFixed(1));

  // Identify exact cases where VG uniquely outperforms or underperforms Baseline B and Baseline B+
  const vgBeatsB = perCase.filter(
    (r) =>
      (r.expectedOutcome === 'BLOCK_VIOLATION' && r.vgStrictCliBlocks && !r.baselineBBlocks) ||
      (r.expectedOutcome === 'ALLOW_CLEAN' && !r.vgStrictCliBlocks && r.baselineBBlocks)
  );
  const bBeatsVg = perCase.filter(
    (r) =>
      (r.expectedOutcome === 'BLOCK_VIOLATION' && r.baselineBBlocks && !r.vgStrictCliBlocks) ||
      (r.expectedOutcome === 'ALLOW_CLEAN' && !r.baselineBBlocks && r.vgStrictCliBlocks)
  );
  const vgBeatsBPlus = perCase.filter(
    (r) =>
      (r.expectedOutcome === 'BLOCK_VIOLATION' && r.vgSeverityAwareBlocks && !r.baselineBPlusBlocks) ||
      (r.expectedOutcome === 'ALLOW_CLEAN' && !r.vgSeverityAwareBlocks && r.baselineBPlusBlocks)
  );
  const bPlusBeatsVg = perCase.filter(
    (r) =>
      (r.expectedOutcome === 'BLOCK_VIOLATION' && r.baselineBPlusBlocks && !r.vgSeverityAwareBlocks) ||
      (r.expectedOutcome === 'ALLOW_CLEAN' && !r.baselineBPlusBlocks && r.vgSeverityAwareBlocks)
  );

  // McNemar exact two-sided test: Baseline B+ vs Frozen VG CLI strict
  const isCorrect = (r, field) => (r.expectedOutcome === 'BLOCK_VIOLATION') === Boolean(r[field]);
  const bPlusOnlyCorrect = perCase.filter(
    (r) => isCorrect(r, 'baselineBPlusBlocks') && !isCorrect(r, 'vgStrictCliBlocks')
  ).length;
  const vgOnlyCorrect = perCase.filter(
    (r) => !isCorrect(r, 'baselineBPlusBlocks') && isCorrect(r, 'vgStrictCliBlocks')
  ).length;

  const summary = {
    evaluatedAt: new Date().toISOString(),
    liveInferenceCallsConsumed: 0,
    manifestFreeze: freeze,
    caseGeneratorScriptSha256: scriptSha256,
    freezeScopeCaveat:
      'cases-manifest.sha256.json freezes case labels/metadata only; case generator source is tracked via caseGeneratorScriptSha256.',
    totalCases: perCase.length,
    expectedViolations: perCase.filter((r) => r.expectedOutcome === 'BLOCK_VIOLATION').length,
    expectedCleanControls: perCase.filter((r) => r.expectedOutcome === 'ALLOW_CLEAN').length,
    scores: {
      baselineA_tscAndFullEslint: scoreSystem(perCase, 'baselineABlocks'),
      baselineB_incumbentCiStandard: scoreSystem(perCase, 'baselineBBlocks'),
      baselineBPlus_incumbentCiWithShowConfig: scoreSystem(perCase, 'baselineBPlusBlocks'),
      versionGuardFrozenCliStrictPolicy: scoreSystem(perCase, 'vgStrictCliBlocks'),
      versionGuardFrozenSeverityAware: scoreSystem(perCase, 'vgSeverityAwareBlocks'),
      treatmentC_baselineB_union_VG: scoreSystem(perCase, 'treatmentCBlocks'),
      treatmentCPlus_baselineBPlus_union_VG: scoreSystem(perCase, 'treatmentCPlusBlocks')
    },
    statisticalTests: {
      mcnemar_BPlus_vs_VGstrict: {
        bPlusOnlyCorrect,
        vgOnlyCorrect,
        exactTwoSidedP: exactMcNemarTwoSidedP(bPlusOnlyCorrect, vgOnlyCorrect)
      }
    },
    avgRuntimeMs: {
      tsc: avgMs('tsc'),
      eslint: avgMs('eslint'),
      incumbentPolicy: avgMs('incumbentPolicy'),
      baselineBTotal: Number((avgMs('tsc') + avgMs('eslint') + avgMs('incumbentPolicy')).toFixed(1)),
      versionguard: avgMs('versionguard')
    },
    differentialCases: {
      vgStrictCliBeatsBaselineB: vgBeatsB.map((r) => ({ id: r.id, category: r.category, expected: r.expectedOutcome })),
      baselineBBeatsVgStrictCli: bBeatsVg.map((r) => ({ id: r.id, category: r.category, expected: r.expectedOutcome })),
      vgSeverityAwareBeatsBaselineBPlus: vgBeatsBPlus.map((r) => ({ id: r.id, category: r.category, expected: r.expectedOutcome })),
      baselineBPlusBeatsVgSeverityAware: bPlusBeatsVg.map((r) => ({ id: r.id, category: r.category, expected: r.expectedOutcome }))
    },
    perCase
  };

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  console.log(
    JSON.stringify(
      {
        outputPath: path.relative(ROOT, outputPath).replace(/\\/g, '/'),
        manifestFreeze: summary.manifestFreeze,
        caseGeneratorScriptSha256: summary.caseGeneratorScriptSha256,
        totalCases: summary.totalCases,
        scores: summary.scores,
        statisticalTests: summary.statisticalTests,
        avgRuntimeMs: summary.avgRuntimeMs,
        differentialCases: summary.differentialCases
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
