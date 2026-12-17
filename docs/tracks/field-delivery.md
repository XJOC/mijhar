# مجهر ٢٫١١، منع تسليم المحتوى المحمي

يملك المدير تقرير docs/reports/field-delivery.md، وتنسّق المحادثات المستقلة شرائح متباعدة في هذا الفرع وحده بعد الموافقة هنا. تُقرأ الخطة وعقد docs/design/field-access.md، وتسبق الاختبارات التعديل. لا تفعيل ولا بيانات حقيقية. يتولى المدير المراجعة بين المهام ودمج main وفحوص just check وjust mem وحذف نواتج المسار بعد الدمج.

## design-review
مراجع التصميم مستقل عن التنفيذ. راجع الاستعمال الحقيقي وربط المساعد ومعاينة صلاحيات الحقول للواجهة العربية والإنجليزية. التقرير في docs/reports/design-review-211.md والمرجع docs/design/review.md وأدلة القياس المؤقتة فقط داخل target/design-review. افحص الجوال والحاسوب في متصفح معزول بلا واجهة، منع الشبكة الخارجية. الأولويات هي البساطة والجمال والوضوح. نصوص كبيرة سهلة القراءة، أزرار بارزة ومريحة وواضحة المعنى، مهمة رئيسية ظاهرة، تفاصيل ثانوية عند الطلب، تباين ومسافات هادئة بلا زحام أو تشتت. لا تعتمد رسماً بديلاً عن المنتج. سجّل كل خلل بدليل وشاشة وخطوة ومعيار قابل لإعادة الاختبار وقرار صريح لكل شاشة.
## اتفاق الربط بين الشرائح
- تنفيذ الشرائح بالاختبارات أولاً. لا تعديل لملفات خارج القائمة. كل الأسماء النسبية للخادم تبدأ من crates/bi-server/src/ ما لم تُذكر بادئة أخرى. لا تعدّل ملف مسار أو تقرير إلا بتكليف. ابدأ بالاختبارات والشفرة واترك الفحص المجمع للمدير. rustfmt --edition 2024 --config skip_children=true على ملفاتك حصراً. لا cargo متزامن إلا من مدير المسار. الاختبارات المؤقتة في target/qa-tmp داخل المسار. لا تغيّر أي واجهة مشتركة غير المذكورة بلا تنسيق.
- يوفّر بند sources في bi_store::repos::permissions::content دالة pub async fn dependencies(pool: &SqlitePool) -> Result<Dependencies, StoreError> وأخرى dependencies_in(conn: &mut SqliteConnection) بنفس النتيجة. الحقول العامة questions وdashboards من BTreeMap<i64, BTreeSet<i64>> تحتوي فقط معرّفات المحتوى المتأثر ومصادره المحمية. المجموعة الفارغة داخل الخريطة تعني تبعية مجهولة ممنوعة للجميع. لا يُستنتج السماح من عدم منحة القاعدة. في حال عدم وجود أي حماية يرجع فارغًا بسرعة. احترم حدود الذاكرة والقراءة بدفعات.
- يوفّر بند decision في crate::rbac::content نوع ContentAccess بدوال async fn load(pool: &SqlitePool, role: Role, perms: &UserPermissions) وasync fn for_user(pool: &SqlitePool, role: Role, user_id: i64) كلتاهما تعيد Result<Self, AppError>، ودوال مثيل متزامنة تستقبل id: i64 وتعيد bool بأسماء dashboard وquestion للسماح بعد فحص التبعيات وprotected_dashboard وprotected_question لوجود أي حماية حتى للمؤهل. تظل شروط المجلد والنشاط مستقلة. للقنوات العامة أو البريد دالة مستقلة async fn unprotected_dashboard(pool: &SqlitePool, id: i64) -> Result<bool, AppError> في crate::rbac::content. تفحص القنوات قبل القياس وقبل التسليم، لا استثناء لمدير.
- يوفّر بند guard على crate::auth::BrowserAccess الموجود دالة pub(crate) async fn deliver(self, pool: &SqlitePool, response: axum::response::Response) -> Result<axum::response::Response, AppError> تتحقق قبل الترويسات وكل دفعة مع no-store، تلغى عند تغير المراجعة. في التشغيل والتصدير استخدم BrowserAccess من أول الطلب وrecheck بعد انتظار الخانة مباشرة وقبل المحرك وقبل الكتابة للكاش وdeliver في النهاية. لا تغيّر توقيع Target::open أو open_with، استعمل فحص ContentAccess المستقل عند اللزوم. لا تغيير لبروتوكول العميل أو إضافة اعتماديات.

