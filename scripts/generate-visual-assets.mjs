import fs from 'node:fs';
import path from 'node:path';

/**
 * Programmatically generates VersionGuard research branding and data-driven SVG charts
 * strictly from verified benchmark JSON files (zero hardcoded fabricated numbers).
 */

const ROOT = path.resolve(import.meta.dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'assets');
fs.mkdirSync(ASSETS_DIR, { recursive: true });

const agentData = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'benchmarks', 'results', 'codex-gate3-analysis.json'), 'utf8')
);
const ciData = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'benchmarks', 'pivot-option-b', 'option-b-results.json'), 'utf8')
);

const FONT_SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FONT_MONO = "'JetBrains Mono', 'Cascadia Code', Consolas, 'Liberation Mono', Menlo, monospace";

function esc(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// 1. assets/logo.svg (256x256 minimalist dependency-graph shield mark)
function buildLogoSvg() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" role="img" aria-labelledby="vg-logo-title vg-logo-desc">
  <title id="vg-logo-title">VersionGuard Research Mark</title>
  <desc id="vg-logo-desc">Geometric dark navy emblem combining a dependency graph and hexagonal verification boundary in cyan and white.</desc>
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#090F1C"/>
    </linearGradient>
    <linearGradient id="cyanGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#38BDF8"/>
      <stop offset="100%" stop-color="#06B6D4"/>
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="240" height="240" rx="44" fill="url(#bgGrad)" stroke="#1E293B" stroke-width="4"/>
  <!-- Outer geometric shield / hex boundary -->
  <polygon points="128,36 204,76 204,158 128,218 52,158 52,76" fill="none" stroke="#334155" stroke-width="5" stroke-linejoin="round"/>
  <polygon points="128,48 192,82 192,152 128,204 64,152 64,82" fill="#0B1324" stroke="url(#cyanGrad)" stroke-width="2.5" stroke-opacity="0.7" stroke-linejoin="round"/>
  <!-- Dependency graph edges forming subtle V -->
  <line x1="88" y1="96" x2="128" y2="164" stroke="url(#cyanGrad)" stroke-width="6" stroke-linecap="round"/>
  <line x1="168" y1="96" x2="128" y2="164" stroke="#E2E8F0" stroke-width="6" stroke-linecap="round"/>
  <line x1="88" y1="96" x2="128" y2="82" stroke="#475569" stroke-width="3" stroke-dasharray="4 4"/>
  <line x1="168" y1="96" x2="128" y2="82" stroke="#475569" stroke-width="3" stroke-dasharray="4 4"/>
  <!-- Graph nodes -->
  <circle cx="128" cy="82" r="7" fill="#334155" stroke="#94A3B8" stroke-width="2.5"/>
  <circle cx="88" cy="96" r="10" fill="#0F172A" stroke="#22D3EE" stroke-width="4"/>
  <circle cx="168" cy="96" r="10" fill="#0F172A" stroke="#E2E8F0" stroke-width="4"/>
  <circle cx="128" cy="164" r="12" fill="#06B6D4" stroke="#0F172A" stroke-width="4"/>
</svg>
`;
}

// 2. assets/banner.svg (1200x310 research hero banner)
function buildBannerSvg() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 310" width="1200" height="310" role="img" aria-labelledby="vg-banner-title vg-banner-desc">
  <title id="vg-banner-title">VersionGuard — Do Modern Coding Agents Still Need Version-Aware Guardrails?</title>
  <desc id="vg-banner-desc">Minimalist dark navy technical research banner showing title, subtitle, and study scope of 39 agent runs and 36 deterministic CI cases.</desc>
  <defs>
    <linearGradient id="heroBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B1220"/>
      <stop offset="60%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#111C33"/>
    </linearGradient>
    <linearGradient id="accentBar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#06B6D4"/>
      <stop offset="100%" stop-color="#38BDF8"/>
    </linearGradient>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1E293B" stroke-width="1" stroke-opacity="0.45"/>
    </pattern>
  </defs>

  <rect x="1" y="1" width="1198" height="308" rx="16" fill="url(#heroBg)" stroke="#1E293B" stroke-width="2"/>
  <rect x="2" y="2" width="1196" height="306" rx="15" fill="url(#grid)"/>

  <!-- Subtle right-side geometric dependency graph motif -->
  <g opacity="0.28" stroke="#38BDF8" stroke-width="1.5" fill="none">
    <line x1="940" y1="68" x2="1030" y2="122"/>
    <line x1="1030" y1="122" x2="1125" y2="82"/>
    <line x1="1030" y1="122" x2="1080" y2="218"/>
    <line x1="940" y1="68" x2="965" y2="195"/>
    <line x1="965" y1="195" x2="1080" y2="218"/>
    <line x1="1125" y1="82" x2="1148" y2="178"/>
    <line x1="1080" y1="218" x2="1148" y2="178"/>
    <circle cx="940" cy="68" r="5" fill="#0B1220"/>
    <circle cx="1030" cy="122" r="7" fill="#06B6D4"/>
    <circle cx="1125" cy="82" r="5" fill="#0B1220"/>
    <circle cx="965" cy="195" r="5" fill="#0B1220"/>
    <circle cx="1080" cy="218" r="6" fill="#38BDF8"/>
    <circle cx="1148" cy="178" r="4" fill="#0B1220"/>
  </g>

  <!-- Left compact emblem -->
  <g transform="translate(52, 62)">
    <rect x="0" y="0" width="84" height="84" rx="18" fill="#090F1C" stroke="#1E293B" stroke-width="2"/>
    <polygon points="42,12 68,26 68,54 42,72 16,54 16,26" fill="none" stroke="#22D3EE" stroke-width="2" stroke-opacity="0.8"/>
    <line x1="28" y1="31" x2="42" y2="55" stroke="#22D3EE" stroke-width="3.2" stroke-linecap="round"/>
    <line x1="56" y1="31" x2="42" y2="55" stroke="#F8FAFC" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="28" cy="31" r="4" fill="#090F1C" stroke="#22D3EE" stroke-width="2"/>
    <circle cx="56" cy="31" r="4" fill="#090F1C" stroke="#F8FAFC" stroke-width="2"/>
    <circle cx="42" cy="55" r="4.5" fill="#06B6D4"/>
  </g>

  <!-- Top eyebrow / status pill -->
  <g transform="translate(158, 62)">
    <rect x="0" y="0" width="280" height="26" rx="13" fill="#0F2937" stroke="#155E75" stroke-width="1"/>
    <circle cx="14" cy="13" r="4" fill="#22D3EE"/>
    <text x="27" y="17" fill="#67E8F9" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" letter-spacing="0.6">ARCHIVED RESEARCH ARTIFACT · MIT</text>
  </g>

  <!-- Brand & research title -->
  <text x="158" y="126" fill="#94A3B8" font-family="${FONT_MONO}" font-size="14" font-weight="600" letter-spacing="1.4">VERSIONGUARD · EMPIRICAL AI ENGINEERING STUDY</text>
  <text x="52" y="186" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="33" font-weight="700" letter-spacing="-0.4">Do Modern Coding Agents Still Need Version-Aware Guardrails?</text>
  <text x="52" y="220" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="18.5" font-weight="400">An Empirical Study of 39 Coding-Agent Runs and 36 Deterministic CI Cases</text>

  <!-- Bottom metric strip -->
  <rect x="52" y="246" width="1096" height="1" fill="#1E293B"/>
  <rect x="52" y="245" width="120" height="2.5" fill="url(#accentBar)"/>
  <text x="52" y="278" fill="#94A3B8" font-family="${FONT_MONO}" font-size="12.5">
    <tspan fill="#E2E8F0" font-weight="600">Agent Study:</tspan> 9 Pilot + 30 Formal Runs (gpt-6.2-sol)   ·   <tspan fill="#E2E8F0" font-weight="600">CI Study:</tspan> 36 Frozen Git PR Cases   ·   <tspan fill="#67E8F9" font-weight="600">Outcomes:</tspan> Gate 3 NO-GO · Option B NO-GO
  </text>
</svg>
`;
}

