import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runAnalysis } from '../dist/orchestrator/analyze.js';

interface HeldOutCase {
  id: string;
  zodPool: '3.24.4' | '3.25.76' | '4.6.7';
  description: string;
  files: Record<string, string>;
}

interface LabelEntry {
  expectedRuleIds: string[];
  isValidV3OrSubpathControl: boolean;
  expectAbstention?: boolean;
}

const ROOT = path.resolve(import.meta.dirname, '..');

function parseDatasetArg(argv: string[]): { requestedName: string; resolvedDirName: string; aliasNote: string | null } {
  let rawArg = 'held-out';
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i] ?? '';
    if (token === '--dataset') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Missing dataset name after --dataset (expected e.g. held-out-v2 or held-out).');
      }
      rawArg = next;
      i += 1;
    } else if (token.startsWith('--dataset=')) {
      rawArg = token.slice('--dataset='.length);
    } else if (!token.startsWith('-')) {
      rawArg = token;
    } else {
      throw new Error(`Unknown option: ${token}. Usage: node scripts/eval-held-out.ts [--dataset] <held-out|held-out-v1|held-out-v2>`);
    }
  }
  if (rawArg === 'held-out-v1') {
    return {
      requestedName: rawArg,
      resolvedDirName: 'held-out',
      aliasNote:
        'Mapped historical alias `held-out-v1` to `fixtures/held-out`. Note: historical pre-fix metrics (93.75% P / 83.33% R / 88.24% F1) belonged to an earlier unarchived pre-fix PoC build and are NOT reproducible from the frozen 0.1.0-poc.0 engine (which produces 94.74% P / 100.00% R / 97.30% F1 with 1 v3 control FP on HO-15).'
    };
  }
  return { requestedName: rawArg, resolvedDirName: rawArg, aliasNote: null };
}

const DATASET_ARG = parseDatasetArg(process.argv.slice(2));
const DATASET_NAME = DATASET_ARG.resolvedDirName;
const CASES_PATH = path.join(ROOT, 'fixtures', DATASET_NAME, 'cases.json');
const LABELS_PATH = path.join(ROOT, 'benchmarks', 'ground-truth', `${DATASET_NAME}-labels.json`);
const SEAL_PATH = path.join(ROOT, 'benchmarks', 'ground-truth', `${DATASET_NAME}-manifest.sha256.json`);
const DEPS_ROOT = path.join(ROOT, 'fixtures', '_deps');

function sha256File(fp: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
}

function verifyOrCreateSeal(): { casesSha256: string; labelsSha256: string; sealStatus: string } {
  const casesSha256 = sha256File(CASES_PATH);
  const labelsSha256 = sha256File(LABELS_PATH);

  if (!fs.existsSync(SEAL_PATH)) {
    fs.writeFileSync(
      SEAL_PATH,
      JSON.stringify(
        {
          sealedAt: new Date().toISOString(),
          datasetVersion: '1.0.0-frozen',
          casesSha256,
          labelsSha256
        },
        null,
        2
      ) + '\n'
    );
    return { casesSha256, labelsSha256, sealStatus: 'CREATED_AND_SEALED' };
  }

  const existing = JSON.parse(fs.readFileSync(SEAL_PATH, 'utf8')) as {
    casesSha256: string;
    labelsSha256: string;
  };
  if (existing.casesSha256 !== casesSha256 || existing.labelsSha256 !== labelsSha256) {
    throw new Error('HELD-OUT SEAL MISMATCH: Frozen held-out cases or labels were modified after sealing!');
  }
  return { casesSha256, labelsSha256, sealStatus: 'VERIFIED_INTACT' };
}