## sources — تبعيات الأسئلة واللوحات
الملفات المعتمدة فقط crates/bi-store/src/repos/{permissions.rs,permissions/content.rs,permissions/content_tests.rs} وcrates/bi-store/tests/content_sources.rs

نفذ واجهة sources أدناه واستخرج التبعيات من الأصل والتبويبات وكل موضع بما فيه الخاص والمشترك والمحذوف وفلتر values_query والمصدر الثاني والتفاصيل rows_sql. اختبارات تخزين فعلية منها حالات تالف، مجهول، نص فقط دون مصدر، وغياب علامة الحماية. لا N+1.

## decision — قرار الوصول الموحد
الملفات المعتمدة فقط rbac.rs وrbac/content.rs وrbac/content_tests.rs وroutes/access.rs

نفذ واجهة decision أدناه. اختبر عدم المنحة والمحدد والكل والمدير والتعليق والمصدر الثاني واستقلال المجلد. لا تغيّر توقيع open_dashboard؛ إذا لم يحمل FolderAccess القرار احتفظ بما هو فيه، فشريحة الأسئلة تغطي فتح اللوحة.

## guard — سحب الإذن أثناء تسليم النتائج
الملفات المعتمدة فقط auth/access.rs وauth/mod.rs وauth/delivery_tests.rs وroutes/explorer/mod.rs

نفذ guard أدناه واختبر عدم تسليم جسم أو أجزاء بعد السحب، الترويسات، نجاح البث، وعدم فقد زيارة المستعرض عند النجاح فقط. حافظ على التحقق الحالي في المستعرض والحدود.

## mcp-review — صلاحيات جمهور النشر في المساعد
الملفات المعتمدة فقط routes/admin/assistant/{review.rs,review_tests.rs,audience.rs} وcrates/bi-store/src/repos/permissions/audience.rs إن لزم عبر #[path] محلي مناسب وبدون تعديل permissions.rs

ضع كود الجمهور في الخادم محلياً عند الحاجة، وتجنب أي #[path] بين حزمتين. بصمة الصلاحيات الفعلية والمراجعة لكل مشاهد بقراءة مجمعة داخل المعاملة. اختبر تبدل الحق مع ثبات الأشخاص، وارفض غير المؤهّل عند الحماية مع المحافظة على قواعد النشر القديمة.

## mcp-grant — أهلية ربط المساعد وسحبه
الملفات المعتمدة فقط routes/admin/assistant/{grant.rs,policy.rs,mod.rs,tests.rs,grant_tests.rs}

نفذ أهلية حفظ السياسة والإصدار والفحص المستمر لجميع مدخلي الربط وفق عقد المساعد. ضمّن نطاق الدور ونسخة المصدر في بصمة الربط، اختبر فقد الإذن وسحبه وإعادته وحالات مشروعة مستقلة. لا تغيّر تواقيع دوال مراجعة الجمهور.

## browser-cache — إبطال بيانات المتصفح عند تغيير الدور
الملفات المعتمدة فقط frontend/src/api/{queryClient.ts,session.ts} وfrontend/src/features/auth/{AuthGuard.tsx,useMe.ts,AuthGuard.test.tsx} وfrontend/src/features/dashboards/ValueListFilter.tsx

نفذ اختبارات ثم إبطال الطلبات والكاش عند تغيير الحساب أو access_revision أو السحب. عند العودة أعد التحقق مرة واحدة قبل إظهار البيانات، منع 403 لا يخرج المستخدم ولا يسبب تكرارًا أو بيانات قديمة. حافظ على بساطة الواجهة وحالاتها. شغّل vitest على ملفات اختبارك فقط بمتغيرات npm_config_offline=true npm_config_logs_max=0 TMPDIR="$PWD/target/qa-tmp" في المسار.

