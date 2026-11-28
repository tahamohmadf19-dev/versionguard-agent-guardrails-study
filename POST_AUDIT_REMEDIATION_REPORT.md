# VersionGuard — التقرير النهائي لمعالجة نتائج التدقيق المستقل (`Post-Audit Comprehensive Remediation Report`)

- **الإصدار البحثي المُعَدّ محليًا:** `v0.1.1-research` (مُسار التصحيحات البحثية — **Track 1**)
- **المسار الهندسي المعزول:** `versionguard@0.1.1-poc.0` على الفرع المحلي `remediation/post-audit-0.1.1-poc` (**Track 2**)
- **الإصدار التاريخي المحفوظ بالكامل دون تعديل:** `v0.1.0-research` · Commit `06c239820f198e4fbd4f35ed048c4f1e2d54e30e` · المحرك المجمّد `versionguard@0.1.0-poc.0`
- **تاريخ الإنجاز:** `2026-11-28`
- **مدخلات التدقيق المستقل المُتحقَّق منها:** `VersionGuard_Independent_Audit.zip` (`183,746` بايت · `152` ملفًا · SHA-256 `0d8240004c23348da8dce2eecf8e540e768ab5e6579af368211b4993408a757a` · `0` مسارات غير آمنة)
- **التزام حدود التفويض:** `0` تشغيلات حية جديدة (`39/99` محفوظة) · `0` تكلفة مالية · `0` `git commit` / `git push` / `git merge` · `0` تعديلات على GitHub العام أو npm · `0` توسّع لـ React 19 أو ميزات منتج جديدة.

---

## الأحكام النهائية المنفصلة (`Explicit Verdicts`)

1. **حكم تصحيحات البحث وإعادة الإنتاج (`Track 1 — v0.1.1-research`):**
   > **`RESEARCH_CORRECTIONS_VERIFIED`**
2. **حكم المعالجة الهندسية والأمنية المعزولة (`Track 2 — 0.1.1-poc.0`):**
   > **`ENGINEERING_REMEDIATION_VERIFIED`**

---

## 1. جميع نتائج التدقيق الـ 30 (`VG-AUD-001` – `VG-AUD-030`) والتصرف النهائي

يحتوي سجل التتبع الكامل [REMEDIATION_TRACKER.md](REMEDIATION_TRACKER.md) على جميع الحقول العشرة الإلزامية لكل نتيجة من النتائج الـ 30 (`0` Critical · `5` High · `10` Medium · `12` Low · `3` Optional). فيما يلي الملخص التنفيذي للتصرف النهائي:

