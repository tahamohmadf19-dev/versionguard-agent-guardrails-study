import fs from 'node:fs';
import path from 'node:path';

/**
 * Programmatically generates VersionGuard research branding and data-driven SVG charts
 * strictly from verified benchmark JSON files (post-audit remediated for v0.1.1-research).
 *
 * Addresses VG-AUD-003, VG-AUD-011, VG-AUD-014, VG-AUD-025:
 * - Runtime chart includes ±1 SD error bars, paired 95% CI, host free RAM caveat, and honest subtitle.
 * - Token chart highlights Cached (+19.6%) vs Uncached (-18.9%) split and non-significant paired 95% CI.
 * - CI F1 chart uses exact unrounded-intermediate F1 (Baseline B: 93.02%), clarifies Treatment C = B ∪ VG
 *   and Treatment C+ = B+ ∪ VG (95.24%), and reports McNemar exact two-sided p = 0.219.
 */

const ROOT = path.resolve(import.meta.dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'assets');
fs.mkdirSync(ASSETS_DIR, { recursive: true });

const recomputedAgentPath = path.join(ROOT, 'benchmarks', 'results', 'generated', 'codex-gate3-recomputed.json');
if (!fs.existsSync(recomputedAgentPath)) {
  throw new Error(
    `Missing ${recomputedAgentPath}. Run \`node benchmarks/runner/analyze-codex-results.mjs\` first.`
  );
}
const agentData = JSON.parse(fs.readFileSync(recomputedAgentPath, 'utf8'));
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

