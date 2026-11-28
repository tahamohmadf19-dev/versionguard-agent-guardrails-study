import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { VERSIONGUARD_VERSION } from '../../src/index.js';

describe('Phase 0 Foundation & Dependency Audit', () => {
  it('exposes the working package version', () => {
    expect(VERSIONGUARD_VERSION).toBe('0.1.1-poc.0');
  });

  it('restricts production runtime dependencies strictly to typescript and semver (NFR-04 / AMEND-003)', () => {
    const pkgPath = path.resolve(import.meta.dirname, '../../package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      dependencies?: Record<string, string>;
      engines?: { node?: string };
    };
    expect(Object.keys(pkg.dependencies ?? {}).sort()).toEqual(['semver', 'typescript']);
    expect(pkg.dependencies?.typescript).toBe('6.0.3');
    expect(pkg.dependencies?.semver).toBe('7.8.6');
    expect(pkg.engines?.node).toBe('>=22.0.0');
  });
});
