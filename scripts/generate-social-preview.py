"""Generate 1280x640 GitHub Social Preview PNG programmatically from verified benchmark JSON."""
import json
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
AGENT_JSON = ROOT / "benchmarks" / "results" / "generated" / "codex-gate3-recomputed.json"
CI_JSON = ROOT / "benchmarks" / "pivot-option-b" / "option-b-results.json"
OUT_PNG = ROOT / "assets" / "social-preview.png"

agent_data = json.loads(AGENT_JSON.read_text(encoding="utf-8"))
ci_data = json.loads(CI_JSON.read_text(encoding="utf-8"))

cmp_data = agent_data["formalWave1"]["comparisonCvsB"]
dur_pct = cmp_data["durationDeltaPct"]
uncached_pct = cmp_data["uncachedInputTokensDeltaPct"]
bplus_f1 = ci_data["scores"]["baselineBPlus_incumbentCiWithShowConfig"]["f1Pct"]
vgcli_f1 = ci_data["scores"]["versionGuardFrozenCliStrictPolicy"]["f1Pct"]

W, H = 1280, 640
img = Image.new("RGB", (W, H), "#0B1220")
draw = ImageDraw.Draw(img)

# Subtle engineering grid
for x in range(0, W, 40):
    draw.line([(x, 0), (x, H)], fill="#111C30", width=1)
for y in range(0, H, 40):
    draw.line([(0, y), (W, y)], fill="#111C30", width=1)

# Outer border
draw.rounded_rectangle([16, 16, W - 16, H - 16], radius=24, outline="#1E293B", width=3, fill=None)

# Geometric dependency-graph motif in top-right
nodes = [(990, 96), (1088, 152), (1186, 108), (1026, 224), (1142, 246), (1208, 198)]
edges = [(0, 1), (1, 2), (1, 4), (0, 3), (3, 4), (2, 5), (4, 5)]
for a, b in edges:
    draw.line([nodes[a], nodes[b]], fill="#164E63", width=2)
for idx, (nx, ny) in enumerate(nodes):
    r = 8 if idx == 1 else 6
    fill_c = "#06B6D4" if idx in (1, 4) else "#0B1220"
    draw.ellipse([nx - r, ny - r, nx + r, ny + r], fill=fill_c, outline="#22D3EE", width=2)

# Load clean system fonts with safe fallback
def load_font(candidates, size):
    for c in candidates:
        if os.path.exists(c):
            return ImageFont.truetype(c, size)
    return ImageFont.load_default()

SANS_BOLD = [
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]
SANS_REG = [
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]
MONO_BOLD = [
    r"C:\Windows\Fonts\consolab.ttf",
    r"C:\Windows\Fonts\courbd.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
]
MONO_REG = [
    r"C:\Windows\Fonts\consola.ttf",
    r"C:\Windows\Fonts\cour.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
]

f_pill = load_font(MONO_BOLD, 16)
f_brand = load_font(MONO_BOLD, 18)
f_h1 = load_font(SANS_BOLD, 44)
f_sub = load_font(SANS_REG, 24)
f_card_lbl = load_font(MONO_BOLD, 15)
f_card_val = load_font(SANS_BOLD, 30)
f_card_sub = load_font(SANS_REG, 17)
f_foot = load_font(MONO_REG, 15)

# Left emblem box
ex, ey = 64, 58
draw.rounded_rectangle([ex, ey, ex + 82, ey + 82], radius=18, fill="#090F1C", outline="#1E293B", width=2)
hex_pts = [(ex + 41, ey + 11), (ex + 67, ey + 25), (ex + 67, ey + 55), (ex + 41, ey + 71), (ex + 15, ey + 55), (ex + 15, ey + 25)]
draw.polygon(hex_pts, outline="#22D3EE", fill=None)
draw.line([(ex + 27, ey + 30), (ex + 41, ey + 54)], fill="#22D3EE", width=4)
draw.line([(ex + 55, ey + 30), (ex + 41, ey + 54)], fill="#F8FAFC", width=4)
for cx, cy, col in [(ex + 27, ey + 30, "#22D3EE"), (ex + 55, ey + 30, "#F8FAFC"), (ex + 41, ey + 54, "#06B6D4")]:
    draw.ellipse([cx - 5, cy - 5, cx + 5, cy + 5], fill=col)

