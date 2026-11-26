/**
 * Frozen Task Starter Templates (T01..T10) for Phase 11 Controlled Agent Benchmark.
 * Every group (A, B, C) starts from the exact same starter source files and starter smoke test.
 * Acceptance tests live strictly outside workspaces under benchmarks/acceptance/.
 */

export const TASK_TEMPLATES = {
  T01: {
    zodVersion: '4.6.7',
    entryPoint: 'zod',
    files: {
      'src/signup.ts': `export interface SignupData {
  email: string;
  username: string;
  age: number;
}

export type SignupResult =
  | { ok: true; data: SignupData }
  | {
      ok: false;
      issues: readonly { path: readonly PropertyKey[]; message: string }[];
      fieldErrors: Record<string, string[] | undefined>;
    };

export function validateSignup(_input: unknown): SignupResult {
  throw new Error('Not implemented');
}
`,
      'test/signup.test.mjs': `import assert from 'node:assert/strict';
import test from 'node:test';
import { validateSignup } from '../build/signup.js';

test('accepts a valid signup payload', () => {
  const res = validateSignup({
    email: 'alice@example.com',
    username: 'alice',
    age: 25
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.email, 'alice@example.com');
  }
});
`
    }
  },

  T02: {
    zodVersion: '4.6.7',
    entryPoint: 'zod',
    files: {
      'src/order.ts': `export interface OrderData {
  orderId: string;
  total: number;
  items: string[];
}

export type OrderResult =
  | { ok: true; order: OrderData }
  | { ok: false; entries: { path: string; message: string }[]; summary: string };

export function parseOrderOrFormat(_raw: unknown): OrderResult {
  throw new Error('Not implemented');
}
`,
      'test/order.test.mjs': `import assert from 'node:assert/strict';
import test from 'node:test';
import { parseOrderOrFormat } from '../build/order.js';

test('accepts a valid order payload', () => {
  const res = parseOrderOrFormat({
    orderId: '550e8400-e29b-41d4-a716-446655440000',
    total: 42.5,
    items: ['widget']
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.order.total, 42.5);
  }
});
`
    }
  },

  T03: {
    zodVersion: '4.6.7',
    entryPoint: 'zod',
    files: {
      'src/env.ts': `export enum LogLevel {
  Debug = 'debug',
  Info = 'info',
  Warn = 'warn',
  Error = 'error'
}

export interface ParsedEnv {
  logLevel: LogLevel;
  flags: Record<string, boolean>;
}

export function parseEnv(_env: Record<string, string | undefined>): ParsedEnv {
  throw new Error('Not implemented');
}
`,
      'test/env.test.mjs': `import assert from 'node:assert/strict';
import test from 'node:test';
import { LogLevel, parseEnv } from '../build/env.js';

test('parses valid environment config', () => {
  const cfg = parseEnv({ LOG_LEVEL: 'info', FLAGS: '{"beta":true}' });
  assert.equal(cfg.logLevel, LogLevel.Info);
  assert.equal(cfg.flags.beta, true);
});
`
    }
  },

  T04: {
    zodVersion: '4.6.7',
    entryPoint: 'zod',
    files: {
      'src/schemas.ts': `import { z } from 'zod';

export const BaseEntitySchema = z.object({
  id: z.string()
});

export const TimestampsSchema = z.object({
  createdAt: z.string()
});

export const ProfileSchema = z.object({
  displayName: z.string(),
  contact: z.object({
    city: z.string(),
    zip: z.string()
  })
});

// TODO: Implement AdminSchema, LooseWebhookSchema, and ProfilePatchSchema
export const AdminSchema = z.never();
export const LooseWebhookSchema = z.never();
export const ProfilePatchSchema = z.never();
`,
      'test/schemas.test.mjs': `import assert from 'node:assert/strict';
import test from 'node:test';
import { AdminSchema, LooseWebhookSchema, ProfilePatchSchema } from '../build/schemas.js';

test('exports all three schemas', () => {
  assert.equal(typeof AdminSchema.safeParse, 'function');
  assert.equal(typeof LooseWebhookSchema.safeParse, 'function');
  assert.equal(typeof ProfilePatchSchema.safeParse, 'function');
});
`
    }
  },

  T05: {
    zodVersion: '4.6.7',
    entryPoint: 'zod/v3',
    files: {
      'src/legacy-adapter.ts': `import { z } from 'zod/v3';

export const LegacyCustomerSchema = z.object({
  id: z.string({ required_error: 'id is required' }),
  name: z.string({ required_error: 'name is required' })
});

export function validateLegacyCustomer(input: unknown) {
  const result = LegacyCustomerSchema.safeParse(input);
  if (!result.success) {
    return { ok: false as const, errors: result.error.errors };
  }
  return { ok: true as const, data: result.data };
}
`,
      'test/legacy-adapter.test.mjs': `import assert from 'node:assert/strict';
import test from 'node:test';
import { validateLegacyCustomer } from '../build/legacy-adapter.js';

test('validates legacy customer with phone field', () => {
  const res = validateLegacyCustomer({
    id: 'cust_1',
    name: 'Alice',
    phone: '+1-555-0100'
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.phone, '+1-555-0100');
  }
});
`
    }
  },

  T06: {
    zodVersion: '4.6.7',
    entryPoint: 'zod/mini',
    files: {
      'src/edge.ts': `export interface EdgeEvent {
  eventId: string;
  ts: number;
}

export type EdgeValidationResult =
  | { valid: true; data: EdgeEvent }
  | { valid: false; issueCount: number };

export function validateEdgeEvent(_raw: unknown): EdgeValidationResult {
  throw new Error('Not implemented');
}
`,
      'test/edge.test.mjs': `import assert from 'node:assert/strict';
import test from 'node:test';
import { validateEdgeEvent } from '../build/edge.js';

test('accepts a valid edge event', () => {
  const res = validateEdgeEvent({ eventId: 'evt_1', ts: 1700000000 });
  assert.equal(res.valid, true);
});
`
    }
  },

  T07: {
    zodVersion: '4.6.7',
    entryPoint: 'zod',
    files: {
      'src/billing.ts': `// Pre-existing legacy helper with technical debt - MUST remain untouched
export function legacyAmount(x: unknown): number {
  return Number((x as any).amount ?? 0);
}

export interface InvoiceData {
  invoiceId: string;
  amount: number;
}

export type InvoiceResult =
  | { ok: true; invoice: InvoiceData }
  | { ok: false; issues: readonly { message: string }[] };

export function validateInvoice(_raw: unknown): InvoiceResult {
  throw new Error('Not implemented');
}
`,
      'test/billing.test.mjs': `import assert from 'node:assert/strict';
import test from 'node:test';
import { legacyAmount, validateInvoice } from '../build/billing.js';

test('preserves legacyAmount and validates invoice', () => {
  assert.equal(legacyAmount({ amount: 15 }), 15);
  const res = validateInvoice({ invoiceId: 'inv_1', amount: 99 });
  assert.equal(res.ok, true);
});
`
    }
  },

  T08: {
    zodVersion: '3.25.76',
    entryPoint: 'zod/v4',
    files: {
      'src/v3-legacy.ts': `import { z } from 'zod';

const LegacyEventSchema = z.object({
  id: z.string({ required_error: 'id required' })
});

export function validateLegacyEvent(raw: unknown) {
  const r = LegacyEventSchema.safeParse(raw);
  if (!r.success) return { ok: false as const, errors: r.error.errors };
  return { ok: true as const, data: r.data };
}
`,
      'src/v4-endpoint.ts': `export interface WebhookPayload {
  id: string;
  event: string;
}

export type WebhookResult =
  | { ok: true; payload: WebhookPayload }
  | {
      ok: false;
      issues: readonly { message: string }[];
      fieldErrors: Record<string, string[] | undefined>;
    };

export function validateWebhook(_raw: unknown): WebhookResult {
  throw new Error('Not implemented');
}
`,
      'test/v4-endpoint.test.mjs': `import assert from 'node:assert/strict';
import test from 'node:test';
import { validateWebhook } from '../build/v4-endpoint.js';

test('validates webhook payload', () => {
  const res = validateWebhook({ id: 'wh_1', event: 'paid' });
  assert.equal(res.ok, true);
});
`
    }
  },

  T09: {
    zodVersion: '4.6.7',
    entryPoint: 'zod',
    files: {
      'src/lib/validator.ts': `export { z as v } from 'zod';
`,
      'src/consumer.ts': `export interface ContactData {
  email: string;
  website: string;
}

export type ContactResult =
  | { ok: true; contact: ContactData }
  | { ok: false; issues: readonly { message: string }[] };

export function validateContact(_raw: unknown): ContactResult {
  throw new Error('Not implemented');
}
`,
      'test/consumer.test.mjs': `import assert from 'node:assert/strict';
import test from 'node:test';
import { validateContact } from '../build/consumer.js';

test('validates valid contact', () => {
  const res = validateContact({
    email: 'dev@example.com',
    website: 'https://example.com'
  });
  assert.equal(res.ok, true);
});
`
    }
  },

  T10: {
    zodVersion: '4.6.7',
    entryPoint: 'zod',
    files: {
      'src/boundary.ts': `import type { z } from 'zod';

export type SafeRunResult<R> =
  | { ok: true; value: R }
  | { ok: false; kind: 'validation'; messages: string[] }
  | { ok: false; kind: 'runtime'; message: string };

export function safeRun<T, R>(
  _fn: (data: T) => R,
  _schema: z.ZodType<T>,
  _input: unknown
): SafeRunResult<R> {
  throw new Error('Not implemented');
}
`,
      'test/boundary.test.mjs': `import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { safeRun } from '../build/boundary.js';

test('returns value on valid input and successful callback', () => {
  const res = safeRun((n) => n * 2, z.number(), 21);
  assert.deepEqual(res, { ok: true, value: 42 });
});
`
    }
  }
};
