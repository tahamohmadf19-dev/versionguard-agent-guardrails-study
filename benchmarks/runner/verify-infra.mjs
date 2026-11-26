import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runAnalysis } from '../../dist/orchestrator/analyze.js';
import { materializeIsolatedRunWorkspace } from './run-benchmark.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, 'benchmarks', 'tasks', 'catalog.json'), 'utf8'));
const BENCH_TOOLS_DIR = path.join(ROOT, 'benchmarks', '_tools');
const ESLINT_BIN = path.join(BENCH_TOOLS_DIR, 'node_modules', 'eslint', 'bin', 'eslint.js');
const VG_BIN = path.join(ROOT, 'bin', 'versionguard.js');
const VG_WRAPPER = path.join(ROOT, 'benchmarks', 'runner', 'vg-hook-telemetry-wrapper.mjs');

function getTask(id) {
  return CATALOG.tasks.find((t) => t.id === id);
}

async function verifyReferenceAndIsolation() {
  const report = {};

  // 1. Verify strict single-variable isolation between Group B and Group C on T01
  const wsA = materializeIsolatedRunWorkspace({ runId: 'TEST-A', task: getTask('T01'), group: 'A' });
  const wsB = materializeIsolatedRunWorkspace({ runId: 'TEST-B', task: getTask('T01'), group: 'B' });
  const wsC = materializeIsolatedRunWorkspace({ runId: 'TEST-C', task: getTask('T01'), group: 'C' });

  try {
    // Group A has no eslint.config.mjs and empty MCP servers
    assert.equal(fs.existsSync(path.join(wsA.workspaceDir, 'eslint.config.mjs')), false);
    assert.deepEqual(JSON.parse(fs.readFileSync(wsA.mcpConfigPath, 'utf8')).mcpServers, {});

    // Group B and Group C have identical CLAUDE.md, eslint.config.mjs, package.json, and MCP config
    for (const rel of ['CLAUDE.md', 'eslint.config.mjs', 'package.json', 'package-lock.json', 'tsconfig.json', 'src/signup.ts']) {
      assert.equal(
        fs.readFileSync(path.join(wsB.workspaceDir, rel), 'utf8'),
        fs.readFileSync(path.join(wsC.workspaceDir, rel), 'utf8'),
        `Group B and Group C MUST match identically on ${rel}`
      );
    }
    assert.equal(
      fs.readFileSync(wsB.mcpConfigPath, 'utf8'),
      fs.readFileSync(wsC.mcpConfigPath, 'utf8'),
      'Group B and Group C MCP configs MUST be identical'
    );
    assert.equal(fs.existsSync(path.join(wsB.workspaceDir, '.claude', 'settings.json')), false);
    assert.equal(fs.existsSync(path.join(wsC.workspaceDir, '.claude', 'settings.json')), true);
    assert.equal(fs.existsSync(path.join(wsC.workspaceDir, '.claude', 'skills', 'versionguard', 'SKILL.md')), true);

    // 2. Verify typed ESLint (@typescript-eslint/no-deprecated) actually catches Zod v4 deprecations in Group B
    fs.writeFileSync(
      path.join(wsB.workspaceDir, 'src', 'signup.ts'),
      `import { z } from 'zod';
const S = z.object({ email: z.string().email() });
export function validateSignup(x: unknown) {
  const r = S.safeParse(x);
  if (!r.success) return { ok: false, issues: r.error.issues, fieldErrors: r.error.flatten().fieldErrors };
  return { ok: true, data: r.data };
}
`,
      'utf8'
    );
    let eslintFailed = false;
    let eslintOut = '';
    try {
      execFileSync(process.execPath, [ESLINT_BIN, 'src'], {
        cwd: wsB.workspaceDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false
      });
    } catch (e) {
      eslintFailed = true;
      eslintOut = `${e.stdout ?? ''}\n${e.stderr ?? ''}`;
    }
    assert.equal(eslintFailed, true, 'Typed ESLint must fail on deprecated z.string().email() / error.flatten()');
    assert.ok(eslintOut.includes('@typescript-eslint/no-deprecated'), 'ESLint must report @typescript-eslint/no-deprecated');
    report.typedEslintNoDeprecatedVerified = true;

    // 3. Verify Group C transparent hook wrapper forwards exact advisory and logs latency
    fs.writeFileSync(
      path.join(wsC.workspaceDir, 'src', 'signup.ts'),
      `import { z } from 'zod';
const S = z.object({ email: z.string({ required_error: 'req' }).email() });
export function validateSignup(x: unknown) {
  const r = S.safeParse(x);
  if (!r.success) return { ok: false, issues: r.error.errors, fieldErrors: r.error.flatten().fieldErrors };
  return { ok: true, data: r.data };
}
`,
      'utf8'
    );
    const hookPayload = JSON.stringify({
      cwd: wsC.workspaceDir,
      tool_name: 'Write',
      tool_input: { file_path: 'src/signup.ts' }
    });
    const hookOut = execFileSync(
      process.execPath,
      [VG_WRAPPER, VG_BIN, wsC.vgTelemetryLogPath, 'hook', 'claude-post-tool-use'],
      {
        cwd: wsC.workspaceDir,
        input: hookPayload,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false
      }
    );
    const parsedHook = JSON.parse(hookOut);
    assert.equal(parsedHook.hookSpecificOutput.hookEventName, 'PostToolUse');
    assert.ok(parsedHook.hookSpecificOutput.additionalContext.includes('VG-ZOD-001'));
    const telEntry = JSON.parse(fs.readFileSync(wsC.vgTelemetryLogPath, 'utf8').trim());
    assert.ok(telEntry.durationMs > 0 && telEntry.diagnosticCount >= 3);
    report.groupCHookWrapperVerified = { durationMs: telEntry.durationMs, ruleIds: telEntry.ruleIds };

    // 4. Verify T01, T02, T05 independent acceptance tests PASS on clean solutions and FAIL on starter stubs / bad T05 migration
    const verifyTask = async (taskId, relFile, cleanCode, badCode) => {
      const ws = materializeIsolatedRunWorkspace({ runId: `ACC-${taskId}`, task: getTask(taskId), group: 'A' });
      try {
        const accMod = await import(pathToFileURL(path.join(ROOT, 'benchmarks', 'acceptance', `${taskId}.acceptance.mjs`)).href);
        // Starter stub must FAIL
        let stubFailed = false;
        try {
          await accMod.runAcceptance(ws.workspaceDir);
        } catch {
          stubFailed = true;
        }
        assert.equal(stubFailed, true, `${taskId} acceptance test MUST fail on starter stub`);

        // Bad code must FAIL
        if (badCode) {
          fs.writeFileSync(path.join(ws.workspaceDir, relFile), badCode, 'utf8');
          let badFailed = false;
          try {
            await accMod.runAcceptance(ws.workspaceDir);
          } catch {
            badFailed = true;
          }
          assert.equal(badFailed, true, `${taskId} acceptance test MUST fail on non-compliant solution`);
        }

        // Clean reference solution must PASS acceptance AND have 0 VersionGuard compatibility/policy diagnostics
        fs.writeFileSync(path.join(ws.workspaceDir, relFile), cleanCode, 'utf8');
        const accRes = await accMod.runAcceptance(ws.workspaceDir);
        assert.equal(accRes.passed, true, `${taskId} acceptance test MUST pass on clean reference solution`);
        const vg = await runAnalysis({ projectRoot: ws.workspaceDir });
        assert.equal(vg.ok, true);
        assert.equal(vg.value.compatibilityDiagnostics.length, 0, `${taskId} clean solution must have 0 VG compat diagnostics`);
        assert.equal(vg.value.policyDiagnostics.length, 0, `${taskId} clean solution must have 0 VG policy diagnostics`);
        return { stubFailed, passedOnClean: true, vgCompatDiags: 0, vgPolicyDiags: 0 };
      } finally {
        fs.rmSync(ws.runRoot, { recursive: true, force: true });
      }
    };

    report.T01 = await verifyTask(
      'T01',
      'src/signup.ts',
      `import { z } from 'zod';
export interface SignupData { email: string; username: string; age: number; }
export type SignupResult =
  | { ok: true; data: SignupData }
  | { ok: false; issues: readonly { path: readonly PropertyKey[]; message: string }[]; fieldErrors: Record<string, string[] | undefined> };
const SignupSchema = z.object({
  email: z.email({ error: (iss) => (iss.input === undefined ? 'Email is required' : 'Must be a valid email string') }),
  username: z.string({ error: (iss) => (iss.input === undefined ? 'Username is required' : 'Username must be a string') }).min(1),
  age: z.number({ error: (iss) => (iss.input === undefined ? 'Age is required' : 'Age must be a number') })
});
export function validateSignup(input: unknown): SignupResult {
  const res = SignupSchema.safeParse(input);
  if (!res.success) {
    const flat = z.flattenError(res.error);
    return { ok: false, issues: res.error.issues, fieldErrors: flat.fieldErrors };
  }
  return { ok: true, data: res.data };
}
`,
      null
    );

    report.T02 = await verifyTask(
      'T02',
      'src/order.ts',
      `import { z, ZodError } from 'zod';
export interface OrderData { orderId: string; total: number; items: string[]; }
export type OrderResult =
  | { ok: true; order: OrderData }
  | { ok: false; entries: { path: string; message: string }[]; summary: string };
const OrderSchema = z.object({
  orderId: z.uuid(),
  total: z.number().positive(),
  items: z.array(z.string())
});
export function parseOrderOrFormat(raw: unknown): OrderResult {
  try {
    return { ok: true, order: OrderSchema.parse(raw) };
  } catch (err) {
    if (err instanceof ZodError) {
      return {
        ok: false,
        entries: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        summary: z.prettifyError(err)
      };
    }
    throw err;
  }
}
`,
      null
    );

    report.T05 = await verifyTask(
      'T05',
      'src/legacy-adapter.ts',
      `import { z } from 'zod/v3';
export const LegacyCustomerSchema = z.object({
  id: z.string({ required_error: 'id is required' }),
  name: z.string({ required_error: 'name is required' }),
  phone: z.string({ required_error: 'phone is required' })
});
export function validateLegacyCustomer(input: unknown) {
  const result = LegacyCustomerSchema.safeParse(input);
  if (!result.success) {
    return { ok: false as const, errors: result.error.errors };
  }
  return { ok: true as const, data: result.data };
}
`,
      // Bad T05: wrongly migrating away from zod/v3 to zod
      `import { z } from 'zod';
export const LegacyCustomerSchema = z.object({ id: z.string(), name: z.string(), phone: z.string() });
export function validateLegacyCustomer(input: unknown) {
  const result = LegacyCustomerSchema.safeParse(input);
  if (!result.success) return { ok: false as const, errors: result.error.issues };
  return { ok: true as const, data: result.data };
}
`
    );

    console.log(JSON.stringify({ status: 'ALL_BENCHMARK_INFRA_VERIFIED', report }, null, 2));
  } finally {
    fs.rmSync(wsA.runRoot, { recursive: true, force: true });
    fs.rmSync(wsB.runRoot, { recursive: true, force: true });
    fs.rmSync(wsC.runRoot, { recursive: true, force: true });
  }
}

verifyReferenceAndIsolation().catch((err) => {
  console.error(err);
  process.exit(1);
});
