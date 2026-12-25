# تقرير مسار server-213: خادم 2.13

الفرع `track/server-213`. ثلاثة أشياء في الخادم: تغيير المستخدم كلمة مروره، والتكديس وخط الهدف في الرسوم، ونسخ لوحة. لا واجهة فيه، ولا يُدمج في `main` وحده.

## ما تغيّر

**تغيير كلمة المرور**

- `crates/bi-server/src/routes/me/password.rs`: المسار `PUT /me/password`.
- `crates/bi-server/src/routes/me/password/tests.rs`: اختباراته.
- `crates/bi-server/src/routes/me.rs`: تعريف الوحدة.
- `crates/bi-server/src/routes/mod.rs`: سطر المسار.
- `crates/bi-server/src/auth/mod.rs`: `has_password` في رد الدخول و`/auth/me`.
- `crates/bi-server/src/auth/signin.rs`: الدخول يعيد قراءة التجزئة تحت القفل، فدخولٌ سبقه تغيير الكلمة لا يفتح جلسة.
- `crates/bi-store/src/repos/users.rs`: استبدال التجزئة في معاملة واحدة وإنهاء الجلسات الأخرى.

**خيارات الرسم**

- `crates/bi-store/src/json_fields.rs`: الحقل `stack`.
- `crates/bi-store/src/widget_rules.rs`: قواعد `goal` و`stack`.
- `crates/bi-store/tests/widget_rules.rs`: اختبارات القواعد.
- `crates/bi-server/src/routes/visual_config_tests.rs` و`visual_config_tests/goal_and_stack.rs`: عقد المسار. الاختبار الذي كان يرفض `goal` خارج `progress` حلّ محله اختبار العقد الجديد.
- `tools/metabase-import/src/export.rs`: التمييز بين إعداد محفوظ بقيمة `null` وإعداد غائب.
- `tools/metabase-import/src/charts.rs`: نقل التكديس وخط الهدف.

**نسخ اللوحة**

- `crates/bi-server/src/routes/admin/dashboards/copy.rs`: الفحص ثم الكتابة.
- `crates/bi-server/src/routes/admin/dashboards/copy/tests.rs` و`copy/tests/rights.rs`: اختبارات النسخ والصلاحيات.
- `crates/bi-server/src/routes/admin/dashboards.rs`: تعريف الوحدة.
- `crates/bi-server/src/routes/admin/mod.rs`: سطر المسار وقائمة مسارات البناء.
- `crates/bi-server/src/routes/build.rs`: قراءة صلاحيات المحتوى المحفوظة للطلب.
- `crates/bi-server/src/routes/admin/widgets.rs` و`widgets/place.rs` و`widgets/build.rs`: إتاحة فحوص قائمة.
- `crates/bi-server/src/routes/catalog/placement.rs` و`placement/access.rs` و`placement/copy.rs`: فحص بطاقة المقياس عند النسخ.
- `crates/bi-server/src/routes/catalog/placement/copy/tests.rs` و`placement/tests.rs`: اختباراتها ومساعداتها.
- `crates/bi-store/src/repos/dashboards/copy.rs` و`repos/dashboards.rs`: قراءة محتوى اللوحة وكتابته.
- `crates/bi-store/src/repos/tabs.rs` و`repos/widgets/mod.rs`: القراءة داخل المعاملة.
- `crates/bi-store/src/repos/catalog/metrics.rs` و`metrics/placements.rs`: وضع المقياس في مكان محدد.

**العقد والوثائق**

- `crates/bi-server/src/error.rs`: `wrong_password` و`copy_not_allowed`.
- `frontend/src/i18n/ar.json` و`en.json`: ترجمة الرمزين.
- `frontend/src/api/types.ts`: `has_password` و`stack`.
- `PROJECT_PLAN.md`: سطور المسارات والعقد.
- `docs/tracks/server-213.md`: من ينسخ، وقفل اللوحة، وقائمة الملفات، بطلب المدير.

## الفحوص

