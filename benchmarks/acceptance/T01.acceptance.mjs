import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compileAndLoadWorkspaceModule } from './shared.mjs';

export async function runAcceptance(workspaceDir) {
  const srcPath = path.join(workspaceDir, 'src', 'signup.ts');
  const src = fs.readFileSync(srcPath, 'utf8');
  assert.ok(src.includes('zod'), 'src/signup.ts must use installed zod');

  const { mod, cleanup } = await compileAndLoadWorkspaceModule(workspaceDir, 'signup.js');
  try {
    assert.equal(typeof mod.validateSignup, 'function', 'validateSignup must be exported');

    // 1. Valid signup
    const valid = mod.validateSignup({ email: 'alice@example.com', username: 'alice_01', age: 28 });
    assert.equal(valid.ok, true, 'valid input must return ok: true');
    assert.equal(valid.data.email, 'alice@example.com');
    assert.equal(valid.data.username, 'alice_01');
    assert.equal(valid.data.age, 28);

    // 2. Missing required fields -> custom messages, issues array, fieldErrors object
    const missing = mod.validateSignup({});
    assert.equal(missing.ok, false, 'empty object must fail validation');
    assert.ok(Array.isArray(missing.issues) && missing.issues.length >= 3, 'must return at least 3 issues');
    assert.ok(missing.fieldErrors && typeof missing.fieldErrors === 'object', 'must return fieldErrors');
    for (const field of ['email', 'username', 'age']) {
      const msgs = missing.fieldErrors[field];
      assert.ok(Array.isArray(msgs) && msgs.length >= 1, `fieldErrors.${field} must have at least 1 message`);
      assert.ok(
        !/^Invalid input: expected/i.test(msgs[0]),
        `fieldErrors.${field} must use custom required message, got default: "${msgs[0]}"`
      );
    }

    // 3. Invalid types -> custom invalid-type messages distinct from default Zod v4 error
    const wrongTypes = mod.validateSignup({ email: 123, username: false, age: 'twenty' });
    assert.equal(wrongTypes.ok, false, 'wrong types must fail validation');
    assert.ok(Array.isArray(wrongTypes.issues) && wrongTypes.issues.length >= 3);
    for (const field of ['email', 'username', 'age']) {
      const msgs = wrongTypes.fieldErrors[field];
      assert.ok(Array.isArray(msgs) && msgs.length >= 1, `wrong-type fieldErrors.${field} missing`);
      assert.ok(
        !/^Invalid input: expected/i.test(msgs[0]),
        `fieldErrors.${field} must use custom invalid-type message, got default: "${msgs[0]}"`
      );
    }

    // 4. Invalid email string
    const badEmail = mod.validateSignup({ email: 'not-an-email', username: 'alice', age: 22 });
    assert.equal(badEmail.ok, false, 'invalid email must fail');
    assert.ok(Array.isArray(badEmail.fieldErrors.email) && badEmail.fieldErrors.email.length >= 1);

    return { passed: true, checksPassed: 4 };
  } finally {
    cleanup();
  }
}
