# تقرير تسليم صلاحيات الحقول لمجهر ٢٫١١٫٠

يدمج المسار حماية تسليم المحتوى والتصفّح المحدود ومعاينة الصلاحيات وتأكيدها. يبدأ من `2279f987` ويستكمل التخزين وقرارات التأليف السابقة على الفرع الرئيسي. تشمل القواعد الدائمة بساطة المهمة ووضوح الإجراء وإلزام قبول التصميم من مراجع مستقل. يفصّل [ملف المسار](../tracks/field-delivery.md) حدود كل مساهمة.

## حدود الاستخدام

- تبقى حماية المصدر مطفأة بعد الترقية. يختار المدير مصدرًا مؤهلًا على MySQL 8 أو MariaDB 11، يحدّد لكل دور غير إداري منع الوصول أو الأعمدة المختارة أو الكل، يراجع الأثر كاملًا ثم يؤكد. لا تفعيل على PostgreSQL أو SQLite.
- اختيار أعمدة يتيح التصفح وCSV في جدول أساسي واحد. كل صفوفه وقيم الأعمدة المسموحة كاملة، بما فيها JSON. الاختيار لا يمنح SQL أو التأليف أو المساعد أو التقارير. يحتاج الوصول للمحتوى المحمي إلى أهلية المجلد والنطاق الكامل في كل تبعية.
- ضبط تغييرات البنية والاتصال شرط تشغيل. يمكن استبدال عمود بمثيل له الاسم والنوع نفسيهما. يلزم تعليق المصدر قبل أي تغيير من هذا النوع ثم إعادة المراجعة. راجع [التشغيل](../deploy/fields.md) و[الاسترجاع](../deploy/backup.md). لم نفعّل على مصدر حقيقي أو نرقّ تثبيت المالك.
- اقتصرت جميع العينات على بيانات مولّدة. شُغّل المتصفح دون واجهة بجلسات معزولة مع اعتراض الطلبات. تحاكي قياسات ٢٠٠٪ تقليص نافذة العرض ومضاعفة الكثافة. لا تثبت اختبارات التكامل سلوك موصّل خارجي أو وصول بريد فعلي.
- تصف تقارير الفحص المبكرة ما سبَق الإصلاح. يُقرأ [تدقيق القبول](field-acceptance-recheck.md) مع سجل التشغيل أدناه، وكذلك [القنوات](field-channel-verification.md) و[العميل](field-client-check.md) و[التأكيد](field-commit-check.md) و[أثر الحفظ](field-impact-check.md).

## تصميم الشاشات

المرجع [إجراء المراجعة](../design/review.md). اعتمدنا شاشةً بمهمة واحدة، وضوح الفعل الرئيس، وأهداف لمس مريحة، والإبقاء على أثر الصلاحية ظاهرًا. تُظهر الأدلة العربية والإنجليزية في المظهرين مع الجوال والحاسوب وإعادة التدفق والتنقل بلوحة المفاتيح. صور الاختبار خارج الحزمة.

- [نموذج الحقول وربط المساعد](design-review-211.md) و[تغير الجلسة وقوائم القيم](design-access-211.md).
- [قاعدة البيانات والجدول وفتح السؤال](field-browse-design.md). ٧٦٨ سجلًا في ٦٤ تجربة، مع بقاء مراكز العناصر المركزة مرئية في ٤٤٨ لقطة. لوحظ قص طرف إطار إعادة المحاولة في العرض الأضيق.
- [اختيار الحقول ومراجعة الأثر والسحب](field-design-final.md). فُصل نطاق الصفحة الجديدة عند الانتقال، وقُرّب تحذير الجوال من الإجراء، وتغيّر موضع التركيز عند السحب. اختُبرت ١٦ تجربة بخمس عمليات للواحدة صُنعت استجاباتها محليًا. اختيرت قيمة القائمة الأصلية برمجيًا بعد بلوغها بالكيبورد.
- [إدارة الأدوار والمستخدمين والمصادر](field-roles-design.md) و[حجب ملف الربط أثناء فحص الجلسة](field-private-design.md).

## فحوص الإصدار


| الفحص | نتيجة التشغيل |
| --- | --- |
| قواعد الشفرة | اجتاز الفحص الذاتي، وفحص القواعد مرتين مع شريحة الواجهة الأخيرة. |
| Rust | نجح `cargo fmt --all -- --check` و`cargo clippy --workspace --all-targets -- -D warnings` و`cargo test --workspace`، بإجمالي ٢٤٠٩ اختبارات دون احتساب تشغيل عملية الترقية المتفرّعة مرتين. نجح Clippy الإضافي بميزات الاختبار الحي للمحرك والخادم. |
| الواجهة | نجح `just check` كاملًا. في الواجهة نجح `npm run typecheck` و`npm run lint` و`npm run test` و`npm run build`، ٢٦٤٧ اختبارًا في ٣٣٢ ملفًا. نجحت أيضًا اختبارات `ImportedPivot.test.tsx` الستة منفردة، وسجلّ `rare_charts` لبطاقات النقل. |
| المحركات | نجح `just test-db` على MySQL 8 وMariaDB 11 مع ١٦٧٨ اختبارًا لكل منهما، ثم ٣٧٨ على PostgreSQL 17. تشمل أرقام كل تشغيل الاختبارات المشتركة، ولا تُجمع للحصول على عدد فريد. لا حالات متجاهلة. |
| التكامل والتغليف | نجح ٢٧ اختبارًا لموصل المساعد وسجل الإصدارات وXZ، ونجح `node scripts/release-history.mjs --check` و`cargo metadata --locked`. أظهر تركيب ملاحظات تجريبية مع سجل ٢٫١٠٫٠ المنشور خمس إضافات و٦٢ قدرة إجمالًا. لم نستخدم أحجام العينة أو أزمنتها كأرقام إصدار. |
| استعلامات محلية | نجح `just mem` على macOS بقاعدة SQLite تجريبية من ٢٠٠ ألف صف. بعد ٢٢٦ طلبًا ودقيقة هدوء استقر الاستهلاك عند ١٣٫٥ ميغابايت. أعاد الملف التنفيذي `mijhar 2.11.0`. |
| الذاكرة على Linux | نجح `just mem-linux` على MySQL مولّدة. قياس ٢٢٦ طلبًا، بدء ١٣٫٤ وذروة ٨٢٫٦ وبعد هدوء ٦٠ ثانية ٤٣٫٩ ميغابايت من حد ٥٠. قِيس المسار نفسه قبل التعديل المرئي الأخير لإبراز رسالة حفظ الدور والعدّاد. هذه القياسات للحمل المحلي وتختلف عن قياس جاهزية حزمة النشر. |

شغّل المدير أوامر `just` مع `--no-dotenv` ببيانات مولّدة. اختبارات الاتصال المتوازي وتغييرات البنية عُزلت عن بعضها. ظهرت ستة رفضات متزامنة على MariaDB عند تداخل تشغيلين إضافيين، ولم تتكرر عند الفصل ثم في الفحص الكامل. عالجنا قيمة عرض ناقصة في بيانات الترقية، ومشكلات اختبارات الأنواع والترجمة، وفشل محاولة بناء داخل البيئة المحدودة. تبيّن عيب حقيقي في إظهار ملف المساعد أثناء انتظار فحص المنحة. أُصلح في المدخلين مع التحقق من عدم إظهار الملف حتى عودة المنحة الصحيحة.

## أدلة القبول