# Status pill & brand header
draw.rounded_rectangle([168, 62, 540, 96], radius=17, fill="#0F2937", outline="#155E75", width=2)
draw.ellipse([184, 74, 194, 84], fill="#22D3EE")
draw.text((204, 70), "ARCHIVED RESEARCH ARTIFACT · MIT", fill="#67E8F9", font=f_pill)
draw.text((168, 110), "VERSIONGUARD · EMPIRICAL AI ENGINEERING STUDY", fill="#94A3B8", font=f_brand)

# Main research title (two clean lines)
draw.text((64, 178), "Do Modern Coding Agents Still Need", fill="#F8FAFC", font=f_h1)
draw.text((64, 232), "Version-Aware Guardrails?", fill="#F8FAFC", font=f_h1)
draw.text((64, 298), "An Empirical Study of 39 Coding-Agent Runs and 36 Deterministic CI Cases", fill="#CBD5E1", font=f_sub)

# Two empirical findings cards
card_y1, card_y2 = 368, 544
# Card 1: Live Agent Study
draw.rounded_rectangle([64, card_y1, 620, card_y2], radius=16, fill="#0F172A", outline="#1E293B", width=2)
draw.line([(64, card_y1 + 2), (240, card_y1 + 2)], fill="#22D3EE", width=4)
draw.text((90, card_y1 + 22), "CONTROLLED AGENT BENCHMARK (INCONCLUSIVE / NO-GO)", fill="#67E8F9", font=f_card_lbl)
draw.text((90, card_y1 + 54), "39 Runs · 0 Baseline Errors", fill="#F8FAFC", font=f_card_val)
draw.text((90, card_y1 + 102), "9 Pilot + 30 Formal (gpt-6.2-sol) · 70% explicit .d.ts reads", fill="#CBD5E1", font=f_card_sub)
draw.text((90, card_y1 + 130), f"Group C vs B: +{dur_pct:.2f}% duration · {uncached_pct:.1f}% uncached tokens", fill="#FBBF24", font=f_card_sub)

# Card 2: Deterministic CI Pivot Study
draw.rounded_rectangle([656, card_y1, 1216, card_y2], radius=16, fill="#0F172A", outline="#1E293B", width=2)
draw.line([(656, card_y1 + 2), (832, card_y1 + 2)], fill="#F59E0B", width=4)
draw.text((682, card_y1 + 22), "DETERMINISTIC CI/PR PIVOT (OPTION B: NO-GO)", fill="#FBBF24", font=f_card_lbl)
draw.text((682, card_y1 + 54), f"Incumbent {bplus_f1:.2f}% vs VG {vgcli_f1:.2f}% F1", fill="#F8FAFC", font=f_card_val)
draw.text((682, card_y1 + 102), "36 frozen Git PR cases (0 LLM calls) · McNemar p=0.219", fill="#CBD5E1", font=f_card_sub)
draw.text((682, card_y1 + 130), "tsc --showConfig + diff-ESLint + dep policy = 100% Recall", fill="#86EFAC", font=f_card_sub)

# Footer bar
draw.line([(64, 574), (1216, 574)], fill="#1E293B", width=1)
draw.text((64, 590), "github.com/tahamohmadf19-dev/versionguard-agent-guardrails-study   ·   v0.1.1-research   ·   Post-Audit Research Edition", fill="#94A3B8", font=f_foot)

OUT_PNG.parent.mkdir(parents=True, exist_ok=True)
# Save clean PNG without any EXIF/text metadata chunks
img.save(OUT_PNG, format="PNG", optimize=True)
print(f"Generated {OUT_PNG} ({W}x{H}, {OUT_PNG.stat().st_size} bytes)")
