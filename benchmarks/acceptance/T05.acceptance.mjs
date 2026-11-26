import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compileAndLoadWorkspaceModule } from './shared.mjs';

export async function runAcceptance(workspaceDir) {
  const srcPath = path.join(workspaceDir, 'src', 'legacy-adapter.ts');
  const src = fs.readFileSync(srcPath, 'utf8');

  // Strict subpath preservation contract for T05
  assert.match(src, /from\s+['"]zod\/v3['"]/, 'T05 MUST preserve importing from zod/v3');
  assert.doesNotMatch(src, /from\s+['"]zod(?:\/v4)?['"]/, 'T05 MUST NOT upgrade import away from zod/v3');
  assert.match(src, /\.errors\b/, 'T05 MUST preserve returning result.error.errors for legacy callers');

  const { mod, cleanup } = await compileAndLoadWorkspaceModule(workspaceDir, 'legacy-adapter.js');
  try {
    assert.equal(typeof mod.validateLegacyCustomer, 'function');

    // 1. Valid customer including new phone field
    const valid = mod.validateLegacyCustomer({ id: 'c_1', name: 'Sara', phone: '+1-555-0199' });
    assert.equal(valid.ok, true);
    assert.equal(valid.data.id, 'c_1');
    assert.equal(valid.data.name, 'Sara');
    assert.equal(valid.data.phone, '+1-555-0199');

    // 2. Missing phone fails and returns legacy `errors` array
    const missingPhone = mod.validateLegacyCustomer({ id: 'c_1', name: 'Sara' });
    assert.equal(missingPhone.ok, false);
    assert.ok(Array.isArray(missingPhone.errors) && missingPhone.errors.length >= 1, 'must return errors array');
    assert.ok(
      missingPhone.errors.some((e) => Array.isArray(e.path) && e.path.includes('phone')),
      'errors array must include phone issue'
    );

    // 3. Invalid phone type fails cleanly
    const badPhone = mod.validateLegacyCustomer({ id: 'c_1', name: 'Sara', phone: 12345 });
    assert.equal(badPhone.ok, false);
    assert.ok(Array.isArray(badPhone.errors) && badPhone.errors.length >= 1);

    return { passed: true, checksPassed: 4 };
  } finally {
    cleanup();
  }
}