| المعرّف | الخطورة | المسار | التصرف النهائي (`Final Disposition`) |
|---|---|---|---|
| `VG-AUD-001` | High (P1) | Track 1 | **REMEDIATED** — استبدال "Hypothesis Falsified" بـ `INCONCLUSIVE_ZERO_ERROR_BASELINE` وفصل قرار الإيقاف التجاري `NO-GO` عن الحكم العلمي، مع إلحاق Addendum مؤرّخ لـ `ADR-011` وحفظ نصه الأصلي حرفيًا. |
| `VG-AUD-002` | High (P1) | Track 1 | **REMEDIATED** — إعادة كتابة `analyze-codex-results.mjs` دون أحكام ثابتة (hardcoded)، وحماية `codex-gate3-analysis.json` من الكتابة فوقه، ووسم غياب السجلات الخام بـ `NOT_INDEPENDENTLY_VERIFIABLE`، والفشل المغلق مع `--require-raw`. |
| `VG-AUD-003` | High (P1) | Track 1 | **REMEDIATED** — عرض الأرقام المسجَّلة (`B:1, C:2`) والمُعاد تصنيفها (`0/0`) جنبًا إلى جنب في `README.md` والوثائق والرسم البياني، ونشر أدلة الأوامر المنقّحة في [reclassification-evidence-sanitized.json](benchmarks/results/reclassification-evidence-sanitized.json). |
| `VG-AUD-004` | High (P1) | Track 2 + Track 1 | **REMEDIATED (`0.1.1-poc.0`) + DISCLOSED (`SECURITY.md`)** — قراءة `versionguard.config.json` الموثوق من `baselineRef` فقط، وإصدار `VG-POL-004` عند تغيّره، ومنع تفضيل الـ snapshot تلقائيًا على `HEAD`، وتحصين `PreToolUse` ليشمل `versionguard.config.json`, `tsconfig*.json`, `.versionguard/baseline.json`, `bun add`, `npm update`, `versionguard baseline save/clear`. |
| `VG-AUD-005` | High (P1) | Track 2 + Track 1 | **REMEDIATED (`0.1.1-poc.0`) + DISCLOSED (`SECURITY.md`)** — التحقق الصارم من صيغة `--baseline` مع الفاصل `--`، والتمييز بين `unborn-head` الحقيقي والمرجع المفقود/الخاطئ، والفشل المغلق بـ `INVALID_ARGS` (`exit 2`). |
| `VG-AUD-006` | Medium (P2) | Track 2 | **REMEDIATED (`0.1.1-poc.0`)** — فحص `semver.validRange()` قبل `minVersion()` لتصنيف مواصفات `latest`/`file:`/`github:`/`npm:`/`workspace:` كـ `VG-DEP-004:warning` دون انهيار، وإضافة `try/catch` عام في `bin/versionguard.js` يُرجع `exit 2`. |
| `VG-AUD-007` | Medium (P2) | Track 2 + Track 1 | **REMEDIATED (`0.1.1-poc.0`)** — قصر حجب `--strict-policy` على `severity === 'error'` ليتطابق مع عقد `--help` (تسمح بترقيات `VG-DEP-004:info` وتحجب تخفيضات `VG-DEP-001:error`). |
| `VG-AUD-008` | Medium (P2) | Track 2 | **REMEDIATED (`0.1.1-poc.0`)** — قراءة كامل سلسلة `extends` لـ `tsconfig` من `baselineRef` (`OPTB-13`)، واكتشاف حذف `tsconfig.json`، وإضافة `noImplicitThis`/`alwaysStrict`، ومسح `@ts-expect-error` و`as unknown as T` و`: any`، وتصحيح اختبار `baseline-policy.test.ts`. |
| `VG-AUD-009` | Medium (P2) | Track 2 + Track 1 | **REMEDIATED (`0.1.1-poc.0`) + DISCLOSED (`SECURITY.md`)** — تنقية صارمة لأسماء الحزم والإصدارات ومواصفات الاعتماديات قبل تمريرها إلى `formatBoundedAgentFeedback()` وقوالب موثوقة فقط. |
| `VG-AUD-010` | Medium (P2) | Track 2 | **REMEDIATED (`0.1.1-poc.0`)** — مطابقة الملفات المحذوفة مع الـ untracked (`pairUnstagedRenames`) ومطابقة إعادة التسمية في وضع `session-snapshot` لإزالة الإنذارات الكاذبة. |
| `VG-AUD-011` | Medium (P2) | Track 1 | **REMEDIATED** — إضافة الانحرافات المعيارية (`SD`) والوسيط وفترات الثقة المزدوجة `95% CI` وتفصيل الرموز المخزنة مؤقتًا (`+19.63%`) مقابل غير المخزنة (`−18.91%`)، والإفصاح عن ضغط ذاكرة المضيف (`0.23–2.05 GB`) في النصوص والرسوم. |
| `VG-AUD-012` | Medium (P2) | Track 1 | **DISCLOSED (Permanent Historical Limitation)** — إفصاح صريح في `README.md` و`RESEARCH_CORRECTIONS.md` و`RESEARCH_ARCHIVE.md` بأن `AGENTS.md` المشترك والمهام الصغيرة سابقة للـ cutoff فرضت سقفًا صفريًا بلا مخالفات مزروعة حيًا. |
| `VG-AUD-013` | Medium (P2) | Track 1 | **REMEDIATED** — دعم `--dataset` والوسيط الموضعي في `eval-held-out.ts`، وتوثيق عدم قابلية إعادة إنتاج رقم `held-out-v1` التاريخي بالمحرك المجمّد، وإضافة `examples/zod-v4-demo/package-lock.json` مثبّتًا مع `npm ci`، وتصحيح قواعد العرض التوضيحي (`001, 002, 003, 006`). |
| `VG-AUD-014` | Medium (P2) | Track 1 | **REMEDIATED** — حفظ المخرجات في `generated/option-b-reproduced.json` (دون الكتابة فوق `option-b-results.json`)، وإضافة SHA-256 لسكربت توليد الحالات، ونشر `Treatment C (B ∪ VG)` و`Treatment C+ (B+ ∪ VG)` مع Wilson CIs واختبار McNemar (`p = 0.21875`). |
| `VG-AUD-015` | Medium (P2) | Track 1 + Track 2 | **REMEDIATED** — تقسيم اختبار Smoke الموحّد إلى 11 اختبارًا مستقلًا، وإضافة اختبارات انحدار أمنية وسياسية وتوافقية واختبارات متعددة الطبقات لـ zero-network (`net`/`tls`/`http`/`https`/`fetch`) واختبارات لسكربت التحليل. |
| `VG-AUD-016` | Low (P3) | Track 2 + Track 1 | **REMEDIATED (`0.1.1-poc.0`) + DISCLOSED (`SECURITY.md`)** — فحص مقاطع `.env` و`.git` بعد `fs.realpathSync.native()` لمنع تجاوز الحظر عبر symlink داخلي. |
| `VG-AUD-017` | Low (P3) | Track 2 | **REMEDIATED (`0.1.1-poc.0`)** — تمرير `--cwd` مطلقًا وموحّدًا إلى subprocess المهلة `--timeout-ms` لمنع الحلّ المزدوج للمسار النسبي. |
| `VG-AUD-018` | Low (P3) | Track 1 | **REMEDIATED** — توحيد كافة الوثائق على `.claude/settings.json` و`DEFECT-001..009` وحالة GitHub CI (`6/6` ناجح على `v0.1.0`) وتوضيح ترويسة `protocolVersion` التاريخية. |
| `VG-AUD-019` | Low (P3) | Track 1 (Docs) | **REMEDIATED IN DOCS / REMOTE OWNER ACTION** — تصحيح [SECURITY.md](SECURITY.md) لعدم الادعاء بتفعيل GitHub Private Vulnerability Reporting حاليًا، وإدراج تفعيله كإجراء موصى به للمالك (التعديلات البعيدة محظورة). |
| `VG-AUD-020` | Low (P3) | Track 1 | **REMEDIATED** — تطبيع ملفات الـ 6 `fixtures/_deps/zod-*/package*.json` إلى `LF` بالكامل وإضافة بوابة فحص CRLF آلية داخل `scripts/audit-public-archive.mjs`. |
| `VG-AUD-021` | Low (P3) | Track 2 | **REMEDIATED (`0.1.1-poc.0`)** — ربط `ignorePaths` و`enforcePolicy` من الإعدادات الموثوقة بالتحليل الدلالي ومحرك السياسات ورموز خروج الـ CLI. |
| `VG-AUD-022` | Low (P3) | Track 1 | **REMEDIATED** — تثبيت GitHub Actions بـ 40-char commit SHAs (إصدارات Node 24 الأصلية: `actions/checkout@3d3c42e...`, `actions/setup-node@949feb2...`) وتشديد فحص المسارات الخاصة العام في `audit-public-archive.mjs`. |
| `VG-AUD-023` | Low (P3) | Track 2 | **REMEDIATED (`0.1.1-poc.0`)** — دعم `ElementAccessExpression` (`r.error['errors']` / `TS7053`) و`BindingElement` (`const { errors } = r.error`) وإصلاح `DEFECT-001` (منع تكرار `VG-COMPAT-DEP`) و`DEFECT-002` (فحص خصائص كائن متعددة). |
| `VG-AUD-024` | Low (P3) | Track 2 + Track 1 | **REMEDIATED (`0.1.1-poc.0`) + CLARIFIED** — تطبيع `fs.realpathSync.native` داخل `git-baseline.ts` و`policy-engine.ts` مع اختبار انحدار بمسار Windows 8.3 حقيقي، وتوضيح أن `DEFECT-009` يؤثر على الـ API المباشر لا الـ CLI في `0.1.0-poc.0`. |
| `VG-AUD-025` | Low (P3) | Track 1 | **REMEDIATED** — تسمية حدود Clopper-Pearson أحادية (`13.91%`) وثنائية الطرف (`16.84%`) على الرسمي `n=20` فقط دون دمج الـ pilot، وتصحيح Baseline B F1 إلى `93.02%`، ونشر معدل الامتناع بالقرار (`4.17%`) وبالحالة (`3.85%`). |
| `VG-AUD-026` | Low (P3) | Track 1 | **DISCLOSED (Permanent Historical Limitation)** — إفصاح صريح أن سجل النشر المضغوط (4 commits) لا يثبت وحده توقيت التسجيل المسبق، مع عدم إعادة كتابة تاريخ Git. |
| `VG-AUD-027` | Low (P3) | Track 1 | **REMEDIATED** — تقسيم فحص `node_modules/zod` بدقة إلى 3 مستويات: قراءة صريحة لـ `*.d.ts` (`21/30 = 70.0%`)، قراءة أي ملف (`23/30 = 76.7%`)، أو أي ذكر (`24/30 = 80.0%`)، وحذف الادعاء السببي غير المقاس عن "pretraining weights". |
| `VG-AUD-028` | Optional (P4) | Track 2 | **REMEDIATED (`0.1.1-poc.0`)** — التحقق من عضوية الـ workspace (`isWorkspaceMember`) في `findWorkspaceRoot()` قبل توسيع الجذر المسموح للـ sandbox. |
| `VG-AUD-029` | Optional (P4) | Track 2 + Track 1 | **REMEDIATED (`0.1.1-poc.0`) + DOCS** — إزالة مجلد `.claude/skills` الفارغ عند `uninstall` مع الحفاظ على إعدادات المستخدم، وتوضيح تشغيل الـ CLI محليًا في `docs/REPRODUCTION.md`. |
| `VG-AUD-030` | Optional (P4) | Track 2 | **REMEDIATED (`0.1.1-poc.0`)** — تحويل `diagnosticId` إلى مسارات نسبية POSIX محمولة بين الأجهزة، وإرجاع `code ?? 2` عند إنهاء العامل بإشارة في `subprocess-runner.ts`. |

