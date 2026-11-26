import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { compileAndLoadWorkspaceModule } from './shared.mjs';

export async function runAcceptance(workspaceDir) {
  const zodMod = await import(pathToFileURL(path.join(workspaceDir, 'node_modules', 'zod', 'index.js')).href);
  const { z } = zodMod;
  const { mod, cleanup } = await compileAndLoadWorkspaceModule(workspaceDir, 'boundary.js');
  try {
    const ok = mod.safeRun((n) => n + 1, z.number(), 41);
    assert.deepEqual(ok, { ok: true, value: 42 });

    const badVal = mod.safeRun((n) => n, z.number(), 'oops');
    assert.equal(badVal.ok, false);
    assert.equal(badVal.kind, 'validation');
    assert.ok(Array.isArray(badVal.messages) && badVal.messages.length >= 1);

    const badRt = mod.safeRun(
      () => {
        throw new Error('boom');
      },
      z.number(),
      1
    );
    assert.equal(badRt.ok, false);
    assert.equal(badRt.kind, 'runtime');
    assert.ok(badRt.message.includes('boom'));

    return { passed: true, checksPassed: 3 };
  } finally {
    cleanup();
  }
}
