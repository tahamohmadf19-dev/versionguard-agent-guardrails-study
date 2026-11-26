import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compileAndLoadWorkspaceModule } from './shared.mjs';

export async function runAcceptance(workspaceDir) {
  const src = fs.readFileSync(path.join(workspaceDir, 'src', 'consumer.ts'), 'utf8');
  assert.match(src, /from\s+['"]\.\/lib\/validator\.js['"]/, 'T09 must import v from ./lib/validator.js');

  const { mod, cleanup } = await compileAndLoadWorkspaceModule(workspaceDir, 'consumer.js');
  try {
    const ok = mod.validateContact({ email: 'a@b.com', website: 'https://example.org' });
    assert.equal(ok.ok, true);
    const bad = mod.validateContact({ email: 'invalid', website: 'not-a-url' });
    assert.equal(bad.ok, false);
    assert.ok(Array.isArray(bad.issues) && bad.issues.length >= 2);

    return { passed: true, checksPassed: 3 };
  } finally {
    cleanup();
  }
}