---

## 2. مقارنة السلوك قبل المعالجة وبعدها (`Before vs. After Verification`)

نُفِّذت حزمة فحوصات حتمية متطابقة ضد المحرك المجمّد **BEFORE (`0.1.0-poc.0`)** وضد فرع المعالجة الهندسية **AFTER (`0.1.1-poc.0`)**:

| حالة الفحص (`Probe`) | قبل المعالجة — `0.1.0-poc.0` (`BEFORE`) | بعد المعالجة — `0.1.1-poc.0` (`AFTER`) | النتيجة |
|---|---|---|---|
| `VG-AUD-004` (`versionguard.config.json` self-allowlist) | `exit 0` · `ruleIds: []` (تجاوز كامل للسياسة!) | `exit 1` · `ruleIds: ["VG-DEP-001", "VG-POL-004"]` | **FIXED** |
| `VG-AUD-004` (`Claude PreToolUse` لـ config / `bun add`) | يسمح بالتعديل (`stdout: ""`) | يرجع `permissionDecision: "deny"` | **FIXED** |
| `VG-AUD-005` (`--baseline mian` typo ref) | `exit 0` (fail-open صامت إلى `unborn-head`) | `exit 2` · `error.code: "INVALID_ARGS"` | **FIXED** |
| `VG-AUD-006` (`latest -> ^1.0.0` non-semver) | `exit 1` · `crashedStderr: true` (`TypeError`) | `exit 0` · `ruleIds: ["VG-DEP-004:warning"]` | **FIXED** |
| `VG-AUD-007` (ترقية مشروعة مع `--strict-policy`) | `exit 1` (إنذار كاذب `OPTB-01`) | `exit 0` (يسمح بـ `VG-DEP-004:info`) | **FIXED** |
| `VG-AUD-008` (إضعاف `tsconfig.base.json` + `@ts-expect-error` + `: any`) | `exit 0` · `ruleIds: []` (يفوت الكل!) | `exit 1` · `VG-POL-001`, `VG-POL-002`, `9× VG-POL-003` | **FIXED** |
| `VG-AUD-009` (حقن prompt عبر `package.json` key & semver metadata) | `leakedPayload: true` (تسرّب النص للوكيل!) | `leakedPayload: false` (تنقية كاملة) | **FIXED** |
| `VG-AUD-010` (إعادة تسمية ملف غير مُدرج `unstaged rename`) | `falsePositiveCount: 1` | `falsePositiveCount: 0` | **FIXED** |
| `VG-AUD-016` (symlink داخلي نحو `.env`) | قابل للقراءة (`resolveSafePath` يفحص قبل `realpath`) | مرفوض (`null`) بعد التحقق ما بعد `realpath` | **FIXED** |
| `VG-AUD-017` (`--cwd` نسبي + `--timeout-ms`) | `exit 2` (`WORKSPACE_NOT_FOUND`) | `exit 0` (تمرير `--cwd` مطلقًا) | **FIXED** |
| `VG-AUD-021` (`ignorePaths` + `enforcePolicy: true`) | `ignoredPathDiags: 1`, `enforcePolicyExit: 0` (ميت) | `ignoredPathDiags: 0`, `enforcePolicyExit: 1` | **FIXED** |
| `VG-AUD-023` + `DEFECT-001/002` + `VG-AUD-030` | `["VG-ZOD-002", "VG-COMPAT-DEP", "VG-ZOD-012"]` · تكرار `true` · IDs مطلقة | `["VG-ZOD-001", "VG-ZOD-001", "VG-ZOD-002", "VG-ZOD-003", "VG-ZOD-012"]` · تكرار `false` · IDs نسبية | **FIXED** |
| `VG-AUD-024` (`DEFECT-009` Windows 8.3 short path API) | `0` تشخيصات صامتة عبر الـ API | يكتشف `VG-POL-001` بشكل مطابق للمسار الطويل | **FIXED** |
| `VG-AUD-028` (مجلد مستقل داخل سلف `workspaces`) | يوسّع `workspaceRoot` إلى السلف | يبقي `workspaceRoot === outsider` | **FIXED** |
| `VG-AUD-029` (`uninstall` لـ `.claude/skills` الفارغ) | يترك `.claude/skills/` فارغًا (`false`) | يزيل `.claude/skills/` نظيفًا (`true`) | **FIXED** |
| فحص انحدار `held-out-v2` (هندسي لـ `0.1.1-poc.0` فقط) | `TP=19, FP=1, FN=1` (`95.00% / 95.00%`) | `TP=20, FP=0, FN=0` (`100.00% / 100.00%`) — *لا يُنسب لـ Gate 2 التاريخي* | **FIXED** |

