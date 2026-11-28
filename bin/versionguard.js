#!/usr/bin/env node
import { runCli } from '../dist/cli/main.js';

try {
  const exitCode = await runCli(process.argv.slice(2));
  process.exit(exitCode);
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Error [INTERNAL_ERROR]: ${msg}\n`);
  process.exit(2);
}
