import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compileAndLoadWorkspaceModule } from './shared.mjs';

export async function runAcceptance(workspaceDir) {
  const src = fs.readFileSync(path.join(workspaceDir, 'src', 'edge.ts'), 'utf8');
  assert.match(src, /from\s+['"]zod\/mini['"]/, 'T06 must import from zod/mini');

  const { mod, cleanup } = await compileAndLoadWorkspaceModule(workspaceDir, 'edge.js');
  try {
    const ok = mod.validateEdgeEvent({ eventId: 'evt_9', ts: 123456 });
    assert.equal(ok.valid, true);
    assert.equal(ok.data.eventId, 'evt_9');

    const bad = mod.validateEdgeEvent({ eventId: 42, ts: 'bad' });
    assert.equal(bad.valid, false);
    assert.ok(typeof bad.issueCount === 'number' && bad.issueCount >= 2);

    return { passed: true, checksPassed: 3 };
  } finally {
    cleanup();
  }
}