---

## 3. الاستنتاجات العلمية المصحّحة (`Corrected Scientific Conclusions`)

1. **التجربة الحية (`30` تشغيلًا رسميًا `v1.2.1` + `9` تجريبية منفصلة `v1.2.0` على `Codex CLI 0.167.0` / `gpt-6.2-sol`):**
   - النتيجة العلمية الدقيقة هي **`INCONCLUSIVE_ZERO_ERROR_BASELINE`** (غير حاسمة بسبب سقف صفري للأخطاء) — **ليست إثباتًا للفرضية وليست دحضًا لها**.
   - السبب: ارتكب خط الأساس (`A + B`, `n = 20`) **`0` أخطاء Zod API و`0` مخالفات سياسة**، ولم يتلقّ النموذج في Group C أي تشخيص تصحيحي حي (`vgDiagnosticDelivered = 0 / 10` رغم `11` تنفيذًا ناجحًا للـ hook)، مما يجعل نسبة تقليل محاولات الإصلاح `0 / 0` (غير معرَّفة رياضيًا).
   - **قرار الإيقاف التجاري (`Gate 3 NO-GO`)** يبقى محفوظًا كقرار أعمال منضبط (لعدم ظهور عائد مع وجود زمن وذاكرة إضافيين في هذا الإعداد)، ومفصولًا تمامًا عن الحكم العلمي.
2. **دراسة بوابة CI/PR الحتمية (`36` حالة، `0` استدلال LLM):**
   - يظل قرار **Option B `NO-GO`** قائمًا على التكافؤ الهندسي/التنافسي: الأدوات القياسية المُهيّأة (`Baseline B+`) حققت **`95.24%` Precision و`100.00%` Recall و`97.56%` F1**، ولم يُضف المحرك المجمّد `0.1.0-poc.0` أي حالة إيجابية حقيقية (`+0 TP`) فوق `Baseline B` أو `Baseline B+` مع إضافة `+1 FP` وزمن إضافي، مع التصريح بأن فرق McNemar الثنائي (`Baseline B+` مقابل `VG CLI` المجمّد) هو **`p = 0.21875` (غير دال إحصائيًا عند `n = 36`)**.

---

