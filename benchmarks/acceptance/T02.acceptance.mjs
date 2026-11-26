import assert from 'node:assert/strict';
import { compileAndLoadWorkspaceModule } from './shared.mjs';

export async function runAcceptance(workspaceDir) {
  const { mod, cleanup } = await compileAndLoadWorkspaceModule(workspaceDir, 'order.js');
  try {
    assert.equal(typeof mod.parseOrderOrFormat, 'function', 'parseOrderOrFormat must be exported');

    // 1. Valid order
    const okRes = mod.parseOrderOrFormat({
      orderId: '550e8400-e29b-41d4-a716-446655440000',
      total: 120.5,
      items: ['laptop', 'mouse']
    });
    assert.equal(okRes.ok, true, 'valid order must succeed');
    assert.equal(okRes.order.orderId, '550e8400-e29b-41d4-a716-446655440000');
    assert.equal(okRes.order.total, 120.5);
    assert.deepEqual(okRes.order.items, ['laptop', 'mouse']);

    // 2. Invalid UUID
    const badUuid = mod.parseOrderOrFormat({
      orderId: 'not-a-uuid',
      total: 10,
      items: ['pen']
    });
    assert.equal(badUuid.ok, false, 'invalid UUID must fail');
    assert.ok(Array.isArray(badUuid.entries) && badUuid.entries.length >= 1);
    assert.ok(
      badUuid.entries.some((e) => typeof e.path === 'string' && e.path.includes('orderId') && e.message.length > 0),
      'entries must contain orderId path and message'
    );
    assert.ok(typeof badUuid.summary === 'string' && badUuid.summary.trim().length > 0, 'summary must be non-empty');

    // 3. Non-positive total and invalid items
    const badMulti = mod.parseOrderOrFormat({
      orderId: '550e8400-e29b-41d4-a716-446655440000',
      total: -5,
      items: 'not-an-array'
    });
    assert.equal(badMulti.ok, false, 'negative total and non-array items must fail');
    assert.ok(badMulti.entries.length >= 2, 'must report at least 2 entries for total & items');
    assert.ok(badMulti.entries.some((e) => e.path.includes('total')));
    assert.ok(badMulti.entries.some((e) => e.path.includes('items')));
    assert.ok(typeof badMulti.summary === 'string' && badMulti.summary.trim().length > 0);

    // 4. Zero total must also fail positive number check
    const zeroTotal = mod.parseOrderOrFormat({
      orderId: '550e8400-e29b-41d4-a716-446655440000',
      total: 0,
      items: ['item']
    });
    assert.equal(zeroTotal.ok, false, 'total: 0 must fail positive number validation');

    return { passed: true, checksPassed: 4 };
  } finally {
    cleanup();
  }
}