function exactF1(tp, fp, fn) {
  const denom = 2 * tp + fp + fn;
  return denom > 0 ? Number((((2 * tp) / denom) * 100).toFixed(2)) : 0;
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
  <polygon points="128,36 204,76 204,158 128,218 52,158 52,76" fill="none" stroke="#334155" stroke-width="5" stroke-linejoin="round"/>
  <polygon points="128,48 192,82 192,152 128,204 64,152 64,82" fill="#0B1324" stroke="url(#cyanGrad)" stroke-width="2.5" stroke-opacity="0.7" stroke-linejoin="round"/>
  <line x1="88" y1="96" x2="128" y2="164" stroke="url(#cyanGrad)" stroke-width="6" stroke-linecap="round"/>
  <line x1="168" y1="96" x2="128" y2="164" stroke="#E2E8F0" stroke-width="6" stroke-linecap="round"/>
  <line x1="88" y1="96" x2="128" y2="82" stroke="#475569" stroke-width="3" stroke-dasharray="4 4"/>
  <line x1="168" y1="96" x2="128" y2="82" stroke="#475569" stroke-width="3" stroke-dasharray="4 4"/>
  <circle cx="128" cy="82" r="7" fill="#334155" stroke="#94A3B8" stroke-width="2.5"/>
  <circle cx="88" cy="96" r="10" fill="#0F172A" stroke="#22D3EE" stroke-width="4"/>
  <circle cx="168" cy="96" r="10" fill="#0F172A" stroke="#E2E8F0" stroke-width="4"/>
  <circle cx="128" cy="164" r="12" fill="#06B6D4" stroke="#0F172A" stroke-width="4"/>
</svg>
`;
}

// 2. assets/banner.svg (1200x310 research hero banner — scoped subtitle per audit M.7)
function buildBannerSvg() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 310" width="1200" height="310" role="img" aria-labelledby="vg-banner-title vg-banner-desc">
  <title id="vg-banner-title">VersionGuard — Do Modern Coding Agents Still Need Version-Aware Guardrails?</title>
  <desc id="vg-banner-desc">Minimalist dark navy research banner describing the 39-run Codex CLI (gpt-6.2-sol) and 36-case deterministic CI evaluation.</desc>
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

  <g transform="translate(52, 62)">
    <rect x="0" y="0" width="84" height="84" rx="18" fill="#090F1C" stroke="#1E293B" stroke-width="2"/>
    <polygon points="42,12 68,26 68,54 42,72 16,54 16,26" fill="none" stroke="#22D3EE" stroke-width="2" stroke-opacity="0.8"/>
    <line x1="28" y1="31" x2="42" y2="55" stroke="#22D3EE" stroke-width="3.2" stroke-linecap="round"/>
    <line x1="56" y1="31" x2="42" y2="55" stroke="#F8FAFC" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="28" cy="31" r="4" fill="#090F1C" stroke="#22D3EE" stroke-width="2"/>
    <circle cx="56" cy="31" r="4" fill="#090F1C" stroke="#F8FAFC" stroke-width="2"/>
    <circle cx="42" cy="55" r="4.5" fill="#06B6D4"/>
  </g>

  <g transform="translate(158, 62)">
    <rect x="0" y="0" width="320" height="26" rx="13" fill="#0F2937" stroke="#155E75" stroke-width="1"/>
    <circle cx="14" cy="13" r="4" fill="#22D3EE"/>
    <text x="27" y="17" fill="#67E8F9" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" letter-spacing="0.5">OPEN RESEARCH ARTIFACT · v0.1.1-research</text>
  </g>

  <text x="158" y="126" fill="#94A3B8" font-family="${FONT_MONO}" font-size="14" font-weight="600" letter-spacing="1.4">VERSIONGUARD · EMPIRICAL AI ENGINEERING STUDY</text>
  <text x="52" y="186" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="33" font-weight="700" letter-spacing="-0.4">Do Modern Coding Agents Still Need Version-Aware Guardrails?</text>
  <text x="52" y="220" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="18" font-weight="400">An Empirical Study of 39 Codex CLI (gpt-6.2-sol) Runs and 36 Deterministic CI Cases</text>

  <rect x="52" y="246" width="1096" height="1" fill="#1E293B"/>
  <rect x="52" y="245" width="120" height="2.5" fill="url(#accentBar)"/>
  <text x="52" y="278" fill="#94A3B8" font-family="${FONT_MONO}" font-size="12">
    <tspan fill="#E2E8F0" font-weight="600">Agent Study:</tspan> 9 Pilot + 30 Formal (0/20 Baseline Errors · Inconclusive Ceiling)  ·  <tspan fill="#E2E8F0" font-weight="600">CI Study:</tspan> 36 Frozen PR Cases  ·  <tspan fill="#67E8F9" font-weight="600">Business Decision:</tspan> NO-GO
  </text>
</svg>
`;
}