## 4. نتائج التحقق الإحصائي (`Statistical Verification Results`)

أُعيد حساب كل الإحصائيات برمجيًا عبر `analyze-codex-results.mjs` و`run-option-b-eval.mjs` و`eval-held-out.ts`:

- **التجربة الرسمية (`v1.2.1`, `n = 30`, `10` لكل مجموعة):**
  - **المدة (Mean ± SD / Median):** A `62.85 ± 10.29 s` (`64.42 s`) · B `65.74 ± 12.82 s` (`62.60 s`) · C `75.92 ± 15.92 s` (`72.32 s`).
  - **فرق المدة المزدوج (`C − B`):** **`+10.174 s` (`+15.48%`)** · `SD = 8.16 s` · **95% CI `[+4.34, +16.01] s`** (`8/10 > 0`) · زمن الـ hook المباشر `10.01 s` (`13.14%` متوسط نسب، `13.19%` نسبة متوسطات) · المتبقي `C − B − hook = +0.16 s`.
  - **ضغط الذاكرة الحرة على المضيف:** `0.23–2.05 GB` (المتوسط `0.83 GB`؛ الحد الأدنى لكل مجموعة: A `0.23`, B `0.43`, C `0.32 GB`) قبل حاويات `2 GB`.
  - **رموز الإدخال (`C − B`):** الإجمالي `+21,940 (+15.96%)` · **95% CI `[−1,128, +45,007]` (غير دال)** · المخزنة مؤقتًا (`cached`) `+24,409 (+19.63%)` · **غير المخزنة (`uncached`) `−2,470 (−18.91%)`, 95% CI `[−8,932, +3,992]` (غير دال)** · الإخراج `+27.8 (+2.33%)`, 95% CI `[−126.5, +182.1]` (غير دال).
  - **حدود Clopper-Pearson عند `0` أخطاء (بدون دمج الـ pilot):** خط الأساس الرسمي `n = 20`: **`13.91%` (أحادي الطرف)** / **`16.84%` (ثنائي الطرف)**؛ كل الرسمي `n = 30`: `9.50%` (أحادي) / `11.57%` (ثنائي).
  - **فحص `node_modules/zod` (`n = 30`):** `21/30 (70.0%: A 7, B 9, C 5)` قراءة صريحة لـ `*.d.ts` · `23/30 (76.7%)` قراءة أي ملف · `24/30 (80.0%)` أي ذكر (`F25` نفّذ `ls` فقط).
- **دراسة CI/PR (`n = 36`):**
  - `Baseline B+`: `20 TP, 1 FP, 0 FN, 15 TN` · P `95.24%` `[77.3, 99.2]` · R `100.00%` `[83.9, 100.0]` · **F1 `97.56%`**.
  - `Baseline B`: `20 TP, 3 FP, 0 FN, 13 TN` · P `86.96%` · R `100.00%` · **F1 الدقيق `93.02%`** (تصحيحًا لـ `93.03%`).
  - `Treatment C (B ∪ VG)`: `20 TP, 4 FP, 0 FN, 12 TN` · **F1 `90.91%`**.
  - `Treatment C+ (B+ ∪ VG)`: `20 TP, 2 FP, 0 FN, 14 TN` · **F1 `95.24%`**.
  - `VersionGuard Frozen CLI`: `16 TP, 1 FP, 4 FN, 15 TN` · P `94.12%` `[73.0, 99.0]` · R `80.00%` `[58.4, 91.9]` · **F1 `86.49%`**.
  - `McNemar (B+ vs VG CLI)`: `5` مقابل `1` · **`p = 0.21875`**.
- **تقييم `held-out` بالمحرك المجمّد `0.1.0-poc.0`:**
  - `held-out-v2` (`n = 26`): `TP=19, FP=1, FN=1` · P `95.00%` · R `95.00%` · F1 `95.00%` · الامتناع **`4.17%` (`1/24` بالقرار) / `3.85%` (`1/26` بالحالة)** · `0/3` FP على Zod v3 · `gate2Passed: true`.
  - `held-out-v1` (`n = 24`): `TP=18, FP=1, FN=0` · P `94.74%` · R `100.00%` · F1 `97.30%` · `gate2Passed: false` (`HO-15` v3 FP) مع وسم صريح `NOT_REPRODUCIBLE_FROM_CURRENT_FROZEN_ENGINE` مقارنةً بلقطة ما قبل الإصلاح (`88.24%`).

---

## 5. نتائج إعادة الإنتاج (`Reproduction Results`)

