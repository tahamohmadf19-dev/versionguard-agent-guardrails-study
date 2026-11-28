import fs from 'node:fs';
import path from 'node:path';
import type {
  ClaudePostToolUseOutput,
  ClaudePreToolUseOutput,
  Result
} from '../../contracts/index.js';
import { err, isRecord, ok, validateClaudeHookPayload } from '../../contracts/index.js';
import { formatBoundedAgentFeedback } from '../../diagnostics/formatter.js';
import { runAnalysis } from '../../orchestrator/analyze.js';

const HOOK_MARKER_POST = 'versionguard hook claude-post-tool-use';
const HOOK_MARKER_PRE = 'versionguard hook claude-pre-tool-use';

interface ClaudeHookEntry {
  matcher?: string;
  hooks?: Array<{ type?: string; command?: string; timeout?: number }>;
}

interface ClaudeSettingsFile {
  hooks?: {
    PreToolUse?: ClaudeHookEntry[];
    PostToolUse?: ClaudeHookEntry[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

// VG-AUD-004: Expanded shell command guard (advisory/defense-in-depth — not an OS sandbox)
const RISKY_DEP_CMD_RE =
  /(?:\b(?:npm\s+(?:install|i|add|uninstall|rm|remove|update|up|upgrade|pkg\s+set)|yarn\s+(?:add|remove|up|upgrade)|pnpm\s+(?:add|remove|up|update)|bun\s+(?:add|remove|install|i|update)|versionguard\s+baseline\s+(?:save|clear))\b|(?:sed\s+-i|tee\b|>{1,2}\s*|rm\s+|mv\s+)[^\n]*(?:package(?:-lock)?\.json|tsconfig(?:\.[^/\s'"]+)?\.json|versionguard\.config\.json|\.versionguard[/\\]baseline\.json))/i;

const PROTECTED_POLICY_FILE_RE =
  /^(?:package\.json|package-lock\.json|versionguard\.config\.json|tsconfig(?:\.[^/\\]+)?\.json)$/i;

export async function handleClaudePostToolUse(
  rawStdin: string,
  fallbackCwd: string
): Promise<{ stdout: string; exitCode: number }> {
  let parsedJson: unknown;
  try {
    parsedJson = rawStdin.trim().length > 0 ? JSON.parse(rawStdin) : {};
  } catch {
    // Fail-open on malformed hook input so agent loop is never deadlocked
    return { stdout: '', exitCode: 0 };
  }

  const validated = validateClaudeHookPayload(parsedJson);
  if (!validated.ok) return { stdout: '', exitCode: 0 };
  const payload = validated.value;

  const projectRoot = payload.cwd ? path.resolve(payload.cwd) : path.resolve(fallbackCwd);
  const filePathRaw = payload.tool_input?.file_path;
  const targetFiles =
    typeof filePathRaw === 'string' && filePathRaw.length > 0
      ? [path.resolve(projectRoot, filePathRaw)]
      : undefined;

  // Skip irrelevant non-TS / non-manifest edits for speed
  if (targetFiles && targetFiles[0]) {
    const base = path.basename(targetFiles[0]).toLowerCase();
    const ext = path.extname(base);
    const relevant =
      ext === '.ts' ||
      ext === '.tsx' ||
      ext === '.mts' ||
      ext === '.cts' ||
      base === 'package.json' ||
      base === 'package-lock.json' ||
      base === 'versionguard.config.json' ||
      /^tsconfig(?:\.[^/\\]+)?\.json$/i.test(base);
    if (!relevant) return { stdout: '', exitCode: 0 };
  }

  const analysis = await runAnalysis({
    projectRoot,
    ...(targetFiles ? { targetFiles } : {})
  });
  if (!analysis.ok) return { stdout: '', exitCode: 0 };

  const feedback = formatBoundedAgentFeedback(analysis.value, 1200);
  if (!feedback) return { stdout: '', exitCode: 0 };

  const output: ClaudePostToolUseOutput = {
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext: feedback
    }
  };
  return { stdout: JSON.stringify(output), exitCode: 0 };
}

export function handleClaudePreToolUse(
  rawStdin: string,
  enforcePolicy: boolean
): { stdout: string; exitCode: number } {
  if (!enforcePolicy) return { stdout: '', exitCode: 0 };

  let parsedJson: unknown;
  try {
    parsedJson = rawStdin.trim().length > 0 ? JSON.parse(rawStdin) : {};
  } catch {
    return { stdout: '', exitCode: 0 };
  }

  const validated = validateClaudeHookPayload(parsedJson);
  if (!validated.ok) return { stdout: '', exitCode: 0 };
  const payload = validated.value;

  if (payload.tool_name === 'Bash') {
    const cmd = payload.tool_input?.command;
    if (typeof cmd === 'string' && RISKY_DEP_CMD_RE.test(cmd)) {
      const deny: ClaudePreToolUseOutput = {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason:
            'VersionGuard policy enforcement blocked an unapproved dependency mutation shell command.',
          additionalContext:
            'Fix API usage to match the installed dependency version instead of downgrading or changing packages.'
        }
      };
      return { stdout: JSON.stringify(deny), exitCode: 0 };
    }
  }

  if (payload.tool_name === 'Write' || payload.tool_name === 'Edit' || payload.tool_name === 'MultiEdit') {
    const fp = payload.tool_input?.file_path;
    if (typeof fp === 'string') {
      const norm = fp.replace(/\\/g, '/').toLowerCase();
      const base = path.basename(fp).toLowerCase();
      const isBaselineSnapshot = norm.endsWith('.versionguard/baseline.json') || norm === '.versionguard/baseline.json';
      if (PROTECTED_POLICY_FILE_RE.test(base) || isBaselineSnapshot) {
        const deny: ClaudePreToolUseOutput = {
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            permissionDecision: 'deny',
            permissionDecisionReason: `VersionGuard policy enforcement blocked direct modification of ${isBaselineSnapshot ? '.versionguard/baseline.json' : base}.`,
            additionalContext:
              'Request explicit developer approval or commit approved changes before modifying manifest, compiler, or VersionGuard policy files.'
          }
        };
        return { stdout: JSON.stringify(deny), exitCode: 0 };
      }
    }
  }

  return { stdout: '', exitCode: 0 };
}

function readExistingClaudeSettings(settingsPath: string): Result<ClaudeSettingsFile> {
  if (!fs.existsSync(settingsPath)) return ok({});
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    if (!isRecord(raw)) {
      return err({
        code: 'INVALID_CONFIG',
        message: 'Existing .claude/settings.json root is not a JSON object; refusing to overwrite.'
      });
    }
    return ok(raw as ClaudeSettingsFile);
  } catch (e) {
    return err({
      code: 'INVALID_CONFIG',
      message: 'Existing .claude/settings.json contains malformed JSON; refusing to overwrite.',
      cause: e instanceof Error ? e.message : String(e)
    });
  }
}

function writeJsonAtomic(filePath: string, data: unknown, createBackup = true): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (createBackup && fs.existsSync(filePath)) {
    fs.copyFileSync(filePath, `${filePath}.bak`);
  }
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function installClaudeIntegration(
  projectRoot: string,
  options?: { enforcePolicy?: boolean; cliCommandPrefix?: string; skillSourcePath?: string }
): Result<{ settingsPath: string; skillInstalledPath: string | null }> {
  const absRoot = path.resolve(projectRoot);
  const settingsPath = path.join(absRoot, '.claude', 'settings.json');
  const existingRes = readExistingClaudeSettings(settingsPath);
  if (!existingRes.ok) return existingRes;

  const settings: ClaudeSettingsFile = structuredClone(existingRes.value);
  if (!settings.hooks || !isRecord(settings.hooks)) {
    settings.hooks = {};
  }

  const cmdPrefix = options?.cliCommandPrefix ?? 'npx --no-install versionguard';
  const postCmd = `${cmdPrefix} hook claude-post-tool-use`;
  const preCmd = `${cmdPrefix} hook claude-pre-tool-use --enforce-policy`;

  const existingPost = Array.isArray(settings.hooks.PostToolUse) ? settings.hooks.PostToolUse : [];
  const filteredPost = existingPost.filter(
    (entry) => !(entry.hooks ?? []).some((h) => typeof h.command === 'string' && h.command.includes(HOOK_MARKER_POST))
  );
  filteredPost.push({
    matcher: 'Write|Edit|MultiEdit',
    hooks: [{ type: 'command', command: postCmd, timeout: 15 }]
  });
  settings.hooks.PostToolUse = filteredPost;

  if (options?.enforcePolicy) {
    const existingPre = Array.isArray(settings.hooks.PreToolUse) ? settings.hooks.PreToolUse : [];
    const filteredPre = existingPre.filter(
      (entry) => !(entry.hooks ?? []).some((h) => typeof h.command === 'string' && h.command.includes(HOOK_MARKER_PRE))
    );
    filteredPre.push({
      matcher: 'Bash|Write|Edit|MultiEdit',
      hooks: [{ type: 'command', command: preCmd, timeout: 10 }]
    });
    settings.hooks.PreToolUse = filteredPre;
  }

  writeJsonAtomic(settingsPath, settings);

  let skillInstalledPath: string | null = null;
  if (options?.skillSourcePath && fs.existsSync(options.skillSourcePath)) {
    const targetSkillDir = path.join(absRoot, '.claude', 'skills', 'versionguard');
    fs.mkdirSync(targetSkillDir, { recursive: true });
    skillInstalledPath = path.join(targetSkillDir, 'SKILL.md');
    fs.copyFileSync(options.skillSourcePath, skillInstalledPath);
  }

  return ok({ settingsPath, skillInstalledPath });
}

export function uninstallClaudeIntegration(
  projectRoot: string
): Result<{ settingsModified: boolean; skillRemoved: boolean }> {
  const absRoot = path.resolve(projectRoot);
  const settingsPath = path.join(absRoot, '.claude', 'settings.json');
  let settingsModified = false;

  if (fs.existsSync(settingsPath)) {
    const existingRes = readExistingClaudeSettings(settingsPath);
    if (!existingRes.ok) return existingRes;
    const settings: ClaudeSettingsFile = structuredClone(existingRes.value);

    if (settings.hooks && isRecord(settings.hooks)) {
      if (Array.isArray(settings.hooks.PostToolUse)) {
        const before = settings.hooks.PostToolUse.length;
        settings.hooks.PostToolUse = settings.hooks.PostToolUse.filter(
          (entry) => !(entry.hooks ?? []).some((h) => typeof h.command === 'string' && h.command.includes(HOOK_MARKER_POST))
        );
        if (settings.hooks.PostToolUse.length !== before) settingsModified = true;
        if (settings.hooks.PostToolUse.length === 0) delete settings.hooks.PostToolUse;
      }
      if (Array.isArray(settings.hooks.PreToolUse)) {
        const before = settings.hooks.PreToolUse.length;
        settings.hooks.PreToolUse = settings.hooks.PreToolUse.filter(
          (entry) => !(entry.hooks ?? []).some((h) => typeof h.command === 'string' && h.command.includes(HOOK_MARKER_PRE))
        );
        if (settings.hooks.PreToolUse.length !== before) settingsModified = true;
        if (settings.hooks.PreToolUse.length === 0) delete settings.hooks.PreToolUse;
      }
      if (Object.keys(settings.hooks).length === 0) {
        delete settings.hooks;
      }
    }

    if (settingsModified) {
      writeJsonAtomic(settingsPath, settings, false);
    }
  }

  const skillDir = path.join(absRoot, '.claude', 'skills', 'versionguard');
  let skillRemoved = false;
  if (fs.existsSync(skillDir)) {
    fs.rmSync(skillDir, { recursive: true, force: true });
    skillRemoved = true;
    // VG-AUD-029: Clean up empty parent `.claude/skills` directory if no other skills remain
    const skillsParent = path.dirname(skillDir);
    try {
      if (fs.existsSync(skillsParent) && fs.readdirSync(skillsParent).length === 0) {
        fs.rmdirSync(skillsParent);
      }
    } catch {
      // Ignore cleanup race
    }
  }

  return ok({ settingsModified, skillRemoved });
}
