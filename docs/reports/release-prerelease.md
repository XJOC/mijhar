# تقرير المسار release-prerelease

## ما تغيّر
* `.github/workflows/release.yml`: مهمة جديدة `version` بخطوة واحدة (`Pre-release?`) تحسب من `github.ref_name` هل الوسم يحوي شرطة (إصدار سابق حسب SemVer) وتخرج `prerelease=true|false`. مهمتا `manifest` و`release` تعتمدان عليها (`needs`) وتقرآن الناتج من `needs.version.outputs.prerelease`، فلا يتكرر الشرط. في `Merge` يُضاف `--tag "$image:latest"` فقط حين لا يكون الوسم إصداراً سابقاً. في `Publish` يُضاف `--prerelease` فقط حينها. لم يتغير شيء آخر: المشغّلات والصلاحيات والـcache ومهمتا `binary` و`image` كما هي.
* `docs/deploy/install.md`: جملة واحدة في الفقرة التي فيها "Replace `latest` with a version": `latest` هو آخر إصدار مستقر، والنسخ التجريبية مثل `v2.0.0-beta.1` لا تأخذه وتُسحب برقمها فقط.
* `docs/reports/release-prerelease.md`: هذا التقرير.

## الفحوص
* **منطق الشرط (في الطرفية بلا GitHub):** استخرجت كتل `run:` الثلاث الحقيقية من `release.yml` بـruby وشغّلتها كما هي، مع استبدال `docker` و`gh` بدالتين تطبعان أوامرهما. المخرجات:

```
== v1.0.2  prerelease=false
   docker buildx imagetools create --tag ghcr.io/xjoc/mijhar:v1.0.2 --tag ghcr.io/xjoc/mijhar:latest ghcr.io/xjoc/mijhar:v1.0.2-amd64 ghcr.io/xjoc/mijhar:v1.0.2-arm64
   gh release create v1.0.2 mijhar-x-linux-amd64.tar.gz SHA256SUMS --title v1.0.2 --generate-notes --verify-tag
== v2.0.0  prerelease=false
   docker buildx imagetools create --tag ghcr.io/xjoc/mijhar:v2.0.0 --tag ghcr.io/xjoc/mijhar:latest ghcr.io/xjoc/mijhar:v2.0.0-amd64 ghcr.io/xjoc/mijhar:v2.0.0-arm64
   gh release create v2.0.0 mijhar-x-linux-amd64.tar.gz SHA256SUMS --title v2.0.0 --generate-notes --verify-tag
== v2.0.0-beta.1  prerelease=true
   docker buildx imagetools create --tag ghcr.io/xjoc/mijhar:v2.0.0-beta.1 ghcr.io/xjoc/mijhar:v2.0.0-beta.1-amd64 ghcr.io/xjoc/mijhar:v2.0.0-beta.1-arm64
   gh release create v2.0.0-beta.1 mijhar-x-linux-amd64.tar.gz SHA256SUMS --title v2.0.0-beta.1 --generate-notes --verify-tag --prerelease
== v2.0.0-rc.1  prerelease=true
   docker buildx imagetools create --tag ghcr.io/xjoc/mijhar:v2.0.0-rc.1 ghcr.io/xjoc/mijhar:v2.0.0-rc.1-amd64 ghcr.io/xjoc/mijhar:v2.0.0-rc.1-arm64
   gh release create v2.0.0-rc.1 mijhar-x-linux-amd64.tar.gz SHA256SUMS --title v2.0.0-rc.1 --generate-notes --verify-tag --prerelease
```

  الوسمان المستقران يعطيان الأمرين نفسيهما حرفياً كما قبل التعديل (`latest` موجود ولا `--prerelease`)، والسابقان بلا `latest` وبعلامة `--prerelease`. السكربت المؤقت في مجلد الجلسة المؤقت ولم يدخل المستودع.
* **`actionlint`:** لم يُشغَّل. غير مثبّت على الجهاز، وتشغيله عبر صورة Docker ممنوع في بيئة هذا المسار. ما فُحص بدلاً منه: الملف يُقرأ كـYAML سليم عبر ruby، وعلاقات `needs` الثلاث صحيحة (`manifest: [image, version]` و`release: [binary, manifest, version]`).
* **`git merge main`:** `Already up to date` (لم يتقدم `main` منذ إنشاء الفرع).
* **`just check` كاملاً:** نجح (exit 0): `check-rules` (الاختبار الذاتي والفحص)، و`cargo fmt --check`، و`cargo clippy -D warnings`، و`cargo test --workspace` بلا فشل، و`npm run typecheck`، و`npm run lint`، و`vitest` (847 اختباراً ناجحاً)، و`npm run build`.
* **لم يُشغَّل (يحتاج وسماً حقيقياً على GitHub):** مهام الـworkflow نفسها، ودفع الصورة إلى ghcr.io، وإنشاء إصدار GitHub. لم يُدفع أي وسم ولم يُنشأ أي إصدار.

## افتراضات وأسئلة مفتوحة
* الخطوة الواحدة التي طلبها ملف المسار وُضعت في مهمة مستقلة `version`، لأن `manifest` و`release` مهمتان منفصلتان ومخرجات الخطوات لا تعبر بين المهام. الكلفة: مشغّل واحد إضافي لثوانٍ معدودة.
* الشرط `*-*` على الوسم كاملاً. وسم فيه `+metadata` وشرطة بعده (`v1.0.0+a-b`) سيُعدّ إصداراً سابقاً خطأً، لكن Docker لا يقبل `+` في وسم الصورة أصلاً، فهذا الوسم يفشل في البناء قبل أي أثر، ولم أضف تعقيداً له.
* GitHub يعلّم "Latest" على أحدث إصدار غير سابق تلقائياً، فلا حاجة إلى `--latest=false` مع `--prerelease`.
* أول وسم سابق (`v2.0.0-beta.1`) هو أول اختبار حقيقي للمنطق على GitHub؛ يُنصح المدير بمراجعة وسوم الصورة وعلامة الإصدار بعده.
* ملاحظة إجراء: بعد نجاح `just check` الأول دمجتُ `main` مرة ثانية قبل الدمج الذاتي، فأدخل `web-i18n-tail` (واجهة فقط، 10 ملفات) ثم تم `--ff-only` قبل إعادة الفحص. أعدتُ `just check` كاملاً بعد الدمج على الحالة نفسها التي صارت عليها `main` (`f4501c6`) فنجح (exit 0). كان ينبغي إعادته قبل الدمج لا بعده.