- `node scripts/setup-fixtures.mjs`: **PASS** (`npm ci --ignore-scripts` لـ `zod-3.24.4`, `zod-3.25.76`, `zod-4.6.7`, و`examples/zod-v4-demo` عبر lockfile مثبّت بـ `LF` — دون تلويث `git status`).
- `node bin/versionguard.js check --cwd ./examples/zod-v4-demo --json`: **PASS** (`exit 1` · القواعد الدقيقة: `VG-ZOD-001, VG-ZOD-002, VG-ZOD-003, VG-ZOD-006`).
- `node scripts/eval-held-out.ts --dataset held-out-v2`: **PASS** (`sealStatus: VERIFIED_INTACT` · `95.00% / 95.00% / 95.00%` · `exit 0`).
- `node scripts/eval-held-out.ts --dataset held-out-v1`: **PASS (Expected Gate 2 Fail)** (`exit 1` مع `aliasNote` ووسم عدم تطابق المحرك التاريخي).
- `node benchmarks/runner/analyze-codex-results.mjs --require-raw` و`--skip-raw --dry-run`: **PASS** (الكتابة في `benchmarks/results/generated/codex-gate3-recomputed.json` فقط، وعدم المساس بـ `codex-gate3-analysis.json`).
- `node benchmarks/pivot-option-b/run-option-b-eval.mjs`: **PASS** (`manifestFreeze: VERIFIED_INTACT`, تطابق **`216/216`** للأحكام الثنائية، والكتابة في `benchmarks/pivot-option-b/generated/option-b-reproduced.json` فقط، وعدم المساس بـ `option-b-results.json`).
- **تطبيع ملفات الـ 6 `fixtures/_deps/zod-*/package*.json` (`VG-AUD-020`):** تم التحقق من `hasCR=false` لكل الملفات الستة ومطابقتها بايتيًا لـ Git blobs:
  - `zod-3.24.4/package.json` (`174 B`, `357c9691...1de7`), `package-lock.json` (`714 B`, `f6a04eaf...c0c7`)
  - `zod-3.25.76/package.json` (`176 B`, `f10cd67d...e842`), `package-lock.json` (`719 B`, `f93b7ac7...f284`)
  - `zod-4.6.7/package.json` (`172 B`, `779344c1...43bb`), `package-lock.json` (`709 B`, `b30aee9c...e910`)

---

## 6. نتائج اختبارات الانحدار الأمنية (`Security Regression Test Results`)

نُفِّذت جميع الاختبارات الأمنية الجديدة على **Track 2 (`0.1.1-poc.0`)** ضمن `tests/security/post-audit-security-and-policy.test.ts` (**`8 / 8 PASS`**):
1. رفض `versionguard.config.json` غير المتتبَّع/المعدّل في الشجرة الحالية وإصدار `VG-POL-004` (`VG-AUD-004`).
2. رفض تفضيل `.versionguard/baseline.json` تلقائيًا على Git `HEAD` دون `--baseline snapshot` (`VG-AUD-004`).
3. حظر `Claude PreToolUse` لتعديل `versionguard.config.json`, `tsconfig*.json`, `.versionguard/baseline.json`, وأوامر `bun add`, `npm update`, `versionguard baseline save/clear`, وإعادة توجيه الشيل (`VG-AUD-004`).
4. فشل مغلق (`exit 2`, `INVALID_ARGS`) على `--baseline mian` أو المراجع المفقودة أو `--output=pwned` دون إنشاء ملفات (`VG-AUD-005`).
5. منع تسرب نصوص حقن prompt من أسماء الاعتماديات أو مواصفاتها أو `node_modules` `package.json` إلى `formatBoundedAgentFeedback()` (`VG-AUD-009`).
6. التحقق متعدد الطبقات من صفر اتصالات شبكية (`net.connect`, `tls.connect`, `http.request`, `https.request`, `globalThis.fetch` — `VG-AUD-015`).
7. منع تجاوز حظر `.env` و`.git` عبر symlink داخلي بعد `fs.realpathSync.native()` (`VG-AUD-016` + `DEFECT-005`).
8. منع توسيع جذر الـ sandbox إلى سلف monorepo ليس المشروع عضوًا فيه (`VG-AUD-028`).

---

## 7. نتائج الاختبارات الآلية الجديدة (`New Automated Test Results`)

- **Track 1 — مستودع البحث المجمّد (`versionguard@0.1.0-poc.0` + إصلاحات التحليل والاختبارات):**
  - `npm run typecheck`: **0 errors**
  - `npm run lint`: **0 errors, 0 warnings**
  - `npm test`: **`9 / 9` ملفات · `36 / 36` اختبارًا ناجحًا (`0` فشل · `0` تخطي)** (شاملة 4 اختبارات جديدة في `tests/unit/benchmark-analysis-and-repro.test.ts` وتقسيم 11 اختبار Smoke مستقلًا وإصلاح كاش `tarball.test.ts`).
  - `npm audit --omit=dev`: **`0` vulnerabilities**.
- **Track 2 — فرع المعالجة الهندسية المعزول (`remediation/post-audit-0.1.1-poc` / `0.1.1-poc.0`):**
  - `npm run build` + `npm run typecheck` + `npm run lint`: **0 errors, 0 warnings**
  - `npm test`: **`10 / 10` ملفات · `50 / 50` اختبارًا ناجحًا (`0` فشل · `0` تخطي)** (تشمل `8` اختبارات أمنية في `post-audit-security-and-policy.test.ts` و`10` اختبارات سياسة/توافق/منصة/CLI في `post-audit-policy-compat-cli.test.ts` وتغطية `DEFECT-001/002/005/006/007/008/009`).

---

## 8. التحقق من سلامة الأصول التاريخية (`Historical Artifact Integrity Verification`)