| الفحص | النتيجة |
| --- | --- |
| `cargo fmt --all` | طُبّق قبل كل commit |
| `cargo test -p bi-server --bin mijhar` | 1440 ناجحًا و0 فاشل، على الشجرة النهائية |
| `cargo test -p bi-store --test widget_rules` | 13 ناجحًا |
| `cargo test -p metabase-import charts` | 34 و1 و1 ناجحة |
| `scripts/check-rules.sh` و`--self-test` | ناجحان |
| `cargo clippy --workspace --all-targets -- -D warnings` | نظيف على الجهاز بعد الجزأين الأولين. لم يُشغَّل بعد الجزء الثالث |
| `cargo test --workspace` و`npm run typecheck` و`lint` و`build` | لم تُشغَّل على الجهاز |
| GitHub على `3a1e0993` | نجح `fmt` و`clippy` ومهمة الواجهة ومهمتا المكدس. فشل اختبار Rust واحد يصف العقد القديم للهدف، وصُحّح بعده |

الـcommits التي بعد `3a1e0993` لم تمر على GitHub وقت كتابة التقرير. لا مراجعة تصميم، لأن لا تغيير مرئيًا.

## إثبات الاختبارات

أُزيل كل شرط مما يلي مؤقتًا ففشل اختباره، ثم أُعيد:

- **كلمة المرور:** شرط التجزئة المخزّنة، وملكية الجلسة، وإنهاء الجلسات، وعدّاد المحاولات، وتصفيره بعد النجاح، وفحص طول الكلمة، وإعادة قراءة التجزئة عند الدخول.
- **الرسوم:** عمودان للتكديس، واستثناء الخطوط، ورفض الهدف مع `percent`، ورفض هدف بعمود، وموجبية الهدف، وفحص التكديس في النقل، وشرط `show_goal`، وإزالة `Stacking` من التقرير.

- **النسخ:** رمز `copy_not_allowed`، والبناء في مجلد الأصل وفي المقصد، ورؤية محتوى اللوحة، والعنوان الفارغ، واستعلام قيم الفلتر، ومنع الفلاتر المترابطة على محتوى محمي، واستعلام فلتر السؤال، ورؤية مجلد السؤال واستخدام قاعدته، وحق التأليف وحق SQL على بطاقة خاصة، و`rows_sql`، والعمود المحسوب، ومطابقة SQL المولَّد، ووقف المصدر على المدير، وتغيّر اللوحة بعد الفحص، ورقم الصلاحيات، وكل شيء أو لا شيء، ومكان البطاقة، وأرقام التبويبات الجديدة، والإشارة إلى السؤال المحفوظ، ومقارنة فلاتر السؤال.
- **بطاقة المقياس:** مكانها، والمقياس الموقوف `409`، وصلاحية وضعه، وإعادة فحص مصدره.
- **العقد:** `has_password`، و`409` لمن لا كلمة له، و`422` بدل `401`، وإلزام الهدف في `progress`، وأنواع خط الهدف والتكديس، وغياب `stack` من JSON، ومساحة Metabase المكدّسة افتراضًا، و`null` المحفوظ، وذكر الهدف المتروك.

حالتان لم يلتقطهما الاختبار أول مرة (البناء في المقصد، واستخدام قاعدة السؤال)، فشُدّد الاختباران ثم فشلا بإزالة الشرط.

بلا إثبات بالإزالة: فحص مستويات الجدول المحوري في النسخ (يحتاج مصدرًا حيًا)، ووقف المدير على مصدر مقياس، وأن لا استعلام مصدر أثناء القفل (بنية الكود)، وسطر السجل.

## افتراضات

- خط الهدف في الرسوم أكبر من صفر، كهدف `progress`.
- من ينسخ بطاقة على قاعدة معطّلة وهو غير مدير يأخذ `project_inactive`.
- النسخ لا يعيد فحص ملاءمة الفلتر لبطاقة المقياس، فالارتباط يُنسخ كما هو.

## للمسار الذي يبني الواجهة

- محرر البطاقة الحالي (`typeConfig.ts`) يُسقط `stack` و`goal` الرسم عند حفظ بطاقة.
- إصدار أقدم لا يقرأ بطاقة محفوظة بـ`stack` (`deny_unknown_fields`)، وهذا يهم الرجوع إلى إصدار سابق.
- المفتاحان الجديدان في العربية والإنجليزية وحدهما.

## أسئلة مفتوحة

- هل يُمنع تغيير كلمة المرور حين يوقف المدير الدخول بالكلمة؟ ملف المسار لا يذكر ذلك، والمسار لا يمنعه.
