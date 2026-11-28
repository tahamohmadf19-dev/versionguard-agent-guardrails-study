import { spawn } from 'node:child_process';
import type { Result } from '../contracts/index.js';
import { err, ok } from '../contracts/index.js';

/**
 * AMEND-005: Hard execution timeout wrapper using an isolated, terminable child process.
 * Synchronous TypeScript compilation cannot be interrupted via AbortSignal.timeout inside
 * the same event loop thread; spawning a child process ensures deterministic SIGKILL termination.
 */
export function mapSubprocessExitCode(code: number | null): number {
  // VG-AUD-030: Map signal termination (code === null) to exit code 2 (runtime error), not 1 (API error)
  return code ?? 2;
}

export async function runNodeScriptWithHardTimeout(
  scriptPath: string,
  args: readonly string[],
  timeoutMs: number,
  cwd: string,
  stdinData?: string
): Promise<Result<{ stdout: string; stderr: string; exitCode: number }>> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore kill race
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (e) => {
      clearTimeout(timer);
      resolve(err({ code: 'INTERNAL_ERROR', message: 'Failed to spawn isolated worker.', cause: e.message }));
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        resolve(
          err({
            code: 'TIMEOUT_EXCEEDED',
            message: `Analysis exceeded hard timeout of ${timeoutMs}ms and isolated worker was terminated.`
          })
        );
        return;
      }
      resolve(ok({ stdout, stderr, exitCode: mapSubprocessExitCode(code) }));
    });

    if (stdinData !== undefined) {
      child.stdin.write(stdinData);
    }
    child.stdin.end();
  });
}