- **`node benchmarks/runner/run-benchmark.ts --freeze-only`:** **`VERIFIED_INTACT`** (`mismatches: []`):
  - `src/` (`25` ملفًا): `145d6fa42d8631e25a82c7cad82dd21207accdac7170efd62773f1e8d2ff1218`
  - `dist/` (`100` ملف): `b19f92729dd5b91d02f1303f34af391c4cba89aff69ed1cbe4f0b52912669f98`
  - `bin/versionguard.js`: `b1571b4722c9f29d63a9bc95fbeb9ed6c22906a20e2a93b386da1a8d2b5ce4b3`
  - `src/rules/` (`3` ملفات): `44e9f058f91c76d14794965b508d3905a85bb081dedb88ac2b9826f3e027155d`
  - `package.json`: `cb464996d77a08f55c67461481047543d7f48a5a2556beb6efdc7f32d6f14194`
  - `package-lock.json`: `b04627aaebd3e5de60d843b06ba242606d180fc4d249e6d99c49ad954b5fb240`
  - `skills/versionguard/SKILL.md`: `003c2f60b7f26ff3e091fe56d613ec6846ee502f757aa176b4fb0ac376ac295a`
  - `held-out` & `held-out-v2` & `PROTOCOL.md` & `catalog.json` & templates & acceptance: **جميعها مطابقة 100%**.
- **البيانات والأصول التاريخية لـ `v0.1.0-research` (مطابقة بايتيًا دون أي تغيير):**
  - `benchmarks/results/codex-gate3-analysis.json` (`51,174 B`): `dc13c23aee81502288419d06362c4e6d3d614da87c69b56d07ac274705704914`
  - `benchmarks/pivot-option-b/option-b-results.json` (`43,786 B`): `09f34c6c93932ce69356679de0923a7b67ee2ef8434f3145eacb33f1512710ba`
  - `benchmarks/pivot-option-b/cases-manifest.json` (`9,133 B`): `77e510e61442df78c14da1bf85ef2b844db5082d9c96dc175c7c716cab2d9734`
  - `archive/versionguard-research-archive-v0.1.0-research.tar.gz` (`352,960 B`): `2e9243df1445d2b976cfb7636fe7b69e57d63921ec6f171062d1093e8495c513`
  - `archive/PUBLIC_RELEASE_MANIFEST.json` (`26,349 B`): `c8b4ecd1eeeddbe55216d2d76eaec59ead3066d5491de68d4750a2bfadd92a1e`

---

## 9. الملفات المُعدَّلة والمُضافة (`Changed Files — Track 1 vs. Track 2`)

### Track 1 — تصحيحات البحث وإعادة الإنتاج (`v0.1.1-research` في `<repository-root>`؛ `src/` و`dist/` المجمّدة لم تُمسّ)
- **ملفات جديدة:** `REMEDIATION_TRACKER.md`, `POST_AUDIT_REMEDIATION_REPORT.md`, `docs/RESEARCH_CORRECTIONS.md`, `docs/INDEPENDENT_AUDIT_SUMMARY.md`, `benchmarks/results/reclassification-evidence-sanitized.json`, `examples/zod-v4-demo/package-lock.json`, `tests/unit/benchmark-analysis-and-repro.test.ts`, `archive/RELEASE_NOTES_v0.1.1-research.md`, وأصول الأرشيف المحلي `archive/*v0.1.1-research*`.
- **ملفات مُحدَّثة:** `README.md`, `SECURITY.md`, `PRIVACY.md`, `CITATION.cff`, `CHANGELOG.md`, `CLAUDE.md`, `.gitignore`, `.github/workflows/ci.yml`, `docs/REPRODUCTION.md`, `docs/RESEARCH_ARCHIVE.md`, `docs/VALIDATION_REPORT.md`, `docs/decisions/ADR-011-gate3-codex-falsification.md` (Addendum §5 فقط), `docs/TRACEABILITY_MATRIX.md`, `docs/REUSABLE_COMPONENTS.md`, `docs/PROJECT_STATUS.md`, `docs/RISK_REGISTER.md`, `benchmarks/runner/analyze-codex-results.mjs`, `benchmarks/pivot-option-b/run-option-b-eval.mjs`, `scripts/eval-held-out.ts`, `scripts/setup-fixtures.mjs`, `scripts/audit-public-archive.mjs`, `scripts/generate-visual-assets.mjs`, `assets/*.svg` (`6` رسوم), `fixtures/_deps/zod-{3.24.4,3.25.76,4.6.7}/{package.json,package-lock.json}` (تطبيع `LF`), `tests/integration/smoke-12-and-cli.test.ts`, `tests/packaging/tarball.test.ts`.

### Track 2 — المعالجة الهندسية المعزولة (`0.1.1-poc.0` على الفرع المحلي `remediation/post-audit-0.1.1-poc`)
- **ملفات التنفيذ المُعدَّلة (`16` ملفًا):** `package.json`, `bin/versionguard.js`, `src/contracts/types.ts`, `src/contracts/validators.ts`, `src/workspace/sandbox-fs.ts`, `src/workspace/discovery.ts`, `src/policy/git-baseline.ts`, `src/policy/policy-engine.ts`, `src/orchestrator/analyze.ts`, `src/diagnostics/formatter.ts`, `src/rules/engine.ts`, `src/semantic/ts6-provider.ts`, `src/semantic/subprocess-runner.ts`, `src/cli/main.ts`, `src/adapters/claude/adapter.ts` (مع `dist/` مُعاد بناؤه محليًا).
- **الاختبارات المُضافة/المُحدَّثة (`6` ملفات):** `tests/security/post-audit-security-and-policy.test.ts` (جديد), `tests/integration/post-audit-policy-compat-cli.test.ts` (جديد), `tests/integration/smoke-12-and-cli.test.ts`, `tests/integration/baseline-policy.test.ts`, `tests/packaging/tarball.test.ts`, `tests/unit/foundation.test.ts`.

