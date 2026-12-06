# قواعد العمل لوكلاء AI

> هذا الملف نسخة من القسم 4 في `PROJECT_PLAN.md`. الخطة هي المصدر: إن تغيّرت قاعدة، عدّل الخطة ثم انسخ القسم هنا.
> قبل أي مرحلة اقرأ `PROJECT_PLAN.md`؛ القسم 11 يحدد طريقة العمل. لا تُضف مكتبة خارج القسم 3.

## 4. دستور منع AI Slop

### أ. الكود والمعمارية
1. لا كود استباقي، ولا trait أو interface له تطبيق واحد، ولا خيار لم يُطلب.
2. ملف فوق ~350 سطراً أو دالة فوق ~60 سطراً تُقسَّم حسب المسؤولية.
3. تحويل صفوف MySQL، وفحص الصلاحيات، وبناء استجابات الخطأ، كل منها في مكان واحد. ابحث عن helper موجود قبل كتابة جديد.
4. التعليقات تشرح "لماذا" لا "ماذا"، وبلا أرقام مهام.

### ب. Rust (Zero Panic)
```toml
[workspace.lints.clippy]
unwrap_used = "deny"
expect_used = "deny"
panic = "deny"
todo = "deny"
unimplemented = "deny"
dbg_macro = "deny"
```
* القواعد أعلاه لكود الإنتاج. داخل الاختبارات يُسمح بـ`unwrap` و`expect` و`panic` (`clippy.toml`)، لأن الاختبار يفشل بالـpanic أصلاً.
* `AppError` في الويب و`EngineError` في المحرك (`thiserror`)، مع رموز HTTP واضحة، وبلا تفاصيل داخلية للمستخدم.
* لا `clone()` لإسكات المترجم، ولا `#[allow(...)]` بلا تعليق يبرره.
* اختبار صريح لكل أنواع MySQL الشائعة: `INT`, `BIGINT UNSIGNED`, `DECIMAL`, `DOUBLE`, `TINYINT(1)`, `VARCHAR`, `TEXT`, `DATE`, `DATETIME`, `TIMESTAMP`, `JSON`, `BIT`, `NULL`.
* لا يُسجَّل في السجل سر أو رابط اتصال أو token أبداً.
* **حقول JSON في SQLite** (`filters_json` و`visual_config_json`) تُقرأ وتُكتب عبر `struct` بـ`serde` مع `deny_unknown_fields`، ويُرفض الحفظ إن لم تتطابق.

### ج. الواجهة
1. لا `any` ولا `@ts-ignore`. أنواع الـAPI مطابقة لهياكل Rust.
2. الألوان والمسافات والخطوط في ملف tokens واحد.
3. كل شاشة وبطاقة تعالج 4 حالات: التحميل (Skeleton)، والفارغ، والخطأ مع زر إعادة، والبيانات.
4. لا بيانات وهمية بعد ربط الـAPI.
5. الخصائص المنطقية يفرضها ESLint: صنف مثل `ml-2` أو `text-left` داخل `className` يُفشل `npm run lint`.

### د. بوابة الجودة قبل إغلاق أي مهمة
* `cargo fmt --all -- --check`
* `cargo clippy --workspace --all-targets -- -D warnings`
* `cargo test --workspace`
* `npm run typecheck` و`npm run lint` و`npm run build`
* الأمر `just check` يشغّلها كلها.

### هـ. الذاكرة
1. لا `fetch_all` على قواعد المشاريع. الصفوف تُقرأ واحداً واحداً (`fetch`) وتُكتب مباشرة في مخزن الإخراج. لا `serde_json::Value` لكل خلية، ولا `Vec` من الصفوف.
2. كل مخزن أو كاش أو قائمة انتظار له حد مكتوب، بالبايت أو بالعدد.
3. لا خيوط ولا runtime إضافي. خيطا العمل في `main.rs` يكفيان.
4. أي مهمة تمس مسار الاستعلام تمرّ بـ`just mem` قبل إغلاقها.
