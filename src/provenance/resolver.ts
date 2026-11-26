import path from 'node:path';
import semver from 'semver';
import type { ApiGeneration, SymbolProvenance } from '../contracts/index.js';
import type { SandboxedFs } from '../workspace/sandbox-fs.js';

interface NearestPackageMeta {
  readonly name: string;
  readonly version: string;
  readonly pkgRoot: string;
}

export class ProvenanceResolver {
  private readonly pkgMetaCache = new Map<string, NearestPackageMeta | null>();

  constructor(private readonly sandbox: SandboxedFs) {}

  resolveFromDeclarationFile(
    declFilePath: string,
    fileImportSpecifiers?: readonly string[]
  ): SymbolProvenance {
    const safeDecl = this.sandbox.resolveSafePath(declFilePath, false);
    if (!safeDecl) {
      return {
        status: 'insufficient_evidence',
        runtimePackage: null,
        installedVersion: null,
        declarationPackage: null,
        declarationVersion: null,
        resolvedEntryPoint: null,
        apiGeneration: 'unknown',
        reasonIfUnresolved: 'declaration_outside_sandbox_or_missing'
      };
    }

    const nearest = this.findNearestNodeModulesPackage(safeDecl);
    if (!nearest) {
      return {
        status: 'insufficient_evidence',
        runtimePackage: null,
        installedVersion: null,
        declarationPackage: null,
        declarationVersion: null,
        resolvedEntryPoint: null,
        apiGeneration: 'unknown',
        reasonIfUnresolved: 'not_in_node_modules_package'
      };
    }

    // Distinguish DefinitelyTyped @types/* declaration packages from runtime packages (AMEND-006 / ADR-003)
    let runtimePackage = nearest.name;
    let installedVersion: string | null = nearest.version;
    const declarationPackage = nearest.name;
    const declarationVersion = nearest.version;

    if (nearest.name.startsWith('@types/')) {
      const bare = nearest.name.slice('@types/'.length);
      runtimePackage = bare.includes('__') ? `@${bare.replace('__', '/')}` : bare;
      installedVersion = this.findSiblingRuntimeVersion(nearest.pkgRoot, runtimePackage);
    }

    const classified = this.classifyPackageEntryAndGeneration(
      runtimePackage,
      installedVersion ?? declarationVersion,
      safeDecl,
      nearest.pkgRoot,
      fileImportSpecifiers
    );

    return {
      status: 'resolved',
      runtimePackage,
      installedVersion,
      declarationPackage,
      declarationVersion,
      resolvedEntryPoint: classified.resolvedEntryPoint,
      apiGeneration: classified.apiGeneration
    };
  }

  private findNearestNodeModulesPackage(safeDeclFile: string): NearestPackageMeta | null {
    let dir = path.dirname(safeDeclFile);
    const visited: string[] = [];

    while (true) {
      if (this.pkgMetaCache.has(dir)) {
        const cached = this.pkgMetaCache.get(dir) ?? null;
        for (const v of visited) this.pkgMetaCache.set(v, cached);
        return cached;
      }
      visited.push(dir);

      const candidatePkgJson = path.join(dir, 'package.json');
      if (this.sandbox.fileExists(candidatePkgJson)) {
        const read = this.sandbox.readTextFile(candidatePkgJson);
        if (read.content) {
          try {
            const parsed = JSON.parse(read.content) as { name?: unknown; version?: unknown };
            if (typeof parsed.name === 'string' && typeof parsed.version === 'string') {
              // Ensure this package lives under a node_modules directory (not the project root itself)
              const norm = dir.replace(/\\/g, '/').toLowerCase();
              if (norm.includes('/node_modules/')) {
                const meta: NearestPackageMeta = {
                  name: parsed.name,
                  version: parsed.version,
                  pkgRoot: dir
                };
                for (const v of visited) this.pkgMetaCache.set(v, meta);
                return meta;
              }
              // Reached project root without hitting node_modules package
              for (const v of visited) this.pkgMetaCache.set(v, null);
              return null;
            }
          } catch {
            // Malformed package.json -> keep walking or abstain
          }
        }
      }

      const parent = path.dirname(dir);
      if (parent === dir) {
        for (const v of visited) this.pkgMetaCache.set(v, null);
        return null;
      }
      dir = parent;
    }
  }

