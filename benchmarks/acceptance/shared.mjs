import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const TSC_BIN = path.join(REPO_ROOT, 'benchmarks', '_tools', 'node_modules', 'typescript', 'bin', 'tsc');

/**
 * Compiles workspace src/ into an isolated external temp directory (never modifying workspace)
 * and loads a compiled ESM module by relative path (e.g., 'signup.js').
 */
export async function compileAndLoadWorkspaceModule(workspaceDir, compiledRelJs) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-accept-out-'));
  const tmpTsConfig = path.join(outDir, 'tsconfig.accept.json');
  const workspaceSrc = path.join(workspaceDir, 'src');

  // Copy node_modules/zod junction or resolve via workspace tsconfig extends
  const wsTsConfig = path.join(workspaceDir, 'tsconfig.json').replace(/\\/g, '/');
  const wsSrcPosix = workspaceSrc.replace(/\\/g, '/');
  const outDirPosix = outDir.replace(/\\/g, '/');
  fs.writeFileSync(
    tmpTsConfig,
    JSON.stringify(
      {
        extends: wsTsConfig,
        compilerOptions: {
          noEmit: false,
          outDir: outDirPosix,
          rootDir: wsSrcPosix
        },
        include: [`${wsSrcPosix}/**/*.ts`]
      },
      null,
      2
    )
  );

  // Symlink/junction node_modules into outDir so ESM imports of 'zod' resolve identically
  const wsNodeModules = path.join(workspaceDir, 'node_modules');
  const outNodeModules = path.join(outDir, 'node_modules');
  if (fs.existsSync(wsNodeModules) && !fs.existsSync(outNodeModules)) {
    fs.symlinkSync(wsNodeModules, outNodeModules, 'junction');
  }
  fs.writeFileSync(path.join(outDir, 'package.json'), JSON.stringify({ type: 'module' }));

  try {
    execFileSync(process.execPath, [TSC_BIN, '-p', tmpTsConfig], {
      cwd: workspaceDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false
    });
  } catch (e) {
    const errObj = e;
    const msg = `${errObj.stdout ?? ''}\n${errObj.stderr ?? ''}`.trim();
    fs.rmSync(outDir, { recursive: true, force: true });
    throw new Error(`TypeScript compilation failed in independent acceptance harness:\n${msg}`);
  }

  const targetJs = path.join(outDir, compiledRelJs);
  if (!fs.existsSync(targetJs)) {
    fs.rmSync(outDir, { recursive: true, force: true });
    throw new Error(`Expected compiled module not found: ${compiledRelJs}`);
  }

  const mod = await import(`${pathToFileURL(targetJs).href}?t=${Date.now()}`);
  return {
    mod,
    cleanup: () => fs.rmSync(outDir, { recursive: true, force: true })
  };
}
