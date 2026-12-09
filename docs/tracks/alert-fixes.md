# المسار: alert-fixes

| | |
| --- | --- |
| المرحلة | الإصدار الثاني: إصلاحات ظهرت من بناء التقارير ونقلها (الخطة 2.29) |
| الفرع | `track/alert-fixes` |
| الـworktree | `../mijhar-wt/alert-fixes` |
| يعتمد على | `main` بعد دمج `alert-reports-web` و`alert-import` |
| يعمل بالتوازي مع | `split-core` و`role-store` من محادثتين أخريين |

## الشرائح (اختبار فاشل أولاً حيث يُختبر)
1. **فلتر محفوظ لم يعد في اللوحة** (الخطة 2.29): تقرير أو تنبيه فيه قيمة لفلتر لا تعرّفه لوحته. اليوم يفشل بـ`invalid_input` على كل بطاقة بلا سبب واضح (`query/filters.rs` `variables`). المطلوب: التشغيل المجدول واليدوي والمعاينة والتجربة تفشل برمز `saved_filter_missing` (422)، بلا قراءة أي بطاقة وبلا إعادة محاولة وبلا إرسال. دالة واحدة يستعملها التقرير والتنبيه، قبل `resolve_relative`. سطر `errors.saved_filter_missing` في `ar.json` و`en.json` يقول ماذا يفعل المدير (يفتحه ويحفظه من جديد)، ويظهر في تفاصيل التقرير والتنبيه كغيره من الأسباب.
2. **إشارة التوقيت في شاشات التنبيهات:** `+03:00` داخل النص العربي قد تنتقل إشارتها. اعزلها بعنصر `<bdi>` أو بما استُعمل في شاشات التقارير، لا بمحارف اتجاه خفية.
3. **تقرير أداة النقل** يسمّي كل اشتراك فيه "لا ترسل إن كانت النتائج فارغة" أو مرفقات CSV أو Excel، لأنها لا تُنقل. الاختبار بعينات مكتوبة يدوياً.
4. **`docs/deploy/metabase.md`:** التنبيهات والاشتراكات تُنقل موقوفة، والتصدير والتقرير يحويان عناوين بريد المستلمين، وحساب Metabase غير المدير يرى تنبيهاته واشتراكاته وحده فيحتاج حساب مدير، وأمر التصدير والنقل.

## الأداء
* لا استعلام إضافي: فحص الأسماء في الذاكرة على فلاتر اللوحة المحمّلة أصلاً.

## الملفات المسموح تعديلها
* `crates/bi-server/src/{query,reports,alerts,error*,routes/admin/schedules,routes/admin/alerts}/**` وملف تعريف `AppError`.
* `frontend/src/features/admin/alerts/**` و`frontend/src/features/mail/**` و`frontend/src/i18n/{ar,en}.json`.
* `tools/metabase-import/src/**` و`tools/metabase-import/tests/**`: التقرير وحده.
* `docs/deploy/metabase.md` و`docs/reports/alert-fixes.md`.

`split-core` يعدّل الخادم والواجهة وأداة النقل الآن: ابقَ ضيقاً، وإن دُمج قبلك فأبقِ سطور الطرفين.

**الممنوع:** لا ترحيل، ولا مكتبة، ولا تقرأ `target/metabase-export`.

## الفحوص
* `export CARGO_TARGET_DIR="$PWD/target"`، و`just check` كاملاً.
* الاختبارات الحية: `MYSQL_PORT=33561 MARIADB_PORT=33562 POSTGRES_PORT=33563 COMPOSE_PROJECT_NAME=mijhar-alert-fixes scripts/test-db.sh -- reports alerts schedules`.
* لا `just mem`: لا يمس تشغيل البطاقة من اللوحة.

## الإغلاق
كما في `AGENTS.md` البند و: التقرير بالعربية، ثم `git merge main`، ثم `just check`، ثم `--ff-only`، ثم حذف `target/` وحاوياتك.