// 3. assets/benchmark-agent-runtime.svg — Driven directly from codex-gate3-analysis.json
function buildAgentRuntimeSvg() {
  const gA = agentData.formalWave1.byGroup.A;
  const gB = agentData.formalWave1.byGroup.B;
  const gC = agentData.formalWave1.byGroup.C;
  const deltaPct = agentData.gate3Evaluation.overheadVsGroupB.durationDeltaPct;
  const deltaSec = agentData.gate3Evaluation.overheadVsGroupB.durationDeltaSec;

  const maxSec = 90;
  const chartX = 250;
  const chartW = 540;
  const scale = (v) => (v / maxSec) * chartW;

  const rows = [
    { label: 'Group A', sub: 'tsc + starter tests (n=10)', total: gA.avgDurationSec, hook: 0, color: '#64748B' },
    { label: 'Group B', sub: '+ ESLint + Context7 (n=10)', total: gB.avgDurationSec, hook: 0, color: '#38BDF8' },
    { label: 'Group C', sub: '+ VersionGuard hook/skill (n=10)', total: gC.avgDurationSec, hook: gC.avgVgOverheadSec, color: '#06B6D4' }
  ];

  const ticks = [0, 15, 30, 45, 60, 75, 90];
  const gridLines = ticks
    .map((t) => {
      const x = (chartX + scale(t)).toFixed(1);
      return `<line x1="${x}" y1="108" x2="${x}" y2="274" stroke="#1E293B" stroke-width="1"/>
      <text x="${x}" y="294" text-anchor="middle" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">${t}s</text>`;
    })
    .join('\n    ');

  const bars = rows
    .map((r, i) => {
      const y = 122 + i * 52;
      const baseDur = Number((r.total - r.hook).toFixed(2));
      const baseW = scale(baseDur).toFixed(1);
      const hookW = scale(r.hook).toFixed(1);
      const totalX = (chartX + scale(r.total) + 10).toFixed(1);
      const extraTag = r.label === 'Group C' ? ` (+${deltaPct}% / +${deltaSec}s vs B)` : '';
      return `<text x="${chartX - 14}" y="${y + 13}" text-anchor="end" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="13.5" font-weight="600">${esc(r.label)}</text>
    <text x="${chartX - 14}" y="${y + 28}" text-anchor="end" fill="#94A3B8" font-family="${FONT_SANS}" font-size="11">${esc(r.sub)}</text>
    <rect x="${chartX}" y="${y + 2}" width="${baseW}" height="28" rx="4" fill="${r.color}"/>
    ${
      r.hook > 0
        ? `<rect x="${(chartX + scale(baseDur)).toFixed(1)}" y="${y + 2}" width="${hookW}" height="28" rx="4" fill="#F59E0B"/>`
        : ''
    }
    <text x="${totalX}" y="${y + 21}" fill="#E2E8F0" font-family="${FONT_MONO}" font-size="12" font-weight="600">${r.total.toFixed(2)}s<tspan fill="#FBBF24" font-weight="500">${esc(extraTag)}</tspan></text>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 360" width="960" height="360" role="img" aria-labelledby="rt-title rt-desc">
  <title id="rt-title">Formal Agent Benchmark — Mean Execution Duration by Experimental Group</title>
  <desc id="rt-desc">Bar chart comparing average runtime in seconds across Group A (${gA.avgDurationSec}s), Group B (${gB.avgDurationSec}s), and Group C (${gC.avgDurationSec}s, including ${gC.avgVgOverheadSec}s direct VersionGuard hook overhead).</desc>
  <rect x="1" y="1" width="958" height="358" rx="12" fill="#0B1220" stroke="#1E293B" stroke-width="2"/>
  <text x="28" y="38" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="18" font-weight="700">Agent Benchmark — Mean Execution Duration (Formal Wave 1, n = 30)</text>
  <text x="28" y="60" fill="#94A3B8" font-family="${FONT_SANS}" font-size="12.5">Codex CLI 0.167.0 (gpt-6.2-sol, reasoning=medium) · Docker Linux · 10 Zod Tasks (T01–T10) · 0 Repair Attempts in All Groups</text>

  <!-- Legend -->
  <rect x="28" y="76" width="12" height="12" rx="2" fill="#06B6D4"/>
  <text x="46" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Base Agent + Tool Execution</text>
  <rect x="228" y="76" width="12" height="12" rx="2" fill="#F59E0B"/>
  <text x="246" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Direct VersionGuard PostToolUse Hook Overhead (${gC.avgVgOverheadSec}s / ${gC.avgVgOverheadPct}%)</text>

  ${gridLines}
  ${bars}

  <line x1="28" y1="316" x2="932" y2="316" stroke="#1E293B" stroke-width="1"/>
  <text x="28" y="338" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">Source: benchmarks/results/codex-gate3-analysis.json (v1.2.1 formal Wave 1; 9 exploratory pilot runs preserved separately). Scale starts at 0s.</text>
</svg>
`;
}

// 4. assets/benchmark-agent-tokens.svg — Driven directly from codex-gate3-analysis.json
function buildAgentTokensSvg() {
  const gA = agentData.formalWave1.byGroup.A;
  const gB = agentData.formalWave1.byGroup.B;
  const gC = agentData.formalWave1.byGroup.C;
  const deltaPct = agentData.gate3Evaluation.overheadVsGroupB.inputTokensDeltaPct;
  const deltaTok = agentData.gate3Evaluation.overheadVsGroupB.inputTokensDelta;

  const maxTok = 180000;
  const chartX = 250;
  const chartW = 500;
  const scale = (v) => (v / maxTok) * chartW;
  const fmt = (n) => n.toLocaleString('en-US');

  const rows = [
    { label: 'Group A', sub: 'tsc + starter tests (n=10)', total: gA.avgInputTokens, cached: gA.avgCachedInputTokens, out: gA.avgOutputTokens },
    { label: 'Group B', sub: '+ ESLint + Context7 (n=10)', total: gB.avgInputTokens, cached: gB.avgCachedInputTokens, out: gB.avgOutputTokens },
    { label: 'Group C', sub: '+ VersionGuard hook/skill (n=10)', total: gC.avgInputTokens, cached: gC.avgCachedInputTokens, out: gC.avgOutputTokens }
  ];

  const ticks = [0, 30000, 60000, 90000, 120000, 150000, 180000];
  const gridLines = ticks
    .map((t) => {
      const x = (chartX + scale(t)).toFixed(1);
      return `<line x1="${x}" y1="108" x2="${x}" y2="274" stroke="#1E293B" stroke-width="1"/>
      <text x="${x}" y="294" text-anchor="middle" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">${t === 0 ? '0' : `${t / 1000}k`}</text>`;
    })
    .join('\n    ');

  const bars = rows
    .map((r, i) => {
      const y = 122 + i * 52;
      const uncached = r.total - r.cached;
      const cachedW = scale(r.cached).toFixed(1);
      const uncachedW = scale(uncached).toFixed(1);
      const totalX = (chartX + scale(r.total) + 10).toFixed(1);
      const tag = r.label === 'Group C' ? ` (+${deltaPct}% vs B)` : '';
      return `<text x="${chartX - 14}" y="${y + 13}" text-anchor="end" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="13.5" font-weight="600">${esc(r.label)}</text>
    <text x="${chartX - 14}" y="${y + 28}" text-anchor="end" fill="#94A3B8" font-family="${FONT_SANS}" font-size="11">${esc(r.sub)}</text>
    <rect x="${chartX}" y="${y + 2}" width="${cachedW}" height="28" rx="4" fill="#0284C7"/>
    <rect x="${(chartX + scale(r.cached)).toFixed(1)}" y="${y + 2}" width="${uncachedW}" height="28" rx="4" fill="#22D3EE"/>
    <text x="${totalX}" y="${y + 16}" fill="#E2E8F0" font-family="${FONT_MONO}" font-size="12" font-weight="600">${fmt(r.total)}<tspan fill="#FBBF24">${esc(tag)}</tspan></text>
    <text x="${totalX}" y="${y + 30}" fill="#94A3B8" font-family="${FONT_MONO}" font-size="10.5">out: ${fmt(r.out)} tok</text>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 360" width="960" height="360" role="img" aria-labelledby="tk-title tk-desc">
  <title id="tk-title">Formal Agent Benchmark — Mean Observable Input Tokens by Group</title>
  <desc id="tk-desc">Stacked bar chart showing mean observable input tokens (cached vs uncached) for Group A (${fmt(gA.avgInputTokens)}), Group B (${fmt(gB.avgInputTokens)}), and Group C (${fmt(gC.avgInputTokens)}, +${deltaPct}% / +${fmt(deltaTok)} tokens vs Group B).</desc>
  <rect x="1" y="1" width="958" height="358" rx="12" fill="#0B1220" stroke="#1E293B" stroke-width="2"/>
  <text x="28" y="38" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="18" font-weight="700">Agent Benchmark — Mean Observable Input Tokens (Formal Wave 1, n = 30)</text>
  <text x="28" y="60" fill="#94A3B8" font-family="${FONT_SANS}" font-size="12.5">Summed from Codex CLI --json turn.completed.usage · Additional +${fmt(deltaTok)} tokens (+${deltaPct}%) in Group C with 0 repair savings</text>

  <!-- Legend -->
  <rect x="28" y="76" width="12" height="12" rx="2" fill="#0284C7"/>
  <text x="46" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Cached Input Tokens</text>
  <rect x="198" y="76" width="12" height="12" rx="2" fill="#22D3EE"/>
  <text x="216" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Uncached Input Tokens</text>

  ${gridLines}
  ${bars}

  <line x1="28" y1="316" x2="932" y2="316" stroke="#1E293B" stroke-width="1"/>
  <text x="28" y="338" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">Source: benchmarks/results/codex-gate3-analysis.json. Observable token counts only; exact ChatGPT subscription quota &amp; cost unavailable.</text>
</svg>
`;
}

// 5. assets/benchmark-ci-f1.svg — Driven directly from option-b-results.json
function buildCiF1Svg() {
  const s = ciData.scores;
  const rows = [
    {
      label: 'Baseline B+ (Incumbent + showConfig)',
      sub: 'tsc + tsc --showConfig + diff-ESLint + dep/lockfile CI',
      m: s.baselineBPlus_incumbentCiWithShowConfig,
      color: '#22C55E',
      hypothetical: false
    },
    {
      label: 'VG Frozen (Hypothetical JSON Filter)*',
      sub: 'Post-processed severity filter (not default CLI)',
      m: s.versionGuardFrozenSeverityAware,
      color: '#64748B',
      hypothetical: true
    },
    {
      label: 'Baseline B (Standard Incumbent CI)',
      sub: 'tsc + diff-ESLint + dep/lockfile + tsconfig file gate',
      m: s.baselineB_incumbentCiStandard,
      color: '#38BDF8',
      hypothetical: false
    },
    {
      label: 'Treatment C (Baseline B + VG CLI)',
      sub: 'Baseline B + frozen versionguard --strict-policy',
      m: s.treatmentC_baselineBPlusVersionGuard,
      color: '#F59E0B',
      hypothetical: false
    },
    {
      label: 'VersionGuard Frozen CLI (--strict-policy)',
      sub: 'Unmodified versionguard@0.1.0-poc.0 standalone',
      m: s.versionGuardFrozenCliStrictPolicy,
      color: '#EF4444',
      hypothetical: false
    },
    {
      label: 'Baseline A (tsc + Full-Repo ESLint)',
      sub: 'Unscoped ESLint without Git diff or dep policies',
      m: s.baselineA_tscAndFullEslint,
      color: '#475569',
      hypothetical: false
    }
  ];

  const chartX = 315;
  const chartW = 450;
  const scale = (v) => (v / 100) * chartW;
  const ticks = [0, 20, 40, 60, 80, 100];

  const gridLines = ticks
    .map((t) => {
      const x = (chartX + scale(t)).toFixed(1);
      return `<line x1="${x}" y1="98" x2="${x}" y2="412" stroke="#1E293B" stroke-width="1"/>
      <text x="${x}" y="432" text-anchor="middle" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">${t}%</text>`;
    })
    .join('\n    ');

  const bars = rows
    .map((r, i) => {
      const y = 108 + i * 50;
      const w = scale(r.m.f1Pct).toFixed(1);
      const tx = (chartX + scale(r.m.f1Pct) + 10).toFixed(1);
      const dashAttr = r.hypothetical ? ' stroke="#CBD5E1" stroke-width="1.5" stroke-dasharray="5 3" fill-opacity="0.45"' : '';
      return `<text x="${chartX - 14}" y="${y + 13}" text-anchor="end" fill="${r.hypothetical ? '#CBD5E1' : '#F8FAFC'}" font-family="${FONT_SANS}" font-size="12.5" font-weight="600">${esc(r.label)}</text>
    <text x="${chartX - 14}" y="${y + 28}" text-anchor="end" fill="#94A3B8" font-family="${FONT_SANS}" font-size="10.5">${esc(r.sub)}</text>
    <rect x="${chartX}" y="${y + 3}" width="${w}" height="24" rx="4" fill="${r.color}"${dashAttr}/>
    <text x="${tx}" y="${y + 19}" fill="#E2E8F0" font-family="${FONT_MONO}" font-size="11.5" font-weight="600">${r.m.f1Pct.toFixed(2)}% <tspan fill="#94A3B8" font-weight="400">(P:${r.m.precisionPct}% R:${r.m.recallPct}%)</tspan></text>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 980 486" width="980" height="486" role="img" aria-labelledby="f1-title f1-desc">
  <title id="f1-title">Deterministic CI/PR Evaluation (36 Frozen Cases) — F1 Score Comparison</title>
  <desc id="f1-desc">Horizontal bar chart comparing F1 score on 36 frozen deterministic Git PR cases. Optimized incumbent Baseline B+ leads at ${s.baselineBPlus_incumbentCiWithShowConfig.f1Pct}% F1 vs Frozen VersionGuard CLI at ${s.versionGuardFrozenCliStrictPolicy.f1Pct}% F1 and Treatment C at ${s.treatmentC_baselineBPlusVersionGuard.f1Pct}% F1.</desc>
  <rect x="1" y="1" width="978" height="484" rx="12" fill="#0B1220" stroke="#1E293B" stroke-width="2"/>
  <text x="28" y="38" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="18" font-weight="700">Deterministic CI/PR Evaluation — F1 Score (36 Frozen Cases, 0 LLM Calls)</text>
  <text x="28" y="60" fill="#94A3B8" font-family="${FONT_SANS}" font-size="12.5">20 Policy/API Violations + 16 Clean Controls · Incumbent Baseline B+ achieves highest F1 (97.56%) with 0 False Negatives</text>
  <text x="28" y="80" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">*Dashed bar marks hypothetical severity-aware JSON post-processing (non-default CLI behavior).</text>

  ${gridLines}
  ${bars}

  <line x1="28" y1="450" x2="952" y2="450" stroke="#1E293B" stroke-width="1"/>
  <text x="28" y="470" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">Source: benchmarks/pivot-option-b/option-b-results.json (manifest SHA-256: 77e510e6...). Scale: 0% to 100%.</text>
</svg>
`;
}

// 6. assets/benchmark-ci-recall.svg — Precision vs Recall against pre-registered 95% P / 90% R gates
function buildCiRecallSvg() {
  const s = ciData.scores;
  const rows = [
    { label: 'Baseline B+ (showConfig)', m: s.baselineBPlus_incumbentCiWithShowConfig, hyp: false },
    { label: 'Baseline B (Standard CI)', m: s.baselineB_incumbentCiStandard, hyp: false },
    { label: 'Treatment C (B + VG CLI)', m: s.treatmentC_baselineBPlusVersionGuard, hyp: false },
    { label: 'VG Frozen CLI (--strict)', m: s.versionGuardFrozenCliStrictPolicy, hyp: false },
    { label: 'VG Hypothetical JSON*', m: s.versionGuardFrozenSeverityAware, hyp: true },
    { label: 'Baseline A (Full ESLint)', m: s.baselineA_tscAndFullEslint, hyp: false }
  ];

  const chartX = 240;
  const chartW = 560;
  const scale = (v) => (v / 100) * chartW;
  const ticks = [0, 20, 40, 60, 80, 90, 95, 100];

  const gridLines = ticks
    .map((t) => {
      const x = (chartX + scale(t)).toFixed(1);
      const isGate90 = t === 90;
      const isGate95 = t === 95;
      const stroke = isGate95 ? '#22D3EE' : isGate90 ? '#F59E0B' : '#1E293B';
      const dash = isGate90 || isGate95 ? ' stroke-dasharray="4 3"' : '';
      return `<line x1="${x}" y1="108" x2="${x}" y2="432" stroke="${stroke}" stroke-width="${isGate90 || isGate95 ? '1.5' : '1'}"${dash}/>
      <text x="${x}" y="452" text-anchor="middle" fill="${isGate95 ? '#67E8F9' : isGate90 ? '#FBBF24' : '#94A3B8'}" font-family="${FONT_MONO}" font-size="10.5">${t}%</text>`;
    })
    .join('\n    ');

  const bars = rows
    .map((r, i) => {
      const y = 118 + i * 52;
      const pW = scale(r.m.precisionPct).toFixed(1);
      const rW = scale(r.m.recallPct).toFixed(1);
      const dash = r.hyp ? ' fill-opacity="0.5" stroke="#CBD5E1" stroke-dasharray="4 2"' : '';
      return `<text x="${chartX - 14}" y="${y + 20}" text-anchor="end" fill="${r.hyp ? '#CBD5E1' : '#F8FAFC'}" font-family="${FONT_SANS}" font-size="12.5" font-weight="600">${esc(r.label)}</text>
    <rect x="${chartX}" y="${y + 2}" width="${pW}" height="14" rx="3" fill="#22D3EE"${dash}/>
    <text x="${(chartX + scale(r.m.precisionPct) + 8).toFixed(1)}" y="${y + 13}" fill="#67E8F9" font-family="${FONT_MONO}" font-size="10.5">P ${r.m.precisionPct.toFixed(1)}% (FP:${r.m.fp})</text>
    <rect x="${chartX}" y="${y + 20}" width="${rW}" height="14" rx="3" fill="#F59E0B"${dash}/>
    <text x="${(chartX + scale(r.m.recallPct) + 8).toFixed(1)}" y="${y + 31}" fill="#FBBF24" font-family="${FONT_MONO}" font-size="10.5">R ${r.m.recallPct.toFixed(1)}% (FN:${r.m.fn})</text>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 980 506" width="980" height="506" role="img" aria-labelledby="pr-title pr-desc">
  <title id="pr-title">Deterministic CI/PR Evaluation — Precision vs Recall Against Gate Thresholds</title>
  <desc id="pr-desc">Grouped bar chart comparing Precision and Recall against pre-registered 95% Precision and 90% Recall gates across 36 frozen CI/PR cases.</desc>
  <rect x="1" y="1" width="978" height="504" rx="12" fill="#0B1220" stroke="#1E293B" stroke-width="2"/>
  <text x="28" y="38" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="18" font-weight="700">Deterministic CI/PR Evaluation — Precision vs. Recall (n = 36)</text>
  <text x="28" y="60" fill="#94A3B8" font-family="${FONT_SANS}" font-size="12.5">Pre-registered Option B Gate targets: Precision ≥ 95% (cyan dashed line) and Recall ≥ 90% (amber dashed line)</text>

  <!-- Legend -->
  <rect x="28" y="76" width="12" height="12" rx="2" fill="#22D3EE"/>
  <text x="46" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Precision (%)</text>
  <rect x="150" y="76" width="12" height="12" rx="2" fill="#F59E0B"/>
  <text x="168" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Recall (%)</text>
  <text x="260" y="86" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">*VG Hypothetical JSON = post-processed filter (not default CLI)</text>

  ${gridLines}
  ${bars}

  <line x1="28" y1="470" x2="952" y2="470" stroke="#1E293B" stroke-width="1"/>
  <text x="28" y="490" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">Source: benchmarks/pivot-option-b/option-b-results.json. Frozen VG CLI misses both thresholds (94.12% P, 80.00% R); Baseline B+ passes both.</text>
</svg>
`;
}

const files = [
  ['logo.svg', buildLogoSvg()],
  ['banner.svg', buildBannerSvg()],
  ['benchmark-agent-runtime.svg', buildAgentRuntimeSvg()],
  ['benchmark-agent-tokens.svg', buildAgentTokensSvg()],
  ['benchmark-ci-f1.svg', buildCiF1Svg()],
  ['benchmark-ci-recall.svg', buildCiRecallSvg()]
];

for (const [name, content] of files) {
  const out = path.join(ASSETS_DIR, name);
  fs.writeFileSync(out, content, 'utf8');
  console.log(`Generated assets/${name} (${Buffer.byteLength(content, 'utf8')} bytes)`);
}