function materializeCaseWorkspace(c: HeldOutCase, baseTmp: string): string {
  const caseDir = path.join(baseTmp, c.id);
  fs.mkdirSync(path.join(caseDir, 'src'), { recursive: true });

  const poolDir = path.join(DEPS_ROOT, `zod-${c.zodPool}`);
  const srcZodDir = path.join(poolDir, 'node_modules', 'zod');
  if (!fs.existsSync(srcZodDir)) {
    throw new Error(`Missing pre-installed Zod fixture pool: ${srcZodDir}`);
  }
  // Copy real zod package into isolated workspace so SandboxedFs realpath stays strictly inside caseDir
  fs.cpSync(srcZodDir, path.join(caseDir, 'node_modules', 'zod'), { recursive: true });
  fs.writeFileSync(
    path.join(caseDir, 'package.json'),
    JSON.stringify({ name: `ho-${c.id.toLowerCase()}`, version: '1.0.0', type: 'module', dependencies: { zod: c.zodPool } }, null, 2)
  );
  fs.writeFileSync(
    path.join(caseDir, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2023',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          strict: true,
          skipLibCheck: true,
          noEmit: true
        },
        include: ['src/**/*.ts']
      },
      null,
      2
    )
  );
  for (const [relPath, content] of Object.entries(c.files)) {
    const abs = path.join(caseDir, relPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return caseDir;
}

async function main(): Promise<void> {
  const seal = verifyOrCreateSeal();
  const casesDoc = JSON.parse(fs.readFileSync(CASES_PATH, 'utf8')) as { cases: HeldOutCase[] };
  const labelsDoc = JSON.parse(fs.readFileSync(LABELS_PATH, 'utf8')) as { labels: Record<string, LabelEntry> };

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vg-held-out-eval-'));
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let validV3ControlFp = 0;
  let totalAbstentions = 0;
  let totalResolvedSymbols = 0;
  let totalDurationMs = 0;
  let peakRssMb = 0;

  const perCase: Array<{
    id: string;
    expected: string[];
    actual: string[];
    tp: number;
    fp: number;
    fn: number;
    abstained: number;
    durationMs: number;
  }> = [];

  try {
    for (const c of casesDoc.cases) {
      const label = labelsDoc.labels[c.id];
      if (!label) throw new Error(`Missing ground-truth label for ${c.id}`);
      const caseDir = materializeCaseWorkspace(c, tmpRoot);
      const res = await runAnalysis({ projectRoot: caseDir });
      if (!res.ok) throw new Error(`Analysis failed on ${c.id}: ${res.error.message}`);

      const report = res.value;
      const actualIds = report.compatibilityDiagnostics.map((d) => d.ruleId).sort();
      const expectedIds = [...label.expectedRuleIds].sort();

      // Multiset TP / FP / FN calculation
      const expCounts = new Map<string, number>();
      for (const id of expectedIds) expCounts.set(id, (expCounts.get(id) ?? 0) + 1);
      let cTp = 0;
      let cFp = 0;
      for (const id of actualIds) {
        const rem = expCounts.get(id) ?? 0;
        if (rem > 0) {
          cTp += 1;
          expCounts.set(id, rem - 1);
        } else {
          cFp += 1;
        }
      }
      let cFn = 0;
      for (const rem of expCounts.values()) cFn += rem;

      tp += cTp;
      fp += cFp;
      fn += cFn;
      if (label.isValidV3OrSubpathControl && cFp > 0) {
        validV3ControlFp += cFp;
      }
      totalAbstentions += report.coverage.abstentionCount;
      totalResolvedSymbols += report.coverage.resolvedSymbolsCount;
      totalDurationMs += report.metrics.durationMs;
      peakRssMb = Math.max(peakRssMb, report.metrics.peakRssMb);

      perCase.push({
        id: c.id,
        expected: expectedIds,
        actual: actualIds,
        tp: cTp,
        fp: cFp,
        fn: cFn,
        abstained: report.coverage.abstentionCount,
        durationMs: report.metrics.durationMs
      });
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const totalDecisions = totalResolvedSymbols + totalAbstentions;
  const abstentionRate = totalDecisions === 0 ? 0 : totalAbstentions / totalDecisions;

  const gate2Passed = precision >= 0.95 && recall >= 0.9 && validV3ControlFp === 0;

  console.log(
    JSON.stringify(
      {
        evaluatedAt: new Date().toISOString(),
        datasetRequested: DATASET_ARG.requestedName,
        datasetResolved: DATASET_NAME,
        aliasNote: DATASET_ARG.aliasNote,
        seal,
        totalCases: casesDoc.cases.length,
        counts: { tp, fp, fn, validV3ControlFp, totalResolvedSymbols, totalAbstentions, totalDecisions },
        metrics: {
          precision: Number((precision * 100).toFixed(2)),
          recall: Number((recall * 100).toFixed(2)),
          f1: Number((f1 * 100).toFixed(2)),
          abstentionRatePerDecision: Number((abstentionRate * 100).toFixed(2)),
          abstentionRatePerCase: Number(((totalAbstentions / casesDoc.cases.length) * 100).toFixed(2)),
          abstentionRate: Number((abstentionRate * 100).toFixed(2)),
          avgDurationMs: Number((totalDurationMs / casesDoc.cases.length).toFixed(1)),
          peakRssMb
        },
        gate2Passed,
        failures: perCase.filter((x) => x.fp > 0 || x.fn > 0),
        perCase
      },
      null,
      2
    )
  );

  if (!gate2Passed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