تُقرأ أسماء الاختبارات والتفاصيل في [مصفوفة الأدلة](field-acceptance-matrix.md) و[إعادة التدقيق](field-acceptance-recheck.md). يقتصر القرار على حدود [الشريحة الأولى](../design/field-access.md#acceptance).

| الشروط | الدليل من التشغيل |
| --- | --- |
| ١–٢ | التثبيت والترقيات 022 و023 و025، إعادة الفتح مرتين ومقارنة البيانات وأثر وراثة المجلد والتأكيد، وحدود المدير ودور المجلد والحساب المعطّل والمصدر المتوقف. |
| ٣–٦ | ظهور الأسماء المسموحة في البحث والمخطط والإكمال، واختفاء الطرف المسحوب دون قفز. اختبارات الإسقاط والصفحات وCSV والأنواع والفراغ والمنع وتغيّر البنية جرت على المحركين. |
| ٧–٩ | رفض الاختيار المعيب والتأكيد القديم، وفوز مدير واحد فقط من جلستين ومنع إعادة الرمز. رفض التأليف المباشر والمحفوظ والمسودات والتعبيرات للمحدّد. |
| ١٠–١٢ | فحص المواضع والمجلد والاستعادة والقيم والتفاصيل وملفات التصدير والحجب أثناء البث ومع الكاش. حسبت اللوحة ١٥٠ و٧٠ من صفوف المثال للمؤهّل وحُجبت عن المحدّد. |
| ١٣ | رفض صفحة الرابط وتشغيله حتى بعد زوال التبعية، واختبارات إرسال محلية تثبت إلغاء التقرير والتنبيه والمحاولة المتأخرة دون قراءة أو إرسال. |
| ١٤ | انتهاء الإذن واستبداله وسحبه وإعادته، وحجب نتيجة قديمة بعد تبدل المنحة. اختبار النشر مع تغيّر المشاهدين وآثار سياسات الربط. |
| ١٥ | انقطاع حقيقي لفهرس الاختبار مع مفتاح صالح. نجاح السحب والتعليق محليًا، وتراجع كامل عند فشل تقليص المنح، وإعادة السحب وإبطال الجلسات والروابط قبل فتح النسخة المستعادة. |
| ١٦ | رفض تفعيل SQLite وPostgreSQL، وتحقق مخرجات السجل والاختبارات المرئية وأهداف الذاكرة. |

تؤرّخ هذه الوثيقة قبول النسخة محليًا. النشر ووسم الصورة وبصمات الملفات تتطلب أدلة مستقلة على التزام الإصدار نفسه، ولا تعني هذه الوثيقة تفعيل أي اتصال.

## سجل الملفات

تجمع القائمة مواضع التعديل والإضافة مقارنة بالفرع الرئيسي عند فتح المسار. يذكر كل سطر غرض التغيير ومجاله. تضم ملفات الاختبار أدلة السلوك في المجال نفسه.

| الملف | العمل | نطاق التغيير |
| --- | --- | --- |
| `AGENTS.md` | تعديل | تثبيت البساطة والوضوح والاعتماد البصري المستقل |
| `Cargo.lock` | تعديل | توحيد رقم حزم مساحة العمل عند ٢٫١١٫٠ |
| `Cargo.toml` | تعديل | توحيد رقم حزم مساحة العمل عند ٢٫١١٫٠ |
| `DESIGN.md` | تعديل | تثبيت البساطة والوضوح والاعتماد البصري المستقل |
| `PROJECT_PLAN.md` | تعديل | تثبيت البساطة والوضوح والاعتماد البصري المستقل |
| `README.ar.md` | تعديل | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد، ثم ربط التعليمات برقم النسخة المستهدفة |
| `README.md` | تعديل | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد، ثم ربط التعليمات برقم النسخة المستهدفة |
| `crates/bi-engine/src/explorer.rs` | تعديل | تجديد فحص الوصول عند المعاينة والاكتشاف، ثم تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/src/explorer/selected.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم اختبار تغيّر البنية ورفض الإسقاط قبل فتح المصدر |
| `crates/bi-engine/src/explorer/selected/catalog.rs` | إضافة | رفض اختلاف النوع أو ترتيب العمود عند التثبيت |
| `crates/bi-engine/src/explorer/selected/render.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/src/explorer/selected_tests.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم اختبار تغيّر البنية ورفض الإسقاط قبل فتح المصدر |
| `crates/bi-engine/src/mysql/mod.rs` | تعديل | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/src/mysql/projection.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم تخصيص وحدات الفحص للمحركات التجريبية فقط |
| `crates/bi-engine/src/mysql/projection/descriptor.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم رفض اختلاف النوع أو ترتيب العمود عند التثبيت |
| `crates/bi-engine/src/mysql/projection/descriptor/tests.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم رفض اختلاف النوع أو ترتيب العمود عند التثبيت |
| `crates/bi-engine/src/mysql/projection/live_locks.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم رفض اختلاف النوع أو ترتيب العمود عند التثبيت |
| `crates/bi-engine/src/mysql/projection/lock.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم رفض اختلاف النوع أو ترتيب العمود عند التثبيت |
| `crates/bi-engine/src/mysql/projection/metadata.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم رفض اختلاف النوع أو ترتيب العمود عند التثبيت |
| `crates/bi-engine/src/mysql/projection/metadata/choices.rs` | إضافة | رفض اختلاف النوع أو ترتيب العمود عند التثبيت |
| `crates/bi-engine/src/mysql/projection/metadata/columns.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم رفض اختلاف النوع أو ترتيب العمود عند التثبيت |
| `crates/bi-engine/src/mysql/projection/metadata/keys.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/src/mysql/projection/metadata/mariadb.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/src/mysql/projection/metadata/mysql8.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/src/mysql/projection/metadata/tests.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم رفض اختلاف النوع أو ترتيب العمود عند التثبيت |
| `crates/bi-engine/src/mysql/projection/pin_tests.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم رفض اختلاف النوع أو ترتيب العمود عند التثبيت |
| `crates/bi-engine/src/mysql/read.rs` | تعديل | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/src/mysql/read/projected.rs` | إضافة | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/src/source.rs` | تعديل | تعليق المصدر عند تغير وجهة الاتصال البيئية |
| `crates/bi-engine/tests/live_field_catalog.rs` | اختبار | رفض اختلاف النوع أو ترتيب العمود عند التثبيت، ثم تخصيص وحدات الفحص للمحركات التجريبية فقط |
| `crates/bi-engine/tests/live_projection.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم تخصيص وحدات الفحص للمحركات التجريبية فقط |
| `crates/bi-engine/tests/live_projection/common.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/tests/live_projection/format.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/tests/live_projection/types.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/tests/live_projection_drift.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم تخصيص وحدات الفحص للمحركات التجريبية فقط |
| `crates/bi-engine/tests/projection_drift/changes.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم |
| `crates/bi-engine/tests/projection_drift/setup.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم اختبار تغيّر البنية ورفض الإسقاط قبل فتح المصدر |
| `crates/bi-engine/tests/projection_drift/special.rs` | اختبار | تثبيت الأعمدة والتحقق من خصائصها قبل بث القيم، ثم اختبار تغيّر البنية ورفض الإسقاط قبل فتح المصدر |
| `crates/bi-server/src/alerts/draft.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/alerts/field_tests.rs` | اختبار | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/alerts/live_tests/mod.rs` | اختبار | إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/alerts/live_tests/protected.rs` | اختبار | إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/alerts/measure.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-server/src/alerts/run.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-server/src/alerts/tests.rs` | اختبار | إغلاق روابط النشر والبريد للمحتوى المحمي |
| `crates/bi-server/src/auth/access.rs` | تعديل | فرض أهلية العرض وإعادة التحقق أثناء البث، ثم معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/auth/admin_tests.rs` | اختبار | ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/auth/delivery_tests.rs` | اختبار | فرض أهلية العرض وإعادة التحقق أثناء البث |
| `crates/bi-server/src/auth/mod.rs` | تعديل | فرض أهلية العرض وإعادة التحقق أثناء البث، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/auth/session.rs` | تعديل | ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/mail/mod.rs` | تعديل | فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-server/src/mail/send.rs` | تعديل | فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-server/src/mail/tests.rs` | اختبار | فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-server/src/main.rs` | تعديل | تعليق المصدر عند تغير وجهة الاتصال البيئية |
| `crates/bi-server/src/origin.rs` | إضافة | تعليق المصدر عند تغير وجهة الاتصال البيئية |
| `crates/bi-server/src/origin/tests.rs` | اختبار | تعليق المصدر عند تغير وجهة الاتصال البيئية، ثم معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/origin/tests/environment.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/origin/tests/recovery.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/query/cache.rs` | تعديل | فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول، ثم الحفاظ على الاستجابات الصالحة عند تحرير محتوى مستقل |
| `crates/bi-server/src/query/cache/revision_tests.rs` | اختبار | فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول، ثم الحفاظ على الاستجابات الصالحة عند تحرير محتوى مستقل |
| `crates/bi-server/src/query/slot.rs` | تعديل | فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/rbac.rs` | تعديل | فرض أهلية العرض وإعادة التحقق أثناء البث، ثم حدود اختيار الحقول وفصل التصفح عن التأليف |
| `crates/bi-server/src/rbac/browse.rs` | إضافة | حدود اختيار الحقول وفصل التصفح عن التأليف، ثم تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/rbac/browse/projects.rs` | إضافة | حدود اختيار الحقول وفصل التصفح عن التأليف |
| `crates/bi-server/src/rbac/browse_tests.rs` | اختبار | حدود اختيار الحقول وفصل التصفح عن التأليف |
| `crates/bi-server/src/rbac/content.rs` | إضافة | فرض أهلية العرض وإعادة التحقق أثناء البث |
| `crates/bi-server/src/rbac/content_tests.rs` | اختبار | فرض أهلية العرض وإعادة التحقق أثناء البث |
| `crates/bi-server/src/reports/draft.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/reports/field_tests.rs` | اختبار | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/reports/field_tests/draft.rs` | اختبار | التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/reports/gather.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-server/src/reports/live_tests/mod.rs` | اختبار | فحص أهلية الإرسال عند التسليم وإعادة المحاولة، ثم إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/reports/live_tests/protected.rs` | اختبار | إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/reports/load.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي |
| `crates/bi-server/src/reports/run.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-server/src/reports/tests.rs` | اختبار | إغلاق روابط النشر والبريد للمحتوى المحمي |
| `crates/bi-server/src/routes/access.rs` | تعديل | فرض أهلية العرض وإعادة التحقق أثناء البث، ثم تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/admin/alerts/draft.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/routes/admin/alerts/mod.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/routes/admin/alerts/tests/authority.rs` | اختبار | ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/routes/admin/alerts/tests/mod.rs` | اختبار | إغلاق روابط النشر والبريد للمحتوى المحمي |
| `crates/bi-server/src/routes/admin/alerts/tests/protection.rs` | اختبار | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/routes/admin/arrangement.rs` | تعديل | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-server/src/routes/admin/assistant/audience.rs` | إضافة | ربط المشاركة والنشر بجمهور المجلد الفعلي، ثم إبطال جلسات المساعد القديمة وحماية إيصال النشر الصحيح |
| `crates/bi-server/src/routes/admin/assistant/grant.rs` | تعديل | ربط المشاركة والنشر بجمهور المجلد الفعلي |
| `crates/bi-server/src/routes/admin/assistant/grant_tests.rs` | اختبار | ربط المشاركة والنشر بجمهور المجلد الفعلي، ثم إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/routes/admin/assistant/grant_tests/stale.rs` | اختبار | إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/routes/admin/assistant/mod.rs` | تعديل | ربط المشاركة والنشر بجمهور المجلد الفعلي |
| `crates/bi-server/src/routes/admin/assistant/policy.rs` | تعديل | ربط المشاركة والنشر بجمهور المجلد الفعلي |
| `crates/bi-server/src/routes/admin/assistant/review.rs` | تعديل | ربط المشاركة والنشر بجمهور المجلد الفعلي، ثم إبطال جلسات المساعد القديمة وحماية إيصال النشر الصحيح |
| `crates/bi-server/src/routes/admin/assistant/review_tests.rs` | اختبار | ربط المشاركة والنشر بجمهور المجلد الفعلي، ثم إبطال جلسات المساعد القديمة وحماية إيصال النشر الصحيح |
| `crates/bi-server/src/routes/admin/dashboards.rs` | تعديل | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة، ثم تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-server/src/routes/admin/dashboards/move_tests.rs` | اختبار | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة |
| `crates/bi-server/src/routes/admin/draft_import.rs` | تعديل | ربط المشاركة والنشر بجمهور المجلد الفعلي |
| `crates/bi-server/src/routes/admin/draft_import/tests.rs` | اختبار | ربط المشاركة والنشر بجمهور المجلد الفعلي، ثم التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/admin/edit_reviews.rs` | تعديل | ربط المشاركة والنشر بجمهور المجلد الفعلي |
| `crates/bi-server/src/routes/admin/edit_reviews/field_tests.rs` | اختبار | إبطال جلسات المساعد القديمة وحماية إيصال النشر الصحيح |
| `crates/bi-server/src/routes/admin/edit_reviews/review.rs` | تعديل | ربط المشاركة والنشر بجمهور المجلد الفعلي، ثم فصل أقفال التحرير عن قرارات سحب الصلاحيات |
| `crates/bi-server/src/routes/admin/edit_reviews/tests.rs` | اختبار | ربط المشاركة والنشر بجمهور المجلد الفعلي، ثم إبطال جلسات المساعد القديمة وحماية إيصال النشر الصحيح |
| `crates/bi-server/src/routes/admin/fields.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا، ثم تخصيص وحدات الفحص للمحركات التجريبية فقط |
| `crates/bi-server/src/routes/admin/fields/catalog.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/catalog/tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/commit.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/impact.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/impact/audience.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/impact/channels.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/impact/channels/assistant.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/impact/channels/mail.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/impact/channels/tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/impact/dependencies.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/impact/fingerprint.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/impact/items.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/impact/tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/live_tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/live_tests/activation.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/live_tests/atomic.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/live_tests/channels.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/live_tests/channels/assistant.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/live_tests/channels/mail.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/live_tests/helpers.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/live_tests/local.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا، ثم اختبار التراجع والسحب عند الانقطاع والترقية من مخازن سابقة |
| `crates/bi-server/src/routes/admin/fields/live_tests/local/unreachable.rs` | اختبار | اختبار التراجع والسحب عند الانقطاع والترقية من مخازن سابقة |
| `crates/bi-server/src/routes/admin/fields/live_tests/pages.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/live_tests/pages/conditions.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/live_tests/pages/setup.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/live_tests/stale.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/model.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/model/tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/plan.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/plan/grants.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/plan/hash.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/plan/selection.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/plan/tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/requests.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/reviews.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/reviews/tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/revoke.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/revoke/remove.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/revoke/tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/snapshot.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/snapshot/body.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/snapshot/tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/write.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/write/assistant.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/write/channels.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/write/grants.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/fields/write/tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا، ثم اختبار التراجع والسحب عند الانقطاع والترقية من مخازن سابقة |
| `crates/bi-server/src/routes/admin/fields/write/tests/rollback.rs` | اختبار | اختبار التراجع والسحب عند الانقطاع والترقية من مخازن سابقة |
| `crates/bi-server/src/routes/admin/fields/write/verify.rs` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/folders.rs` | تعديل | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-server/src/routes/admin/layouts.rs` | تعديل | حماية المعاينة والحفظ الجماعي للتخطيطات |
| `crates/bi-server/src/routes/admin/layouts/access.rs` | إضافة | حماية المعاينة والحفظ الجماعي للتخطيطات |
| `crates/bi-server/src/routes/admin/layouts/field_tests.rs` | اختبار | حماية المعاينة والحفظ الجماعي للتخطيطات |
| `crates/bi-server/src/routes/admin/layouts/file.rs` | تعديل | حماية المعاينة والحفظ الجماعي للتخطيطات |
| `crates/bi-server/src/routes/admin/layouts/manual.rs` | تعديل | حماية المعاينة والحفظ الجماعي للتخطيطات |
| `crates/bi-server/src/routes/admin/layouts/tests.rs` | اختبار | حماية المعاينة والحفظ الجماعي للتخطيطات |
| `crates/bi-server/src/routes/admin/mod.rs` | تعديل | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/public_links.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/routes/admin/public_links_tests.rs` | اختبار | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/routes/admin/public_links_tests/authorization.rs` | اختبار | ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/routes/admin/questions.rs` | تعديل | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة، ثم التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/admin/questions/delivery.rs` | إضافة | التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/admin/questions/delivery_tests.rs` | اختبار | التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/admin/roles.rs` | تعديل | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/roles/tests.rs` | اختبار | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/admin/schedules/authorization_tests.rs` | اختبار | ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/routes/admin/schedules/draft.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/routes/admin/schedules/field_tests.rs` | اختبار | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/routes/admin/schedules/mod.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-server/src/routes/admin/tabs.rs` | تعديل | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-server/src/routes/admin/trash.rs` | تعديل | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة، ثم التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/admin/trash/tests/delivery.rs` | اختبار | التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/admin/trash/tests/list.rs` | اختبار | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة |
| `crates/bi-server/src/routes/admin/trash/tests/mod.rs` | اختبار | التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/admin/trash/tests/questions.rs` | اختبار | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة، ثم التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/admin/widgets.rs` | تعديل | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة، ثم التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/admin/widgets/build.rs` | تعديل | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة |
| `crates/bi-server/src/routes/admin/widgets/delivery_tests.rs` | اختبار | التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/admin/widgets/place.rs` | تعديل | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة، ثم تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-server/src/routes/admin/widgets/save.rs` | تعديل | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة، ثم التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/admin/widgets/tests.rs` | اختبار | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة |
| `crates/bi-server/src/routes/build.rs` | تعديل | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة، ثم فصل أقفال التحرير عن قرارات سحب الصلاحيات |
| `crates/bi-server/src/routes/build_tests/cards.rs` | اختبار | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة |
| `crates/bi-server/src/routes/build_tests/field_access.rs` | اختبار | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة، ثم التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/build_tests/field_access/expressions.rs` | اختبار | التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/build_tests/field_access/queries.rs` | اختبار | التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/build_tests/folders.rs` | اختبار | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة |
| `crates/bi-server/src/routes/build_tests/preview.rs` | اختبار | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-server/src/routes/build_tests/question_locks.rs` | اختبار | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة |
| `crates/bi-server/src/routes/build_tests/question_writes.rs` | اختبار | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة |
| `crates/bi-server/src/routes/build_tests/questions/suspended.rs` | اختبار | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة |
| `crates/bi-server/src/routes/dashboards.rs` | تعديل | ضبط تسليم النتائج والقيم والتصدير |
| `crates/bi-server/src/routes/drill.rs` | تعديل | ضبط تسليم النتائج والقيم والتصدير |
| `crates/bi-server/src/routes/drill_tests.rs` | اختبار | فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/explorer/discovery.rs` | إضافة | تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/explorer/discovery/tests.rs` | اختبار | تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/explorer/live_tests.rs` | اختبار | إثبات القراءة المسموحة ورفض المحجوبة عبر مسارات التصفح |
| `crates/bi-server/src/routes/explorer/live_tests/selected.rs` | اختبار | إثبات القراءة المسموحة ورفض المحجوبة عبر مسارات التصفح، ثم إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/routes/explorer/live_tests/selected/hidden.rs` | اختبار | إثبات القراءة المسموحة ورفض المحجوبة عبر مسارات التصفح |
| `crates/bi-server/src/routes/explorer/live_tests/selected/narrow.rs` | اختبار | إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/routes/explorer/live_tests/selected/revoke.rs` | اختبار | إثبات القراءة المسموحة ورفض المحجوبة عبر مسارات التصفح |
| `crates/bi-server/src/routes/explorer/live_tests/selected/views.rs` | اختبار | إثبات القراءة المسموحة ورفض المحجوبة عبر مسارات التصفح |
| `crates/bi-server/src/routes/explorer/mod.rs` | تعديل | فرض أهلية العرض وإعادة التحقق أثناء البث، ثم تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/explorer/names.rs` | تعديل | تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/explorer/params.rs` | تعديل | تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/explorer/revision_tests.rs` | اختبار | فرض أهلية العرض وإعادة التحقق أثناء البث، ثم تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/explorer/selected.rs` | إضافة | تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/explorer/selected/tests.rs` | اختبار | تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/explorer/tests.rs` | اختبار | إثبات القراءة المسموحة ورفض المحجوبة عبر مسارات التصفح |
| `crates/bi-server/src/routes/explorer/tests/selection.rs` | اختبار | إثبات القراءة المسموحة ورفض المحجوبة عبر مسارات التصفح |
| `crates/bi-server/src/routes/explorer/tests/selection/delayed.rs` | اختبار | إثبات القراءة المسموحة ورفض المحجوبة عبر مسارات التصفح |
| `crates/bi-server/src/routes/explorer/tests/selection/invalid.rs` | اختبار | إثبات القراءة المسموحة ورفض المحجوبة عبر مسارات التصفح |
| `crates/bi-server/src/routes/export/cards.rs` | تعديل | ضبط تسليم النتائج والقيم والتصدير |
| `crates/bi-server/src/routes/export/field_tests.rs` | اختبار | ضبط تسليم النتائج والقيم والتصدير، ثم التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/export/file.rs` | تعديل | ضبط تسليم النتائج والقيم والتصدير |
| `crates/bi-server/src/routes/export/mod.rs` | تعديل | ضبط تسليم النتائج والقيم والتصدير |
| `crates/bi-server/src/routes/export/tests.rs` | اختبار | ضبط تسليم النتائج والقيم والتصدير |
| `crates/bi-server/src/routes/field_dashboard_tests.rs` | اختبار | ضبط تسليم النتائج والقيم والتصدير، ثم إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/routes/field_dashboard_tests/aggregate.rs` | اختبار | إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/routes/filter_values.rs` | تعديل | ضبط تسليم النتائج والقيم والتصدير، ثم فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/filter_values/field_tests.rs` | اختبار | ضبط تسليم النتائج والقيم والتصدير، ثم التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/filter_values/tests.rs` | اختبار | ضبط تسليم النتائج والقيم والتصدير، ثم فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/leave.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-server/src/routes/me.rs` | تعديل | استبعاد المحتوى المحمي قبل احتساب النتائج، ثم تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/me/field_tests.rs` | اختبار | تجديد فحص الوصول عند المعاينة والاكتشاف |
| `crates/bi-server/src/routes/me/selected.rs` | إضافة | تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/me/selected_tests.rs` | اختبار | تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/me/tests.rs` | اختبار | استبعاد المحتوى المحمي قبل احتساب النتائج، ثم تجديد فحص الوصول عند المعاينة والاكتشاف |
| `crates/bi-server/src/routes/mod.rs` | تعديل | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/routes/preview.rs` | تعديل | تجديد فحص الوصول عند المعاينة والاكتشاف |
| `crates/bi-server/src/routes/public/delivery.rs` | إضافة | فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/public/field_tests.rs` | اختبار | فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول، ثم إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/routes/public/field_tests/removal.rs` | اختبار | إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `crates/bi-server/src/routes/public/mod.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/public/page.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/public/relative_tests.rs` | اختبار | فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/public/run.rs` | تعديل | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/public/tests.rs` | اختبار | إغلاق روابط النشر والبريد للمحتوى المحمي، ثم فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/questions.rs` | تعديل | ضبط تسليم النتائج والقيم والتصدير |
| `crates/bi-server/src/routes/questions/field_tests.rs` | اختبار | ضبط تسليم النتائج والقيم والتصدير |
| `crates/bi-server/src/routes/questions/run.rs` | تعديل | ضبط تسليم النتائج والقيم والتصدير |
| `crates/bi-server/src/routes/questions/tests/boards.rs` | اختبار | فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/questions/tests/runs.rs` | اختبار | فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/search.rs` | تعديل | استبعاد المحتوى المحمي قبل احتساب النتائج، ثم تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/search/limit_tests.rs` | اختبار | استبعاد المحتوى المحمي قبل احتساب النتائج، ثم تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/search/selection_tests.rs` | اختبار | تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/search/tables.rs` | تعديل | تجديد فحص الوصول عند المعاينة والاكتشاف، ثم تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/widget_field_tests.rs` | اختبار | ضبط تسليم النتائج والقيم والتصدير، ثم فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/widgets.rs` | تعديل | ضبط تسليم النتائج والقيم والتصدير، ثم فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-server/src/routes/workspace.rs` | تعديل | استبعاد المحتوى المحمي قبل احتساب النتائج، ثم تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/workspace/nav_tests.rs` | اختبار | استبعاد المحتوى المحمي قبل احتساب النتائج، ثم تجديد فحص الوصول عند المعاينة والاكتشاف |
| `crates/bi-server/src/routes/workspace/selection_tests.rs` | اختبار | تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-server/src/routes/workspace/upgrade_tests.rs` | اختبار | التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/routes/workspace/upgrade_tests/legacy.rs` | اختبار | التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى، ثم اختبار التراجع والسحب عند الانقطاع والترقية من مخازن سابقة |
| `crates/bi-server/src/routes/workspace/upgrade_tests/permissions.rs` | اختبار | التحقق الأخير قبل تسليم المحتوى المحفوظ والمُرقّى |
| `crates/bi-server/src/secret.rs` | تعديل | تعليق المصدر عند تغير وجهة الاتصال البيئية |
| `crates/bi-server/src/secret/origin.rs` | إضافة | تعليق المصدر عند تغير وجهة الاتصال البيئية، ثم معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/secret/origin_tests.rs` | اختبار | تعليق المصدر عند تغير وجهة الاتصال البيئية |
| `crates/bi-server/src/state.rs` | تعديل | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `crates/bi-server/src/test_support/mod.rs` | اختبار | فصل النتائج المحفوظة بحسب التعريف ومراجعة الوصول |
| `crates/bi-store/migrations/027_field_channels.sql` | إضافة | تتبّع تبعيات المحتوى وسحب القنوات المتأثرة، ثم إبطال جلسات المساعد القديمة وحماية إيصال النشر الصحيح |
| `crates/bi-store/migrations/028_field_lock_revision.sql` | إضافة | تثبيت الصلاحيات بعد انتظار قفل الكتابة، ثم فصل أقفال التحرير عن قرارات سحب الصلاحيات |
| `crates/bi-store/migrations/029_field_origins.sql` | إضافة | تعليق المصدر عند تغير وجهة الاتصال البيئية |
| `crates/bi-store/src/repos/alerts/authorized.rs` | إضافة | ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-store/src/repos/alerts/checks.rs` | تعديل | فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-store/src/repos/alerts/mod.rs` | تعديل | تتبّع تبعيات المحتوى وسحب القنوات المتأثرة، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-store/src/repos/arrangement.rs` | تعديل | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-store/src/repos/assistant.rs` | تعديل | إبطال جلسات المساعد القديمة وحماية إيصال النشر الصحيح |
| `crates/bi-store/src/repos/dashboards.rs` | تعديل | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-store/src/repos/favorites.rs` | تعديل | استبعاد المحتوى المحمي قبل احتساب النتائج |
| `crates/bi-store/src/repos/folders.rs` | تعديل | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-store/src/repos/permissions.rs` | تعديل | تتبّع تبعيات المحتوى وسحب القنوات المتأثرة، ثم حدود اختيار الحقول وفصل التصفح عن التأليف |
| `crates/bi-store/src/repos/permissions/content.rs` | إضافة | تتبّع تبعيات المحتوى وسحب القنوات المتأثرة، ثم حفظ المنح المحمية عند تعديل الدور ورصد تبديل الاتصال |
| `crates/bi-store/src/repos/permissions/selection.rs` | إضافة | حدود اختيار الحقول وفصل التصفح عن التأليف |
| `crates/bi-store/src/repos/projects.rs` | تعديل | تعليق المصدر عند تغير وجهة الاتصال البيئية، ثم حفظ المنح المحمية عند تعديل الدور ورصد تبديل الاتصال |
| `crates/bi-store/src/repos/projects/origin.rs` | إضافة | تعليق المصدر عند تغير وجهة الاتصال البيئية |
| `crates/bi-store/src/repos/public_links.rs` | تعديل | تتبّع تبعيات المحتوى وسحب القنوات المتأثرة، ثم تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-store/src/repos/questions/mod.rs` | تعديل | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة، ثم تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-store/src/repos/questions/place.rs` | تعديل | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-store/src/repos/questions/write.rs` | تعديل | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-store/src/repos/recent_views.rs` | تعديل | استبعاد المحتوى المحمي قبل احتساب النتائج، ثم تطبيق نطاق التصفح على الفهرس والبحث والسجل والملفات |
| `crates/bi-store/src/repos/reports/authorized.rs` | إضافة | ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-store/src/repos/reports/mod.rs` | تعديل | تتبّع تبعيات المحتوى وسحب القنوات المتأثرة، ثم ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-store/src/repos/reports/runs.rs` | تعديل | فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-store/src/repos/roles.rs` | تعديل | حفظ المنح المحمية عند تعديل الدور ورصد تبديل الاتصال |
| `crates/bi-store/src/repos/roles/admin.rs` | إضافة | حفظ المنح المحمية عند تعديل الدور ورصد تبديل الاتصال |
| `crates/bi-store/src/repos/search.rs` | تعديل | استبعاد المحتوى المحمي قبل احتساب النتائج |
| `crates/bi-store/src/repos/sessions.rs` | تعديل | ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-store/src/repos/sessions/admin.rs` | إضافة | ربط كتابة القنوات وإرسال التجربة بجلسة المدير |
| `crates/bi-store/src/repos/tabs.rs` | تعديل | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-store/src/repos/trash.rs` | تعديل | تدقيق مواضع البطاقات عند التعديل والنقل والاستعادة، ثم فصل أقفال التحرير عن قرارات سحب الصلاحيات |
| `crates/bi-store/src/repos/tree.rs` | تعديل | استبعاد المحتوى المحمي قبل احتساب النتائج |
| `crates/bi-store/src/repos/widgets/mod.rs` | تعديل | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-store/src/repos/widgets/write.rs` | تعديل | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-store/tests/content_sources.rs` | اختبار | تتبّع تبعيات المحتوى وسحب القنوات المتأثرة، ثم حفظ المنح المحمية عند تعديل الدور ورصد تبديل الاتصال |
| `crates/bi-store/tests/db.rs` | اختبار | تعليق المصدر عند تغير وجهة الاتصال البيئية |
| `crates/bi-store/tests/field_access_migration.rs` | اختبار | فصل أقفال التحرير عن قرارات سحب الصلاحيات |
| `crates/bi-store/tests/field_alert_retry.rs` | اختبار | فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-store/tests/field_assistant_revocation.rs` | اختبار | إبطال جلسات المساعد القديمة وحماية إيصال النشر الصحيح |
| `crates/bi-store/tests/field_board_revision.rs` | اختبار | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-store/tests/field_channel_changes.rs` | اختبار | تتبّع تبعيات المحتوى وسحب القنوات المتأثرة |
| `crates/bi-store/tests/field_channel_retry.rs` | اختبار | فحص أهلية الإرسال عند التسليم وإعادة المحاولة |
| `crates/bi-store/tests/field_channel_writes.rs` | اختبار | تتبّع تبعيات المحتوى وسحب القنوات المتأثرة |
| `crates/bi-store/tests/field_channels.rs` | اختبار | تتبّع تبعيات المحتوى وسحب القنوات المتأثرة |
| `crates/bi-store/tests/field_lock_revision.rs` | اختبار | تثبيت الصلاحيات بعد انتظار قفل الكتابة، ثم فصل أقفال التحرير عن قرارات سحب الصلاحيات |
| `crates/bi-store/tests/field_origin.rs` | اختبار | تعليق المصدر عند تغير وجهة الاتصال البيئية |
| `crates/bi-store/tests/field_question_revision.rs` | اختبار | تثبيت الصلاحيات بعد انتظار قفل الكتابة، ثم توحيد ساعة الاختبار وبناء حالة التخزين |
| `crates/bi-store/tests/field_selection.rs` | اختبار | حدود اختيار الحقول وفصل التصفح عن التأليف |
| `crates/bi-store/tests/field_source_changes.rs` | اختبار | حفظ المنح المحمية عند تعديل الدور ورصد تبديل الاتصال |
| `crates/bi-store/tests/field_tab_revision.rs` | اختبار | تثبيت الصلاحيات بعد انتظار قفل الكتابة، ثم توحيد ساعة الاختبار وبناء حالة التخزين |
| `crates/bi-store/tests/field_trash_revision.rs` | اختبار | تثبيت الصلاحيات بعد انتظار قفل الكتابة |
| `crates/bi-store/tests/field_widget_revision.rs` | اختبار | تثبيت الصلاحيات بعد انتظار قفل الكتابة، ثم توحيد ساعة الاختبار وبناء حالة التخزين |
| `crates/bi-store/tests/field_write_revision.rs` | اختبار | تثبيت الصلاحيات بعد انتظار قفل الكتابة، ثم فصل أقفال التحرير عن قرارات سحب الصلاحيات |
| `crates/bi-store/tests/role_field_grants.rs` | اختبار | حفظ المنح المحمية عند تعديل الدور ورصد تبديل الاتصال |
| `docs/deploy/backup.md` | تعديل | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد |
| `docs/deploy/fields-en.md` | إضافة | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد، ثم ربط التعليمات برقم النسخة المستهدفة |
| `docs/deploy/fields.md` | إضافة | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد، ثم ربط التعليمات برقم النسخة المستهدفة |
| `docs/deploy/install.md` | تعديل | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد، ثم ربط التعليمات برقم النسخة المستهدفة |
| `docs/deploy/mcp.md` | تعديل | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد، ثم ربط التعليمات برقم النسخة المستهدفة |
| `docs/deploy/metabase-en.md` | تعديل | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد، ثم ربط التعليمات برقم النسخة المستهدفة |
| `docs/deploy/metabase.md` | تعديل | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد، ثم ربط التعليمات برقم النسخة المستهدفة |
| `docs/design/field-preview-comp.html` | تعديل | توضيح أثر القرار وتوثيق مراجعة الواجهة |
| `docs/design/field-preview.md` | تعديل | توضيح أثر القرار وتوثيق مراجعة الواجهة |
| `docs/design/review.md` | إضافة | توضيح أثر القرار وتوثيق مراجعة الواجهة |
| `docs/progress.md` | تعديل | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد، ثم ربط التعليمات برقم النسخة المستهدفة |
| `docs/releases/features.json` | تعديل | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد |
| `docs/releases/v2.11.0.md` | إضافة | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد، ثم ربط التعليمات برقم النسخة المستهدفة |
| `docs/reports/delivery-channel-review.md` | إضافة | تسجيل نتائج المراجعة الأولى للتسليم |
| `docs/reports/delivery-read-review.md` | إضافة | تسجيل نتائج المراجعة الأولى للتسليم |
| `docs/reports/delivery-write-review.md` | إضافة | تسجيل نتائج المراجعة الأولى للتسليم |
| `docs/reports/design-access-211.md` | إضافة | منع تداخل القوائم وإبقاء إعادة المحاولة ظاهرة |
| `docs/reports/design-review-211.md` | إضافة | تبسيط إعداد الموصل والموافقة والتعافي |
| `docs/reports/field-acceptance-matrix.md` | إضافة | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد |
| `docs/reports/field-acceptance-recheck.md` | إضافة | إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر، ثم إعادة مطابقة القنوات وأدلة القبول بعد التصحيح |
| `docs/reports/field-browse-design.md` | إضافة | ربط التعليمات برقم النسخة المستهدفة |
| `docs/reports/field-channel-verification.md` | إضافة | ربط كتابة القنوات وإرسال التجربة بجلسة المدير، ثم إعادة مطابقة القنوات وأدلة القبول بعد التصحيح |
| `docs/reports/field-client-check.md` | إضافة | منع التأليف والتنقل القديم للمصدر المقيّد، ثم إعادة مطابقة القنوات وأدلة القبول بعد التصحيح |
| `docs/reports/field-commit-check.md` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `docs/reports/field-design-brief.md` | إضافة | حدود اختيار الحقول وفصل التصفح عن التأليف |
| `docs/reports/field-design-final.md` | إضافة | إبراز تحذير الجوال والتركيز على البنود الجديدة وإظهار زر السحب، ثم توثيق القبول بعد فحص شاشة صلاحيات المصدر |
| `docs/reports/field-discovery-map.md` | إضافة | حدود اختيار الحقول وفصل التصفح عن التأليف |
| `docs/reports/field-engine-verification.md` | إضافة | رفض اختلاف النوع أو ترتيب العمود عند التثبيت |
| `docs/reports/field-impact-check.md` | إضافة | معاينة الأثر وحصر التأكيد في حالته وحفظ المنح والقنوات معًا |
| `docs/reports/field-impact-plan.md` | إضافة | حدود اختيار الحقول وفصل التصفح عن التأليف |
| `docs/reports/field-origin-map.md` | إضافة | تعليق المصدر عند تغير وجهة الاتصال البيئية |
| `docs/reports/field-package-check.md` | إضافة | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد |
| `docs/reports/field-preview-clarity.md` | إضافة | توضيح أثر القرار وتوثيق مراجعة الواجهة |
| `docs/reports/field-private-design.md` | إضافة | تأكيد الحجب والتعافي عند انتهاء إذن المساعد |
| `docs/reports/field-projection-plan.md` | إضافة | تحديد المطلوب لقبول الإسقاط والإصدار |
| `docs/reports/field-release-audit.md` | إضافة | تحديد المطلوب لقبول الإسقاط والإصدار |
| `docs/reports/field-release-version.md` | إضافة | توحيد رقم حزم مساحة العمل عند ٢٫١١٫٠ |
| `docs/reports/field-role-plan.md` | إضافة | منع التأليف والتنقل القديم للمصدر المقيّد |
| `docs/reports/field-roles-design.md` | إضافة | توثيق قبول الأدوار وتأكيد الحفظ وإدارة المستخدمين والمصادر |
| `docs/tracks/field-delivery.md` | إضافة | تحديد المسؤوليات وملفات التنفيذ وشروط القبول |
| `frontend/public/llms.txt` | تعديل | توثيق الإصدار والتفعيل والتعافي وحدود الاستيراد، ثم ربط التعليمات برقم النسخة المستهدفة |
| `frontend/src/App.tsx` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/api/client.ts` | تعديل | إلغاء التنزيل ومسح النتائج السابقة عند تبدّل الإذن |
| `frontend/src/api/queryClient.ts` | تعديل | إزالة الحالة القديمة عند تبدّل حق الوصول أو الحساب |
| `frontend/src/api/roleTypes.ts` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/api/session.ts` | تعديل | إزالة الحالة القديمة عند تبدّل حق الوصول أو الحساب، ثم إلغاء التنزيل ومسح النتائج السابقة عند تبدّل الإذن |
| `frontend/src/api/types.ts` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/components/Breadcrumbs.test.tsx` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/components/Breadcrumbs.tsx` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/components/ErrorState.test.tsx` | اختبار | إزالة الحالة القديمة عند تبدّل حق الوصول أو الحساب |
| `frontend/src/components/ErrorState.tsx` | تعديل | إزالة الحالة القديمة عند تبدّل حق الوصول أو الحساب |
| `frontend/src/components/toast.test.ts` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/components/toast.ts` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/access/AccessPage.test.tsx` | اختبار | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/access/AccessPage.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/access/lazyRoute.tsx` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/adminQueries.ts` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/ColumnList.tsx` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم إبراز تحذير الجوال والتركيز على البنود الجديدة وإظهار زر السحب |
| `frontend/src/features/admin/fields/FieldPicker.test.tsx` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم إبراز تحذير الجوال والتركيز على البنود الجديدة وإظهار زر السحب |
| `frontend/src/features/admin/fields/FieldPicker.tsx` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/FieldsPage.test.tsx` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/FieldsPage.tsx` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/ImpactList.tsx` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم إبراز تحذير الجوال والتركيز على البنود الجديدة وإظهار زر السحب |
| `frontend/src/features/admin/fields/ImpactReview.test.tsx` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم إبراز تحذير الجوال والتركيز على البنود الجديدة وإظهار زر السحب |
| `frontend/src/features/admin/fields/ImpactReview.tsx` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/LocalRevoke.test.tsx` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم إبراز تحذير الجوال والتركيز على البنود الجديدة وإظهار زر السحب |
| `frontend/src/features/admin/fields/LocalRevoke.tsx` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/Removal.tsx` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم إبراز تحذير الجوال والتركيز على البنود الجديدة وإظهار زر السحب |
| `frontend/src/features/admin/fields/RoleChoice.tsx` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/RoleDecisions.test.tsx` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/RoleDecisions.tsx` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/SuspendSource.tsx` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/api.test.ts` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/api.ts` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/decisions.ts` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/fieldPicks.ts` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم التعرف على عمود الجوال باستقلال عن لغة الواجهة |
| `frontend/src/features/admin/fields/types.ts` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/useFieldReview.ts` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/fields/useFieldSettings.ts` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/projects/ConnectionFields.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/projects/ProjectForm.test.tsx` | اختبار | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/projects/ProjectForm.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/projects/ProjectsPage.test.tsx` | اختبار | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/projects/ProjectsPage.tsx` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/FolderName.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/FolderRows.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/FolderSheet.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/LevelControl.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/ProtectedDatabase.test.tsx` | اختبار | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس، ثم اختبار التركيز والتنقل بين روابط المصادر المحمية |
| `frontend/src/features/admin/roles/ProtectedDatabase.tsx` | إضافة | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/RoleEditor.test.tsx` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم تركيز نتيجة حفظ الدور ومنع التفاف عدّاد الاسم |
| `frontend/src/features/admin/roles/RoleEditor.tsx` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم تركيز نتيجة حفظ الدور ومنع التفاف عدّاد الاسم |
| `frontend/src/features/admin/roles/RoleEditorPage.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/RoleHeader.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس، ثم تركيز نتيجة حفظ الدور ومنع التفاف عدّاد الاسم |
| `frontend/src/features/admin/roles/RoleListRow.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/RolesPage.test.tsx` | اختبار | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/RolesPage.tsx` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/SearchField.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/SideColumn.tsx` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/roles/ViewSwitch.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/roles/grants.test.ts` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/roles/grants.ts` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/roles/sentence.test.ts` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/roles/sentence.ts` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/roles/useRoleData.ts` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/roles/useRoleDraft.test.ts` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/roles/useRoleDraft.ts` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور |
| `frontend/src/features/admin/users/PersonAccess.test.tsx` | اختبار | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/users/PersonAccess.tsx` | تعديل | مراجعة صلاحيات المصدر واتخاذ قرار صريح لكل دور، ثم إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/users/RoleCell.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/users/UserRow.test.tsx` | اختبار | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/users/UserRow.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/admin/users/UsersPage.tsx` | تعديل | إعادة ترتيب محرر الدور والمصادر والمستخدمين مع التكبير وتحسين أهداف اللمس |
| `frontend/src/features/assistant/Assistant.test.tsx` | اختبار | تبسيط إعداد الموصل والموافقة والتعافي |
| `frontend/src/features/assistant/Assistant.tsx` | تعديل | تبسيط إعداد الموصل والموافقة والتعافي، ثم إظهار ملف الربط ورسالة انتهاء الإذن عند التكبير |
| `frontend/src/features/assistant/AssistantDelivery.test.tsx` | اختبار | حجب الملف الخاص أثناء فحص المنحة واستعادته عند ثباتها |
| `frontend/src/features/assistant/AssistantPage.test.tsx` | اختبار | تبسيط إعداد الموصل والموافقة والتعافي |
| `frontend/src/features/assistant/AssistantPage.tsx` | تعديل | تبسيط إعداد الموصل والموافقة والتعافي |
| `frontend/src/features/assistant/PrivateFile.test.tsx` | اختبار | إظهار ملف الربط ورسالة انتهاء الإذن عند التكبير |
| `frontend/src/features/assistant/PrivateFile.tsx` | إضافة | إظهار ملف الربط ورسالة انتهاء الإذن عند التكبير |
| `frontend/src/features/assistant/deliveryFixture.tsx` | إضافة | حجب الملف الخاص أثناء فحص المنحة واستعادته عند ثباتها |
| `frontend/src/features/auth/AuthGuard.test.tsx` | اختبار | إزالة الحالة القديمة عند تبدّل حق الوصول أو الحساب |
| `frontend/src/features/auth/AuthGuard.tsx` | تعديل | إزالة الحالة القديمة عند تبدّل حق الوصول أو الحساب |
| `frontend/src/features/auth/useMe.ts` | تعديل | إزالة الحالة القديمة عند تبدّل حق الوصول أو الحساب |
| `frontend/src/features/browse/MoveHost.tsx` | تعديل | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/browse/useFavorite.test.tsx` | اختبار | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/browse/useFavorite.ts` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/create/NewButton.test.tsx` | اختبار | منع التأليف والتنقل القديم للمصدر المقيّد، ثم إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/create/NewButton.tsx` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد، ثم إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/create/newChoices.ts` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/dashboards/DashboardHeader.tsx` | تعديل | إعادة التحقق قبل حفظ PDF وYAML |
| `frontend/src/features/dashboards/ValueListFilter.tsx` | تعديل | إزالة الحالة القديمة عند تبدّل حق الوصول أو الحساب |
| `frontend/src/features/dashboards/ValueNotes.tsx` | تعديل | إزالة الحالة القديمة عند تبدّل حق الوصول أو الحساب |
| `frontend/src/features/dashboards/ValuePanelShell.test.tsx` | اختبار | منع تداخل القوائم وإبقاء إعادة المحاولة ظاهرة |
| `frontend/src/features/dashboards/ValuePanelShell.tsx` | تعديل | منع تداخل القوائم وإبقاء إعادة المحاولة ظاهرة |
| `frontend/src/features/dashboards/exportCsv.test.ts` | اختبار | إلغاء التنزيل ومسح النتائج السابقة عند تبدّل الإذن |
| `frontend/src/features/dashboards/exportCsv.ts` | تعديل | إلغاء التنزيل ومسح النتائج السابقة عند تبدّل الإذن، ثم إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/dashboards/exportXlsx.test.ts` | اختبار | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/dashboards/exportXlsx.ts` | تعديل | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/dashboards/exportYaml.ts` | تعديل | إعادة التحقق قبل حفظ PDF وYAML |
| `frontend/src/features/dashboards/rows/RowsHeader.tsx` | تعديل | إلغاء التنزيل ومسح النتائج السابقة عند تبدّل الإذن، ثم منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/dashboards/rows/RowsScreen.test.tsx` | اختبار | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/dashboards/rows/RowsScreen.tsx` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/dashboards/rowsLink.test.ts` | اختبار | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/dashboards/rowsLink.ts` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/dashboards/useCardExport.ts` | تعديل | إلغاء التنزيل ومسح النتائج السابقة عند تبدّل الإذن |
| `frontend/src/features/dashboards/useShowRows.ts` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/dashboards/valuePanelPosition.ts` | إضافة | منع تداخل القوائم وإبقاء إعادة المحاولة ظاهرة |
| `frontend/src/features/editor/CardList.tsx` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/editor/EditorHeader.tsx` | تعديل | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/editor/WidgetEditor.tsx` | تعديل | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/editor/WidgetEditorPage.test.tsx` | اختبار | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/editor/cardAccess.test.ts` | اختبار | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/editor/cardAccess.ts` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/editor/completion.test.ts` | اختبار | إثبات تضييق الاكتشاف وحماية الإجماليات والتسليم المتأخر |
| `frontend/src/features/explorer/SearchBar.tsx` | تعديل | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/explorer/TableAdminActions.test.tsx` | اختبار | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/explorer/TableAdminActions.tsx` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/explorer/TableExport.tsx` | تعديل | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/explorer/TableView.test.tsx` | اختبار | منع التأليف والتنقل القديم للمصدر المقيّد، ثم إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/explorer/TableView.tsx` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد، ثم إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/explorer/exportTable.test.ts` | اختبار | إلغاء التنزيل ومسح النتائج السابقة عند تبدّل الإذن |
| `frontend/src/features/explorer/exportTable.ts` | تعديل | إلغاء التنزيل ومسح النتائج السابقة عند تبدّل الإذن |
| `frontend/src/features/explorer/trail.test.ts` | اختبار | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/explorer/trail.ts` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/explorer/useTableState.test.tsx` | اختبار | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/explorer/useTableState.ts` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/export/pdf/job.ts` | تعديل | إعادة التحقق قبل حفظ PDF وYAML |
| `frontend/src/features/export/pdf/runCards.test.ts` | اختبار | إعادة التحقق قبل حفظ PDF وYAML، ثم إلغاء التنزيل ومسح النتائج السابقة عند تبدّل الإذن |
| `frontend/src/features/export/pdf/runCards.ts` | تعديل | إعادة التحقق قبل حفظ PDF وYAML، ثم إلغاء التنزيل ومسح النتائج السابقة عند تبدّل الإذن |
| `frontend/src/features/export/useExportJob.ts` | تعديل | إلغاء التنزيل ومسح النتائج السابقة عند تبدّل الإذن |
| `frontend/src/features/export/xlsx.test.ts` | اختبار | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/export/xlsx.ts` | تعديل | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/find/useSearchIndex.test.tsx` | اختبار | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/find/useSearchIndex.ts` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/questions/access.test.ts` | اختبار | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/questions/access.ts` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/features/trash/TrashRow.test.tsx` | اختبار | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/trash/TrashRow.tsx` | تعديل | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/workspace/TopBar.test.tsx` | اختبار | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/workspace/TopBar.tsx` | تعديل | إظهار الإجراءات عند ضيق العرض ووقف التنزيل المتقادم |
| `frontend/src/features/workspace/data/DatabasePage.tsx` | تعديل | منع التأليف والتنقل القديم للمصدر المقيّد |
| `frontend/src/i18n/ar.json` | تعديل | تبسيط إعداد الموصل والموافقة والتعافي، ثم إبراز تحذير الجوال والتركيز على البنود الجديدة وإظهار زر السحب |
| `frontend/src/i18n/en.json` | تعديل | تبسيط إعداد الموصل والموافقة والتعافي، ثم إبراز تحذير الجوال والتركيز على البنود الجديدة وإظهار زر السحب |
| `scripts/test-db.sh` | اختبار | عزل تغييرات البنية عن مصدر القراءة التجريبي |
| `scripts/test-projection.sql` | اختبار | عزل تغييرات البنية عن مصدر القراءة التجريبي، ثم اختبار تغيّر البنية ورفض الإسقاط قبل فتح المصدر |
| `docs/reports/field-delivery.md` | إضافة | نتائج اختبارات التسليم وشروط التشغيل وسجل الملفات |