## public — حظر الروابط العامة والنتائج المخزنة
الملفات المعتمدة فقط routes/public/{mod.rs,page.rs,run.rs,tests.rs} وroutes/admin/{public_links.rs,public_links_tests.rs}

طبّق unprotected_dashboard في كل طرق الوصول للروابط وإنشائها حتى مع كاش دافئ وداخل الانتظار وقبل التسليم. 404 عام دون إفشاء. اختبارات الحماية بفلتر أو بطاقة أخرى. إبطال الرمز الدائم عند تعديل المحتوى تتولاه شريحة التخزين المستقلة.

## search — تنقية البحث وشجرة مساحة العمل
الملفات المعتمدة فقط routes/{search.rs,search/limit_tests.rs,workspace.rs,workspace/nav_tests.rs} وcrates/bi-store/src/repos/{search.rs,tree.rs}

استخدم ContentAccess لتحجب الأسئلة واللوحات والبطاقات وكل الإشارات لها في الشجرة والفهرس قبل العد والقطع، مع اختبارات الحدود والمصادر الثانوية. حافظ على التواقيع المستخدمة خارج نطاقك وأضف دوالاً متخصصة عند اللزوم.

## favorites — المفضلة والزيارات الحديثة
الملفات المعتمدة فقط routes/me.rs وroutes/me/tests.rs وcrates/bi-store/src/repos/{recent_views.rs,favorites.rs}

افحص ContentAccess عند كتابة المفضلة والحديثة وعرضها ومنع أي أثر للمحجوب قبل العد والقطع مع اختبارات. حافظ على التواقيع المستخدمة خارجيًا.

## read — صفحات الأسئلة واللوحات
الملفات المعتمدة فقط routes/{questions.rs,questions/run.rs,questions/field_tests.rs,dashboards.rs,field_dashboard_tests.rs}

استخدم ContentAccess في عرض السؤال والقائمة واللوحة والمواضع والمراجع دون إفشاء مستقل، وBrowserAccess في التشغيل وقيّم الفلاتر. اختبر مصدر ثان محمي ومجلد مستقل ورؤية صحيحة للمؤهل. احم صفحة اللوحة حتى مع بقاء open_dashboard كما هو. حافظ على read_list المستخدمة خارجياً.

## widgets — تشغيل البطاقات والتفاصيل والملفات
الملفات المعتمدة فقط routes/{widgets.rs,drill.rs,card.rs,drill_tests.rs,widget_field_tests.rs}

طبّق منع أي بطاقة من لوحة محجوبة بالكامل قبل الكاش والمنفذ، في Target::open وopen_with، وفي run وCSV والتفاصيل وصفوفها. استخدم ContentAccess وBrowserAccess. تجاوز كاش المحمي وتعامل مع السحب، واختبر الوصول المباشر. لا تغيّر Target::of المشتركة مع القنوات.

## values — حماية قوائم قيم الفلاتر
الملفات المعتمدة فقط routes/{filter_values.rs,filter_values/field_tests.rs,filter_values/tests.rs}

افحص ContentAccess على اللوحة كاملة قبل قراءة الفلتر وقبل الكاش. تجاوز الكاش للمحمي وBrowserAccess أثناء الطلب وآخره، اختبر الفلتر من قاعدة ثانية واللوحة المختلطة وسحب الإذن. حافظ على توقيع read_list الحالي للمستخدمين الآخرين.

## xlsx — حماية ملفات التصدير وملخصاتها
الملفات المعتمدة فقط routes/export/{mod.rs,cards.rs,file.rs,tests.rs,report.rs,field_tests.rs}

طبّق قرار المحتوى على كل طرق XLSX قبل أي ورقة أو ملخص، وأعد تحقق BrowserAccess بعد الانتظار وقبل التنفيذ والتسليم وعند البث. اختبر التبويب واللوحة المحجوبة وملفًا متأخرًا. حافظ على التواقيع المشتركة مع البريد.


## سياسة التصميم
يعدّل مدير المشروع PROJECT_PLAN.md ثم ينقل القسم الرابع إلى AGENTS.md ويوحّد المبدأ مع DESIGN.md. يتولى مراجع التصميم الفحص والتقرير المستقل، ويعود أي خلل مؤثر إلى منفذ الواجهة ثم للمراجع قبل الدمج.
