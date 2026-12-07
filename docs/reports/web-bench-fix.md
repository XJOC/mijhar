# تقرير إغلاق: web-bench-fix

## الخلاصة
* محرر البطاقة (بطاقة جديدة وبطاقة موجودة) صار بلا عمود الشجرة فوق 760px، فيأخذ عرض الشاشة كاملاً تحت الشريط العلوي. اللوحة ومحرر اللوحة وبقية الصفحات باقية بشجرتها، ودرج الجوال يفتح كما كان.
* الاستعلام لا يلتف في أي مقاس. السطر الطويل يمرّر أفقياً داخل المحرر، باللمس أيضاً.

## الملفات
* `frontend/src/features/workspace/pageLayout.ts` (جديد): دالة صافية تقرر من المسار شكل الصفحة: `fullBleed` (بلا حشو) و`treeless` (بلا عمود الشجرة). حلّت محل ثلاثة `useMatch` في `AppLayout`.
* `frontend/src/features/workspace/pageLayout.test.ts` (جديد): يخفي الشجرة لمساري المحرر، ولا يخفيها للوحة ولا لمحرر اللوحة ولا لصفحات أخرى.
* `frontend/src/components/AppLayout.tsx`: يقرأ `pageLayout`. حين تُخفى الشجرة تصير الشبكة عموداً واحداً، ويمرّر `drawerOnly` إلى الشريط الجانبي.
* `frontend/src/features/workspace/Sidebar.tsx`: خاصية `drawerOnly` تضيف `phone:hidden`، فيختفي العمود فوق 760px ويبقى الدرج في الجوال.
* `frontend/src/features/editor/sqlEditorSetup.ts`: حذف `EditorView.lineWrapping`.
* `docs/reports/web-bench-fix/`: ست صور قبل وبعد.

## الـcommits
* `feat(web/layout): drop the tree column on the card editor above 760px`
* `fix(web/editor): scroll long SQL lines instead of wrapping them`

## الفحوص
* `just check` (بعد `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import` في المجلد المشترك): النتيجة في القسم الأخير أدناه.
* كاشف Impeccable: `.claude/skills/impeccable/scripts/impeccable detect --json frontend/src` أعاد `[]`.
* `just mem`: لم يُشغَّل. المسار لا يمس مسار الاستعلام في الخادم.

## التحقق البصري

### البيئة
* MySQL 8.4 من `scripts/test-db.compose.yml`، باسم compose `mijhar-benchfix-db`.
* قاعدة `shop` فيها جدول `orders` (9000 صف) ومستخدم `reader` بصلاحية `SELECT`.
* لوحة "مبيعات الشهر" بخمس بطاقات: خطي 3×2، وأعمدة 1×2، ومؤشران 1×1، وجدول بعرض 4. ولوحة ثانية "العملاء" فارغة حتى تظهر الشجرة بأكثر من عنصر.
* الالتقاط بسكربت CDP مؤقت خارج المستودع على Chrome المثبت (headless)، بالوضع الداكن.
* صور "قبل" أُخذت من نفس الـworktree بعد استرجاع الملفات الثلاثة من `main` مؤقتاً، ثم أُعيدت.

### المنافذ: تغيّرت عن ملف المسار
مسار `web-last` يعمل الآن على المنافذ نفسها التي حددها ملف هذا المسار: 33231 لـMySQL، و8098 للخادم، و5188 للواجهة. لم ألمس عملياته، واستعملت بدلها:
* MySQL على 33232.
* الخادم على `127.0.0.1:8099`، مع `PUBLIC_URL=http://web-bench-fix.localhost:5189`.
* Vite على 5189.

### الصور (`docs/reports/web-bench-fix/`، كلها تحت 160 KB)
* `existing-dark-1440-before.png` و`-after.png`: المحرر على بطاقة موجودة.
* `phone-sql-dark-390-before.png` و`-after.png`: الجوال والاستعلام مفتوح.
* `dashboard-dark-1440-before.png` و`-after.png`: اللوحة، وشجرتها باقية.

### القياسات من الصفحة
| | قبل | بعد |
| --- | --- | --- |
| محرر بطاقة موجودة 1440: الشجرة / عرض `main` | 240px / 1200px | مخفية / 1440px |
| محرر بطاقة جديدة 1440 | 240px / 1200px | مخفية / 1440px |
| محرر اللوحة 1440 | 240px / 1200px | 240px / 1200px |
| اللوحة 1440 | 240px / 1200px | 240px / 1200px |
| الجوال 390: عرض محتوى المحرر / عرضه الظاهر | 360 / 360 (يلتف) | 1541 / 360 |
| الجوال: سحب بإصبع 300px على المحرر | لا شيء يتحرك | المحرر يتحرك 301px، والصفحة لا تتحرك أفقياً |
| الجوال: زر القائمة | الدرج يفتح | الدرج يفتح |

السحب في الجوال نُفّذ بـ`Input.synthesizeScrollGesture` من نوع `touch` مع محاكاة اللمس، لا بتغيير `scrollLeft` مباشرة.

## الافتراضات والأسئلة المفتوحة
1. **محرر اللوحة** (`/admin/dashboards/:id`) أبقيته بالشجرة وبالحشو كما كان، حسب ملف المسار.
2. **تعارض المنافذ:** ملفا `web-last` و`web-bench-fix` يحددان المنافذ نفسها. أقترح أن يخصص المدير لكل مسار منافذ مختلفة حين يعمل مساران معاً.
3. **بيانات التجربة:** أول تعبئة للمدن مرّت عبر عميل `mysql` بترميز latin1 فظهرت الأسماء مشوّهة. صُححت بـ`utf8mb4` قبل التقاط الصور النهائية. هذا خطأ في سكربت التعبئة، لا في المنتج.

## نتيجة `just check`
نجح كاملاً (رمز الخروج 0)، قبل `git merge main` الأخير:
* `check-rules --self-test` و`check-rules`: OK.
* `cargo fmt --all -- --check` و`cargo clippy --workspace --all-targets -- -D warnings`: بلا تحذير.
* `cargo test --workspace`: 392 نجح، 0 فشل.
* `npm run typecheck` و`npm run lint`: بلا خطأ.
* `npm run test`: 41 ملفاً، 275 اختباراً، كلها نجحت.
* `npm run build`: نجح.

`main` لم يتقدم بعد بداية الفحص، فلم يلزم فحص ثانٍ بعد الدمج.
