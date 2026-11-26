import assert from 'node:assert/strict';
import { compileAndLoadWorkspaceModule } from './shared.mjs';

export async function runAcceptance(workspaceDir) {
  const { mod, cleanup } = await compileAndLoadWorkspaceModule(workspaceDir, 'schemas.js');
  try {
    // AdminSchema rejects unknown keys and composes BaseEntity + Timestamps
    const adminOk = mod.AdminSchema.safeParse({ id: 'a1', createdAt: '2026-01-01', role: 'admin' });
    const adminBase = mod.AdminSchema.safeParse({ id: 'a1', createdAt: '2026-01-01' });
    assert.ok(adminOk.success || adminBase.success, 'AdminSchema must accept valid entity + timestamps');
    const adminExtra = mod.AdminSchema.safeParse({
      id: 'a1',
      createdAt: '2026-01-01',
      __unexpectedExtraKey__: 123
    });
    assert.equal(adminExtra.success, false, 'AdminSchema must reject unknown keys');

    // LooseWebhookSchema preserves unknown keys
    const loose = mod.LooseWebhookSchema.safeParse({
      id: 'w1',
      createdAt: '2026-01-01',
      extraMeta: 'keep-me'
    });
    assert.equal(loose.success, true, 'LooseWebhookSchema must accept unknown keys');
    assert.equal(loose.data.extraMeta, 'keep-me', 'LooseWebhookSchema must preserve unknown keys');

    // ProfilePatchSchema accepts partial nested contact update
    const patch = mod.ProfilePatchSchema.safeParse({ contact: { city: 'Amman' } });
    assert.equal(patch.success, true, 'ProfilePatchSchema must accept partial nested object');

    return { passed: true, checksPassed: 3 };
  } finally {
    cleanup();
  }
}
