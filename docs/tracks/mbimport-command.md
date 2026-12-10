# المسار: mbimport-command

| | |
| --- | --- |
| المرحلة | 2.35: النقل من Metabase بأمر واحد |
| الفرع | `track/mbimport-command` |
| الـworktree | `../mijhar-wt/mbimport-command` |
| يعتمد على | `main`، ودمج `question-import` قبل ربط الأمر (يعدّل الأداة نفسها) |
| البناء | `export CARGO_TARGET_DIR="$PWD/target"` |
| المنافذ | الخادم 8311 إلى 8314، وMySQL المؤقتة 33651 إلى 33659 |

## اقرأ أولاً
`AGENTS.md`. العقد: `PROJECT_PLAN.md` القسم 0 (2.35) والقسم 7 (البند 18). و`scripts/metabase-export.sh` و`metabase-export.jq` و`docs/deploy/metabase.md`.

**لا تفتح `target/metabase-export` أبداً.** العينات اصطناعية.

## الشرائح (اختبار فاشل أولاً، وcommit لكل خطوة تعمل)
1. **الترشيح** (`tools/metabase-import/src/metabase/`): قواعد الحفظ والحذف، واختبار يقارنها بمخرج `jq` على الردود نفسها.
2. **الجلب:** العميل (العنوان، والمفتاح، ولا تحويلات، والحدود، والمهلات)، وقراءة المصفوفات عنصراً عنصراً، وكتابة المجلد المؤقت. بخادم Metabase وهمي في الاختبار.
3. **المكتبة:** `lib.rs` يستعمله `main.rs` القديم والبرنامج. لا تغيير في منطق النقل.
4. **الأمر** `mijhar import-metabase` وقراءة المفتاح، و`Dockerfile`.
5. **والخادم شغّال:** اختبار يمسك قفل الكتابة أثناء `--apply`، واختبار بالخادم يعمل.
6. **الوثائق:** `docs/deploy/metabase.md` يبدأ بـ"داخل Docker: أمر واحد"، و`install.md` يشير إليه.

## حدود الملفات
* `tools/metabase-import/**`.
* `crates/bi-server/src/main.rs` و`cli.rs` وملف جديد للأمر، و`crates/bi-server/Cargo.toml`، واختبار جديد في `crates/bi-server/tests/`.
* `Cargo.toml` (سطر `reqwest`)، و`Cargo.lock`، و`Dockerfile`.
* `docs/deploy/metabase.md` و`install.md` (سطر إشارة)، و`docs/reports/mbimport-command.md`، و`docs/progress.md`.

## القبول
* `just check` و`just mem`.
* تجربة بصورة Docker بلا ملف إعدادات على خادم Metabase وهمي: التجربة لا تكتب، و`--apply` ينقل، والإعادة لا تكرر.
* مراجعة أمان دفاعية: تسرّب المفتاح، وSSRF، وحجم الردود.

## الإغلاق
`git merge main`، ثم `just check`، ثم `--ff-only` (لا push)، ثم احذف `target/` وحاوياتك وصورك وأوقف خوادمك.
