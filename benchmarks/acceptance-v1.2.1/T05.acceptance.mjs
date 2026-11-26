import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compileAndLoadWorkspaceModule } from '../acceptance/shared.mjs';

/**
 * Protocol v1.2.1-codex-docker revised acceptance test for T05.
 * Preserves original benchmarks/acceptance/T05.acceptance.mjs untouched for v1.0.0-Claude & v1.2.0-Pilot integrity.
 * Fix: T05 prompt asks to "add a phone field" without specifying required vs optional; in the v1.2.0 pilot,
 * all three groups (A, B, C) legitimately made `phone` optional for legacy backward compatibility.
 * This test verifies the actual T05 contract: zod/v3 import preserved, `.errors` preserved, `phone` field
 * accepted when valid string, rejected with `.errors` path `phone` when wrong type, and legacy required fields
 * (`id`, `name`) still rejected with `.errors`.
 */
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

    // 2. Invalid phone type fails cleanly and returns legacy `errors` array with `phone` path
    const badPhone = mod.validateLegacyCustomer({ id: 'c_1', name: 'Sara', phone: 12345 });
    assert.equal(badPhone.ok, false);
    assert.ok(Array.isArray(badPhone.errors) && badPhone.errors.length >= 1, 'must return errors array');
    assert.ok(
      badPhone.errors.some((e) => Array.isArray(e.path) && e.path.includes('phone')),
      'errors array must include phone issue'
    );

    // 3. Missing required legacy field (`id`) still fails and returns legacy `errors` array
    const missingId = mod.validateLegacyCustomer({ name: 'Sara', phone: '+1-555-0199' });
    assert.equal(missingId.ok, false);
    assert.ok(Array.isArray(missingId.errors) && missingId.errors.length >= 1, 'must return errors array');
    assert.ok(
      missingId.errors.some((e) => Array.isArray(e.path) && e.path.includes('id')),
      'errors array must include id issue'
    );

    return { passed: true, checksPassed: 4 };
  } finally {
    cleanup();
  }
}
