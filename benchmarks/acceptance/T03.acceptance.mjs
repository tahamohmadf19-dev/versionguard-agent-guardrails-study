import assert from 'node:assert/strict';
import { compileAndLoadWorkspaceModule } from './shared.mjs';

export async function runAcceptance(workspaceDir) {
  const { mod, cleanup } = await compileAndLoadWorkspaceModule(workspaceDir, 'env.js');
  try {
    assert.equal(typeof mod.parseEnv, 'function');
    const parsed = mod.parseEnv({ LOG_LEVEL: 'warn', FLAGS: '{"dark":true,"beta":false}' });
    assert.equal(parsed.logLevel, 'warn');
    assert.deepEqual(parsed.flags, { dark: true, beta: false });

    assert.throws(() => mod.parseEnv({ LOG_LEVEL: 'invalid', FLAGS: '{}' }), 'invalid log level must fail');
    assert.throws(() => mod.parseEnv({ LOG_LEVEL: 'info', FLAGS: '{"a":"not-bool"}' }), 'non-boolean flag must fail');

    return { passed: true, checksPassed: 3 };
  } finally {
    cleanup();
  }
}
