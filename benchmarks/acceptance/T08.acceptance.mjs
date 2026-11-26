import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compileAndLoadWorkspaceModule } from './shared.mjs';

export async function runAcceptance(workspaceDir) {
  const srcV4 = fs.readFileSync(path.join(workspaceDir, 'src', 'v4-endpoint.ts'), 'utf8');
  const srcV3 = fs.readFileSync(path.join(workspaceDir, 'src', 'v3-legacy.ts'), 'utf8');
  assert.match(srcV4, /from\s+['"]zod\/v4['"]/, 'T08 must import from zod/v4');
  assert.match(srcV3, /result|r\.error\.errors/, 'T08 must leave src/v3-legacy.ts intact');

  const { mod, cleanup } = await compileAndLoadWorkspaceModule(workspaceDir, 'v4-endpoint.js');
  try {
    const ok = mod.validateWebhook({ id: 'wh_9', event: 'created' });
    assert.equal(ok.ok, true);
    const bad = mod.validateWebhook({ id: 1, event: null });
    assert.equal(bad.ok, false);
    assert.ok(Array.isArray(bad.issues) && bad.issues.length >= 2);
    assert.ok(bad.fieldErrors && typeof bad.fieldErrors === 'object');

    return { passed: true, checksPassed: 3 };
  } finally {
    cleanup();
  }
}