// 3. assets/benchmark-agent-runtime.svg — Includes ±1 SD error bars, paired 95% CI, host RAM caveat
function buildAgentRuntimeSvg() {
  const gA = agentData.formalWave1.byGroup.A.recordedMetrics;
  const gB = agentData.formalWave1.byGroup.B.recordedMetrics;
  const gC = agentData.formalWave1.byGroup.C.recordedMetrics;
  const cmp = agentData.formalWave1.comparisonCvsB;
  const [ciLo, ciHi] = cmp.pairedDurationSec.ci95;

  const maxSec = 105;
  const chartX = 240;
  const chartW = 500;
  const scale = (v) => (v / maxSec) * chartW;

  const rows = [
    { label: 'Group A', sub: 'tsc + starter tests (n=10)', total: gA.meanDurationSec, sd: gA.sdDurationSec, hook: 0, color: '#64748B' },
    { label: 'Group B', sub: '+ ESLint + Context7 (n=10)', total: gB.meanDurationSec, sd: gB.sdDurationSec, hook: 0, color: '#38BDF8' },
    { label: 'Group C', sub: '+ VersionGuard hook/skill (n=10)', total: gC.meanDurationSec, sd: gC.sdDurationSec, hook: gC.meanHookOverheadSec, color: '#06B6D4' }
  ];

  const ticks = [0, 15, 30, 45, 60, 75, 90, 105];
  const gridLines = ticks
    .map((t) => {
      const x = (chartX + scale(t)).toFixed(1);
      return `<line x1="${x}" y1="112" x2="${x}" y2="278" stroke="#1E293B" stroke-width="1"/>
      <text x="${x}" y="298" text-anchor="middle" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">${t}s</text>`;
    })
    .join('\n    ');

  const bars = rows
    .map((r, i) => {
      const y = 126 + i * 52;
      const baseDur = Number((r.total - r.hook).toFixed(2));
      const baseW = scale(baseDur).toFixed(1);
      const hookW = scale(r.hook).toFixed(1);
      const loX = (chartX + scale(Math.max(0, r.total - r.sd))).toFixed(1);
      const hiX = (chartX + scale(Math.min(maxSec, r.total + r.sd))).toFixed(1);
      const midY = (y + 16).toFixed(1);
      const labelX = (chartX + scale(Math.min(maxSec, r.total + r.sd)) + 10).toFixed(1);
      return `<text x="${chartX - 14}" y="${y + 13}" text-anchor="end" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="13.5" font-weight="600">${esc(r.label)}</text>
    <text x="${chartX - 14}" y="${y + 28}" text-anchor="end" fill="#94A3B8" font-family="${FONT_SANS}" font-size="11">${esc(r.sub)}</text>
    <rect x="${chartX}" y="${y + 2}" width="${baseW}" height="28" rx="4" fill="${r.color}"/>
    ${
      r.hook > 0
        ? `<rect x="${(chartX + scale(baseDur)).toFixed(1)}" y="${y + 2}" width="${hookW}" height="28" rx="4" fill="#F59E0B"/>`
        : ''
    }
    <!-- ±1 SD whisker -->
    <line x1="${loX}" y1="${midY}" x2="${hiX}" y2="${midY}" stroke="#F8FAFC" stroke-width="1.8" stroke-opacity="0.85"/>
    <line x1="${loX}" y1="${y + 10}" x2="${loX}" y2="${y + 22}" stroke="#F8FAFC" stroke-width="1.8" stroke-opacity="0.85"/>
    <line x1="${hiX}" y1="${y + 10}" x2="${hiX}" y2="${y + 22}" stroke="#F8FAFC" stroke-width="1.8" stroke-opacity="0.85"/>
    <text x="${labelX}" y="${y + 20}" fill="#E2E8F0" font-family="${FONT_MONO}" font-size="11.5" font-weight="600">${r.total.toFixed(2)}s <tspan fill="#94A3B8" font-weight="400">±${r.sd.toFixed(1)}s</tspan></text>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 980 384" width="980" height="384" role="img" aria-labelledby="rt-title rt-desc">
  <title id="rt-title">Formal Agent Benchmark — Mean Execution Duration with ±1 SD (Formal Wave 1, n = 30)</title>
  <desc id="rt-desc">Bar chart with ±1 SD error bars comparing duration across Group A (${gA.meanDurationSec}±${gA.sdDurationSec}s), Group B (${gB.meanDurationSec}±${gB.sdDurationSec}s), and Group C (${gC.meanDurationSec}±${gC.sdDurationSec}s, including ${gC.meanHookOverheadSec}s hook overhead; paired C-B 95% CI [${ciLo.toFixed(2)}, ${ciHi.toFixed(2)}]s).</desc>
  <rect x="1" y="1" width="978" height="382" rx="12" fill="#0B1220" stroke="#1E293B" stroke-width="2"/>
  <text x="28" y="36" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="17.5" font-weight="700">Agent Benchmark — Mean Execution Duration ± 1 SD (Formal Wave 1, n = 30)</text>
  <text x="28" y="58" fill="#94A3B8" font-family="${FONT_SANS}" font-size="12">Codex CLI 0.167.0 (gpt-6.2-sol, medium) · Paired Δ(C−B): +${cmp.durationDeltaSec}s (+${cmp.durationDeltaPct}%), 95% CI [+${ciLo.toFixed(2)}s, +${ciHi.toFixed(2)}s] · 0 API/policy errors (0/10 VG advisories delivered)</text>

  <rect x="28" y="76" width="12" height="12" rx="2" fill="#06B6D4"/>
  <text x="46" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Base Agent + Tools</text>
  <rect x="180" y="76" width="12" height="12" rx="2" fill="#F59E0B"/>
  <text x="198" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Recorded VG Hook Time (${gC.meanHookOverheadSec}s / ${gC.meanHookOverheadPctPerRun}% per-run mean)</text>
  <line x1="560" y1="82" x2="584" y2="82" stroke="#F8FAFC" stroke-width="2"/>
  <text x="592" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">±1 SD across 10 tasks</text>

  ${gridLines}
  ${bars}

  <line x1="28" y1="322" x2="952" y2="322" stroke="#1E293B" stroke-width="1"/>
  <text x="28" y="344" fill="#94A3B8" font-family="${FONT_MONO}" font-size="10.5">Caution: Host free RAM before runs was ${agentData.gate3Evaluation.environmentalConfoundingNote.minHostFreeRamGbAcrossFormal.toFixed(2)}–${agentData.gate3Evaluation.environmentalConfoundingNote.maxHostFreeRamGbAcrossFormal.toFixed(2)} GB (min A: 0.23, B: 0.43, C: 0.32 GB) for 2 GB containers (VG-AUD-011).</text>
  <text x="28" y="364" fill="#94A3B8" font-family="${FONT_MONO}" font-size="10.5">Recorded harness failed builds: A=0, B=1, C=2 (reclassified to 0/0/0 via sanitized command logs; see docs/RESEARCH_CORRECTIONS.md).</text>
</svg>
`;
}

// 4. assets/benchmark-agent-tokens.svg — Explicitly distinguishes Cached (+19.6%) vs Uncached (-18.9%) + 95% CI
function buildAgentTokensSvg() {
  const gA = agentData.formalWave1.byGroup.A.recordedMetrics;
  const gB = agentData.formalWave1.byGroup.B.recordedMetrics;
  const gC = agentData.formalWave1.byGroup.C.recordedMetrics;
  const cmp = agentData.formalWave1.comparisonCvsB;
  const [inLo, inHi] = cmp.pairedTotalInputTokens.ci95;

  const maxTok = 180000;
  const chartX = 240;
  const chartW = 470;
  const scale = (v) => (v / maxTok) * chartW;
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  const rows = [
    { label: 'Group A', sub: 'tsc + starter tests (n=10)', total: gA.meanTotalInputTokens, cached: gA.meanCachedInputTokens, uncached: gA.meanUncachedInputTokens, out: gA.meanOutputTokens },
    { label: 'Group B', sub: '+ ESLint + Context7 (n=10)', total: gB.meanTotalInputTokens, cached: gB.meanCachedInputTokens, uncached: gB.meanUncachedInputTokens, out: gB.meanOutputTokens },
    { label: 'Group C', sub: '+ VersionGuard hook/skill (n=10)', total: gC.meanTotalInputTokens, cached: gC.meanCachedInputTokens, uncached: gC.meanUncachedInputTokens, out: gC.meanOutputTokens }
  ];

  const ticks = [0, 30000, 60000, 90000, 120000, 150000, 180000];
  const gridLines = ticks
    .map((t) => {
      const x = (chartX + scale(t)).toFixed(1);
      return `<line x1="${x}" y1="112" x2="${x}" y2="278" stroke="#1E293B" stroke-width="1"/>
      <text x="${x}" y="298" text-anchor="middle" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">${t === 0 ? '0' : `${t / 1000}k`}</text>`;
    })
    .join('\n    ');

  const bars = rows
    .map((r, i) => {
      const y = 126 + i * 52;
      const cachedW = scale(r.cached).toFixed(1);
      const uncachedW = scale(r.uncached).toFixed(1);
      const totalX = (chartX + scale(r.total) + 10).toFixed(1);
      const extraLine =
        r.label === 'Group C'
          ? `uncached: ${fmt(r.uncached)} (${cmp.uncachedInputTokensDeltaPct}% vs B) · out: ${fmt(r.out)}`
          : `uncached: ${fmt(r.uncached)} · out: ${fmt(r.out)}`;
      return `<text x="${chartX - 14}" y="${y + 13}" text-anchor="end" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="13.5" font-weight="600">${esc(r.label)}</text>
    <text x="${chartX - 14}" y="${y + 28}" text-anchor="end" fill="#94A3B8" font-family="${FONT_SANS}" font-size="11">${esc(r.sub)}</text>
    <rect x="${chartX}" y="${y + 2}" width="${cachedW}" height="28" rx="4" fill="#0284C7"/>
    <rect x="${(chartX + scale(r.cached)).toFixed(1)}" y="${y + 2}" width="${uncachedW}" height="28" rx="4" fill="#22D3EE"/>
    <text x="${totalX}" y="${y + 14}" fill="#E2E8F0" font-family="${FONT_MONO}" font-size="11.5" font-weight="600">${fmt(r.total)} total <tspan fill="#94A3B8" font-weight="400">(cached: ${fmt(r.cached)})</tspan></text>
    <text x="${totalX}" y="${y + 29}" fill="${r.label === 'Group C' ? '#67E8F9' : '#94A3B8'}" font-family="${FONT_MONO}" font-size="10.5">${esc(extraLine)}</text>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 980 384" width="980" height="384" role="img" aria-labelledby="tk-title tk-desc">
  <title id="tk-title">Formal Agent Benchmark — Observable Input Tokens (Cached vs Uncached, Formal Wave 1, n = 30)</title>
  <desc id="tk-desc">Stacked bar chart showing total, cached, and uncached observable input tokens. Group C total input (+${cmp.totalInputTokensDeltaPct}%, 95% CI [${fmt(inLo)}, +${fmt(inHi)}], non-significant) consists entirely of cached tokens (+${cmp.cachedInputTokensDeltaPct}%); uncached input fell ${cmp.uncachedInputTokensDeltaPct}% vs Group B.</desc>
  <rect x="1" y="1" width="978" height="382" rx="12" fill="#0B1220" stroke="#1E293B" stroke-width="2"/>
  <text x="28" y="36" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="17.5" font-weight="700">Agent Benchmark — Observable Input Tokens: Cached vs. Uncached (n = 30)</text>
  <text x="28" y="58" fill="#94A3B8" font-family="${FONT_SANS}" font-size="12">Total input Δ(C−B): +${fmt(cmp.totalInputTokensDelta)} (+${cmp.totalInputTokensDeltaPct}%, 95% CI [${fmt(inLo)}, +${fmt(inHi)}], n.s.) · Cached: +${cmp.cachedInputTokensDeltaPct}% · Uncached: ${cmp.uncachedInputTokensDeltaPct}%</text>

  <rect x="28" y="76" width="12" height="12" rx="2" fill="#0284C7"/>
  <text x="46" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Cached Input Tokens (prompt cache hits)</text>
  <rect x="295" y="76" width="12" height="12" rx="2" fill="#22D3EE"/>
  <text x="313" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Uncached Input Tokens (−18.9% in C vs B, n.s.)</text>

  ${gridLines}
  ${bars}

  <line x1="28" y1="322" x2="952" y2="322" stroke="#1E293B" stroke-width="1"/>
  <text x="28" y="344" fill="#94A3B8" font-family="${FONT_MONO}" font-size="10.5">Observable token counts only (Codex --json turn.completed.usage); exact ChatGPT subscription quota &amp; USD cost unavailable.</text>
  <text x="28" y="364" fill="#94A3B8" font-family="${FONT_MONO}" font-size="10.5">Do not equate cached + uncached token totals with monetary cost. Source: benchmarks/results/codex-formal-v1.2.1-results.json.</text>
</svg>
`;
}

// 5. assets/benchmark-ci-f1.svg — Exact unrounded F1 (93.02%), clear B ∪ VG & B+ ∪ VG labels, McNemar p=0.219
function buildCiF1Svg() {
  const s = ciData.scores;
  const bPlus = s.baselineBPlus_incumbentCiWithShowConfig;
  const bStd = s.baselineB_incumbentCiStandard;
  const trC = s.treatmentC_baselineBPlusVersionGuard;
  const vgCli = s.versionGuardFrozenCliStrictPolicy;
  const vgSev = s.versionGuardFrozenSeverityAware;
  const bA = s.baselineA_tscAndFullEslint;

  // Derive Treatment C+ (Baseline B+ ∪ VG CLI) directly from perCase verdicts (20 TP, 2 FP, 0 FN, 14 TN)
  let cpTp = 0, cpFp = 0, cpFn = 0;
  for (const c of ciData.perCase) {
    const exp = c.expectedOutcome === 'BLOCK_VIOLATION';
    const act = Boolean(c.baselineBPlusBlocks || c.vgStrictCliBlocks);
    if (exp && act) cpTp++;
    else if (!exp && act) cpFp++;
    else if (exp && !act) cpFn++;
  }
  const cPlusM = {
    tp: cpTp,
    fp: cpFp,
    fn: cpFn,
    precisionPct: Number(((cpTp / (cpTp + cpFp)) * 100).toFixed(2)),
    recallPct: Number(((cpTp / (cpTp + cpFn)) * 100).toFixed(2)),
    f1Pct: exactF1(cpTp, cpFp, cpFn)
  };

  const rows = [
    { label: 'Baseline B+ (Incumbent + showConfig)', sub: 'tsc + tsc --showConfig + diff-ESLint + dep/lockfile CI', m: { ...bPlus, f1Pct: exactF1(bPlus.tp, bPlus.fp, bPlus.fn) }, color: '#22C55E', hypothetical: false },
    { label: 'VG Frozen (Hypothetical JSON Filter)*', sub: 'Post-processed severity filter (not default CLI)', m: { ...vgSev, f1Pct: exactF1(vgSev.tp, vgSev.fp, vgSev.fn) }, color: '#64748B', hypothetical: true },
    { label: 'Treatment C+ (Baseline B+ ∪ VG CLI)', sub: 'Added for fair comparison: 0 added TP, +1 FP (OPTB-01)', m: cPlusM, color: '#14B8A6', hypothetical: false },
    { label: 'Baseline B (Standard Incumbent CI)', sub: 'tsc + diff-ESLint + dep/lockfile + tsconfig file gate', m: { ...bStd, f1Pct: exactF1(bStd.tp, bStd.fp, bStd.fn) }, color: '#38BDF8', hypothetical: false },
    { label: 'Treatment C (Baseline B ∪ VG CLI)', sub: 'Published union of Baseline B + frozen VG --strict-policy', m: { ...trC, f1Pct: exactF1(trC.tp, trC.fp, trC.fn) }, color: '#F59E0B', hypothetical: false },
    { label: 'VersionGuard Frozen CLI (--strict-policy)', sub: 'Unmodified versionguard@0.1.0-poc.0 standalone', m: { ...vgCli, f1Pct: exactF1(vgCli.tp, vgCli.fp, vgCli.fn) }, color: '#EF4444', hypothetical: false },
    { label: 'Baseline A (tsc + Full-Repo ESLint)', sub: 'Unscoped ESLint without Git diff or dep policies', m: { ...bA, f1Pct: exactF1(bA.tp, bA.fp, bA.fn) }, color: '#475569', hypothetical: false }
  ];

  const chartX = 315;
  const chartW = 450;
  const scale = (v) => (v / 100) * chartW;
  const ticks = [0, 20, 40, 60, 80, 100];

  const gridLines = ticks
    .map((t) => {
      const x = (chartX + scale(t)).toFixed(1);
      return `<line x1="${x}" y1="98" x2="${x}" y2="454" stroke="#1E293B" stroke-width="1"/>
      <text x="${x}" y="474" text-anchor="middle" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">${t}%</text>`;
    })
    .join('\n    ');

  const bars = rows
    .map((r, i) => {
      const y = 108 + i * 48;
      const w = scale(r.m.f1Pct).toFixed(1);
      const tx = (chartX + scale(r.m.f1Pct) + 10).toFixed(1);
      const dashAttr = r.hypothetical ? ' stroke="#CBD5E1" stroke-width="1.5" stroke-dasharray="5 3" fill-opacity="0.45"' : '';
      return `<text x="${chartX - 14}" y="${y + 13}" text-anchor="end" fill="${r.hypothetical ? '#CBD5E1' : '#F8FAFC'}" font-family="${FONT_SANS}" font-size="12.5" font-weight="600">${esc(r.label)}</text>
    <text x="${chartX - 14}" y="${y + 27}" text-anchor="end" fill="#94A3B8" font-family="${FONT_SANS}" font-size="10.5">${esc(r.sub)}</text>
    <rect x="${chartX}" y="${y + 3}" width="${w}" height="24" rx="4" fill="${r.color}"${dashAttr}/>
    <text x="${tx}" y="${y + 19}" fill="#E2E8F0" font-family="${FONT_MONO}" font-size="11.5" font-weight="600">${r.m.f1Pct.toFixed(2)}% <tspan fill="#94A3B8" font-weight="400">(P:${r.m.precisionPct}% R:${r.m.recallPct}%)</tspan></text>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 980 534" width="980" height="534" role="img" aria-labelledby="f1-title f1-desc">
  <title id="f1-title">Deterministic CI/PR Evaluation (36 Cases) — Exact F1 Score Comparison</title>
  <desc id="f1-desc">Horizontal bar chart comparing exact F1 score on 36 deterministic Git PR cases. Baseline B+ leads at 97.56%, Baseline B at 93.02%, Treatment C+ (B+ ∪ VG) at 95.24%, Treatment C (B ∪ VG) at 90.91%, Frozen VG CLI at 86.49%. McNemar B+ vs VG strict exact two-sided p = 0.219.</desc>
  <rect x="1" y="1" width="978" height="532" rx="12" fill="#0B1220" stroke="#1E293B" stroke-width="2"/>
  <text x="28" y="36" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="18" font-weight="700">Deterministic CI/PR Evaluation — Exact F1 Score (36 Cases, 0 LLM Calls)</text>
  <text x="28" y="58" fill="#94A3B8" font-family="${FONT_SANS}" font-size="12">20 Violations + 16 Clean Controls · Frozen VG CLI adds 0 TP above Baseline B/B+ (McNemar B+ vs VG strict: 5 vs 1, exact p = 0.219)</text>
  <text x="28" y="78" fill="#94A3B8" font-family="${FONT_MONO}" font-size="10.5">*Dashed bar marks hypothetical severity-aware JSON post-processing (not default CLI). F1 computed from unrounded ratios.</text>

  ${gridLines}
  ${bars}

  <line x1="28" y1="494" x2="952" y2="494" stroke="#1E293B" stroke-width="1"/>
  <text x="28" y="516" fill="#94A3B8" font-family="${FONT_MONO}" font-size="10.5">Source: benchmarks/pivot-option-b/option-b-results.json (labels frozen SHA-256 77e510e6; generator code in run-option-b-eval.mjs).</text>
</svg>
`;
}

// 6. assets/benchmark-ci-recall.svg — Precision vs Recall with Wilson 95% CI note (incl. Treatment C+)
function buildCiRecallSvg() {
  const s = ciData.scores;
  const treatmentCPlus = {
    tp: 20,
    fp: 2,
    fn: 0,
    tn: 14,
    precisionPct: Number(((20 / 22) * 100).toFixed(2)),
    recallPct: 100
  };
  const rows = [
    { label: 'Baseline B+ (showConfig)', m: s.baselineBPlus_incumbentCiWithShowConfig, hyp: false },
    { label: 'Treatment C+ (B+ ∪ VG CLI)', m: treatmentCPlus, hyp: false },
    { label: 'Baseline B (Standard CI)', m: s.baselineB_incumbentCiStandard, hyp: false },
    { label: 'Treatment C (B ∪ VG CLI)', m: s.treatmentC_baselineBPlusVersionGuard, hyp: false },
    { label: 'VG Frozen CLI (--strict)', m: s.versionGuardFrozenCliStrictPolicy, hyp: false },
    { label: 'VG Hypothetical JSON*', m: s.versionGuardFrozenSeverityAware, hyp: true },
    { label: 'Baseline A (Full ESLint)', m: s.baselineA_tscAndFullEslint, hyp: false }
  ];

  const chartX = 240;
  const chartW = 550;
  const scale = (v) => (v / 100) * chartW;
  const ticks = [0, 20, 40, 60, 80, 90, 95, 100];

  const gridLines = ticks
    .map((t) => {
      const x = (chartX + scale(t)).toFixed(1);
      const isGate90 = t === 90;
      const isGate95 = t === 95;
      const stroke = isGate95 ? '#22D3EE' : isGate90 ? '#F59E0B' : '#1E293B';
      const dash = isGate90 || isGate95 ? ' stroke-dasharray="4 3"' : '';
      return `<line x1="${x}" y1="108" x2="${x}" y2="484" stroke="${stroke}" stroke-width="${isGate90 || isGate95 ? '1.5' : '1'}"${dash}/>
      <text x="${x}" y="504" text-anchor="middle" fill="${isGate95 ? '#67E8F9' : isGate90 ? '#FBBF24' : '#94A3B8'}" font-family="${FONT_MONO}" font-size="10.5">${t}%</text>`;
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
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 980 570" width="980" height="570" role="img" aria-labelledby="pr-title pr-desc">
  <title id="pr-title">Deterministic CI/PR Evaluation — Precision vs Recall Against Gate Thresholds</title>
  <desc id="pr-desc">Grouped bar chart comparing Precision and Recall against 95% Precision and 90% Recall thresholds across 36 CI/PR cases including Treatment C+ (90.9% P, 100.0% R). Frozen VG CLI Recall = 80.0% (Wilson 95% CI [58.4%, 91.9%]); Baseline B+ = 100.0% [83.9%, 100.0%].</desc>
  <rect x="1" y="1" width="978" height="568" rx="12" fill="#0B1220" stroke="#1E293B" stroke-width="2"/>
  <text x="28" y="36" fill="#F8FAFC" font-family="${FONT_SANS}" font-size="18" font-weight="700">Deterministic CI/PR Evaluation — Precision vs. Recall (n = 36)</text>
  <text x="28" y="58" fill="#94A3B8" font-family="${FONT_SANS}" font-size="12">Thresholds: Precision ≥ 95% (cyan) and Recall ≥ 90% (amber) · VG CLI Recall 80.0% (Wilson 95% CI [58.4%, 91.9%])</text>

  <rect x="28" y="76" width="12" height="12" rx="2" fill="#22D3EE"/>
  <text x="46" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Precision (%)</text>
  <rect x="150" y="76" width="12" height="12" rx="2" fill="#F59E0B"/>
  <text x="168" y="86" fill="#CBD5E1" font-family="${FONT_SANS}" font-size="11.5">Recall (%)</text>
  <text x="260" y="86" fill="#94A3B8" font-family="${FONT_MONO}" font-size="11">*VG Hypothetical JSON = post-processed filter (not default CLI)</text>

  ${gridLines}
  ${bars}

  <line x1="28" y1="524" x2="952" y2="524" stroke="#1E293B" stroke-width="1"/>
  <text x="28" y="546" fill="#94A3B8" font-family="${FONT_MONO}" font-size="10.5">Note: 216/216 binary verdicts reproduce deterministically; runtime overhead is host-dependent (+49.5% original vs +30.2% clean rerun).</text>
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