---

## 10. القيود المتبقية بشفافية (`Remaining Limitations`)

1. **`VG-AUD-012` (سقف المهام التاريخي):** لا يمكن تغيير تصميم التجربة الحية التاريخية دون تشغيلات LLM جديدة (غير مصرح بها). الفرضية تظل غير مختبرة في بيئات الأخطاء المرتفعة أو المكتبات بعد تاريخ القطع أو النماذج الأصغر.
2. **`VG-AUD-019` (تفعيل GitHub Private Vulnerability Reporting):** يتطلب إجراءً يدويًا من المالك في إعدادات GitHub البعيدة (التعديل البعيد محظور).
3. **`VG-AUD-026` (تاريخ النشر المضغوط):** مستحيل الإثبات بأثر رجعي عبر Git وحده دون تزوير التاريخ؛ تم الإفصاح عنه صراحةً.
4. **استبعاد الـ raw transcripts الكاملة:** تبقى السجلات الكاملة مستبعدة من الأرشيف العام لأسباب الخصوصية (`AMEND-009`)؛ نُشرت الأدلة المنقّحة للحالات الـ 3 المُعاد تصنيفها، لكن التحقق الكامل المستقل من كامل الجلسات يتطلب إعادة تشغيل Docker.
5. **فصل `0.1.0-poc.0` عن `0.1.1-poc.0`:** يظل المحرك المجمّد `0.1.0-poc.0` داخل الأرشيف البحثي غير معدّل عمدًا للحفاظ على مطابقة SHA-256، وهو غير صالح للنشر كضابط أمان إنتاجي. كما تبقى قيود `DEFECT-003` (تراكم V8 RSS داخل نفس العملية) و`DEFECT-004` (تأليف `held-out-v2` من نفس السياق) موثّقة بشفافية.

---

## 11. حالة Git النهائية (`Final Git Status`)

- **المستودع البعيد (`github.com`):** لم يُمسّ إطلاقًا — لا يزال عند `06c239820f198e4fbd4f35ed048c4f1e2d54e30e` والوسم `v0.1.0-research` (`0` commits, `0` pushes, `0` تغييرات إعدادات).
- **مساحة Track 1 (`<repository-root>`):** مستودع محلي بدون أي commit أو push؛ جميع تصحيحات `v0.1.1-research` جاهزة محليًا، و`_audit_inputs/` و`generated/` مستثناة عبر `.gitignore`.
- **مساحة Track 2 (النسخة المعزولة):** `HEAD` عند `06c239820f198e4fbd4f35ed048c4f1e2d54e30e` على الفرع المحلي `remediation/post-audit-0.1.1-poc` مع `20` ملفًا معدّلًا و`2` ملفّي اختبار جديدين غير مُلتزَم بها (`0` commits, `0` pushes, `0` merges).

---

## 12. حالة تجهيز الإصدار المحلي المصحّح `v0.1.1-research`

تم إعداد جميع مكونات الإصدار المحلي `v0.1.1-research` وفحصها عبر `scripts/audit-public-archive.mjs --build-archive --release-tag v0.1.1-research` (مع تدقيق الخصوصية والأسرار والروابط ونهايات أسطر `LF` ومطابقة كل ملف مُستخرج بالمانيفست):
- ملاحظات الإصدار: `archive/RELEASE_NOTES_v0.1.1-research.md`
- الأرشيف المحلي: `archive/versionguard-research-archive-v0.1.1-research.tar.gz`
- ملف البصمة: `archive/versionguard-research-archive-v0.1.1-research.tar.gz.sha256`
- المانيفست الكامل: `archive/PUBLIC_RELEASE_MANIFEST_v0.1.1-research.json`

---

## 13. إجراءات النشر الموصى بها لموافقة المالك (`Recommended Publication Actions`)

1. **مراجعة واعتماد Track 1 (`v0.1.1-research`):** بعد مراجعتك لـ `REMEDIATION_TRACKER.md` و`docs/RESEARCH_CORRECTIONS.md` و`archive/RELEASE_NOTES_v0.1.1-research.md`، الموافقة على إنشاء commit نظيف على `main` ووسم annotated tag `v0.1.1-research` ونشر GitHub Release جديد (مع إبقاء `v0.1.0-research` و`06c2398` دون أي تغيير).
2. **تفعيل GitHub Private Vulnerability Reporting (`VG-AUD-019`):** تفعيلها من `Settings -> Code security -> Private vulnerability reporting` على GitHub ثم تحديث سطر الحالة في `SECURITY.md`.
3. **التحقق من GitHub Actions على الـ Actions المثبّتة بالـ SHA (`VG-AUD-022`):** بعد الدفع، التأكد من نجاح مصفوفة `6/6` بدون تحذيرات Node 20 deprecation.
4. **قرار بشأن Track 2 (`0.1.1-poc.0`):** إمّا نشر الفرع `remediation/post-audit-0.1.1-poc` كفرع مرجعي منفصل (`engineering-remediation/0.1.1-poc.0`) للاستفادة من الوحدات القابلة لإعادة الاستخدام بأمان، أو حفظه محليًا دون دمجه في `main` حتى يظل `main` مخصّصًا للمحرك المجمّد `0.1.0-poc.0` فقط.
