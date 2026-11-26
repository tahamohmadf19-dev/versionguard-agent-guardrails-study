import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  handleClaudePostToolUse,
  handleClaudePreToolUse,
  installClaudeIntegration,
  uninstallClaudeIntegration
} from '../../src/adapters/claude/adapter.js';

const tempDirs: string[] = [];

function mkTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Claude Code Adapter & Agent Skills Specification (FR-10, SEC-06, DIST-04)', () => {
  it('installs and uninstalls project-local hooks while preserving pre-existing user hooks', () => {
    const projDir = mkTempDir('vg-claude-init-');
    const claudeDir = path.join(projDir, '.claude');
    fs.mkdirSync(claudeDir, { recursive: true });
    const settingsPath = path.join(claudeDir, 'settings.json');
    const userHook = { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo user-hook' }] };
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({ customSetting: true, hooks: { PostToolUse: [userHook] } }, null, 2)
    );

    const skillSrc = path.resolve(import.meta.dirname, '../../skills/versionguard/SKILL.md');
    const installRes = installClaudeIntegration(projDir, { skillSourcePath: skillSrc });
    expect(installRes.ok).toBe(true);
    expect(fs.existsSync(`${settingsPath}.bak`)).toBe(true);

    const afterInstall = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as {
      customSetting: boolean;
      hooks: { PostToolUse: Array<{ matcher: string }> };
    };
    expect(afterInstall.customSetting).toBe(true);
    expect(afterInstall.hooks.PostToolUse).toHaveLength(2);
    expect(fs.existsSync(path.join(projDir, '.claude', 'skills', 'versionguard', 'SKILL.md'))).toBe(true);

    const uninstallRes = uninstallClaudeIntegration(projDir);
    expect(uninstallRes.ok).toBe(true);
    const afterUninstall = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as {
      customSetting: boolean;
      hooks: { PostToolUse: Array<{ matcher: string }> };
    };
    expect(afterUninstall.customSetting).toBe(true);
    expect(afterUninstall.hooks.PostToolUse).toHaveLength(1);
    expect(afterUninstall.hooks.PostToolUse[0]?.matcher).toBe('Bash');
    expect(fs.existsSync(path.join(projDir, '.claude', 'skills', 'versionguard'))).toBe(false);
  });

  it('refuses to overwrite malformed .claude/settings.json (SEC-06)', () => {
    const projDir = mkTempDir('vg-claude-badjson-');
    fs.mkdirSync(path.join(projDir, '.claude'), { recursive: true });
    const settingsPath = path.join(projDir, '.claude', 'settings.json');
    fs.writeFileSync(settingsPath, '{ broken json');

    const res = installClaudeIntegration(projDir);
    expect(res.ok).toBe(false);
    expect(fs.readFileSync(settingsPath, 'utf8')).toBe('{ broken json');
  });

  it('returns advisory-only exit 0 JSON contract on PostToolUse and respects opt-in PreToolUse enforcement', async () => {
    // Non-TS file is skipped cleanly
    const skipRes = await handleClaudePostToolUse(
      JSON.stringify({ tool_name: 'Write', tool_input: { file_path: 'README.md' } }),
      process.cwd()
    );
    expect(skipRes.exitCode).toBe(0);
    expect(skipRes.stdout).toBe('');

    // PreToolUse disabled by default -> allows everything
    const preOff = handleClaudePreToolUse(
      JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'npm install zod@3' } }),
      false
    );
    expect(preOff.stdout).toBe('');

    // PreToolUse opt-in enforcement -> denies unapproved npm downgrade
    const preOn = handleClaudePreToolUse(
      JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'npm install zod@3.24.4' } }),
      true
    );
    expect(preOn.exitCode).toBe(0);
    const parsedPre = JSON.parse(preOn.stdout) as {
      hookSpecificOutput: { hookEventName: string; permissionDecision: string };
    };
    expect(parsedPre.hookSpecificOutput.hookEventName).toBe('PreToolUse');
    expect(parsedPre.hookSpecificOutput.permissionDecision).toBe('deny');
  });

  it('validates skills/versionguard/SKILL.md against official agentskills.io frontmatter rules (DIST-04)', () => {
    const skillPath = path.resolve(import.meta.dirname, '../../skills/versionguard/SKILL.md');
    const content = fs.readFileSync(skillPath, 'utf8');
    const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
    expect(fmMatch).not.toBeNull();
    const fm = fmMatch![1]!;
    const nameMatch = /^name:\s*(.+)$/m.exec(fm);
    const descMatch = /^description:\s*(.+)$/m.exec(fm);
    expect(nameMatch?.[1]?.trim()).toBe('versionguard');
    expect(nameMatch![1]!.trim()).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(nameMatch![1]!.trim().length).toBeLessThanOrEqual(64);
    expect(descMatch?.[1]?.trim().length).toBeGreaterThan(20);
    expect(descMatch![1]!.trim().length).toBeLessThanOrEqual(1024);
    expect(descMatch![1]).not.toMatch(/<[a-zA-Z/][^>]*>/);
  });
});
