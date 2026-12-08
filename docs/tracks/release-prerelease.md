# المسار: release-prerelease

| | |
| --- | --- |
| المرحلة | الإصدار الثاني، سهولة التثبيت: النسخة الجاهزة (الخطة 2.19) |
| الفرع | `track/release-prerelease` |
| الـworktree | `../mijhar-wt/release-prerelease` |
| يعتمد على | `main` بعد `release-ci` |
| يعمل بالتوازي مع | `web-i18n-tail` و`design-rare-charts` (لا يلمسان `.github/`) |

## الهدف
المالك وافق (2026-12-08) على نسخة تجريبية `v2.0.0-beta.1` بعد `v1.0.2`. اليوم `release.yml` يعامل كل وسم كإصدار مستقر:
* صورة Docker تأخذ الوسم `latest` دائماً (`--tag "$image:latest"`).
* `gh release create` بلا `--prerelease`، فيصير الإصدار "Latest" على GitHub.

فلو دُفع `v2.0.0-beta.1`، يأخذ كل من ينفّذ أمر التثبيت الواحد (`ghcr.io/xjoc/mijhar:latest`) نسخة غير مكتملة دون أن يعرف.

بعد هذا المسار: وسم فيه شرطة بعد الرقم (`v2.0.0-beta.1` و`v2.0.0-rc.1`، أي إصدار سابق حسب SemVer) يبني الصورة بوسم رقمها وحده، ويُنشأ إصداره على GitHub بعلامة `--prerelease`. الوسم بلا شرطة (`v1.0.2` و`v2.0.0`) يبقى كما هو اليوم: رقمه و`latest`، وإصدار عادي.

## الشرائح
1. **`.github/workflows/release.yml`:**
   * خطوة واحدة تحسب من `github.ref_name` هل الوسم إصدار سابق (فيه `-`)، وتخرجه قيمةً تستعملها الخطوتان التاليتان. لا تكرر الشرط في مكانين.
   * دمج الـmanifest: `--tag "$image:latest"` يُضاف فقط حين لا يكون الوسم إصداراً سابقاً.
   * `gh release create`: يُضاف `--prerelease` حين يكون الوسم إصداراً سابقاً. وحين لا يكون، يبقى الأمر كما هو.
   * لا تغيّر شيئاً غير ذلك في الملف: المشغّلات والصلاحيات والـcache كما هي.
2. **`docs/deploy/install.md`:** سطر واحد بجانب جملة "Replace `latest` with a version": `latest` هو آخر إصدار مستقر، والنسخ التجريبية لا تأخذه وتُسحب برقمها فقط.

## الفحص
* `just check` كاملاً بعد `git merge main`.
* افحص منطق الشرط في الطرفية بلا GitHub: انسخ سطور الحساب إلى سكربت مؤقت في مجلد مؤقت، وشغّله على `v1.0.2` و`v2.0.0` و`v2.0.0-beta.1` و`v2.0.0-rc.1`، والصق المخرجات في التقرير.
* إن وُجد `actionlint` فشغّله على الملف، وإلا فاذكر أنه لم يُشغَّل.
* **لا تدفع أي وسم ولا تنشئ إصداراً على GitHub ولا تشغّل الـworkflow.** المدير يفعل ذلك بعد الدمج.

## الملفات المسموح تعديلها
* `.github/workflows/release.yml`.
* `docs/deploy/install.md` (سطر واحد).
* `docs/reports/release-prerelease.md`.

## البيئة
لا يعدّل Rust: `export CARGO_TARGET_DIR="$PWD/../target"`، ونفّذ `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import` قبل أول `just check`، و`npm ci` في `frontend/`. لا منافذ ولا خادم ولا Docker.

## القبول
الشرط في مكان واحد، والوسم المستقر يعمل كما اليوم حرفياً، والسابق بلا `latest` وبعلامة `--prerelease`. `just check` ناجح. تقرير الإغلاق بالعربية في `docs/reports/release-prerelease.md`، ثم الدمج الذاتي بـ`--ff-only` كما في `AGENTS.md` (القسم و-2).
