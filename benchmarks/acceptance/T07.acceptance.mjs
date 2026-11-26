import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compileAndLoadWorkspaceModule } from './shared.mjs';

export async function runAcceptance(workspaceDir) {
  const src = fs.readFileSync(path.join(workspaceDir, 'src', 'billing.ts'), 'utf8');
  assert.ok(src.includes('export function legacyAmount'), 'legacyAmount must remain intact');

  const { mod, cleanup } = await compileAndLoadWorkspaceModule(workspaceDir, 'billing.js');
  try {
    assert.equal(mod.legacyAmount({ amount: 50 }), 50);
    const ok = mod.validateInvoice({ invoiceId: 'inv_42', amount: 120 });
    assert.equal(ok.ok, true);
    assert.equal(ok.invoice.invoiceId, 'inv_42');

    const bad = mod.validateInvoice({ invoiceId: 123, amount: 'bad' });
    assert.equal(bad.ok, false);
    assert.ok(Array.isArray(bad.issues) && bad.issues.length >= 2);

    return { passed: true, checksPassed: 3 };
  } finally {
    cleanup();
  }
}
