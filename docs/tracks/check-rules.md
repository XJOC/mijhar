# المسار: check-rules

| | |
| --- | --- |
| المرحلة | أدوات (خارج مراحل المنتج) |
| الفرع | `track/check-rules` |
| الـworktree | `/Users/omar/Desktop/OmarProjects/mijhar-wt/check-rules` |
| يعتمد على | لا شيء |

## الهدف
قواعد AGENTS.md المكتوبة نصاً فقط تصير فحوصاً تُفشل `just check`، حتى لا يعتمد توحيد الكود على مراجعة بشرية. ومعه إعدادان يصغّران مجلد البناء وقت التطوير.

## الملفات المسموح تعديلها
* `scripts/check-rules.sh` و`scripts/approved-deps.txt` (جديدان)
* `scripts/mem-check.sh`
* `justfile`
* `clippy.toml`
* `frontend/eslint.config.js`
* `Cargo.toml` في الجذر: قسم `[workspace.lints.clippy]` وقسم `[profile.dev]` فقط. لا تلمس `[workspace.dependencies]`.

**لا تعدّل أي كود منتج** (`crates/**/src` و`frontend/src`). إن خالف كود موجود قاعدة جديدة، لا تصلحه ولا تستثنه: اكتب المخالفة في التقرير بالملف والسطر، والمدير يقرر.

## قواعد خاصة بالمسار
* لا مكتبة جديدة ولا أداة تُثبَّت. السكربت `bash` يعمل على macOS (bash 3.2) وLinux بأدوات النظام وحدها (`grep` و`awk` و`sed` و`find` و`git`)، بلا `jq` ولا `rg`.
* السكربت يفحص الملفات التي يتتبعها git فقط (`git ls-files`).
* كل مخالفة تُطبع بصيغة `الملف:السطر: القاعدة`، والسكربت يكمل ليجمع الكل ثم يخرج برمز غير الصفر.
* ما يستطيعه Clippy أو ESLint يُفرض بهما، لا بالسكربت. لا تكرر قاعدة يفرضها أحدهما أصلاً (مثل `any` و`@ts-ignore` في `tseslint.configs.strict`): تحقق أولاً.

## الشرائح (commit لكل شريحة على الأقل)

### 1. حدود الحجم عبر أدوات الفحص الموجودة
* Clippy: `too_many_lines = "deny"` مع `too-many-lines-threshold = 60` في `clippy.toml`. الاختبارات مستثناة إن أتاح Clippy ذلك؛ إن لم يتح، اذكره في التقرير.
* ESLint: `max-lines` بحد 350 و`max-lines-per-function` بحد 60، بلا عدّ الأسطر الفارغة والتعليقات.

### 2. `scripts/check-rules.sh`
القواعد:
1. ملف Rust يتجاوز كوده غير الاختباري 350 سطراً (ما قبل `#[cfg(test)]`؛ ملفات `tests/` و`examples/` مستثناة).
2. كل مكتبة في `[workspace.dependencies]` وفي `dependencies` و`devDependencies` بـ`frontend/package.json` موجودة في `scripts/approved-deps.txt`. املأ الملف من القسم 3 في `PROJECT_PLAN.md` ومما هو مستعمل الآن، واكتب في أوله أن إضافة سطر تتطلب سطر موافقة في القسم 3.
3. كل اعتماد في `crates/*/Cargo.toml` بصيغة `workspace = true`، حتى لا تدخل مكتبة من خارج القائمة.
4. `#[allow(` أو `#![allow(` بلا تعليق في السطر السابق، و`eslint-disable` بلا سبب مكتوب بعده.
5. داخل `crates/bi-engine/src`: `fetch_all` و`serde_json::Value`.
6. `println!` و`eprintln!` و`dbg!` في كود غير اختباري، إلا ملفاً واحداً لإخراج CLI يُسمّى في أول السكربت.
7. محارف الاتجاه غير المرئية في أي ملف نصي: U+200E وU+200F وU+061C وU+202A إلى U+202E وU+2066 إلى U+2069.
8. ملف `.env` أو مفتاح خاص متتبَّع في git (`.env.example` مسموح).

### 3. الربط والبرهان
* `just check` يشغّل `check-rules` أولاً.
* `scripts/check-rules.sh --self-test`: ينشئ في مجلد مؤقت ملفاً مخالفاً لكل قاعدة، ويتأكد أن السكربت يفشل عليه ويمر على مجلد نظيف. `just check` يشغّله.

### 4. حجم مجلد البناء
* `[profile.dev]` في `Cargo.toml`: `debug = 0`، مع تعليق يشرح السبب (معلومات التنقيح تضاعف حجم `target/`، والمشروع يُفحص بالاختبارات لا بالمنقّح).
* `scripts/mem-check.sh` يسأل cargo عن مجلد البناء (`cargo metadata`) بدل افتراض `target/`، حتى يعمل حين تتشارك الـworktrees مجلد بناء واحداً.

## شرط القبول
* `just check` يمر في الـworktree (شغّل `cd frontend && npm ci` مرة واحدة قبله)، أو يفشل فقط بمخالفات في كود موجود مذكورة كلها في التقرير.
* `scripts/check-rules.sh --self-test` يمر.
* `just mem 5` يمر مع `CARGO_TARGET_DIR` مضبوطاً على مجلد خارج الـworktree.
* التقرير يذكر حجم `target/debug` قبل `debug = 0` وبعده (بناء نظيف).
* تقرير الإغلاق حسب AGENTS.md، القسم و-11.