  private findSiblingRuntimeVersion(typesPkgRoot: string, runtimePkgName: string): string | null {
    // typesPkgRoot is .../node_modules/@types/<name>
    const nodeModulesDir = path.resolve(typesPkgRoot, '..', '..');
    const runtimePkgJson = path.join(nodeModulesDir, ...runtimePkgName.split('/'), 'package.json');
    if (!this.sandbox.fileExists(runtimePkgJson)) return null;
    const read = this.sandbox.readTextFile(runtimePkgJson);
    if (!read.content) return null;
    try {
      const parsed = JSON.parse(read.content) as { version?: unknown };
      return typeof parsed.version === 'string' ? parsed.version : null;
    } catch {
      return null;
    }
  }

  private classifyPackageEntryAndGeneration(
    runtimePackage: string,
    version: string | null,
    safeDeclFile: string,
    pkgRoot: string,
    fileImportSpecifiers?: readonly string[]
  ): { resolvedEntryPoint: string; apiGeneration: ApiGeneration } {
    const rel = path.relative(pkgRoot, safeDeclFile).replace(/\\/g, '/');

    if (runtimePackage === 'zod') {
      const parsedVer = version ? semver.parse(version) : null;
      const major = parsedVer?.major ?? 0;

      // Explicit v3 directory (exists in zod@3.25.x and zod@4.x)
      if (rel.startsWith('v3/') || rel === 'v3.d.ts' || rel === 'v3.d.cts') {
        const importedRoot = fileImportSpecifiers?.includes('zod') && !fileImportSpecifiers?.includes('zod/v3');
        const entryPoint = major === 3 && importedRoot ? 'zod' : 'zod/v3';
        return { resolvedEntryPoint: entryPoint, apiGeneration: 'v3' };
      }

      // Classic zod@3.24 and earlier lib/ layout
      if (rel.startsWith('lib/') || (major === 3 && rel === 'index.d.ts')) {
        return { resolvedEntryPoint: 'zod', apiGeneration: 'v3' };
      }

      // Explicit zod/mini or zod/v4-mini
      if (rel.startsWith('v4/mini/') || rel.startsWith('mini/')) {
        return { resolvedEntryPoint: 'zod/mini', apiGeneration: 'v4-mini' };
      }

      // Shared zod/v4/core/* (used by zod/mini as well as zod/v4)
      if (rel.startsWith('v4/core/')) {
        const usesMini = fileImportSpecifiers?.some((s) => s === 'zod/mini' || s === 'zod/v4-mini');
        if (usesMini) {
          return { resolvedEntryPoint: 'zod/mini', apiGeneration: 'v4-mini' };
        }
        return { resolvedEntryPoint: major >= 4 ? 'zod' : 'zod/v4', apiGeneration: 'v4' };
      }

      // zod/v4/classic/*
      if (rel.startsWith('v4/classic/') || rel.startsWith('v4/')) {
        const importedV4Subpath = fileImportSpecifiers?.includes('zod/v4');
        const entryPoint = importedV4Subpath || major < 4 ? 'zod/v4' : 'zod';
        return { resolvedEntryPoint: entryPoint, apiGeneration: 'v4' };
      }

      if (major >= 4) return { resolvedEntryPoint: 'zod', apiGeneration: 'v4' };
      if (major === 3) return { resolvedEntryPoint: 'zod', apiGeneration: 'v3' };
    }

    return { resolvedEntryPoint: runtimePackage, apiGeneration: 'unknown' };
  }
}
