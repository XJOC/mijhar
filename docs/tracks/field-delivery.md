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

## channel-revoke — إبطال الروابط وتعليق قنوات التسليم
الملفات المعتمدة فقط crates/bi-store/migrations/027_field_channels.sql وcrates/bi-store/tests/{field_channels.rs,field_channel_changes.rs,db.rs}

اختبارات أولاً. أضف 027 مستقلًا لا تعدّل الترحيلات السابقة. ألغ الروابط وعلّق البريد والتنبيهات ذرياً عند أول حماية لمصدر تابع أو إضافة تبعية محمية للأصل أو الفلتر أو موضع على لوحة. يمنع الإحياء عند إزالة التبعية. اضمن رفع field_state.revision عند تعديلات المحتوى المؤثرة والنطاق والحماية لمنع السحب والإعادة أثناء الانتظار. حافظ على سلوك غير المفعّل ولا تغيّر المراجعات التي اختبرتها المهام السابقة. تجنّب خطأ مشغلات حذف المصدر أو عطب json.

## mail-run — منع إرسال التقارير المحمية
الملفات المعتمدة فقط reports/{load.rs,run.rs,gather.rs,tests.rs,field_tests.rs} وroutes/leave.rs

حظر المعاينة/تحميل التقرير وإرساله وإعادة المحاولة مع أي حماية حتى عند إخفاء بطاقة. تحقق بعد الانتظار وقبل إرسال كل رسالة وتغير المراجعة. أمان الانسحاب لكل من التنبيه والتقرير بلا اسم محمي. اختبارات دون إنترنت.

## mail-api — إعداد التقارير وتجربة الإرسال
الملفات المعتمدة فقط routes/admin/schedules/{mod.rs,draft.rs,tests.rs,field_tests.rs} وreports/draft.rs

منع إنشاء وتعديل وتجربة ومعاينة وإعادة رسم وتشغيل التقارير المحمية، حتى مع الاستبعاد. اختبارات مع حق سابق وصلاحية مدير وبلا إرسال حقيقي. اسمح بالحذف الآمن. يتولى زميل التنفيذ reports/load.rs وrun.rs.

## alerts-run — حماية قياس التنبيهات وإرسالها
الملفات المعتمدة فقط alerts/{run.rs,measure.rs,tests.rs,draft.rs,field_tests.rs}

منع القياس والتنفيذ والإرسال والتجربة والإعادة إذا تأثرت لوحة البطاقة ولو من فلتر أو بطاقة أخرى. افحص بعد الانتظار وتغير المراجعة وقبل كل تسليم. اختبر غياب القياس والإرسال ببيانات مولدة فقط.

## alerts-api — إعداد التنبيهات المحمية
الملفات المعتمدة فقط routes/admin/alerts/{mod.rs,draft.rs,tests/mod.rs,tests/fields.rs,tests/protection.rs}

حظر إنشاء وتعديل وتجربة ومعاينة وتشغيل التنبيه عند أي حماية للوحة حتى من مصدر ثانٍ دون إفشاء. اختبر حتى للمدير والتوقف قبل بدء عمل. اسمح بالحذف الآمن.

## trash — حماية المهملات والاستعادة
الملفات المعتمدة فقط routes/admin/{trash.rs,trash/tests/list.rs,trash/tests/questions.rs} وcrates/bi-store/src/repos/trash.rs

منع سرد أو استعادة أو مسح محتوى محجوب خارج نطاق الدور مع فلترة قبل العد والحد، ورفض استعادة تؤثر على موضع محمي محجوب. استخدم ContentAccess ودوال المخزن المناسبة. اختبر حالات مباشرة.

## builder — صلاحيات تعديل اللوحات ونقل المجلدات
الملفات المعتمدة فقط routes/build.rs وroutes/build_tests/{field_access.rs,folders.rs} وroutes/admin/{dashboards.rs,dashboards/move_tests.rs,folders.rs}

طبّق ContentAccess في BuildUser::dashboard وقيود النقل والتحرير لكل المواضع، وارفض اعتماد التعديل على مصدر محمي غير مأذون حتى للوحة مختلطة. اختبر المسارات المباشرة والحفاظ على الأقفال ومنع تغيير الأب لتجاوز الحجب. لا تغيّر واجهة BuildUser المتاحة للآخرين.

## write-question — تعديل السؤال بجميع مواضعه
الملفات المعتمدة فقط routes/admin/questions.rs وroutes/build_tests/{question_writes.rs,question_locks.rs} وcrates/bi-store/src/repos/questions/{mod.rs,placements.rs}

تحقق قبل الحفظ والحذف والنقل من صلاحية المصدر القديم والجديد وكل موضع لسؤال مشترك ولو من فلتر ثانوي واللوحات المحجوبة. حافظ على الأقفال والمجلدات. اختبارات. لا تكرر ما يضمنه فحص BuildUser::dashboard، تضاف إليه رقابة التبعيات في بند آخر.

## write-widget — تعديل البطاقات والنسخ والوضع
الملفات المعتمدة فقط routes/admin/{widgets.rs,widgets/place.rs,widgets/build.rs,widgets/save.rs,widgets/tests.rs} وroutes/build_tests/cards.rs

امنع استنساخ محتوى أو إضافة موضع أو تغيير شكل أو حفظ كسؤال على مصادر محمية غير مصرح بها. اختبر القديم والجديد والتبعية الثانية والأقفال. BuildUser::dashboard سيتحقق من لوحة الوجهة عبر ContentAccess.

## drafts — ضبط الاستيراد والمسودات ومراجعات التعديل
الملفات المعتمدة فقط routes/admin/{draft_import.rs,draft_import/validation.rs,draft_import/tests.rs,edit_reviews.rs,edit_reviews/review.rs,edit_reviews/tests.rs}

تحقق من حقوق المصدر والجمهور في كل مرحلة للاستيراد والمراجعة وتأكيد التعديلات مع فحص المراجعة وتعدد المصادر. امنع إعادة تسليم معرّفات نتيجة سابقة بعد تغير الحقوق. اختبارات.

## viewer-files — تحقق جديد قبل تنزيل PDF وYAML
الملفات المعتمدة فقط frontend/src/features/export/{pdf/runCards.ts,pdf/runCards.test.ts,useDashboardExport.ts,useExportJob.ts} وfrontend/src/features/dashboards/{DashboardHeader.tsx,exportYaml.ts}

اختبر ثم افحص صلاحية اللوحة/البطاقة وتغير access_revision قبل استخدام النسخة ومباشرة قبل تنزيل PDF وYAML. لا تسليم عند الفشل أو التغيير. احتفظ باختبارات الكاش المشروع، لا تضعف اختبارًا قائمًا. لا تغيير مرئي جديد. نسق بقراءة session.ts فقط، اختبارات vitest المحددة بلا شبكة.

## projection-audit — تصميم اختبارات إسقاط الأعمدة
الملفات المعتمدة فقط docs/reports/field-projection-plan.md فقط، قراءة كود المحرك ومسارات المستعرض داخل مجهر

حلل عقد المرحلة الرابعة قبل التنفيذ. قدم خطة شرائح متوازية لكل محرك وواجهات Rust فعلية بالأنواع والملفات لاختبارات الأسماء والأنواع والإسقاط والحجب في نفس اتصال القراءة تحت تغيير المخطط. اقرأ الكود الفعلي. لا تعدل المنتج الآن، وثق ما يمكن إثباته وما يحتاج محركًا حيًا.

## release-audit — تدقيق استعداد إصدار ٢٫١١
الملفات المعتمدة فقط docs/reports/field-release-audit.md فقط، قراءة مستندات الإصدار وسكربتاته وملفات الاعتماد داخل مجهر

جرد دقيق مختصر للإصدار والوثائق والإصدارات السابقة ونسخ الحزم وسياسة النشر وفحوص الجودة المطلوبة من المستودع حصراً. لا نشر أو وصول خارجي أو قراءة بيئة. ميّز المسائل المثبتة عن المتوقعة وحصر الملفات للتحديث.


## assistant-clarity — تبسيط الربط وتكبير الأزرار
الملفات المعتمدة فقط frontend/src/features/assistant/{Assistant.tsx,Assistant.test.tsx,AssistantPage.tsx,AssistantPage.test.tsx} وfrontend/src/i18n/{ar.json,en.json}

نفذ إصلاحات تقرير docs/reports/design-review-211.md لربط المساعد. ابدأ باختبارات. مهمة واحدة واضحة، نص كبير، إعداد المسارات عند الطلب وبمدخل واضح للمرة الأولى، أزرار كبيرة مريحة ٤٤ على اللمس ووضوح الإلغاء عند فقد الأهلية في المدخلين، تبسيط نص إقرار النشر ودقته مع حماية المصادر، التزم بالتصميم والأمان الحاليين. لا تستخدم محارف مخفية. لا تضعف اختبارات موجودة. اختبر بـvitest داخل المسار بلا شبكة. مراجعتك مستقلة مع مراجع التصميم بعد التنفيذ.

## preview-clarity — وضوح معاينة صلاحيات الحقول
الملفات المعتمدة فقط docs/design/{field-preview-comp.html,field-preview.md} وdocs/reports/field-preview-clarity.md

نفّذ على نموذج الحقول فقط تصحيح تحذير عمود الجوال الديناميكي وتبسيط التسلسل ووضوح أثر التأكيد والسحب وأزرار واضحة كبيرة مريحة ونص مريح وقليل بلا تشتيت حسب الملاحظات في docs/reports/design-review-211.md. حافظ على الحماية ومبدأ توضيح الأثر. النموذج المرجعي عربي فقط وتُراجع اللغتان في المنتج. لا تعدل التطبيق أو تفتح متصفحًا وسيراجع المراجع النتيجة.

## design-access — مراجعة وضوح الجلسة والمنع
الملفات المعتمدة فقط docs/reports/design-access-211.md وأدلة مؤقتة في target/design-access فقط

أنت مراجع مستقل للتغييرات المرئية في AuthGuard وValueListFilter، راجع حالات العودة والتحقق والخطأ والمنع وإعادة المحاولة في المنتج الفعلي. تحقق وفق قواعد القسم ٤ على الجوال والحاسوب بالعربية والإنجليزية في الوضعين مع التكبير ولوحة المفاتيح. استخدم Python3 -B ثم from playwright.sync_api import sync_playwright قبل تغيير HOME داخل Python إلى target/design-access/home وTMPDIR إلى target/design-access/tmp ثم pw.chromium.launch(channel="chrome", headless=True) مع عزل الشبكة وحساب مولّد. نجح لدى المدير فعليًا. يسمح بخادم تجريبي 127.0.0.1 مؤقت فقط توقفه أنت في نفس الأمر، أصول محلية فقط. افحص الصور بنفسك وسجّل قرارًا محددا.


## مراجعة الربط بين widgets وxlsx
انتهت الشريحتان. يعتمد المدير لمحادثة xlsx وحدها تعديل routes/{widgets.rs,widget_field_tests.rs,export/mod.rs,export/cards.rs,export/field_tests.rs} لتصحيح رفض صاحب «الكل» في اللوحات المحمية. يسمح بتغيير توقيع open_with هنا لنقل قرار ContentAccess المفحوص مرة واحدة للملف، مع اختبار كل من السماح والمنع. ولا يُعدّ الرفض الشامل نجاحًا.

## تصحيحات مراجعة التكامل الأولى
- viewer-files مهمة ثانية في frontend/src/features/export/pdf/{job.ts,runCards.ts,runCards.test.ts,job.test.ts} وfrontend/src/features/dashboards/{exportYaml.ts,DashboardHeader.tsx}. إثبات منع الملف عند تبدّل الإذن بعد الرسم حتى مع الكاش.
- builder مهمة ثانية في routes/build_tests/{questions/suspended.rs,field_access.rs,question_writes.rs}. أبق الاختبار الإيجابي بكل عملياته على لوحة مستقلة فعلًا. غيّر توقعات اللوحة المرتبطة بفلتر متوقف إلى المنع مع إثبات عدم الكتابة وفق عقد المرحلة الثالثة. لا حذف ولا إضعاف لفحص.
- alerts-api مهمة ثانية في crates/bi-store/src/repos/{alerts/mod.rs,reports/mod.rs,public_links.rs} وcrates/bi-store/tests/field_channel_writes.rs. امنع إنشاء أو تغيير قناة عند حدوث حماية بين فحص المسار والكتابة بالتحقق الذري. حافظ على الحذف والانسحاب وتجنّب التكرار واستعمل dependencies_in في المعاملة إذا لزم. اختبر الفشل الذري على القنوات الثلاث. اختبارات تُحاكي قناة قديمة تجهّزها قبل الحماية.
- decision وtrash تصحيح الربط داخل الملفات السابقة فقط. لا تعطيل للتحذيرات.

## browser-cache مراجعة أزرار الاسترداد
ملفات التعديل frontend/src/features/auth/{AuthGuard.tsx,AuthGuard.test.tsx} وfrontend/src/components/{ErrorState.tsx,ErrorState.test.tsx} وfrontend/src/features/dashboards/ValueNotes.tsx. تطبيق ملاحظات المراجع بخصوص مساحة اللمس، لا تغيير عام لبقية الأزرار.

## فحوص المدير ومراجعة الدوال
تشمل البوابة just check وjust test-db وjust mem وjust mem-linux وصلة المساعد. تستخدم قواعد مولّدة فقط في حاويات مجهر المؤقتة المعزولة وملف SQLite محلي تحت target. يحذف المدير نواتجه الخاصة. لا تفعيل على بيانات حقيقية.
- decision شريحة تنظيف ضمن rbac/content.rs وrbac/content_tests.rs وroutes/access.rs. راجع الوظائف غير المستخدمة بعد اجتماع الشرائح. اختبر استقلال قرار الحماية عن رؤية المجلد دون إنشاء دوال إنتاج للاختبارات فقط.

## مراجعة تكامل الاختبارات
- favorites تعدّل عند اللزوم routes/{explorer/revision_tests.rs,me.rs,me/tests.rs} لإعداد مشروع اصطناعي موجود مع الحفاظ على إثبات تسجيل الزيارة فقط بعد تمام تسليم صفحة مأذونة. إثبات عدم تسجيل قاعدة غائبة أو ممنوعة. لا تجاوز للسحب.
- builder وalerts-run وwrite-widget إصلاح إخفاقات tests2 في ملفاتها المثبتة فقط. يحتفظ الخادم بـ422 للمدخل غير الصالح قبل طلب السجلات، ويحمي الأثر عند تنفيذ تعديل صالح.

## review-read — تدقيق مسارات العرض وحجب المصادر
الملفات المعتمدة فقط docs/reports/delivery-read-review.md فقط

مراجعة بعد اجتماع الشرائح من شيفرة العمل الحالية قراءة فقط. راجع منطق العقد في قوائم المحتوى والتسليم المباشر والنتائج وقيم الفلاتر والكاش وملفات CSV وXLSX وPDF وYAML وحالات السحب. اكتب بإيجاز حالات منع التسليم غير المتحققة المؤثرة فقط مع مواضعها المحددة واقتراح أقل إصلاح، ولا تعدّل الكود. افحص أثر إعادة تفعيل الكاش والنسخ القديمة. لا تختبر خارج المشروع.

## review-write — تدقيق قرارات التعديل والاستعادة
الملفات المعتمدة فقط docs/reports/delivery-write-review.md فقط

راجع تغطية منع التأليف والتعديل على العناصر المحجوبة وتبعات النقل والاستعادة والأقفال والمسودات ومراجعة النشر، خصوصًا أي طريق لم يغطه الملف الحالي مثل الترتيب والتبويبات والاستيراد. تقرير موجز بالأولوية والأثر والملف والسطر وفجوات الاختبار المؤثرة فقط. لا تعديل منتج ولا فحص خارجي.

## review-channel — تدقيق القنوات والمساعد
الملفات المعتمدة فقط docs/reports/delivery-channel-review.md فقط

مراجعة وظيفية للتكامل في 027 والمساعد والروابط والتنبيهات والتقارير بما فيها إيقافها وسحبها في التزامن وسلامة الانسحاب. اختبر فرضياتك بقراءة شيفرة العمل الحالية، اذكر عيوبًا مثبتة مؤثرة فقط مع الملف والسطر وأقل تصحيح. لا تعديل منتج أو فحص خارجي.

## اتفاق جولة مراجعة التكامل
البنود الأحدث أدناه مهام جديدة مستقلة للنطاق المكتوب فقط. تقارير delivery-*-review.md تصف حال ما قبل الإصلاح. عند إزالة دوال أو فصل اختبارات لا تُضعف التغطية.
يوفّر cache-revision في crate::query::cache دالة pub(crate) async fn generation(pool: &SqlitePool) -> Result<i64, AppError> تقرأ field_state.revision، ودالتي ResultCache::get_at(revision: i64, widget_id: i64, filters: &FilterValues) وkeep_at(revision: i64, owner: Owner, filters: FilterValues, output: Output) بنفس نتيجتي get وkeep. يستعملها public من ملف run.rs، ويحفظ revision قبل جلب الهدف. لا يغير public أي ملف للكاش. تتأكد cache-revision من صلاحية المفاتيح القديمة في اختبارات التسخين فقط بلا تجاوز لقيود الإنتاج. تتولى public التحقق مرة أخرى قبل الكتابة والقراءة من الكاش والبث. لا تمنح مراجعة الحماية وحدها صلاحية دون فحص التبعية والمصدر.
## public — حظر الروابط العامة والنتائج المخزنة
الملفات المعتمدة فقط routes/public/{mod.rs,page.rs,run.rs,tests.rs,field_tests.rs,delivery.rs}

صحح البندين ١ و٢ من docs/reports/delivery-channel-review.md. ثبّت المراجعة قبل فتح الرابط باسم revision عبر crate::query::cache::generation(&state.pool).await? واستخدم get_at وkeep_at حسب اتفاق نهاية الملف. افحصها مع الرمز بعد الانتظار وقبل التنفيذ وقبل كل دفعة حتى الكاش. امنع تبدّل تعريف البطاقة وقت الانتظار. انقل اختبارات الحماية إلى ملف مستقل لأن tests.rs تجاوز الحجم دون حذف أي اختبار.

## cache-revision — حماية النسخ المخزنة بعد السحب
الملفات المعتمدة فقط query/{cache.rs,cache/revision_tests.rs} وroutes/{widgets.rs,filter_values.rs,widget_field_tests.rs,filter_values/field_tests.rs}

نفذ البند الثاني من docs/reports/delivery-read-review.md للمستخدمين وإتاحة واجهة الكاش المشترك للقناة العامة وفق الاتفاق. تغطية نتيجة قديمة كتبت بعد سحب وإعادة القاعدة أو تبدل المصدر، والخلط بين نسخ التعريف. حافظ على أحجام التخزين والكاش الناجح واختبارات التسخين القديمة من دون سماح لمفتاح قديم في الإنتاج.

## preview — حماية معاينة SQL عند السحب
الملفات المعتمدة فقط routes/{preview.rs,build_tests/preview.rs,build_tests/field_access.rs}

نفذ البند الأول من docs/reports/delivery-read-review.md. أعد التحقق بعد الانتظار وقبل التنفيذ والتسليم وعلى كل دفعة مع BrowserAccess قبل BuildUser، اختبر سحب الإذن وإعادته أثناء الانتظار دون تشغيل على مصدر.

## search — تنقية البحث وشجرة مساحة العمل
الملفات المعتمدة فقط routes/{search.rs,search/tables.rs,search/limit_tests.rs,workspace.rs,workspace/nav_tests.rs}

نفّذ البند ٣ من docs/reports/delivery-read-review.md للبحث والشجرة فقط. BrowserAccess من أول الطلب وdeliver وإعادة الفحص بعد انتظار الفهرس دون كسر توقيع مستخدم خارجي أو تغيير مسارات مشروع مستقل. اختبارات.

## favorites — المفضلة والزيارات الحديثة
الملفات المعتمدة فقط routes/{me.rs,me/tests.rs,me/field_tests.rs}

نفذ البند ٣ من docs/reports/delivery-read-review.md للحديثة والمفضلة. سلّم عبر BrowserAccess وتحقق قبل التسليم. افصل اختبارات الحماية عن me/tests.rs الذي تجاوز الحجم دون حذف أي ضمان.

## viewer-files — تحقق جديد قبل تنزيل PDF وYAML
الملفات المعتمدة فقط frontend/src/features/export/{pdf/runCards.ts,pdf/runCards.test.ts,useExportJob.ts} وfrontend/src/features/dashboards/{DashboardHeader.tsx,exportYaml.ts} وfrontend/src/api/session.ts

نفذ البند الرابع من docs/reports/delivery-read-review.md. اربط المنع وتغيّر الحساب بإبطال النسخة المعروضة فعليًا وإلغاء الكاش عبر الأدوات الموجودة. شغّل Vitest لنطاقك دون شبكة، لا تعديل مرئي.

## csv-session — إلغاء تنزيل CSV عند تغيير الجلسة
الملفات المعتمدة فقط frontend/src/features/dashboards/{exportCsv.ts,useCardExport.ts,rows/RowsHeader.tsx,exportCsv.test.ts} وfrontend/src/features/explorer/{exportTable.ts,exportTable.test.ts}

نفذ البند الخامس من docs/reports/delivery-read-review.md مع اختبارات إلغاء قبل تسليم الملف والانتقال بين الحسابات وتغير المراجعة. شغّل Vitest محددًا فقط دون شبكة. لا تعدل ملفات session.ts أو تستحدث تغييرًا مرئيًا.

## mcp-review — صلاحيات جمهور النشر في المساعد
الملفات المعتمدة فقط routes/admin/assistant/{review.rs,review_tests.rs,audience.rs} وcrates/bi-store/src/repos/assistant.rs

عالج البند الأخير في docs/reports/delivery-write-review.md. لا يبطل النشر الناجح إيصال إعادته الفورية تحت الحماية، مع إعادة فحص الشروط ورفضه عند سحب حقيقي. اختبارات.

## channel-revoke — إبطال الروابط وتعليق قنوات التسليم
الملفات المعتمدة فقط crates/bi-store/migrations/027_field_channels.sql وcrates/bi-store/tests/{field_channel_changes.rs,field_channels.rs,field_assistant_revocation.rs}

عالج البند الثالث من docs/reports/delivery-channel-review.md في 027 غير المنشور. اسحب ربط المساعد المتأثر وسياساته غير المؤهلة ذريًا دون إحياء بعد سحب ثم إعادة حتى بلا طلب وسطهما. لا تبطل دورًا مستقلًا على مصدر آخر دون مبرر. اختبر ذلك. افحص أيضًا أثر تحديث مصدر مع تغير نسخته. لا تعديل لملف ترحيل قديم.

## drafts — ضبط الاستيراد والمسودات ومراجعات التعديل
الملفات المعتمدة فقط routes/admin/{edit_reviews/tests.rs,edit_reviews/field_tests.rs,edit_reviews.rs}

افصل اختبارات الحماية الجديدة إلى وحدة اختبارات مستقلة، دون حذف أو تقليل التغطية. تجاوز tests.rs الحد الذي كشفه target/manager-qa/rules1.log.

## mail-api — إعداد التقارير وتجربة الإرسال
الملفات المعتمدة فقط routes/admin/{schedules/mod.rs,schedules/field_tests.rs,alerts/mod.rs,alerts/tests/protection.rs} وroutes/leave.rs

عالج البند ٥ من docs/reports/delivery-channel-review.md. احجب تفاصيل التقارير والتنبيهات المتأثرة قبل عرض قيمها وتسمياتها أو المستلمين حتى عند التعليق، وفحص الحماية على القائمة بدفعة واحدة. لا تمنع الحذف والانسحاب الآمن. اختبر المنع والقنوات غير المتأثرة.

## mail-delivery — سحب الموافقة قبل إرسال الرسالة
الملفات المعتمدة فقط mail/{send.rs,mod.rs,tests.rs} وalerts/run.rs وreports/run.rs وalerts/measure.rs

عالج البندين ٤ و٦ من docs/reports/delivery-channel-review.md. تحقق مباشرة قبل كتابة نص الرسالة وبعد كل انتظار أو إعادة. تجاوز المنسحب وحده مع حفظ العدادات وإيقاف القناة المحمية كلياً. اختبارات محلية فقط بلا إرسال أو شبكة. أعد استخدام أدوات التسليم بلا دوال متضخمة. إذا احتجت تمديدًا لبريد التجربة فحدد عقدك بدقة.

## retry — ضبط إعادة المحاولة بعد إيقاف القنوات
الملفات المعتمدة فقط crates/bi-store/src/repos/{alerts/checks.rs,reports/runs.rs} وcrates/bi-store/tests/{field_channel_retry.rs,field_alert_retry.rs}

صحح البند ٧ من docs/reports/delivery-channel-review.md في المخزن والاختبارات. لا تعد جدولة إرسال قديم بعد إيقاف القناة وتأكد من ثبات النسخة عند الحفظ، واحتفظ بسجل انتهاء التشغيل والعدادات دون تغيير تواقيع المستخدمين المتزامنين بلا تنسيق.

## layouts — تأمين استيراد تخطيط اللوحات
الملفات المعتمدة فقط routes/admin/{layouts.rs,layouts/file.rs,layouts/manual.rs,layouts/tests.rs,layouts/access.rs,layouts/field_tests.rs}

عالج البند الأول من docs/reports/delivery-write-review.md. امنع ظهور اللوحة المحجوبة في معاينة التخطيط وكل مخرجاتها قبل المطابقة والعد وفي التطبيق، وأعد التحقق داخل المعاملة مع اختبار تراجع كامل للتطبيق. لا تعدل المخزن خارج النطاق.


## مراجعة قائمة القيم بعد القياس
- browser-cache مهمة مرئية في frontend/src/features/dashboards/{ValuePanelShell.tsx,ValuePanelShell.test.tsx,valuePanelPosition.ts,ValueListPanel.tsx} بالقدر اللازم. صحح تموضع القائمة بالكامل داخل مساحة المحتوى عند فتح الشريط وتغيير القياس والمحتوى في الاتجاهين. حافظ على ورقة الهاتف والتكبير. الاختبار لا يتطلب اعتماديات جديدة.
- design-access يضيف في target/design-access/visual.py المؤقت وحده قياس الظهور الحقيقي وإمكان تلقي الحدث بمركز الزر والعناصر ذات الصلة، ويعيد المراجعة المستقلة بعد الفحص.
- المرجع للملاحظات الفنية docs/reports/delivery-read-review.md وdocs/reports/delivery-write-review.md وdocs/reports/delivery-channel-review.md.
## جولة ثبات الكتابة
تعالج الشرائح التالية البند الثاني من docs/reports/delivery-write-review.md. يوفّر بند stamp دالة BuildUser::revision(&self) -> i64 ودالة عامة bi_store::repos::permissions::require_revision(conn: &mut SqliteConnection, expected: i64) -> Result<(), StoreError> تفشل بـ StoreError::Conflict عند الاختلاف. على كل كتابة من واجهة المستخدم مرّر user.revision() إلى دالة تخزين بمراجعة، افحصها داخل معاملة SQLite قبل أول تغيير بعد حيازة قفل الكتابة، لا تحقق منفصل قبل المعاملة. عامل المنح ومراجعة المحتوى والأقفال كقرار واحد. حافظ على استخدام الدوال السابقة في تجهيز المخازن، لا تكرر المنطق. اختبارات المعاملة ببيانات اصطناعية. في questions/mod.rs يملك stamp-questions وحده إعادة تصدير add_to_dashboard_at من place بنفس معلمات add_to_dashboard مع revision:i64 في النهاية، ويملك stamp-widgets تعريفها في place.rs.
## stamp — تثبيت مراجعة الصلاحيات مع الكتابة
الملفات المعتمدة فقط routes/build.rs وroutes/build_tests/field_access.rs وcrates/bi-store/src/repos/permissions.rs وcrates/bi-store/tests/field_write_revision.rs

نفذ دالتي اتفاق الكتابة. أثبت أن تحميل الشجرة والمنح والمراجعة يجري في لقطة واحدة مع مطابقة هوية الحساب النشط حتى عند تغيّر الدور. ضمن القراءة عبر BuildUser::load إذا سبق للمتصل بدء معاملة. اختبر التعارض عند تغيير المراجعة بما فيه السحب والإعادة، والاستمرار حين لا تغيير. لا تغيّر تواقيع المستخدمين الحاليين.

## stamp-tabs — ثبات التبويبات وترتيب البطاقات
الملفات المعتمدة فقط routes/admin/{tabs.rs,arrangement.rs} وcrates/bi-store/src/repos/{tabs.rs,arrangement.rs} وcrates/bi-store/tests/field_tab_revision.rs

افحص المراجعة داخل معاملة إنشاء وتعديل وحذف التبويبات وحفظ الترتيب فرادى. حافظ على مستخدمي save_in الحاليين للمعاملات والنموذج القديم لاختبارات التخزين. اختبر تغيّر المنحة أو القفل بين المعاينة والحفظ والتراجع الذري دون تغيير آخرين.

## stamp-boards — ثبات كتابة اللوحة والمجلد
الملفات المعتمدة فقط routes/admin/{dashboards.rs,folders.rs} وcrates/bi-store/src/repos/{dashboards.rs,folders.rs} وcrates/bi-store/tests/field_board_revision.rs

ثبّت مراجعة الكتابة للوحة والمجلد عند الإنشاء والتعديل والنقل والحذف الفعلي للمجلد. لحذف لوحة إلى المهملات استدعِ trash::trash_dashboard_at(&state.pool,id,user.revision()) المتكفل به بند stamp-trash. اختبر السحب أثناء الكتابة.

## stamp-questions — ثبات تحديث السؤال المشترك
الملفات المعتمدة فقط routes/admin/{questions.rs,widgets/save.rs} وcrates/bi-store/src/repos/questions/{mod.rs,write.rs} وcrates/bi-store/tests/field_question_revision.rs

افحص المراجعة للإنشاء وتحديث السؤال المشترك وحفظ البطاقة كسؤال لحماية المواضع والأقفال داخل المعاملة. عند الحذف استخدم trash::trash_question_at(&state.pool,id,user.revision()) المتكفل به بند stamp-trash. اختبر منع الكتابة المتأخرة وعدم توسيع الجمهور.

## stamp-widgets — ثبات وضع البطاقات وتعديلها
الملفات المعتمدة فقط routes/admin/{widgets.rs,widgets/place.rs} وcrates/bi-store/src/repos/{widgets/mod.rs,widgets/write.rs,questions/place.rs,questions/mod.rs} مع اقتصار questions/mod.rs على إعادة تصدير دالة place إن لزم بالتنسيق

افحص المراجعة للبطاقات الخاصة ووضع السؤال المشترك وتعديل البطاقة وحذفها ضمن المعاملة. لا تلمس questions/mod.rs، زميل السؤال يتولى التصدير إذا لزم. ضع اختباراتك في crates/bi-store/tests/field_widget_revision.rs بدلاً منه. حافظ على الاستخدامات الحالية بالدوال ذات مراجعة مستقلة.

## stamp-trash — حماية حذف العناصر المحجوبة بالتزامن
الملفات المعتمدة فقط crates/bi-store/src/repos/trash.rs وcrates/bi-store/tests/field_trash_revision.rs وroutes/admin/trash.rs

نفذ في المخزن trash_dashboard_at(pool: &SqlitePool, id:i64, revision:i64) وtrash_question_at بنفس التوقيع كدوال عامة تراعي المراجعة قبل التغيير داخل المعاملة. لا تغير تواقيع القديمة. استخدم user.revision() أيضًا عند استعادة ومسح عنصر في الخادم بدل أخذ المراجعة بعد تحميل الحقوق، واختبر التعارض.

## lock-revision — تجديد المراجعة عند تغير الأقفال
الملفات المعتمدة فقط crates/bi-store/migrations/028_field_lock_revision.sql وcrates/bi-store/tests/field_lock_revision.rs وcrates/bi-store/tests/field_lock_regression.rs

أضف مشغلات مراجعة تغيّر الأقفال بمصدرها كإضافة أو حذف رابط عام أو تقرير أو تنبيه أو نقل موضع القفل لحماية الكتابة المتزامنة. لا تمس 027 ولا تكرر رفعًا قائمًا ولا تحدّث عند مجرد الاستخدام أو انتهاء التشغيل. راجع التوافق مع تحرير الحمل القديم، خصوصا الإيصالات واختبارات field_state. اكتب اختبارًا قبل التعديل يوضح إضافة قفل أثناء انتظار حفظ.


## search توسيع التحقق
ضمن مهمة إعادة التحقق قبل الفهرس أضف crates/bi-engine/src/explorer.rs إلى ملفات البحث والشجرة المعتمدة لتبقى ستة. حافظ على الاستخدام السابق وتجنب اعتماد الخادم في المحرك.

## إكمال ربط النقل وإعادة المحاولة
- csv-session في frontend/src/api/client.ts وfrontend/src/features/explorer/{exportTable.ts,exportTable.test.ts} فقط. ألغِ نقل الملف على تغيّر الحساب أو الإذن مع الحفاظ على بقية مستخدمي API.
- بعد انتهاء mail-delivery تُضاف لمحادثة retry شريحة ثانية تقتصر على alerts/{run.rs,field_tests.rs} وreports/{run.rs,field_tests.rs} لإمرار المراجعة الأصلية دون إعادة قراءة متأخرة إلى record_at وfinish_run_at.

## مصادقة تجربة البريد والكاش
- mail-delivery خطوة لاحقة في reports/draft.rs وalerts/draft.rs وmail/tests.rs تمنع تسليم رسائل التجربة عند تغيّر الأهلية حتى آخر انتظار.
- cache-revision وpublic وmail-run ستُفصل شرائح مسارات الكاش في الجولة التالية. لا تتغير قراءة الكاش مطلقاً في اختبارات cfg(test) عن الإنتاج. حظر أي مسار بديل يعيد نتائج دون بصمة ومعرّف مراجعة.
## عقد الكاش في الجولة الختامية
لا مسار اختباري يتجاوز توقيع المراجعة، تُقرأ المدخلات دائمًا بالمفتاح الحقيقي نفسه. يوفر cache-revision في crate::test_support مساعد اختبار pub(crate) async fn warm_widget(state: &AppState, owner: crate::query::cache::Owner, values: crate::query::filters::FilterValues, output: bi_engine::limits::Output) -> (i64, crate::query::filters::FilterValues) يقرأ المراجعة الحالية ويفتح Card::load وTarget::of ويستعمل target.cache_values(&values) ثم keep_at ويعيد (revision, key) لفحص الإزالة عند الحاجة. تستدعيه الشرائح بـcrate::test_support::warm_widget(...).await. لا إنشاء صلاحية وهمية إذا كانت العينة تحتاج مصدرًا حقيقيًا، صحّح إعداد العينة الاصطناعية. للفلتر تسخين بمراجعة وبصمة مستقلة.
## cache-revision — حماية النسخ المخزنة بعد السحب
الملفات المعتمدة فقط query/{cache.rs,cache/revision_tests.rs} وroutes/{widgets.rs,widget_field_tests.rs} وtest_support/mod.rs إن كان موجودًا وإلا test_support.rs

أرفض fallback عبر self.fixture(key) وأرفض اختلاف التنفيذ تحت cfg(test). أزل هذا التفريع ودالتي get/keep الصورتين الإنتاجيتين اللتين لا تفعلان شيئًا. أصلح تسخين اختبارات widgets ونفّذ مساعد warm_widget في test_support كما في عقد الجولة الأخيرة، واستعمله حيث يجب. لا تغيّر توقيع get_at/keep_at ولا طريقة حساب بصمة Target::cache_values. اختبارات الوحدات المنعزلة للكاش في revision_tests وحدها يجوز أن تستخدم رقم مراجعة ثابتًا دون تعديل منطق البحث عن عنصر أو تحميله مطلقًا. لا تخفِ أي اختبار.

## warm-read — مطابقة نسخ الاختبار لمسار النتائج
الملفات المعتمدة فقط query/slot.rs وroutes/{drill_tests.rs,questions/tests/runs.rs,questions/tests/boards.rs}

استبدل كل تسخين اختباري للبطاقات يستخدم cache.keep الوهمية في هذه الملفات باستدعاء warm_widget بحسب عقد الجولة وتابع إثبات الكاش السابق قبل الإبطال بمفتاحه الصحيح بما فيه اختبار لوحة مشتركة. لا تغيير إنتاجي.

## warm-values — مطابقة اختبارات فلاتر القيم
الملفات المعتمدة فقط routes/filter_values.rs وroutes/filter_values/{tests.rs,field_tests.rs,tests/live.rs}

اجعل تسخين اختبارات الفلاتر مطابقًا لمفتاح الإنتاج بالضبط عبر keep_values_at وget_values_at باستعمال مراجعة المخزن الحالية وبصمة التعريف نفسها، دون إعادة بناء منطق بديل. تأكد من أن اختبارات الإبطال تلتقط المفتاح قبل التغيير وتتحقق من إزالته فعليًا.

## public — حظر الروابط العامة والنتائج المخزنة
الملفات المعتمدة فقط routes/public/{run.rs,tests.rs,field_tests.rs,relative_tests.rs,delivery.rs}

أزل الاعتماد على cache.keep الاختبارية في cached. استعمل warm_widget في test_support وفق اتفاق آخر ملف المسار في كل حالات التسخين. حافظ على نفس الاختبارات والتخزين الفعلي مع المطابقة التامة بعد الحماية. تأكد من مطابقة مفتاح إنتاج الزائر ومفتاح المستخدم وإعادة التحقق قبل كل دفعة.

## mail-run — منع إرسال التقارير المحمية
الملفات المعتمدة فقط reports/{gather.rs,field_tests.rs,live_tests/mod.rs}

انقل التقارير من get/keep إلى get_at/keep_at مع loaded.revision وtarget.cache_values(values)? كالمستخدم، مع إمرار values الأصلية للتنفيذ. أعد التحقق قبل القراءة والتخزين. اختبر التوافق وتسخين فعلي واستبعاد الإذن القديم دون تعطيل اختبارات.


## mail-delivery مراجعة أخيرة
اعتماد mail/{mod.rs,send.rs,tests.rs} لإصلاح استعلامات ربط الاشتراك وترتيب استدعاء الدالة عند الاختبار. شغّل المنطق الفعلي نفسه للحماية ولا تستخدم استثناءات لتمرير فحص.

## علاج رفض ردّ حفظ قناة سليمة
- lock-revision يملك حصراً crates/bi-store/migrations/028_field_lock_revision.sql وcrates/bi-store/tests/{field_lock_revision.rs,field_access_migration.rs}. افصل قفل تعديل المحتوى عن مراجعة تسليم الصلاحية في 028 غير المنشور. أضف عداد lock_revision إلى field_state افتراضي 0، وعمود write_revision محسوب افتراضيًا VIRTUAL يساوي revision + lock_revision مع حظر تجاوز INTEGER. مشغّلات 028 ترفع lock_revision فقط، ولا تغيّر مشغلات الحماية أو 026 و027. اختبر بقاء مراجعة الصلاحية ثابتة وزيادة مراجعة الكتابة على القفل وبقاء الفشل المغلق والتراجع الذري. اجعل اختبارات المعرّف في الترحيل تستخدم أسماء الأعمدة صراحةً لتظل مفيدة.
- stamp يملك حصراً crates/bi-store/src/repos/{permissions.rs,trash.rs} وcrates/bi-server/src/{routes/build.rs,routes/admin/edit_reviews/review.rs} وcrates/bi-store/tests/field_write_revision.rs. تستعمل require_revision وtrash::access_revision وBuildUser::load ومراجعة التحرير والمسودة العمود field_state.write_revision بدل revision لتحفظ كلا الشرطين. لا تغيّر مراجعة جلسة المتصفح ولا الحماية وقت التسليم مطلقًا. اختبر أن تغيير القفل يبطل الكتابة وأن سحب الحق يبطلها أيضًا بدون إضعاف.


## cache-revision — اتساق مراجعة الكاش والرابط بعد الفصل
ملكيتك فقط query/cache.rs وquery/cache/revision_tests.rs وroutes/public/field_tests.rs ضمن خادم bi-server/src. أصبح trash::access_revision يعيد write_revision للكتابة بما فيها الأقفال. اجعل generation تقرأ field_state.revision المحضة للتسليم، تماماً كما في public/delivery.rs. اختبر رابطًا بعد وجود جلسة وتغيّر قفل مستقل، ينجح ثم يُمنع عند سحبه أو تغير الأهلية؛ اختبار الانحدار أولاً.

## stamp-questions — اختبارات عدّاد الكتابة
حصتك الجديدة فقط crates/bi-store/tests/field_{question,widget,tab}_revision.rs. استعمل trash::access_revision للكتابة الذي يجمع مراجعة الحقوق والأقفال بدلا من SELECT revision لقراءات شروط الكتابة فقط، ولا تضعف أي اختبار. فشل new_public_lock_keeps_a_private_card_out_of_the_destination_folder بConflict لأن اختبار النجاح الأخير يرسل عداد التسليم عوضًا عن عداد الكتابة. لا cargo.
## المرحلة الرابعة داخل مسار حماية التسليم نفسه
تبدأ فقط عند قبول حماية الطرق القائمة. يُقرأ docs/reports/field-projection-plan.md كاملاً وdocs/design/field-access.md. الاختبار أولاً في كل شريحة، ولا تفعيل أو كتابة منح حقيقية. مرجع الملفات E هو crates/bi-engine/src/ وD هو crates/bi-store/src/repos/ وS هو crates/bi-server/src/. لا تشغيل cargo من المحادثات. المدير يشغّل فحوص المحركات على قواعد حصريًا من scripts/test-db.sh ببيانات مؤقتة مولدة. اختبارات الشبكة الوحيدة عبر ميزات live-db وlive-postgres.
- selection يوفّر D permissions::selection::{Selection,SelectedTable,SelectedColumn,selected_in} بالضبط كما في تقرير الخطة (حقول عامة مملوكة، يشتق الجدول والعمود Serialize وDeserialize وClone وPartialEq وEq وDebug وإنكار الحقول الزائدة)، ومعهما pub fn validate(tables: &[SelectedTable]) -> Result<(),StoreError> لفحص الحدود وإعادة الاستخدام في مرحلة الحفظ. column_type هو COLUMN_TYPE الكامل من الفهرس حرفياً. 
- browse-scope يوفّر S rbac::browse::BrowseScope::{Full,Selected(Selection)} و pub(crate) async fn resolve(conn: &mut SqliteConnection, user: &User, project_id: i64) -> Result<BrowseScope,AppError> كما في التقرير، مع pub(crate) async fn load(pool: &SqlitePool, user:&User, project_id:i64) -> Result<(Project,BrowseScope),AppError> تدير معاملة قصيرة تحيط بالقراءة. ودالة pub(crate) async fn selected_projects(pool:&SqlitePool,user:&User) -> Result<Vec<i64>,AppError> بقراءة دفعة لإلحاق المصادر المسموحة قبل القطع في البحث والاكتشاف، ولا توسّع for_user أو منح المحتوى. 
- engine-api يوفّر E explorer::selected::{GrantColumn,GrantTable,schema,browse,export} بالتواقيع الحرفية المستعارة في التقرير. وأيضًا دالة pub(crate) fn render(table:&Table, query:&TableQuery<'_>, page:Option<PageRequest>, project:&ProjectSource)->Result<Rendered,EngineError> تستعمل الجدول المتحقق منه حصراً. بعد فحص الأسماء والمهلة والخانة ونوع المحرك يتصل بـ mysql::projection::schema(pool:&MySqlPool,project:&ProjectSource,tables:&[GrantTable<'_>],deadline:tokio::time::Instant)->Result<Catalog,EngineError> وmysql::projection::fetch(pool:&MySqlPool,project:&ProjectSource,grant:&GrantTable<'_>,query:&TableQuery<'_>,page:Option<PageRequest>,deadline:tokio::time::Instant)->Result<Fetched,EngineError> وهما async من شريحة pin.
- pin يملك E mysql/mod.rs وmysql/projection.rs ويعلن داخله mod metadata; mod descriptor; ويحضر عبر metadata::inspect(conn:&mut PoolConnection<MySql>,db:&str,grant:&GrantTable<'_>)->Result<Projection,EngineError> وهي async. تعريف pub(crate) struct Projection { pub(crate) table: Table, pub(crate) column_types: Vec<String> } في mysql/projection.rs. نوع COLUMN_TYPE كامل متواز بالترتيب الفيزيائي. لا تدخل أسماء غير موثقة في SQL. يستخدم read::read_projected كما في تقرير الخطة مع Projection وSink::Buffer. لا رفع استثناء لمجرد عدم توفر جدول واحد في schema، احجب غير الموثوق ولا تكشف أي اسم. فشل أوسع مغلق. 
- metadata يملك E mysql/projection/metadata.rs وتوابعه، يعرّف inspect. يجب إثبات النسخة MySQL 8 أو MariaDB 11 واسم قاعدة الجلسة وحالة الأحرف وفحوصات الأسماء والأنواع والمفاتيح والحماية. يشترك المحركان في نفس المسار عند ثبوت التوافق فقط. 
- descriptor يملك E mysql/read.rs وmysql/projection/descriptor.rs، يوفر read_projected كما في التقرير، يتحقق عند التحضير وقبل كتابة كل صف، ويربط المقارنة بترتيب الأعمدة ونوع البروتوكول، ولا تسريب في السجل.
- اختبارات المحرك الحية تستعمل MIJHAR_TEST_URL للقارئ حصراً، تهيئة scripts/test-db.sh ستوفر MIJHAR_TEST_DDL_URL لمستخدم اختباري محدود لتجارب DDL في قاعدة منفصلة projection_race (اسم حساب المختبر وحده يتغير بين القارئ والكاتب، اتصال القارئ بقاعدة السباق يستخدم db_name المقابل). لا تُطبع الروابط. استخدم version() لتمييز الخادمين عند الحاجة. لا تخطٍ لاختبار عند غياب قاعدة مطلوبة. الاختبارات المحمولة عبر النوعين تعمل مرتين، والحالات الخاصة يحددها اختبار واحد لكل محرك مُكتشف.

## selection — قراءة اختيار الجداول والأعمدة
الملفات المعتمدة فقط D permissions.rs وpermissions/selection.rs وcrates/bi-store/tests/field_selection.rs

نفذ شريحة selection وفق اتفاق المرحلة الرابعة، قراءة مغلقة وفحص صارم للحدود والتلف ومنع الخلط مع SQL والتعليق والحساب المغلق وعدم التوسعة.

## browse-scope — صلاحية التصفح المستقلة
الملفات المعتمدة فقط S rbac.rs وrbac/browse.rs وrbac/browse_tests.rs وrbac/browse/projects.rs

نفذ browse-scope بدقة. افحص ثبات هوية الحساب وأهلية المشروع وحالته، وحافظ على نتائج القديم. اختبر رفض المحدد لبوستغرس وSQLite. selected_projects للاستكشاف فقط لا تمنح التأليف.

## engine-api — إسقاط الاستعلام بالحقول المسموحة
الملفات المعتمدة فقط E explorer.rs وexplorer/selected.rs وexplorer/selected_tests.rs وexplorer/selected/render.rs

نفذ engine-api بما يشمل اختبارات مقارنة SQL ومخرجات JSON وCSV والتحقق من المدخلات حتى الفارغة قبل الوصول لأي قاعدة. تحقّق من النوع عند كل مدخل والمنع دون اتصال لمحرك غير مؤهل.

## pin — تثبيت تعريف الجدول أثناء القراءة
الملفات المعتمدة فقط E mysql/mod.rs وmysql/projection.rs وmysql/projection/pin_tests.rs وmysql/projection/live_locks.rs وmysql/projection/lock.rs

نفّذ pin للجدول على الاتصال نفسه ضمن المهلة. افحص قبل وبعد التثبيت وتأكد من إغلاق الاتصال عند الإسقاط. أثبت محاولة DDL فعلية بالحواجز الحية عبر MIJHAR_TEST_DDL_URL على جدول باسم locked_data أنشئه من الاختبار. قراءة وإلغاء وإفلات القفل. لا تحتاج فتح شبكة بنفسك.

## metadata — التحقق من تعريف حقول المصدر
الملفات المعتمدة فقط E mysql/projection/metadata.rs وmysql/projection/metadata/{mysql8.rs,mariadb.rs,tests.rs,keys.rs,columns.rs}

نفذ metadata::inspect والتحققات المحمولة الصارمة المنفصلة حسب الإصدار، أساسي InnoDB فقط، إخفاء أعلام المفتاح الجزئي والكلي إن لم يثبت اكتماله، وفرز فيزيائي مطابق، بلا علاقات أو تقدير. تأكد من عامل النوع لكل نسخة والعربية.

## descriptor — مطابقة وصف البيانات قبل إخراجها
الملفات المعتمدة فقط E mysql/read.rs وmysql/projection/descriptor.rs وmysql/projection/descriptor/tests.rs وmysql/read/projected.rs

نفّذ descriptor والتحقق من وصف التحضير والصف الفعلي لكلا المحركين مع أنواع القسم ٤ وفحص الترتيب والرفض قبل الكاتب، بدون جمع الصفوف أو تكرار حلقة التحويل أو كسر القديم.

## fixture — اختبار تغيّر بنية الجداول أثناء التصفح
الملفات المعتمدة فقط scripts/test-db.sh وscripts/test-db.compose.yml وscripts/test-projection.sql

جهز بيئة الاختبارات بالسكربت دون تشغيله، مستخدم تجريبي للـDDL على قاعدة projection_race مع SELECT للقارئ فيها فقط دون إضعاف صلاحياته في mijhar_test، مرر MIJHAR_TEST_DDL_URL لاختبارات MySQL وMariaDB. أضف fixtures test-projection.sql على projection_race تشمل sales_orders(id INT PRIMARY KEY, city VARCHAR(80), phone VARCHAR(60), amount INT, cost INT) وصفوف (1,ألف,HIDDEN_PHONE_71,100,40) و(2,ألف,HIDDEN_PHONE_71,50,20) و(3,باء,HIDDEN_PHONE_71,70,35) وpayroll(secret VARCHAR(80)) بسطر HIDDEN_PAY_82. لا تغيّر جداول/قاعدة الاستكشاف الحالية أو أعدادها.

## live-types — إثبات الأنواع على المحركين
الملفات المعتمدة فقط crates/bi-engine/tests/{live_projection.rs,live_projection/types.rs,live_projection/format.rs,live_projection/common.rs}

اختبارات live-db تكاملية تستخدم واجهة engine-api وبيانات types في scripts/test-db.sh على mijhar_test. تحقق من أنواع القسم ٤ وNULL والعناوين وصفحة فارغة وJSON وCSV والقيم والترتيب والحدود على النسختين. استخرج التوقعات النوعية بالاستعلام عن فهرس القارئ الدقيق مع بقاء التحقق المستقل من أسماء ونتيجة كل صيغة. لا تعدّل المصدر.

## live-drift — تغيّر النوع والاسم والمفتاح المركّب
الملفات المعتمدة فقط crates/bi-engine/tests/{live_projection_drift.rs,projection_drift/setup.rs,projection_drift/changes.rs,projection_drift/special.rs}

اختبارات محرك حية بميزة live-db على projection_race، أنشئ فقط جداول اختبار مسبوقة drift_ عبر MIJHAR_TEST_DDL_URL. القارئ MIJHAR_TEST_URL مع db_name=projection_race. اختبر الانحراف قبل الجلب مع فهرس دافئ وتغيير الاسم أو النوع أو العرض، الخفي والمولد والعمود الإضافي، الاسم العربي والمقتبس والمفتاح المركب الجزئي، وفرّق MySQL8/MariaDB11.

## map-discovery — تدقيق مسارات اكتشاف الجداول
الملفات المعتمدة فقط docs/reports/field-discovery-map.md فقط، مراجعة قراءة بلا تنفيذ

حلل الاستكشاف عبر الخادم والواجهة ابتداء من /projects وschema والتسميات والبحث والحديثة وشجرة ومفضلة وتفاصيل القفز وأماكن التأليف. أعطني أقل قائمة ملفات لربط المحدد بأمان بدون منحه التأليف، بتواقيع مختصرة، مُيّز بين ما يغلقه المسار فعلاً وما يحتاج عملاً.

## source-proof — ثبات هوية المصدر عبر تغيير الاتصال
الملفات المعتمدة فقط docs/reports/field-origin-map.md فقط، مراجعة قراءة بلا تنفيذ

راجع ثبات اتصال env مع نفس المفتاح وتغيير الرمز/الهدف بين إقلاعين، والقفل اليدوي والآلي. خطط أصغر حل متسق مع العقد (بصمة غير مسترجعة آمنة ورفض مغلق وفحص قبل استقبال الطلبات، بلا أسرار) مع تحديد الملفات والتواقيع والتجارب، لا تفحص أي إعداد أو بيئة فعلية.


## أدلة المنع والتسليم قبل الربط
على مسار S تشير جميع الملفات إلى crates/bi-server/src/. قواعد projection_race متاحة للمدير فقط في سكربت الاختبار المتفق، ولا اتصال من المحادثات، ولا cargo. حقل الشجرة browse_only: true يُرسل فقط للمحدّد مع builder_only:true دون تغيير القديم.
## live-selected — تسليم الحقول المصرح بها عبر الخادم
الملفات المعتمدة فقط S routes/explorer/live_tests.rs وroutes/explorer/live_tests/{selected.rs,selected/views.rs,selected/revoke.rs,selected/hidden.rs}

اختبارات الخادم live-db فقط تستعمل التعريفات المتفق عليها، سجّل selected تحت live_tests. اختبر /schema و/labels وrows وcsv والبحث والحديثة والشجرة، قيم JSON وCSV والعناوين وصفحة فارغة وcache ساخن بدورين، والامتناع عند المحجوب أو المجهول أو تغيير المنح أثناء الطلب. استخدم بيانات sales_orders في projection_race، ويمكن تبديل db_name لمشروع حي قبل إضافة الحماية. اختر city وamount للمبيعات، وid وcity وamount وcost للمطابقة. اختبر بلا تسريب اسم أو قيمة ولا علاقة أو تقدير أو عودة للمنشئ. تأكد من العمل على كلا المحركين باختلاف النوع int وint(11).

## browse-denials — اختبارات منع مسارات التصفح المباشرة
الملفات المعتمدة فقط S routes/explorer/tests.rs وroutes/explorer/tests/{selection.rs,selection/delayed.rs,selection/invalid.rs}

اكتب اختبارات خادم دون شبكة فحسب، للقوائم المحددة الصحيحة مع طلب جدول آخر مجهول وممنوع وأعمدة الفرز والبحث ولو فارغًا والتصفية لصفحة وملف CSV، الحالة مماثلة للقديم للمجهول، حتى مع انقطاع قاعدة المشروع، لا ملف أو زيارة. اختبر سحب وإعادة المنحة أثناء انتظار الخانة. لا تضعف أي اختبار.

## review-channels-final — مراجعة مستقلة بعد إصلاح الأقفال
الملفات المعتمدة فقط docs/reports/field-channel-verification.md فقط

راجع قراءة فقط لتغيرات الأقفال والبريد والروابط بعد الإصلاحات عبر مقارنة main. هل يمر رد مشروع أم يتسرب محتوى بعد السحب؟ افحص علاقة lock_revision وwrite_revision وrevision وتغير النطاق أثناء الطلب. سجّل أي فجوة قابلة للإثبات، مع مرجع الملف والاختبار، بلا ادعاء تشغيل اختبارات.

## review-design-contract — تقييم سهولة مهمة مسؤول الصلاحيات
الملفات المعتمدة فقط docs/reports/field-design-brief.md فقط

مراجع تصميم مستقل عن التطوير. راجع النموذج docs/design/field-preview-comp.html وأدلة المراجعة وتدفق إدارة الأدوار الحالي. جهز بطاقة قبول مختصرة متوافقة مع العقد لحفظ صلاحيات مصدر شاملًا التحذيرات ومنع زيادة الدور أول مرة، تعالج ما يجب أن يفهمه المستخدم وما يُخفى للتبسيط. الكبيرة الواضحة، مهمة واحدة، بلا تشتت. لا متصفح ولا كود، هذا إرشاد مسبق ولا يعتبر قبول المنتج.

## review-approval — تخطيط مراجعة أثر تقييد الأعمدة
الملفات المعتمدة فقط docs/reports/field-impact-plan.md فقط

تخطيط وقراءة فقط، عيّن مصادر أثر الحماية في المخزن والتبعيات ومشغلات سحب الربط في المرحلة الخامسة بما فيها السحب الزائد وفقد مجلد فقط، وما يعطي بصمة تكفي لتغير أي عنصر ولو نفس العدد. اقترح API وتواقيع تنفيذ مبسطة لإدارة موافقة وحيدة مقيدة بالجلسة والصفحات. لا تنفيذ المرحلة الخامسة الآن.

## إثبات المصدر أثناء التصفح
اقرأ docs/reports/field-origin-map.md. واجهات المخزن في bi_store::repos::projects::origin عامة مطابقة لتواقيع التقرير وأسماء suspend_in وsuspend وrecord_origin_in مع فرق واحد أن tag: &[u8; 28]. لن نضيف مكتبات. tag هو nonce عشوائي 12 مع 16 بايت إثبات تشفير ChaCha20Poly1305 من secret.rs باستعمال رسالة فارغة وبيانات مرتبطة AAD مفصولة بمجال جديد تتضمن الحقول المؤطرة كلها. لا تخزن رابط الاتصال أو تشفيره القابل للاستعادة. اختبر بمُدخل مولد فقط. في crate::secret أتح pub(crate) struct OriginInput<'a> {pub(crate) project_id:i64, pub(crate) source_revision:i64,pub(crate) kind:&'a str,pub(crate) db_name:&'a str,pub(crate) env_url_key:&'a str,pub(crate) value:&'a str} وSecretKey::origin_tag(&self,input:&OriginInput<'_>)->Result<[u8;28],SecretError> وSecretKey::verify_origin(&self,input:&OriginInput<'_>,tag:&[u8])->bool. إعادة الإقرار وإنشاء الدليل في مرحلة التفعيل لاحقًا. origin-boot يوفر pub(crate) async fn reconcile(pool:&SqlitePool,key:&SecretKey,resolve:impl Fn(&str)->Option<String>)->Result<(),StoreError> قبل بدء أي خدمة. الاختبارات المعزولة فقط مع بديل resolution. لا cargo ولا قراءة بيئة أو أدلة خارج المشروع. كل S داخل crates/bi-server/src وE داخل crates/bi-engine/src.
## origin-store — تعليق المصدر وتثبيت دليل الاتصال
الملفات المعتمدة فقط crates/bi-store/{migrations/029_field_origins.sql,tests/db.rs,tests/field_origin.rs,src/repos/projects.rs,src/repos/projects/origin.rs}

نفذ واجهات التخزين الواردة في اتفاق إثبات المصدر مع اختبارات. لا تعدّل 026-028. الترقية لا تفعّل شيئاً. انتبه لعدم تكرار رفع مراجعة الصلاحيات ولتعليق المساعد وسحب الوصول، وفشل مغلق عند اختلاف المراجعة.

## origin-tag — التأكد من ثبات وجهة الاتصال
الملفات المعتمدة فقط S secret.rs وsecret/origin.rs وsecret/origin_tests.rs

نفذ OriginInput وSecretKey بالاتفاق أدناه بالاعتماد المرخص الموجود فقط. وسوم لا تحتوي أي نص سري أو قابل للاستعادة، واختبارات تغيير كل حقل وعبث ونقل بين مصادر وعشوائية وحدود الأطوال وفصل الاستخدام.

## origin-boot — التحقق قبل تشغيل الخدمة
الملفات المعتمدة فقط S main.rs وorigin.rs وorigin/tests.rs وE source.rs

نفذ reconcile واختبار التعليق وقت الإقلاع، ولا تقرأ بيئة حقيقية. حضور الدليل وإثباته مطلوبان للمحمي البيئي. وحّد حل العنوان في المحرك وفق التقرير، لا تغيير سلوك القديم أو تفاصيل الخطأ. لا logging لأسماء أو قيم أو مفاتيح.


## تصحيح تعاقد الشجرة قبل أي ربط
مرجع القرار PROJECT_PLAN.md القسم ٨. يُلغى اقتراح browse_only في بند الأدلة. يُستعمل field_scope: "selected" أو "all" مع builder_only صريح على المحمي دون تغيير القديم. للمحدّد 403 forbidden للمرجع المحجوب والمجهول بلا تفاصيل لا 404، و422 للبنية الخاطئة. تشمل صلاحية تصحيح اختبارات الخادم live-selected وbrowse-denials الملفّات نفسها في المهمتين.

## إعادة فحص قنوات المدير
راجع docs/reports/field-channel-verification.md والفجوات الأربع. يُعرّف channel-auth المستخرج crate::auth::AdminAccess(pub(crate) BrowserAccess) من قراءة واحدة للمستخدم بشرط admin، استخدم AdminAccess(access): AdminAccess مكان الاستخراج المزدوج في جميع طرق قناتك، وaccess.user لهوية المدير. يوفّر channel-auth دالة متزامنة على BrowserAccess باسم pub(crate) fn admin_stamp(&self)->Result<bi_store::repos::sessions::AdminStamp,AppError> تربط معرّف الجلسة المخزن بهوية المدير والمراجعة الأصلية دون طباعة. على AdminStamp يوفر pub async fn require(&self,conn:&mut SqliteConnection)->Result<(),StoreError> تعيد Conflict عند أي اختلاف أو سحب. لا حذف لواجهات المخزن السابقة المستعملة للتهيئة، أضف create_authorized وupdate_authorized وdelete_authorized بالمعاملات الحالية زائد &AdminStamp في النهاية وشارك المنطق، استعمل stamp.require(&mut tx).await? بعد أخذ كاتب SQLite وقبل بدء الكتابة. استمر بفحص التبعيات وسحب القنوات والتسليم عبر access.deliver. لا تسجل أي معرّف جلسة. لا cargo، D للمخزن ضمن crates/bi-store/src/repos وS للخادم ضمن crates/bi-server/src.
## channel-auth — تفويض القناة من جلسة واحدة
الملفات المعتمدة فقط D sessions.rs وsessions/admin.rs وS auth/{access.rs,session.rs,mod.rs,admin_tests.rs}

نفذ عقد AdminAccess وAdminStamp أدناه. اختبر سحب وإعادة المنحة أو تخفيض الدور أو تسجيل الخروج قبل أخذ الكاتب وحرمان الجلسة القديمة حتى لو بقي نفس المستخدم.

## channel-link — تسليم رابط المشاركة لمدير الجلسة
الملفات المعتمدة فقط D public_links.rs وS routes/admin/{public_links.rs,public_links_tests.rs,public_links_tests/authorization.rs}

نفذ عقد القناة لـpublic_links بما فيها الحفظ والحذف مع قفل SQLite. استعمل AdminAccess في كل مسار وتحقق قبل تسليم أي رابط أو رمز بما فيه القائمة ورفض السحب قبل أول دفعة. اختبر السحب قبل الكتابة وبقاء الحالة ونجاح الحالة السليمة.

## channel-alert — منع حفظ تنبيه بعد فقد الإدارة
الملفات المعتمدة فقط D alerts/mod.rs وalerts/authorized.rs وS routes/admin/alerts/{mod.rs,tests/protection.rs,tests/authority.rs}

نفذ عقد القناة للإنشاء والتعديل والحذف في التنبيهات. بدّل استخراج الإدارة وBrowserAccess في mod.rs فقط إلى AdminAccess لجميع الطرق بما فيها check_now. المطلوب تحقق بعد انتظار الكاتب وقبل الكتابة، تسليم محمي، واختبار سلبي وإيجابي مع فحص الحالة.

## channel-schedule — منع تعديل الجدولة بعد إلغاء الجلسة
الملفات المعتمدة فقط D reports/mod.rs وreports/authorized.rs وS routes/admin/schedules/{mod.rs,field_tests.rs,authorization_tests.rs}

نفذ عقد القناة لكتابة التقارير للإنشاء والتعديل والحذف. بدّل استخراج الإدارة وBrowserAccess في mod.rs فقط إلى AdminAccess لجميع الطرق بما فيها الإرسال. اختبر السحب قبل الكتابة مع فحص الحالة وحالة سليمة.

## channel-test-send — إلغاء إرسال التجربة عند الخروج
الملفات المعتمدة فقط S routes/admin/{alerts,schedules}/draft.rs وS alerts/{draft.rs,field_tests.rs} وS reports/{draft.rs,field_tests.rs}

بدّل المدخلين إلى AdminAccess في المعاينة والتجربة. مرّر &BrowserAccess الأصلي بدل admin في send_test للمدخلين لضمان أن admin مشتق منه وإعادة فحص صلاحية الجلسة قبل كل خطوة حتى بعد DATA. اختبر رفض خروج الجلسة وحده دون تغير البريد أو الدور، لا بريد خارجي، اختبارات محلية معزولة وفق أدوات المشروع فقط.


## descriptor — تشخيص وصف الأنواع
يجوز كتابة برنامج قراءة وصف الأنواع المؤقت في target/qa-tmp/probe.rs دون تشغيله. لا يقرأ إلا types في بيانات المدير المولّدة على محرك الاختبار. لا أسماء أو قيم. يزيله المدير مع مخرجات المسار.

## ربط المستعرض داخل الاختبارات بعد بدء اختبارات الإسقاط
السماح التجريبي فقط، لا تفعيل. اقرأ docs/reports/field-discovery-map.md. اعتمد field_scope كما في القسم ٨ وحافظ على القديم. S ضمن crates/bi-server/src وD ضمن crates/bi-store/src/repos. ملفات tests/selection وlive_tests/selected سبق إعدادها لا تغيّرها.
- يملك browse-schema تعريف pub(crate) async fn selected_catalog(state:&AppState,browser:&BrowserAccess,project:&Project,selection:&bi_store::repos::permissions::selection::Selection)->Result<bi_engine::explorer::Catalog,AppError> في crate::routes::explorer::discovery. يأخذ خانة المحرك فقط ويفحص الجلسة بعدها وقبل الاتصال، ويفرض تطابق هوية المشروع ونسخته. يدير تحويل قائمة الحقول للمخطط داخليًا. يستدعيها browse-direct وbrowse-find وbrowse-recent. اختيار جديد دائماً عبر rbac::browse::load، لا قبول UNKNOWN حتى للمحدّد.
- يملك browse-tree تعريف pub(crate) async fn discovery_databases(pool:&SqlitePool,user:&User,perms:&UserPermissions)->Result<Vec<(Project,bool)>,AppError> في crate::routes::access بدل used_databases يستعملها الشجرة والبحث. العلم true للمحدّد فقط. يستعمل browse-find هذا الزوج في read_all ثم يعيد تحميل صلاحية المحدد عبر rbac::browse::load قبل selected_catalog. علم الحماية موجود في perms.field_sources. لا يتغير شكل الاستجابة غير المحمية، للمحمي field_scope يساوي all أو selected مع builder_only صريح true للمحدّد. ابقِ اختبارات عدد الاستعلامات دون إضعاف ولا توسع مسارات التأليف. 
- يستعمل browse-direct دالة rbac::browse::load، ويُتاح له أيضًا ضبط S rbac/browse.rs إذا كان resolve غير مستعمل في الإنتاج فخصّصه للاختبار ولا تغير أي قرار. عدد الملفات في المهمة لا يتجاوز الستة. لا cargo من المحادثات.

## browse-direct — تسليم صفوف وملفات الحقول المحددة
الملفات المعتمدة فقط S routes/explorer/{mod.rs,params.rs,selected.rs,revision_tests.rs,selected/tests.rs}

اربط schema وrows وexport للمحدّد مع recheck قبل التنفيذ وبعد انتظار كل خانة وdeliver والمراقبة كما هو، طبّق 403 بلا تفاصيل قبل أي استعلام بيانات ولو كان المصدر مفصولاً إذا طلب اسما غير مصرح به. لا تخل بسلوك الكامل. اقرأ اختبارات live_tests/selected وtests/selection أولاً وحقّقها بلا تعديل عليها. سجّل pub(crate) mod discovery; يتولى ملفه browse-schema.

## browse-schema — فهرس محدود وتسميات سليمة
الملفات المعتمدة فقط S routes/explorer/{discovery.rs,names.rs,schema.rs,discovery/tests.rs}

نفّذ selected_catalog واتفاق الربط وفحص المصادر الحديثة على اتصال واحد، طابق labels بقاعدة فهرس محدد فقط قبل التسلسل، ولا تتصل على مسار labels الكامل، اختبارات المنع وتسميات محذوفة بلا ظهور للقديم. لا تكتب ملف mod.rs.

## browse-tree — السماح بالتصفح في شجرة المشاريع
الملفات المعتمدة فقط S routes/{access.rs,workspace.rs,workspace/nav_tests.rs,workspace/selection_tests.rs}

عرّف discovery_databases واستخدمه في الشجرة وأعد field_scope وbuilder_only صريحين للمحمي فقط. حافظ على اختيار اسم وقاعدة القديم وسلامة SQL وعدم زيادة عدد الاستعلامات مع عدد اللوحات. اختبر شجرة الدورين والمدير ولا توسّع عدادات المحتوى.

## browse-find — تصفية بحث الجداول حسب الدور
الملفات المعتمدة فقط S routes/{search.rs,search/tables.rs,search/database_tests.rs,search/selection_tests.rs}

حوّل البحث إلى discovery_databases بالتواقيع المتفق عليها وأدخل selected_catalog بحدود التوازي والمهلة وإسقاط الفشل وعدم تسريب معلومات المصدر، واختبر عدم فتح الكامل مع تبديل الدور. لا N+1 حسب الجداول.

## browse-recent — تنقية الزيارات الحديثة قبل العد
الملفات المعتمدة فقط S routes/{me.rs,me/field_tests.rs,me/selected.rs,me/selected_tests.rs} وD recent_views.rs

حسب تقرير اكتشاف الجداول. للمحدّد تحقق من الجدول الحرفي والفهرس المثبت للمصادر المعنية بدفعات قبل العد وعند تسجيل الزيارة من الطلب المكتمل فقط. لا فتح مصادر أثناء معاملة SQLite، لا توسيع للمفضلة، ولا محو مشروع لزيارة جدول بسبب فتح لوحة. يمكن تحميل الفهرس المسموح مع recheck عند قراءة القائمة. عند تسجيل الزيارة بعد نجاح الجسم استعمل قراراً محلياً فقط وأعد فحص المنحة والمصدر والنشاط. لا تستخدم نسخة أوسع أو تالفة.

## review-engine — مراجعة مستقلة لأمان إسقاط الأعمدة
الملفات المعتمدة فقط docs/reports/field-engine-verification.md فقط

مراجعة ساكنة مستقلة للإسقاط الفعلي الجديد من crates/bi-engine/src، قارنه بعقد التصميم وخطة الإسقاط في ضوء حدود MySQL وMariaDB. ركز على ثغرة قابلة للإثبات لا احتمالات مجردة. هل فحص العينات والتثبيت والمهلة ووصف النتائج والمفتاح ومنع الفشل والبيانات مسند بالكود؟ سجل أي فجوة حاسمة وطرق إثباتها دون cargo أو شبكة.


## حماية مدخلات التصفح في واجهة الاختبار
F ضمن frontend/src/features. اقرأ docs/reports/field-discovery-map.md. تجاهل توصية browse_only واستعمل field_scope?: 'all' | 'selected' وفق PROJECT_PLAN.md القسم ٨ في WorkspaceDatabase حصرًا مع builder_only صريح للمنحة المحمية، true للمحدّد. يعرّف authorable الدالة المصدّرة authorable(database: Pick<WorkspaceDatabase,'field_scope'>): boolean في questions/access.ts. لا تترك طريق تأليف للمحدّد. وفق قواعد بساطة وجمال ووضوح التصميم، لا تضف عناصر عند عدم الحاجة إليها. لا تشغيل للمتصفح أو لمس النوافذ أو أي بيانات حقيقية. بيانات مولدة فقط، اترك npm ومراجعة التكامل للمدير.
## authorable — فصل التصفح عن مصادر التأليف
الملفات المعتمدة فقط frontend/src/api/types.ts وF questions/{access.ts,access.test.ts} وF editor/{cardAccess.ts,CardList.tsx,cardAccess.test.ts}

وسّع نوع WorkspaceDatabase وفق العقد، وعرّف export function authorable(database: Pick<WorkspaceDatabase,'field_scope'>): boolean في questions/access.ts. استبعد selected من usesDatabase ومجموعات اختيار المصادر للتأليف وفق تقرير الاكتشاف، حافظ على فتح DatabasePage للتصفح واجعل الواجهات المحرومة مغلقة حتى مع مدخل محفوظ. اختبر فصل المصادر مع مصدر آخر.

## new-entry — إخفاء إجراءات الإنشاء غير المتاحة
الملفات المعتمدة فقط F create/{NewButton.tsx,NewButton.test.tsx,newChoices.ts} وF explorer/{TableAdminActions.tsx,TableAdminActions.test.tsx} وF workspace/data/DatabasePage.tsx

استعمل authorable من questions/access قبل اختيار قاعدة في جديد والإنشاء من الجدول وفق التقرير. ابقِ استعراض المصدر المتاح، لا توجّه إجراءً لقاعدة أخرى بالخطأ. أضف اختبارات سلبية وإيجابية.

## history-trail — حماية الرجوع بعد تبديل الأدوار
الملفات المعتمدة فقط F explorer/{trail.ts,trail.test.ts,useTableState.ts,TableView.tsx,TableView.test.tsx,useTableState.test.tsx}

سجل انتقال التصفح مرتبطًا بمراجعة الوصول والجلسة والمشروع الكامل. تجاهل المسار المفقود والمتقادم والمحدد ولو معه عنوان أو استعلام، لا تخزّن بيانات إضافية. حافظ على تجربة القفز المسموح. راجع اختبار القديم دون حذف أو إضعاف.

## history-detail — إخفاء تفاصيل قديمة عند الرجوع
الملفات المعتمدة فقط F dashboards/{rowsLink.ts,useShowRows.ts,rows/RowsScreen.tsx,rows/RowsHeader.tsx,rows/RowsScreen.test.tsx,rowsLink.test.ts}

احم تفاصيل القفزة من حالة قديمة عند تبديل الحساب أو فقد الصلاحية. لا تعرض بيانات أو عنوان فلاتر على الفشل، وافصل الرابط المباشر المشروع عن الحالة القديمة. اختبارات الحالتين ومستوى الوضوح والبساطة دون عناصر إضافية.

## favorite-response — إبطال ردود البحث والمفضلة المتأخرة
الملفات المعتمدة فقط F find/{useSearchIndex.ts,useSearchIndex.test.tsx} وF browse/{useFavorite.ts,useFavorite.test.tsx} وfrontend/src/api/{search.ts,search.test.ts}

اربط إلغاء طلب البحث بتغير الوصول وتراجع النجمة بشرط الجلسة والمراجعة والحالة المتوقعة. لا استعادة لشجرة قديمة. اختبر تبديل الدور والخروج وبقاء طلب لنفس الجلسة عند إغلاق الشريط حسب السلوك القائم.

## review-visual-browse — مراجع تصميم التصفح بعد تقييد الدور
الملفات المعتمدة فقط docs/reports/field-browse-design.md وملفات QA مؤقتة تحت target/design-browse/ داخل هذا المسار فقط

أنت مراجع مستقل. جهّز سكربت فحص Python Playwright بلا واجهة تحت target/design-browse/visual.py على نمط target/design-review/visual.py ونفس العزل بلا شبكة وعلى أصول frontend/dist، بيانات مولدة فقط. اختبر صفحة القاعدة والجدول ومهمة «جديد» للمنحة selected مع مصدر آخر كامل وبدونه وظهور زر CSV واختفاء التأليف، وعدم حجب العناصر أو ازدحام. ar/en light/dark 390 و1440 ومحاكاة إعادة تدفق مضاعف، لوحة المفاتيح والحالات الأربع. أبلغني حين يكتمل السكربت دون تشغيل متصفح بنفسك؛ سأشغله بعد البناء، ثم أعيد إليك المراجعة على الصور والأدلة. لا قبول قبلها. لا تأثير للواجهة على تصفح المستخدم.


## تصحيح المراجعة المستقلة للمحرك
- pin يملك E mysql/projection.rs وmysql/projection/{lock.rs,metadata/columns.rs,pin_tests.rs,live_locks.rs,descriptor/tests.rs}. أضف مواضع الحقول إلى Projection وحظر تغير موضع عمود مختار بين العينتين حتى لو وافق الاسم والنوع. اختبار حالة نقل اسم بين عمودين بنفس النوع من مراجعة field-engine-verification. تعديل descriptor/tests.rs مقتصر على إضافة حقل المواضع لمساعد تجهيز الاختبار. لا تعتبر هذا دليلاً على أصل مطابق، يبقى شرط ضبط تغييرات البنية والتعليق المسبق.
- descriptor يملك E mysql/projection/{descriptor.rs,metadata.rs,metadata/tests.rs} وcrates/bi-engine/tests/{live_projection/types.rs,projection_drift/special.rs}. عالج اختلاف أنواع المخطط مع وصف البيانات وبخاصة DECIMAL UNSIGNED في التقرير واجعل كل نوع لم تثبت إمكان قراءته ممنوعاً في المخطط كما في القراءة. وفّر دالة pub(crate) fn selectable(data:&str,physical:&str)->bool في descriptor.rs يستعملها فحص metadata::inspect في النهاية ومهمة فهرس المدير. لا تلمس metadata/columns.rs أو descriptor/tests.rs، يملكها pin مؤقتاً.

## browse-find — اختبار حدود البحث
أُضيف S routes/search/limit_tests.rs ضمن المهمة نفسها لتحديث vec![database] إلى vec![(database,false)] حسب العقد السابق، بلا أي تغيير لتوقعات الاختبار.

## التحقق من الفهرس قبل معاينة الأثر
E ضمن crates/bi-engine/src. يوفّر field-catalog في bi_engine::explorer::selected نوعين بملكية نصية pub struct ChoiceTable { pub name: String, pub columns: Vec<ChoiceColumn> } وpub struct ChoiceColumn { pub name:String, pub column_type:String } وpub async fn choices(sources:&Sources,slot:&tokio::sync::SemaphorePermit<'_>,project:&ProjectSource)->Result<Vec<ChoiceTable>,EngineError>؛ إعادة تصدير من explorer/selected/catalog.rs. نتيجة مستقلة مُرتبة حديثة عبر فهرس information_schema فقط وبدفعات محدودة لا N+1، بمهلة واحدة على اتصال جديد. نفس فحوص الجلسة والمحرك وInnoDB والاسم والحقول الفعلية فقط ونسخة MySQL8 أو MariaDB11. احترم ١٠٠٠ جدول و٢٠٠٠٠ عمود مع حد إجمالي ٨ ميغابايت. استعمل descriptor::selectable(data:&str,physical:&str) الجاري إعداده. لا تحديث لملفات يكتبها الزملاء عدا إضافة تسجيل الوحدة وإعادة تصديرها بآخر الأسطر في ملفات الربط بعد التأكد من خلو الموضع. لا cargo أو تجارب فعلية من المحادثات. لا مسار تفعيل.

## field-catalog — فهرس الحقول القابلة للاختيار
الملفات المعتمدة فقط E mysql/projection/metadata.rs وE mysql/projection/metadata/choices.rs وE mysql/projection.rs وE explorer/selected.rs وE explorer/selected/catalog.rs وcrates/bi-engine/tests/live_field_catalog.rs

أضف مدخل فهرس مسؤول آمن جديد حسب التوقيع أدناه، بدون بيانات صفوف. لا تعتمد على ذاكرة الفهرس القديمة، لا تعديل لمسارات التصفح. سطر الربط فقط مع mod choices في metadata.rs بعد آخر تعديل للزملاء دون استبدال تغييراتهم. اختبر نسخة كل محرك وغياب العرض والخفي والمولّد والمنع على المصدر غير المناسب وحدود العمل.

## scope-review — توافق حفظ الدور القديم
الملفات المعتمدة فقط docs/reports/field-role-plan.md فقط

مراجعة ساكنة مستقلة بلا كود. هل ردود أدوار الإدارة وحفظها من شاشة قديمة أو متزامنة مع التفعيل تحقق العقد؟ خطط أقل تغييرات ملفات مع تمييز field_scope وbuilder_only وعرض المحمي دون فرصة زيادة أو ضياع، خصوصا مدير لا يملك الوصول المعتاد عند التعليق.

## browse-coverage — تدقيق آثار الدور السابق في المخرجات
الملفات المعتمدة فقط docs/reports/field-client-check.md فقط

مراجعة ساكنة لمخرجات المحمي لا يعدلها المنفذون في batch13. ركّز على الاستجابة المؤجلة للمرفقات والاستعادة والمهملات وأسماء وقرارات القفز المحجوبة. ميّز الإثبات عن التخمين ولا تكرر تقارير عولجت.


## المرحلة الخامسة — المعاينة ثم التفعيل في بيئة اختبار
دخل الخادم اختبارات الإسقاط ونجحت مساراته الحية على MySQL8 وMariaDB11 لكل من الدورين. مرجع القرار PROJECT_PLAN.md §§٤،٧ بند ١٩،٨،١٠،١١ والعقد docs/design/field-access.md وخطة docs/reports/field-impact-plan.md. الاختبارات أولا، ممنوع تفعيل مصدر حقيقي. المدير وحده يشغّل Cargo وفحوص تجميع الشيفرة. لا تغيير لتوقع اختبار قديم دون توجيه. لا كتابة خارج نطاقك. S ضمن crates/bi-server/src وD ضمن crates/bi-store/src/repos وA ضمن crates/bi-server/src/routes/admin/fields. استخدم pub(super) لعناصر A التي تُستهلك في الجيران وpub(crate) عند حاجة مكوّن آخر. لا تضف اعتماديات. استيراد store::permissions يعني bi_store::repos::permissions. تصرّف كمجلد واحد حتى لو كان ملف integrator لم يصل بعد. جميع الدوال التالية async ما لم يذكر خلافه، وجميع نتائج خادم قد تفشل Result<...,AppError>. استعمل transaction.begin_with("BEGIN IMMEDIATE") على المخزن. جميع أسماء JSON أدناه snake_case. لا سجلات حساسة في الخطأ. امنع التفعيل حتى اكتمال الاختبارات.
### الأنواع المشتركة في A/model.rs
تملكها fields-model. حقول عامة داخل الوحدة الأم، اشتق Clone وSerialize عند الإمكان وDeserialize مع deny_unknown_fields على الإدخال. كل معرّف وعدّاد حق ونسخة i64. 
- Mode = None,All,Selected. State = Legacy,Protected,Suspended. كلاهما Copy وPartialEq وEq. TableInput { name:String, columns:Vec<String> }. Decision { role_id:i64, mode:Mode, builder_only:Option<bool>, tables:Option<Vec<TableInput>> }. Draft {revision:i64, roles:Vec<Decision>}. Preview {revision:i64,roles:Vec<Decision>,next:Option<String>} وConfirm {revision:i64,roles:Vec<Decision>,review:String,confirm_losses:bool}. Revoke {revision:i64,role_id:i64,remove:Remove} وRemove::All أو Remove::Tables(Vec<TableInput>) كقيمة "all" أو مصفوفة فقط. Suspend {revision:i64}.
- Grant {role_id:i64,mode:Mode,builder_only:Option<bool>,tables:Vec<SelectedTable>} حيث SelectedTable من bi_store::repos::permissions::selection بأسماء وأنواع كاملة معتمدة من الخادم. اشتق Eq وPartialEq. RoleState {id:i64,name:String,users:i64,grant:Grant}. Snapshot {project:bi_store::models::Project,state:State,revision:i64,write_revision:i64,source_revision:i64,roles:Vec<RoleState>}. لا اشتقاق Debug أو Serialize لـSnapshot أو Project. source_revision هو الحالي و0 للقديم.
- Catalog {tables:Vec<SelectedTable>, fingerprint:[u8;32]} بصمة الفهرس الحديث وهوية المصدر دون كلمة مرور، لا تذهب للعميل. Plan {before:Snapshot,after:Vec<Grant>,fingerprint:[u8;32]} وafter مرتبة بكل الأدوار لا المعدّلة فقط، fingerprint يجمع المسودة والفهرس والمصدر والمراجعتين والقرارات الحالية والمرجوّة مع هويات الأدوار. 
- ImpactItem {kind:String,id:i64,title:String,role_id:Option<i64>,effect:String,count:i64}. kinds: role, question, dashboard, placement, filter, link, schedule, alert, policy, assistant, review. effect: keep,hide,stop,revoke. count للمتأثرين أو المواضع المجمّعة. تجنّب عناوين الأسرار والرموز والبريد وقيم الفلاتر وSQL ولا تعدّ محتوى لم يكن مرئياً خسارة. Impact {items:Vec<ImpactItem>,total:usize} لا تزيد الصفحة عن ١٠٠. Assessment {impact:Impact,stamp:[u8;32]} بتغطية كل الصفحات والبيانات المؤثرة لا الصفحة الحالية وحدها.
### اتفاق التجميع 
- يملك fields-snapshot في A/snapshot.rs دالة load(conn:&mut SqliteConnection,project_id:i64)->Result<Snapshot,AppError> من المعاملة الحالية لكل الأدوار غير الإدارية حتى من لا يملك شيئاً. منع الغموض ولا N+1. كما يعرّف body(snapshot:&Snapshot,role_id:Option<i64>)->Result<Settings,AppError> متزامنة تعيد نوعًا قابلاً للتسلسل {state,revision,roles:[{id,name,users,mode,builder_only,tables}]} حيث tables:TableInput[] فقط للدور المطلوب بالاسم وبلا أنواع. 
- fields-plan في A/plan.rs يوفّر متزامنة build(before:Snapshot,draft:&Draft,catalog:&Catalog)->Result<Plan,AppError> ويفرض كل القيود بما فيها first activation وsuspended وتطابق الأسماء والأنواع والقائمة الصريحة والحدود ورفض زيادة المنح أو SQL أول مرة وضرورة قرار صريح لكل دور بعد التعليق. التعديلات اللاحقة تبقي سائر الأدوار حرفياً. يمنع غير mysql بـEngineError::SourceKindUnsupported. لا وثوق بنوع من العميل.
- fields-catalog-server في A/catalog.rs يوفّر fresh(state:&AppState,browser:&BrowserAccess,before:&Snapshot)->Result<Catalog,AppError> خارج معاملة الكتابة. يستعمل bi_engine::explorer::selected::choices(&state.sources,&slot,&source) الذي أُقرّ أعلاه. مع إعادة الفحص بعد انتظار الخانة. متزامنة origin(state:&AppState,project:&Project,source_revision:i64)->Result<Option<[u8;28]>,AppError> تتطلب الإثبات للمصدر البيئي، تفشل عند تعذر الوصول وتنتج None للاتصال الصريح. سجّل سجلًا عشوائيًا فقط عند التزام التفعيل/إعادة الإقرار. 
- fields-review في A/reviews.rs يوفّر pub(crate) struct Reviews: Default مخزن محدود للمثيل، وpub(super) struct Ticket {pub(super) next:Option<String>,pub(super) review:Option<String>} اشتق Serialize. واجهة متزامنة على &mut self: cursor(owner:&str,project:i64,next:Option<&str>)->Result<usize,AppError> وissue(owner:&str,project:i64,previous:Option<&str>,assessment:&Assessment)->Result<Ticket,AppError> وconsume(owner:&str,project:i64,review:&str)->Result<[u8;32],AppError>. owner بصمة جلسة المدير الأصلية من BrowserAccess لا رمز. عشر دقائق ثابتة و١٠٢٤ كحد أقصى ومراجعة واحدة للجلسة، تثبت طلب كل الصفحات وتجديد الرمز كل مرة ومطابقة البصمة تحت القفل، consume أحادي الاستعمال. لا تخزين للمخطط أو المسودة أو الرمز الصريح.
- fields-deps في D permissions/content.rs يوفّر dependencies_with_in(conn:&mut SqliteConnection,project_id:i64)->Result<Dependencies,StoreError> للقرار المقترح قبل العلامة.
- fields-impact في A/impact.rs يوفّر assess(conn:&mut SqliteConnection,plan:&Plan,start:usize)->Result<Assessment,AppError> بنفس معاملة اللقطة. يبني بصمة الجمهور والتبعيات والمراجعة ويستعمل من A/impact/channels.rs واجهة pub(super) async fn append(conn:&mut SqliteConnection,plan:&Plan,deps:&Dependencies,items:&mut Vec<ImpactItem>,hash:&mut sha2::Sha256)->Result<(),AppError> من fields-impact-channels. يسجّل mod channels; فقط ولا يلمس ملفه. سقف ١٠٠٠٠ موضع و١٠٠ لكل صفحة مع حد للذاكرة، لا N+1.
- fields-write في A/write.rs يوفّر apply(tx:&mut sqlx::Transaction<'_, sqlx::Sqlite>,state:&AppState,plan:&Plan)->Result<i64,AppError> داخل معاملة محققة بلا commit أو اتصال بمصدر. تنفيذ الفروق فقط مع سياسة المساعد والقنوات والتحقق من الشروط النهائية وارتفاع revision لكل تغيير وكتابة دليل المصدر. لا تعالج التحقق من الأثر فهو لمالك التكامل. 
- fields-revoke في A/revoke.rs يوفّر revoke(tx:&mut sqlx::Transaction<'_,sqlx::Sqlite>,project_id:i64,input:&Revoke)->Result<i64,AppError> محلياً فقط لا يتوقف بفشل الفهرس أو التعليق أو حدود الأثر، لا تعيد إحياء شيء. وsuspend(tx:&mut sqlx::Transaction<'_,sqlx::Sqlite>,project_id:i64,input:&Suspend)->Result<i64,AppError> قبل DDL أو تغيير الوجهة بتفويض المدير عبر projects::origin::suspend_in.

## fields-model — عقد قرارات الأدوار وأثرها
الملفات المعتمدة فقط A model.rs وmodel/{tests.rs,input.rs,output.rs}

نفذ model كاملاً بما يتفق حرفياً مع عقد المرحلة الخامسة. إن قسمت الملفات أعد تصدير الأنواع عبر model. اختبارات JSON صارمة لكل مستوى بما فيها الإدخال الناقص والمصفوفة الموضعية والحقول الزائدة.

## fields-snapshot — لقطة الإدارة للنطاقات والأدوار
الملفات المعتمدة فقط A snapshot.rs وsnapshot/{tests.rs,body.rs}

نفذ snapshot في المرحلة الخامسة، استعلم بعدد ثابت يشمل المستخدمين وrole_id والنشاط، مع حدود وفشل مغلق. أظهر المنع دون منحة وتفاصيل المختار عند طلبها فقط، حتى إذا عُلّق المصدر أو تعطّل الفهرس. لا تسرب بيانات الاتصال.

## fields-plan — التحقق من المسودة ومنع التوسيع
الملفات المعتمدة فقط A plan.rs وplan/{tests.rs,grants.rs,hash.rs,selection.rs}

نفذ plan بدقة مع حالات الترقية، المراجعة القديمة، مطابقة كتالوج، تكرار وخلو وفقد أدوار وقيود إعادة الإقرار وحدود الأسماء والأنواع والتفويض، حافظ على ثبات ترتيب الأثر.

## fields-review — موافقة واحدة بعد آخر صفحة
الملفات المعتمدة فقط A reviews.rs وreviews/{tests.rs,expiry.rs,token.rs}

نفذ reviews مع اختبارات وقت وسعة وإعادة استخدام مبكرة ومتزامنة وفقد البصمة والدور والصفحة والربط، توقيت حتمي في الاختبار بلا sleep. استخدم مولدات آمنة قائمة.

## fields-deps — إثبات التبعيات قبل التفعيل
الملفات المعتمدة فقط D permissions/{content.rs,content_tests.rs} وcrates/bi-store/tests/content_sources.rs

أضف dependencies_with_in مع اختبارات مطابقته بعد تفعيل اصطناعي حتى دون وجود علامة مصدر سابقة. شارك المنطق وافحص المصدر الثاني والخاص والمشترك والمحذوف والتالف.

## fields-catalog-server — إثبات الفهرس ووجهة المصدر للمسؤول
الملفات المعتمدة فقط A catalog.rs وcatalog/{tests.rs,live_tests.rs} وS secret/origin.rs

نفذ fresh وorigin وفق العقد. لا تتصل بمصدر في معاملة SQLite. استخدم المراجعة قبل وبعد الانتظار، وامنع أي مصدر لم يثبت دعمه. أزل cfg_attr المؤقت لمولد origin_tag الآن مع استعماله. لا تطبع أسرار أو عناوين.

## fields-revoke — السحب عند انقطاع القاعدة وتعليقها
الملفات المعتمدة فقط A revoke.rs وrevoke/{tests.rs,suspend.rs,remove.rs}

نفذ عمليتي السحب والتعليق داخل المعاملة. اختبر محليًا غياب الفهرس وكتابة قديمة وفشل مشغّل وعودة الارتباط والمستوى. لا تثق بأي بيانات من العميل غير معرفات الحذف المحضة.

## fields-impact — حساب أثر التغيير على المحتوى والجمهور
الملفات المعتمدة فقط A impact.rs وimpact/{audience.rs,dependencies.rs,items.rs,tests.rs,fingerprint.rs}

نفذ assess وأثر المحتوى والمجلدات والجمهور وضم channels::append. استخدم سجل التبعيات المبكر. حد الأثر وفحص بصمات الجمهور حتى مع نفس العدد. احتسب فقد حق صاحب المجلد بلا منحة لكل دور. اختبارات تغير المصدر والمواضع والمرتبطات والمهملات.

## fields-impact-channels — حصر ما يتوقف من روابط وتقارير وربط
الملفات المعتمدة فقط A impact/channels.rs وimpact/channels/{tests.rs,assistant.rs,mail.rs,links.rs}

نفذ append للأثر والبصمة بما يتوافق مع التطبيق ومشغلات 025 و027. احسب أثر الربط الإضافي بدقة وتجنب التكرار واحم المعرّفات السرية. اختبر بقاء اتصال مستقل وتأثر ربط لنفس الدور على مصدر آخر.

## fields-write — تطبيق القرارات مع إيقاف القنوات ذرّيًا
الملفات المعتمدة فقط A write.rs وwrite/{grants.rs,assistant.rs,channels.rs,tests.rs,verify.rs}

نفذ apply والتحقق الذري من الفروق الفعلية وتراجع منتصف الحفظ وسياسات الربط المؤهلة دون إحياء الجلسات. اختبر المشغلات والإبقاء على منح غير معدلة وتبديل المستوى وأثر الفقد دون زيادة أولية. لا نشر أو التزام معاملة، يملكه المسار الجامع.


## ربط خادم التجربة
تشترك هذه البنود مع اتفاق المرحلة الخامسة. تملك fields-routes تعريف pub(crate) mod fields; في routes/admin/mod.rs وpub(crate) mod reviews; في fields.rs وتسجيل #[cfg(all(test,feature="live-db"))] mod live_tests; فقط، ويضيف fields-live داخل live_tests.rs سطر mod pages; لشريحة fields-pages. بقية الواجبات:
- AdminAccess(access):AdminAccess لكل طرق الحقول مع access.admin_stamp()?.require(&mut tx) داخل معاملة الكتابة. في S auth/access.rs وحده يضيف fields-routes pub(crate) fn review_owner(&self)->Result<String,AppError> معرّف الجلسة المخزن من super::session::current_stored_id(&self.jar) دون إظهاره، وpub(crate) async fn after_write(&self,pool:&SqlitePool)->Result<Self,AppError> يعيد استخراج BrowserAccess من الجلسة الخاصة نفسها فقط بعد نجاح الكتابة الذاتية وبنفس الحساب والدور والإسناد والنشاط، لا يسمح لدور مختلف، لا يستخدم لتقديم بيانات احتُسبت قبل الكتابة. لا يفتح أي اسم محجوب. للحفظ الذي يعيد بيانات خاصة تُجلب النتيجة بتفويض جديد. غيّر الاستجابات الحساسة إلى deliver عبر البصمة المناظرة. 
- تحت /api/v1/admin/projects/{id}/fields وفق القسم ٨ وبالمدخلات المتفق عليها: GET وGET ?role_id=، POST /preview يُرجع {impact:{items,total},next,review} صفحات ١٠٠. PUT وPOST /revoke وPOST /suspend تُرجع {revision}. أضف GET /catalog بقائمة {tables:[{name,columns:[{name,column_type}]}]} للاختيار فقط، دون صفوف. رفض غير MySQL بـ422 source_kind_unsupported في أي طريق تفعيل. الملفات تجميعية في S routes/admin والأنواع تحت A. مخزن state.field_reviews.await عبر lock قصير لا انتظار اتصال تحته. مراجعة جلسة واحدة مالكها access.review_owner()?. في PUT استهلك الرمز مرة، حمّل لقطة والفهرس قبل الكاتب ثم BEGIN IMMEDIATE وأعد التحقق من جلسة المدير ونسخة الاتصال واللقطة وأعد build وassess عند start=0 من المعاملة وقارن stamp ثم apply فـcommit. أعد إبطال الذاكرة والمجمع بعد كل تعديل. preview يحسب داخل معاملة قراءة حديثة بغير كتابة. حماية Origin الموجودة وحجم 256KiB. لا إضعاف عقد النسخة السابقة.

## fields-routes — ربط المعاينة والموافقة والسحب بالخادم
الملفات المعتمدة فقط S routes/admin/{mod.rs,fields.rs} وA {requests.rs,commit.rs,tests.rs} وS auth/access.rs

أنت مالك الجمع. سجّل جميع وحدات model,snapshot,plan,catalog,impact,reviews,write,revoke وrequests وcommit وtests وlive_tests تحت fields. طبق العقد كما في اتفاق الربط الإضافي، ادرس الحماية CSRF والطلب 256KiB وno-store وإرجاع 409. لا تثق بالجمهور أو البصمات من العميل. احتفظ بالمسودات محليا فقط. اختبر رفض بلا إدارة ومحرك غير مدعوم وسحب عند الانقطاع.

## fields-memory — مخزن المراجعات المحدود في حالة الخادم
الملفات المعتمدة فقط S state.rs وS routes/mod.rs وS auth/session.rs

أضف إلى AppState حقلا pub(crate) field_reviews: Arc<tokio::sync::Mutex<crate::routes::admin::fields::reviews::Reviews>> وافتراضيًا Arc::default(). أتح routes::admin كـ pub(crate) عند الحاجة. ضع في session.rs أو استخدم عند وجوده current_stored_id(&CookieJar) كمعرف جلسة مخزن، لا كشف للرمز أو تغيير بروتوكول. لا تعدل ملفات أخرى.

## fields-live — اختبارات تفعيل تجريبية من البداية للنهاية
الملفات المعتمدة فقط A live_tests.rs وlive_tests/{activation.rs,local.rs,stale.rs,helpers.rs,channels.rs}

اختبارات محور القبول على HTTP الفعلي بميزة live-db من دون فتح شبكة بنفسك. جرّب GET,preview,PUT,سحب,تعليق على projection_race ببيانات sales_orders واختبر 409 عند إعادة وتغيير ورفض من غير مدير. جهّز أدوار مبيعات ومطابقة ومجلد فقط، واختبر المخرجات بعد التفعيل وسحب amount وانقطاع الفهرس. للمدير مفتاح اختبار مولّد لأن الإثبات لازم.

## fields-roles — منع تغيير النطاقات من شاشة دور قديمة
الملفات المعتمدة فقط S routes/admin/{roles.rs,roles/tests.rs} وD {roles.rs,roles/field_grants.rs,roles/admin.rs} وcrates/bi-store/tests/role_field_grants.rs

نفّذ الجزء الأول فقط من docs/reports/field-role-plan.md في دور الإدارة. حافظ على عقد القديم اختبر 409 عند تغيير ضمني وردّ field_scope وbuilder_only صريح، اجعل التحقق داخل معاملة الكتابة عبر AdminAccess. استخدم access.after_write(&state.pool).await? للحصول على BrowserAccess جديد بعد تغيير ذاتي كما في الاتفاق وحده، وافحص صلاحية الإدارة عليه.

## fields-pages — اختبار تجاوز الصفحات وتغيّر الجمهور
الملفات المعتمدة فقط A live_tests/pages.rs وA live_tests/pages/{setup.rs,conditions.rs}

اختبارات HTTP مستقلة لتتابع الصفحات وتجاوز ١٠٠ عنصر قابل للتأثر، التكرار، تبدّل جلسة المدير، سحب وإعادة المنحة، تغيير عدد أو هوية الجمهور أو تعليق بينما ننتظر، تعذّر التأكيد بلا كل الصفحات. اكتب أدوات اختبارك الخاصة لهذه الحالة في ملفاتك فقط ولا تعدّل live_tests.rs؛ يسجل وحدتك fields-live.


## ملاحظات مراجع التصميم ومراجع التسليم
راجع docs/reports/field-client-check.md والقواعد الملزمة في §٤ وdocs/design/review.md. الواجهة F ضمن frontend/src/features وS ضمن crates/bi-server/src. لا متصفح من محادثات التنفيذ ولا cargo ولا npm، المدير يتولاهما. لا إضعاف للفحص، وضوح النص وكبر مساحة الضغط ٤٤ على الجوال من معايير القبول، لا أزرار ثانوية أو عناصر مرئية جديدة بلا لزوم. after_write ضمن اتفاق المرحلة ٥ السابق. تجنّب إصلاحًا يوقف الرد الناجح بسبب كتابة ذاتية.

## editor-clarity — مساحة المحرر وزر الحفظ على الهاتف
الملفات المعتمدة فقط F editor/{EditorHeader.tsx,WidgetEditor.tsx,WidgetEditorPage.tsx,WidgetEditorPage.test.tsx,EditorHeader.test.tsx,QuestionEditorPage.tsx}

شريط الحفظ يغطي «اكتب SQL بنفسك» وتبويبات الرسم والصفوف على الجوال، وعند ١٩٥ بكسل يحجب محدد المصدر وزري السؤال والعرض. افحص أدلة target/design-browse/shots وmetrics.json عند الحاجة داخل المسار. امنع الحجب والقص حتى عند التركيز على لوحة المفاتيح، بلا تقليص أحجام النص أو الأزرار أو تضييق المحتوى. حافظ على تصميم الحاسوب.

## table-clarity — وضوح تنزيل الجدول والبحث عند التكبير
الملفات المعتمدة فقط F explorer/{TableExport.tsx,TableHeader.tsx,SearchBar.tsx,TableView.tsx,TableView.test.tsx,TablePage.tsx}

المراجع رصد عند ١٩٥ بكسل بعد التركيز على إعادة المحاولة تداخلاً مع البحث وخروج CSV من مساحة العرض. زر التنزيل ارتفاعه ٣٦ بدلاً من ٤٤ على الجوال، اجعله واضحاً. راجع أدلة target/design-browse/shots وmetrics.json في المسار. لا تصغّر العناصر، رتّبها دون حجب أو زحام.

## late-xlsx — التحقق من الجلسة قبل حفظ Excel
الملفات المعتمدة فقط F dashboards/{exportXlsx.ts,exportXlsx.test.ts,exportCsv.ts} وF export/{xlsx.ts,xlsx.test.ts} وfrontend/src/api/session.ts

نفذ تصحيح الفجوة الأولى من field-client-check.md. إعادة فحص بعد تنزيل كامل وقبل الحفظ مباشرة، لا ملخص أو إشعار إذا سُحبت الجلسة أو تبدلت، نشر مشترك لمنطق CSV دون تكرار. اختبر نجاح وحجب وتأخير حقيقي بالوعد مع بيانات اختبار.

## late-message — إخفاء أسماء الإشعارات بعد تغيير الدور
الملفات المعتمدة فقط F trash/{TrashRow.tsx,TrashRow.test.tsx} وF browse/MoveHost.tsx وfrontend/src/components/{toast.ts,toast.test.ts} وF admin/adminQueries.ts

اغلق الفجوة الثانية من field-client-check.md. لا تسرب اسم سابق في الإشعارات بعد تغير الحساب أو صلاحية، أو تحديث كاش قديم. استعمل نصوص نجاح عامة موجودة إن لزم. اختبر الاستعادة والحذف والتبديل بسحب الدور. لا تغييرات في i18n الآن.

## late-trash — إعادة فحص جلسة قراءة المهملات
الملفات المعتمدة فقط S routes/admin/{trash.rs,trash/tests/mod.rs,trash/tests/delivery.rs,trash/tests/questions.rs}

اغلق فجوة قائمة المهملات قبل كل دفعة الواردة في field-client-check.md. احتفظ بقرار البناء وشرط مجلد وعالج اختلاف الجلسة بين استخراجين. اختبر السحب بعد الترويسات وثبات الحالة.

## late-widget — حماية رد حفظ البطاقة بعد الكتابة
الملفات المعتمدة فقط S routes/admin/{widgets.rs,widgets/place.rs,widgets/save.rs,widgets/body.rs,widgets/tests.rs,widgets/delivery_tests.rs}

عالِج تسليم البطاقة وقرار فتح السؤال عقب الكتابة في field-client-check.md. استعمل BrowserAccess مع after_write في الاتفاق ١٦ بعد تغيير ذاتي وقبل جلب النتيجة المأذونة ومع تحقق جديد بأهلية الفاعل من المستخدم الحديث. حافظ على اختبارات القديم. اختبر السحب قبل استهلاك الرد.

## late-question — حماية رد حفظ السؤال وقرار الفتح
الملفات المعتمدة فقط S routes/admin/{questions.rs,questions/tests.rs,questions/delivery.rs,questions/delivery_tests.rs} وS routes/build.rs

عالج تسليم السؤال عقب الكتابة في field-client-check.md عبر BrowserAccess بنفس المستخدم ومطابقة بعد الكتابة الناجحة الذاتية مع after_write ثم جلب النتيجة وفق المجلد والتبعيات الحالية، وdeliver قبل التسليم. أضف اختبارات حجب الرد قبل استهلاك الجسم. لا تعدّل عقد BuildUser العام دون تنسيق مع المدير.


## واجهة الحقول ومراجعة القرار
مرجع التنفيذ PROJECT_PLAN.md §٤ و§٨ وdocs/reports/field-design-brief.md وdocs/reports/field-role-plan.md وdocs/design/field-access.md. P ضمن frontend/src/features/admin/fields وR ضمن frontend/src/features/admin/roles وF ضمن frontend/src/features. الملكيات منفصلة وتسبق الاختبارات. المدير يجمع npm ويفحص بصرياً مع المراجع. لا تشغيل متصفح أو npm أو بيانات حقيقية. واجهة عربية وإنجليزية تدعم الاتجاهين والوضعين، مهمة واحدة واضحة بلا زحام، خط كبير وأهداف ضغط ٤٤ وتباين وتوازن. لا إضافة ألوان أو عناصر تجريبية. لا تخزين محلي للمسودة أو المعلومات أو رمز التأكيد في العنوان أو سجل التنقل. حالات العرض الأربع. 
- صاحب ui-types يوفّر في P/api.ts تصدير FieldState='legacy'|'protected'|'suspended' وMode='none'|'all'|'selected' وTableInput {name:string,columns:string[]} وDecision {role_id:number,mode:Mode,builder_only?:boolean,tables?:TableInput[]} وRole {id:number,name:string,users:number,mode:Mode,builder_only?:boolean|null,tables?:TableInput[]|null} وSettings {state:FieldState,revision:number,roles:Role[]} وChoice {name:string,columns:{name:string,column_type:string}[]} وDraft {revision:number,roles:Decision[]} وImpactItem {kind:string,id:number,title:string,role_id:number|null,effect:string,count:number} وPreview {impact:{items:ImpactItem[],total:number},next:string|null,review:string|null}. تصدير دوال promises من api.ts بأول معامل id:number وهو المشروع، بعده readSettings(id,roleId?:number,signal?:AbortSignal):Promise<Settings> وreadCatalog(id,signal?:AbortSignal):Promise<Choice[]> وpreviewFields(id,draft:Draft,next?:string):Promise<Preview> وconfirmFields(id,draft:Draft,review:string) وrevokeFields(id,revision:number,roleId:number,remove:'all'|TableInput[]) وsuspendFields(id,revision:number). آخر ثلاث تعيد Promise<{revision:number}> مع confirm_losses:true عند التأكيد، المسارات وفق القسم ٨ وعقد التجميع أعلاه. 
- ui-page يملك P/FieldsPage.tsx وفيه تصدير function FieldsPage() للمسار /settings/databases/:id/fields من useParams. يجلب بيانات الاتصال من useProjects والملخص عبر readSettings. يدير حالات العرض والانتقال من RoleDecisions إلى ImpactReview مع زر المعاينة، وإظهار LocalRevoke وSuspendSource حسب الحاجة دون زحام. عند نجاح onSaved يعيد التحقق من الهوية ويمسح الكاش التابع بما فيه الشجرة والأدوار والاستعلامات ثم يعيد التحميل. المسار للمدير وMySQL فقط. الاختيارات المحلية ReadonlyMap<number,Decision> فارغة أولاً، كل تغيير يعيد ضبط المعاينة. 
- ui-decisions يصدّر P/RoleDecisions.tsx دالة RoleDecisions({projectId,settings,changes,onChange}) مع projectId:number وsettings:Settings وchanges:ReadonlyMap<number,Decision> وonChange:(decision:Decision)=>void. يصدّر من الملف نفسه makeDraft(settings:Settings,changes:ReadonlyMap<number,Decision>):Draft|null. كل دور بلا منحة في legacy يبقى none صريحاً في المسودة آلياً، وعلى المدير اختيار كل ذي منحة سابقًا، لا ترقية في legacy، ولا إعادة فتح عند suspended بغير إقرار. protected تغييرات جزئية فقط. لا تتوسع في سحب محلي غير موثوق. صف واحد مفتوح في كل مرة مع زر واضح لاختيار أعمدة عند selected. لا تستخدم اختياراً سابقاً ما لم يثبت بمعلومات readSettings(id,roleId) ومراجعة مطابقة. 
- ui-picker يصدّر P/FieldPicker.tsx دالة FieldPicker({projectId,value,onChange}) مع value: TableInput[] وonChange:(tables:TableInput[])=>void وprojectId:number. مكون داخلي يعرض اختياراً على مرحلتين جدول ثم أعمدته، بحث محلي، العدد والمسح و«تحديد الحالية» نسخ صريح دون توسع. يخفي الأحجام والتفاصيل الثانوية، ويتعامل مع التغيير والفشل والحدود. 
- ui-impact يصدّر P/ImpactReview.tsx دالة ImpactReview({projectId,draft,settings,onBack,onSaved}) مع draft:Draft وsettings:Settings وprojectId:number وonBack:()=>void وonSaved:()=>void. يتولى previewFields عند دخول المعاينة والصفحات بالتتابع وعرض الأثر، لا تأكيد قبل آخر صفحة وموافقة صريحة على الخسائر وعلى ضبط تغيير بنية المصدر وتعليقه مسبقاً. لا حفظ تلقائي ولا إعادة محاولة PUT بلا معاينة جديدة. 
- ui-local يصدّر P/LocalRevoke.tsx دالة LocalRevoke({projectId,settings,onSaved}) وP/SuspendSource.tsx دالة SuspendSource({projectId,settings,onSaved}). وحدتا كشف عند الطلب لتقليل الزحام. سحب محلي لمنحة أو حقول عبر readSettings(id,roleId) لا يتطلب فهرسًا. تظهر إجراءات سحب للـprotected وsuspended، تعليق لـprotected فقط. 
- ui-nav يسجل المسار وعنوانه وروابط من قائمة الاتصالات وإدارة الأدوار للمصادر، ولا يستورد الشاشات دون lazy. ui-role-data يضيف field_scope?: 'all'|'selected' للدور الحقيقي ويضيف Grants.scopes?:ReadonlyMap<number,'all'|'selected'> ويصونها في المسودة وحفظها ومقارنة الحالة. ui-role-row يعرض حالة المحمي من grants.scopes، ويقفل أدوات التعديل للمصدر المحمي حتى لدور بلا منحة ويدخل الحقول بالرابط المذكور. ui-role-label يضبط ملخص الدور والشخص بما فيه التمييز عن المنشئ.
- الترجمة: كل شريحة تُضيف عبر سكربت محلي مؤقت أو تحرير دقيق جزءها فقط داخل frontend/src/i18n/{ar.json,en.json} كمفاتيح أعلى بأسماء منفصلة. لا تستبدل الملف كاملاً ولا تنسق أي أسطر أخرى. افحص النتيجة، لا تمحُ عمل الآخرين. تستخدم ui-page قسم fieldPage وui-decisions قسم fieldRoles وui-picker قسم fieldPicker وui-impact قسم fieldImpact وui-local قسم fieldRevoke وui-nav قسم fieldNav وui-role-row قسم fieldRow وui-role-label قسم fieldLabels. يملك كل منها هذه الأسطر وحدها في الملفين ضمن ستة ملفات إجمالاً. لا تعدّل مفاتيح سواها. استخدم أسلوب المشروع إن كانت المفاتيح مسطحة. 

## ui-types — عقد شاشة الحقول مع الخادم
الملفات المعتمدة فقط P api.ts وapi.test.ts وtypes.ts

نفّذ عقد api.ts تحديدًا وتطابق الطلبات وأنواعها وردودها مع Rust مع اختبارات HTTP محلية وهمية، دور محدد وقائمة حسب الطلب. لا أمنح أي طلب حقيقي.

## ui-page — شاشة صلاحيات مصدر واحد
الملفات المعتمدة فقط P FieldsPage.tsx وFieldsPage.test.tsx وuseFieldSettings.ts وFieldActions.tsx والترجمتان

نفّذ تجميع الصفحة والتنقل بين الاختيار والمراجعة بالسلوك المتفق، مع حفظ محلي للمسودة أثناء الرجوع في الصفحة لا عبر المتصفح، مسح الحالة القديمة عند تغير الهوية أو الإلغاء. عرض المهمة الرئيسية بلا تشتت ولا بطاقات تعريف زائدة. Bootstrap Data using useProjects. اختبارات الحالات.

## ui-decisions — قرار واضح لكل دور
الملفات المعتمدة فقط P RoleDecisions.tsx وRoleDecisions.test.tsx وdecisions.ts وRoleChoice.tsx والترجمتان

طبّق واجهة Task واحدة عند اختيار أي دور، سلّم makeDraft بحدود أول تفعيل وعدم الزيادة، واختبرها. أبقِ القراءة والكتابة المختلفة واضحة مع الأقل من الخيارات الضرورية، واختر أعمدة من FieldPicker عند طلبها فقط.

## ui-picker — اختيار الجداول والأعمدة ببساطة
الملفات المعتمدة فقط P FieldPicker.tsx وFieldPicker.test.tsx وfieldPicks.ts وColumnList.tsx والترجمتان

تجربة اختيار ميسّرة دون شجرة هائلة أو ازدحام، هدف لمس واضح لكل صف وقراءة التسميات الطويلة، لا إضافة تلقائية للمستقبل. حقق عقد FieldPicker واختبره.

## ui-impact — معاينة من سيفقد الوصول
الملفات المعتمدة فقط P ImpactReview.tsx وImpactReview.test.tsx وImpactList.tsx وuseFieldReview.ts والترجمتان

طبّق معاينة الأثر عبر صفحات التحقق والتحذير وموافقة صريحة بعبارة عملية واضحة. اختبار تتابع الصفحات ومنع التأكيد عند التضارب واختفاء المعاينة السابقة، اتبع عقد ImpactReview.

## ui-local — إيقاف الوصول وقت انقطاع المصدر
الملفات المعتمدة فقط P LocalRevoke.tsx وSuspendSource.tsx وLocalRevoke.test.tsx وRemoval.tsx والترجمتان

حقق السحب والتعليق المحليين بتأكيد أثر واضح وحالة خطأ قابلة لإعادة الاستعلام. لا عرض للقائمة الكاملة إلا عند الطلب، واختبر السحب دون فهرس.

## ui-nav — مدخل إعدادات الحقول
الملفات المعتمدة فقط frontend/src/App.tsx وF admin/access/lazyRoute.tsx وF admin/projects/ProjectsPage.tsx وR RolesPage.tsx والترجمتان

أضف مسار المدير كسائر صفحات الإعدادات lazy من FieldsPage، ورابطاً واضحاً من المصدر المؤهل في الاتصالات. من الأدوار مدخل واحد إلى اختيار المصدر بإعادة استعمال قائمة الاتصالات، دون تشتيت أو إجراء مكرر.

## ui-role-data — صون النطاق المحمي عند حفظ دور
الملفات المعتمدة فقط frontend/src/api/roleTypes.ts وR grants.ts وgrants.test.ts وuseRoleDraft.ts وuseRoleData.ts وuseRoleDraft.test.ts

امنع تغيير النطاق من مسودة دور مع صيانة field_scope صريحاً عند الإرسال، وعرض قواعد المدير المعلقة بأسمائها عبر useProjects دون منحها. أضف نوع تصدير RoleDatabaseView = WorkspaceDatabase & {field_suspended?:boolean} في useRoleData.ts للحالة المعلقة. لا تغيّر أي شاشة.

## ui-role-row — عرض المصدر المحمي في محرر الدور
الملفات المعتمدة فقط R RoleEditor.tsx وRoleEditor.test.tsx وSideColumn.tsx وProtectedDatabase.tsx والترجمتان

اعرض منحة الدور الحقيقي باستخدام Grants.scopes وليس نطاق المدير في دور مستخدم آخر، وفر رابط إدارة الحقول دون حق تعديل مباشر، واقفل المصدر المعلّق وحالة بلا منحة أمام الزيادة. استخدم RoleDatabaseView من useRoleData.

## ui-role-label — تمييز التصفح عن منشئ الأسئلة
الملفات المعتمدة فقط R sentence.ts وsentence.test.ts وF admin/users/PersonAccess.tsx وF admin/users/PersonAccess.test.tsx والترجمتان

طبّق الوصف الصحيح لدور selected في ملخص الدور وصلاحية المستخدم، لا تسمّها منشئًا. احتفظ بسلوك القديم واختبر الملخّص.


## مراجعات مستقلة للمرحلة الخامسة
المراجعون يطالعون داخل المسار فقط. A ضمن crates/bi-server/src/routes/admin/fields وP ضمن frontend/src/features/admin/fields. لا تغيير لكود المنتج، لا تشغيل متصفح أو cargo، بيانات مولدة حصرًا.
## review-field-visual — مراجع التصميم المستقل لصلاحيات المصادر
الملفات المعتمدة فقط docs/reports/field-design-final.md وأداة فحص مؤقتة في target/design-fields/visual.py فقط

جهّز مراجعة التصميم المستقلة للشاشة الرئيسية الجديدة لإدارة صلاحيات المصدر. نفّذ إعداد أداة فقط دون تشغيل المتصفح مثل target/design-browse/visual.py لنفس شروط العزل. استعمل target/design-review/dist مباشرة لأصول البناء، ومجلد home وtmp خاصين داخل target/design-fields. افحص الرأس والأزرار ووضوح المهمة على /settings/databases/7/fields، وتدفق أول تفعيل دور واحد بذات الاختيار وتحذير ما يُفقد، والصفحة الأخيرة والتعليق وسحب محلي دون فهرس، الاتجاهين والمظهرين والهاتف والحاسوب ومحاكاة ٢٠٠٪ والحالات الأربع ولوحة المفاتيح والفراغ والقص. بيانات محلية مولدة ومقاطعة أي طلب خارجي. اتبع ما يكتبه الزملاء في P ومفاتيح الترجمة. أسلم السكربت للمدير ليشغله، ثم أعود لك لتحليل الأدلة. لا قبول بصري قبل الأدلة.

## review-field-impact — مطابقة أثر المعاينة مع الحفظ الفعلي
الملفات المعتمدة فقط docs/reports/field-impact-check.md فقط

راجع باستقلالية كود A والحفظ مقابل الأثر والمشغلات 025 و027 و028، مرجع القسم ٨ وfield-access. لا كود. ركز على خلل حقيقي مثبت لو حدث سيجعل المدير يؤكد أثرًا مخالفًا أو يمنح حقًا دون قصد. حدّد ملفات تصحيح مقترحة أو قبولاً مشروطاً محدداً.

## review-field-control — تدقيق السحب والتأكيد وتبديل الأصل
الملفات المعتمدة فقط docs/reports/field-commit-check.md فقط

راجع كود A الحالي لسلوك موافقة واحدة وجميع الصفحات وتغير الدور والأصل والكتابة والسحب دون الفهرس والتعليق. ركّز على منع الفشل المفتوح والحفظ المتأخر. فرّق الإثبات عن اقتراح أكبر. مرجع القبول docs/design/field-access.md.

## review-field-matrix — مصفوفة أدلة القبول النهائية
الملفات المعتمدة فقط docs/reports/field-acceptance-matrix.md فقط

راجع الاختبارات من الترقيات إلى التفعيل واعمل جدول عربي موجز لحالات القبول الـ١٦ مع مراجع ملفات الاختبار ذات الصلة والفجوات الباقية. لا تدع نجاح تنفيذ دون سجل من المدير ولا تشغل أي فحص. ركّز على أدلة مستقلة قابلة للتنفيذ بالبيانات المولّدة.


## new-entry — ملاحظات المراجع على القائمة المكبّرة
شريحة التصحيح الآن ضمن F create/{NewButton.tsx,NewButton.test.tsx} وF workspace/{TopBar.tsx,TopBar.test.tsx} فقط. قائمة جديد تنقص من أولها ويختفي أول عنصر مركّز عند عرض ١٩٥ وارتفاع ٤٢٢ (إعادة تدفق هاتف مكبّرة)، يبدأ عند y=-17.8 دون تمرير داخلي. وزر القائمة ١٨ والبحث ١٦ بكسلاً فقط. المطلوب نافذة تتسع لشاشتها وتمرير داخل القائمة وأهداف لمس واضحة ٤٤ في الاتجاهين مع الحفاظ على الحاسوب والجوال. راجع target/design-browse/shots وmetrics.json. لا متصفح.


## تصحيحات المعاينة والأثر
- fields-review يملك A reviews.rs وreviews/tests.rs وcommit.rs لمعالجة مهلة الموافقة بعد الاستهلاك من field-commit-check.md. أعد مع البصمة الموعد الأصلي من consume، افحصه بعد انتظار الكاتب وإعادة حساب الأثر وقبل commit دون إسقاط أحادية الاستخدام. 
- origin-store يملك D projects.rs وcrates/bi-store/tests/{field_source_changes.rs,field_origin.rs} فقط. ارفع مراجعة الكتابة write_revision عند تغيير اتصال مصدر قديم غير محمي أيضاً، بما فيه تبديل كلمة المرور أو الذهاب والعودة للعنوان نفسه، لإبطال المعاينة. استعمل عداد lock_revision عند غياب تغيير للنشاط والمنح لتفادي إبطال جلسات أو تغيير سلوك القراءة القديم وإبطال القرار المعلق نفسه. مرة واحدة عند تغيير النشاط والاتصال معاً. لا أسرار ولا إضعاف.
- fields-catalog-server يملك A catalog.rs وcatalog/tests.rs وrequests.rs وtests.rs وlive_tests/stale.rs. ميّز 409 عند تقادم الأساس في طلب PUT مع بقاء المدير صالحًا عن 403 عند فقد الأهلية حسب field-commit-check.md. حافظ على اختبار إبطال المراجعة للمتصفح في الدالة الأصلية فلا تضعف اختبارًا، أتح دالة مخصصة للتأكيد عند الضرورة وتنسيق استدعائها مع المدير؛ commit.rs مملوك fields-review.
- fields-impact يملك A impact/{items.rs,audience.rs,tests.rs,dependencies.rs} وimpact.rs. عالج فقد المهملات واكتساب رؤية قائمة حسب field-impact-check.md، يُضاف effect="gain" لاكتساب الوصول واختبارات مؤكدة.
- ui-impact يملك ملفات مهمته نفسها لإضافة ترجمة وحالة gain واضحة الفرق بين اكتساب الوصول واستمراره، وتصحيح وصول المهملات وفق field-impact-check.md.

## الأدلة المكمّلة لمصفوفة القبول
مرجع التنفيذ docs/reports/field-acceptance-matrix.md وحالات القبول في docs/design/field-access.md. أضف الأدلة الناقصة فقط، لا تضعف ولا تغيّر دلالة أي اختبار ولا تعدّل الإنتاج عدا أدوات الرصد داخل cfg(test). يملك المدير تشغيل Cargo والبيانات المولّدة. S ضمن crates/bi-server/src، E ضمن crates/bi-engine/src، A ضمن S routes/admin/fields. جميع الشرائح ضمن المسار المشترك بلا محادثات إضافية فرعية. عند تداخل سطر تسجيل مع تعديل جارٍ أضف سطر التسجيل وحده مع الإبقاء على أسطر الآخرين.
## accept-origin — الاستعادة والاتصال المطابق بعد تغيير الهوية
الملفات المعتمدة فقط S origin/tests.rs وS origin/tests/{recovery.rs,environment.rs} وA live_tests/local.rs

عزز دليلي ٦ و١٥ من مصفوفة القبول. اختبر استبدال متغيّر الاتصال بهدف مطابق بالاسم والنوع وتدوير الاعتماد أثناء تعليق مقرر، استعادة نسخة SQLite معزولة وإعادة السحب وإلغاء الجلسات والروابط القديمة قبل إعادة الفتح. استخدم إدخال مولّد أو مفتاحًا محليًا بديلًا دون قراءة البيئة الفعلية. عطل الفهرس مع بقاء المفتاح وأثبت السحب المحلي الفعلي. اختبارات فقط دون إضعاف.

## accept-engine — عدم تنفيذ استعلام للأعمدة المحجوبة
الملفات المعتمدة فقط E explorer/selected.rs وE explorer/selected_tests.rs وcrates/bi-engine/tests/projection_drift/{changes.rs,special.rs,setup.rs} وE mysql/projection.rs

عزّز أدلة ٣–٦ من مصفوفة القبول: على القاعدة المولدة projection_race فقط أنشئ جدول drift_ خاصاً بك فيه أسماء مقتبسة ومدينة تبدأ =1+1 وعلاقة أحادية ومركبة. أثبت منع علاقات ومعلومات محجوبة وحدود CSV وإضافة note بلا توسّع. أضف دليلاً اختباريًا على صفر وصول لقراءة البيانات للمجهول والممنوع قبل الاقتناء، باستخدام عداد محلي للاختبار فقط أو رقابة فعلية للحالة، لا تعرض مقبضًا في الإنتاج.

## accept-atomic — التزامن ورفض المحركات غير المعتمدة
الملفات المعتمدة فقط A tests.rs وA live_tests/{stale.rs,atomic.rs} وA live_tests.rs

غطّ البندين ٧ و١٦ عبر HTTP. رفض SQLite وPostgres معًا. مديران بجلسات مختلفة يراجعان نفس المشروع، واحد يحفظ والثاني يتعارض، منع التكرار والتحقق من بقاء حالة الفائز وعدم تغيّر إعدادات المحرر القديم. طلبات مع SQL وقوائم مكررة/فارغة/مجهولة/عمود مولّد/عرض. لا تغير الاختبارات السابقة. انتظر انتهاء تعديل fields-catalog-server قبل الكتابة في stale.rs وtests.rs، ابدأ بملفك atomic.rs.

## accept-composition — حدود التأليف مع المصادر المتعددة
الملفات المعتمدة فقط S routes/build_tests/{field_access.rs,field_access/expressions.rs,field_access/queries.rs} وS routes/admin/draft_import/tests.rs

راجع الاختبارات القائمة وغطّ النواقص في ٨ و٩ من مصفوفة القبول. للمحدد منع عبر HTTP حتى للمجموع ومنشئ بدمج وتعبيرات وشروط ومراحل متداخلة وSQL، عدم إنشاء محتوى أو تنفيذ. اختبر صاحب الكل المؤهل وسماح مصدر مستقل. استخدم أمثلة صحيحة يقبلها الخادم عند وجود المنحة، بلا تكرار مباريات النتيجة الجزئية. لا كود إنتاج.

## accept-delivery — إثبات حجب مواضع مشتركة وجميع التصديرات
الملفات المعتمدة فقط S routes/{field_dashboard_tests.rs,widget_field_tests.rs,export/field_tests.rs,filter_values/field_tests.rs,admin/trash/tests/questions.rs}

استكمل حالات عملية غير مكررة لـ١٠–١٢، السؤال المشترك وحجب إخراج اللوحة وتبعية rows_sql أو فلتر ثانٍ وعكس ترتيب تسخين الكاش وسحب أثناء ملف. أضف خصوصاً حالة العنوان/التعريف المحجوب وعدم إرجاع إجمالي قديم مع بقاء فتح الأصل المسموح مستقلاً. اختبارات فقط ببيانات مولّدة.

## accept-legacy — تشغيل لوحة قديمة بعد الترقية دون تفعيل
الملفات المعتمدة فقط S routes/workspace/{upgrade_tests.rs,upgrade_tests/legacy.rs,upgrade_tests/permissions.rs} وS routes/admin/fields/live_tests/activation.rs

عزز دليل ١ و٢ من مصفوفة القبول. اختبر تشغيل لوحة بمجلد قديم بعد ترقية 022 أو023 أو025 وإعادة الفتح، وقارن الحساب المعطل والأب للمرور والمجلد المجاور ومنحة القاعدة. استعمل مولدات المشروع وملفاتها داخل worktree فقط. لا تكرر اختباراً موجوداً ولا تغيّر إنتاجاً.

## accept-channels — أثر الإيقاف والربط عند التفعيل
الملفات المعتمدة فقط A live_tests.rs وA live_tests/{channels.rs,channels/assistant.rs,channels/mail.rs} وS routes/admin/assistant/review_tests.rs

عزز دليل ١٣ و١٤ من مصفوفة القبول. اربط في بيئة الاختبار بيانات القنوات والسياسات المولدة ثم تطابق معاينة وعدد السحوبات مع تفعيل فعلي عبر HTTP وحجب الرابط حتى بعد عودة المنحة. تأكد من استقلال ربط غير متأثر. تجنب أي بريد أو مساعد خارجي. أضف فقط mod channels; في live_tests.rs بعناية مع حفظ mod atomic; لأي زميل.


## تجهيز توثيق الإصدار والتعافي
لا نشر من المحادثات. مدير المشروع مسؤول عن قرار الاعتماد بعد الأدلة. كل المهام توثيق فقط. على المسار تسليم نسخة مرشحة v2.11.0، يظل الاستقرار الرسمي v2.10.0 حتى تحقق النشر. لا تعديل لملفات الإنجاز أو خارطة الطريق من غير المكلّفين.
## release-copy — ملاحظات إصدار مجهر ٢٫١١
الملفات المعتمدة فقط docs/releases/v2.11.0.md وdocs/releases/features.json وfrontend/public/llms.txt

أعد نص ملاحظات الإصدار العربي والإنجليزي لإصدار v2.11.0 بنفس النمط وقائمة القدرات الجديدة المتاحة للمستخدم فقط دون عدّ جزئي مصطنع. تحقق من الفرق محليًا مقابل v2.10.0 والرموز، ضبط حقول التصفح اختيار صريح، الترقية وحدها لا تفعّل، حظر المحتوى الكامل، موافقة المسؤول قبل تغيير الهدف وDDL، النسخ والاستعادة، إعداد وإذن MCP. لا إعلان نشر أو قياس أو نجاح لم يثبت، التحديث للإصدار المرشح فقط.

## release-support — دليل تقييد الأعمدة والتعافي الآمن
الملفات المعتمدة فقط docs/deploy/{fields.md,fields-en.md,backup.md,install.md,mcp.md}

وثّق الاستخدام الحقيقي خطوة بخطوة بلغة مباشرة عبر مسار الإعدادات. دليل مستقل بالعربية والإنجليزية وحديث النسخ جداً موجز. ميّز قيود المحركات والحقول وDDL وضرورة تعليق المصدر قبل تغيير البنية أو الهدف وإقرار جميع النطاقات والاحتراز ضد تبديل بنفس الاسم والنوع. السحب المحلي عند انقطاع الفهرس، أثر القنوات والربط، عدم فتح المخزن بخادم أقدم، الاستعادة المعزولة وإبطال الجلسات والروابط. لا أسرار أو بيانات عميل.

## release-readme — توثيق حدود التصفح والمساعد
الملفات المعتمدة فقط README.md وREADME.ar.md وdocs/deploy/{metabase.md,metabase-en.md} وdocs/progress.md

حدّث توثيق القدرات والروابط وتوافق مساعد وMetabase وفق فرق نسخة ٢٫١١ المحلية مع v2.10.0، قدّم حماية الجداول والأعمدة بوضوح وتفعيل صريح للمدير وروابط docs/deploy/fields.md وfields-en.md. لا تغيّر الأرقام التاريخية ولا تدّع النشر. انسب ما لم ينشر إلى نسخة المصدر قيد التحقق. حافظ على اتساق اللغتين.

## release-safety — فحص ملفات التوزيع والنشر قبل الوسم
الملفات المعتمدة فقط docs/reports/field-package-check.md فقط

راجع التوافق مع سير v2.11.0 من CI وتغليف الأصول ومترجمات الواجهة والتبعيات. افحص محليا دون شبكة إن كانت مفاتيح لغات الواجهة المعروضة ناقصة ستمنع الإصدار، ونطاق الاختبارات القائم وصلاحية إصدار المصدر، وبهل الحزم تتضمن ملفات غير مقصودة. لا كود أو نشر أو تشغيل الحزم.


## release-version — تجهيز رقم النسخة ٢٫١١٫٠
مسؤولية هذه الشريحة الإصداريّة على نهج docs/tracks/release-2100.md محصورة في إصدار مساحة العمل في Cargo.toml ونسخ الحزم المحلية الأربع في Cargo.lock وdocs/reports/field-release-version.md. تكليف إصدار صريح برقم النسخة فقط v2.11.0 بتفويض المالك للمدير. لا تمس أي سطر اعتمادية أو حزمة خارجية بما فيها unicase أو نسخة الواجهة. لا نشر ولا دفع ولا وسم. تقرير موجز عن تغييرات الرقم والمقارنة. المدير يشغّل الاختبارات المجمعة وjust mem وjust mem-linux في هذا المسار بتفويض ملف المسار.


## إعادة تصميم نقاط محددة بعد التحقق البصري
- ui-impact ضمن ملفاته نفسها: عند إظهار تنبيه الأثر والانتقال بين الصفحات تأكد من ظهور أوله عند التكبير وعدم اقتصاصه بسبب الرأس الثابت. بيّن ما يبقى لكل دور فعليًا باستخدام مسودة هذا الدور وإذنه السابق لا «يفقد بعض الوصول أو كله» وحدها. أظهر ماذا تغير بما فيه المنع أو أعمدة فقط أو الكل ومستوى التأليف، وميّز فقد محتوى يعتمد على قاعدة أخرى. اجعل الشرح موجزًا بلا فقد أي تحذير.
- ui-decisions ضمن ملفاته نفسها: اختصر شرح المحدّد إلى تصفح وتنزيل فقط بلا تأليف أو SQL أو مساعد. أبقِ تحذير عرض القيم كاملة بما فيها JSON والصفوف واضحًا. صحح موضع التمرير عند فتح محدد الأعمدة لئلا يختفي التحذير خلف الرأس على الجوال المكبّر، وامنح الأزرار مسافات كافية، لا تصغّر الخط.
- crumb-touch ملكية frontend/src/components/{Breadcrumbs.tsx,Breadcrumbs.test.tsx} وF workspace/SettingsLayout.tsx. رابط الرجوع للمصادر ٢٤٫٦ بكسل فقط. اجعله بارتفاع لمس ٤٤ على الجوال مع الالتفاف الطبيعي والتباين والمحاذاة حتى بعرض ١٩٥. لا تغيير لسلوك الحاسوب أو إخفاء الرابط.
- accept-engine يضاف scripts/test-projection.sql لحساب DDL التجريبي فقط، أضف صلاحية REFERENCES على projection_race حصريًا. لا تمنح صلاحية إضافية للقارئ.


## channel-test-send — الحد الأعلى للملف
أعد توزيع اختبارات reports/field_tests.rs ضمن S reports/{field_tests.rs,field_tests/draft.rs,mod.rs} حسب المسؤولية، تجاوز ٣٥٠ وتسبب في فشل rules3، بلا تغيير إنتاج أو تخفيف التحقق. الزم واجهة الاختبارات السابقة.

## role-visual — مراجع تصميم صفحة الأدوار والمصادر
الملفات المعتمدة فقط docs/reports/field-roles-design.md وtarget/design-roles/visual.py مؤقت فقط

جهّز سكربت مراجعة مستقل لصفحات إدارة الأدوار (القائمة والمحرر عند وجود مصادر محمية وتعليقها وفتح إدارتها وحفظ دور مع بقاء إعداداته) والمصادر وملخص صلاحية المستخدم. راجع تبسيط المهمة وحجم الأزرار والمقروئية. نفس المنهج والعزل في target/design-fields/visual.py. استخدم DIST = OUT / "dist" وimport playwright قبل تحويل HOME. افحص المنتج بالعربية والإنجليزية، فاتح وداكن، هاتف وحاسوب ومحاكاة ٢٠٠٪، الحالات الأربع والتنقل بلوحة المفاتيح وظهور الزر الأساسي. بيانات تجريبية واعتراض محلي شامل. لا تشغل المتصفح، جهز الفحص وسأشغله ثم تعود لتقييم الصور.

## accept-audit — مراجع أدلة الاختبارات بعد التنفيذ
الملفات المعتمدة فقط docs/reports/field-acceptance-recheck.md فقط

راجع الموانع الستة عشر في docs/reports/field-acceptance-matrix.md بعد اختبارات accept-* الجديدة. قارن كل شرط بأسماء الاختبارات الفعلية، وراجِع جدوى إثباتها وشروط المنع المتبقية بدقة. توثيق بالعربية، لا تشغّل الاختبارات، يجريها المدير. أعط قائمة مقتضبة بالموانع الحقيقية إن بقيت.


## ضبط النصوص للوسم
- release-support وrelease-readme وrelease-copy كلّ في ملفاته السابقة فقط، استخدم وصفًا مرتبطًا برقم النسخة v2.11.0 بدل عبارة «نسخة مرشحة» أو «قيد التحقق» في تعليمات النسخة وملاحظات الإصدار المقصودة للوسم، لا تدّعِ النشر أو النجاح أو تغيير المستقر ولا تلبس على مستعمل نسخة أقدم. لا تغيير للحقائق التاريخية ولا الميزات ولا القياسات.
- ui-picker نفس ملفاته والترجمات التابعة لشريحته، أصلح مخالفة عربـية النمط بتوحيد تحديد اسم الهاتف العربي والإنجليزي دون إلغاء الحماية أو تجاهل الفحص أو جعل السلوك معتمدًا على لغة الواجهة. أضف تغطية اختبارية للاسم العربي.
## استكمال أدلة القبول ٣ و٦ و١١ و١٣ و١٤ و١٥
العمل على الاختبارات فقط، لا إنتاج أو خفض مستوى التحقق. S = crates/bi-server/src وA = S routes/admin/fields. يصرح فقط عند تشغيل المدير بمحرك مولّد معزول على localhost وصندوق SMTP اختباري محلي لا يخرج من العملية أو الجهاز. راجع docs/reports/field-acceptance-recheck.md. حافظ على ٣٥٠ سطرًا للملف و٦٠ للدالة. لا تشغّل Cargo أو المتصفح، المدير يتولّى التشغيل.
## verify-discovery — اختبار إكمال الأسماء بعد التضييق
الملفات المعتمدة فقط S routes/explorer/live_tests/selected.rs وS routes/explorer/live_tests/selected/narrow.rs وfrontend/src/features/editor/completion.test.ts

تحقّق من الشرطين ٣ و٦ في تقرير field-acceptance-recheck. أضف اختبارات للأسماء المقتبسة والمتشابهة، ظهور طرفي علاقة ثم تقييد طرف واختفائه وعدم إتاحة قفزة أو إكمال بعد التضييق. لا افتراض لأسماء غير مزروعة.

## verify-aggregate — مجموع فعلي في لوحة محمية
الملفات المعتمدة فقط S routes/field_dashboard_tests.rs وS routes/field_dashboard_tests/aggregate.rs

اختبر ١١ بلوحة محمية من بيانات مثال مولدة تحسب ١٥٠ و٧٠ فعليًا لا كاش محقون، وقارن بحجب كامل للمحدّد، يفضّل عبر مسار التشغيل الحقيقي.

## verify-public — عدم إحياء رابط اللوحة الثاني
الملفات المعتمدة فقط S routes/public/field_tests.rs وS routes/public/field_tests/removal.rs

أثبت شرط ١٣ للصفحة والتشغيل بعد إضافة التبعية وإزالتها بالرمز الثاني نفسه وغياب أي أثر قراءة.

## verify-alert — رصد محاولة تنبيه بعد التقييد
الملفات المعتمدة فقط S alerts/field_tests.rs وS alerts/field_tests/late.rs وS alerts/live_tests/{protected.rs,mod.rs} وS alerts/live_tests.rs

أثبت شرط ١٣ للتنبيهات عبر صندوق الاختبار المعزول المحلي الموجود وغياب أي قياس وتسليم ومحاولة متأخرة بعد الحماية.

## verify-mail — رصد محاولة تقرير بعد التقييد
الملفات المعتمدة فقط S reports/field_tests.rs وS reports/field_tests/late.rs وS reports/live_tests/{protected.rs,mod.rs} وS reports/live_tests.rs

أثبت شرط ١٣ للتقارير عبر صندوق الاختبار المعزول المحلي الموجود وغياب أي قياس وتسليم ومحاولة متأخرة بعد الحماية.

## verify-assistant — اختبار منع تسليم ملف ربط قديم
الملفات المعتمدة فقط frontend/src/features/assistant/{Assistant.test.tsx,AssistantPage.test.tsx,AssistantDelivery.test.tsx,deliveryFixture.tsx} وS routes/admin/assistant/grant_tests.rs وS routes/admin/assistant/grant_tests/stale.rs

تحقق من ١٤ في تقرير field-acceptance-recheck. اختبر مدخلي الربط ومنع تسليم ملف الربط القديم عند الاستبدال والانتهاء والسحب واستعادة المنحة بما فيها التسليم المتأخر قدر الإمكان. أبلغني فورًا بأي خلل مثبت.

## verify-outage — تعليق وسحب عند تعذّر الاتصال
الملفات المعتمدة فقط A live_tests/local.rs وA live_tests/local/unreachable.rs

أثبت شرط ١٥ بانقطاع فهرس صحيح الإعداد مع مفتاح صالح، لا خطأ اسم. منفذ loopback معزول نحجزه للاختبار فقط. تأكد من إمكان السحب والتعليق دون وصول خارجي.


## fields-write — استكمال الحالة ١٥
يضاف A write/tests/rollback.rs وA write/tests.rs للاختبارات فقط، برهن تراجع المنح كاملة بعد محاولة تقليص فعلية وفشل في منتصف الحفظ، والمراجعة والقنوات أيضًا دون استثناء. ضمن اختبارات الوحدة القائمة ببيانات مولدة. لا تغييرات إنتاج ولا تشغيل Cargo.

## verify-scope — تعريف وحدات اختبار المحركات الحية
الملفات المعتمدة فقط crates/bi-engine/src/mysql/projection.rs وcrates/bi-server/src/routes/admin/fields.rs وcrates/bi-engine/tests/{live_field_catalog.rs,live_projection.rs,live_projection_drift.rs}

في فحص clippy11.log الإضافي كل الملاحظات عن unwrap وpanic داخل مساعدات الاختبارات التي لم يتعرف عليها Clippy. اجعل وحدات الاختبار الحية مستثناة صراحة من بناء الإنتاج بإضافة #[cfg(test)] مستقلة بجانب #[cfg(feature = "live-db")] بدلا من جمعهما في all، و#![cfg(test)] في جذور اختبارات التكامل الثلاثة أيضًا إذا كان مفيدًا كما في سوابق المشروع. التزم بـclippy.toml. لا تعدّل الاختبارات ولا تحذف أو تخف أيًا منها ولا تغيّر أية lint أو allow، ولا تغيّر شروط إتاحة الاختبارات، لا تعديل إنتاج. إن كان لا يصح ذلك اذكر الدليل. سأتحقق من الإتاحة بعد التعديل.


## assistant-visual — مراجع تصميم ربط المساعد عند الانتظار
الملفات المعتمدة فقط target/design-private/visual.py مؤقت فقط وdocs/reports/field-private-design.md

راجع تعديل حجب ملف الربط أثناء التحقق في frontend/src/features/assistant/Assistant.tsx. جهّز فحصًا headless مطابقًا لمثال target/design-review/visual.py وtarget/design-fields4/probe.py وAssistantDelivery.test.tsx داخل المسموح فقط، اعتمد OUT / 'dist' وبناء المدير. بيانات تجريبية خالصة ورمز غير صالح، تقييد كل طلب بالجلسة المحلية المعزولة. اعرض حالة الانتظار في المدخلين إن أمكن قبل فتح الملف وبعده ثم انتهاء أو سحب، وحالة تعافي صحيحة، العربية والإنجليزية والفاتح والداكن والحاسوب والهاتف وعرض مكبّر، وظهور الإجراء المركّز. لا تشغّل المتصفح أو أي بناء، المدير يشغل ثم تعود لتفحص الصور وتكتب القرار.

## قرارات مراجع شاشة الأدوار
U = frontend/src/features/admin/. راجع صور وقياسات target/design-roles2/{shots,metrics.json} وقرار المراجع. عالج المثبت بنطاق صغير وباختبار محلي. لا تغييرات في API أو سلوك المنح أو الترجمة. احرص على وضوح هدف الشاشة والبساطة، حافظ على حجم النص والإجراءات، أعد ترتيبها عند الحاجة، استخدم شفرة المشروع المشتركة وتجنب إخفاء التجاوز أو ترك الاسم مبتورًا. لا متصفح أو Cargo أو فحص شامل. راع مراحل ١٩٥ و٣٩٠ و٧٢٠ و١٤٤٠ باللغتين. لا تعديل خارج الملفات المذكورة.
## simple-roles — تكبير وتبسيط الأدوار وتبويبات الإعدادات
الملفات المعتمدة فقط U access/{AccessPage.tsx,AccessPage.test.tsx} وU roles/{RolesPage.tsx,RoleListRow.tsx,RolesPage.test.tsx}

عالج تجاوز عرض ١٩٥ في صفحتي الأدوار والمستخدمين المشترك (تبويبات AccessPage) ٢٦ بكسل. اجعل زر الدور الجديد ٤٤ على الهاتف وصفوف الأدوار واضحة دون قص.

## simple-editor — قراءة المجلد والحفظ عند تكبير محرر الدور
الملفات المعتمدة فقط U roles/{RoleEditor.tsx,RoleEditorPage.tsx,RoleEditor.test.tsx,RoleHeader.tsx,RoleTrail.tsx,FolderSheet.tsx,FolderName.tsx,FolderRows.tsx,LevelControl.tsx,LevelWord.tsx,SearchField.tsx,StickyHead.tsx,ViewSwitch.tsx,SentenceStrip.tsx}

أزل تجاوز ٤٦ بكسل بعرض ١٩٥ في محرر الدور. اسم المجلد مخفي، النص مقصوص وإلغاء الحفظ يخرج عن العرض. اختبر أن الاسم ظاهر، وأن الأزرار لا تتراكب ولا تغطي المحتوى. بسّط ورتّب للمقاس الضيق.

## simple-source — وضوح إضافة وإدارة المصدر في الإعدادات
الملفات المعتمدة فقط U projects/{ProjectsPage.tsx,ProjectsPage.test.tsx,ProjectForm.tsx,ConnectionFields.tsx,ProjectForm.test.tsx} وU roles/{ProtectedDatabase.tsx,SideColumn.tsx,ProtectedDatabase.test.tsx}

رابط إدارة المصدر عند تنقل التركيز يختفي وراء الرأس عند ١٩٥ و١٤٤٠ خصوصًا بعد الرجوع من إضافة مصدر. أصلح ضمن الإعدادات والشريط الجانبي لمحرر الأدوار. اجعل زر الإضافة في المصادر ٤٤ على الهاتف وحقول النموذج ضمن العرض.

## simple-people — تسهيل إدارة المستخدم وإضافته عند التكبير
الملفات المعتمدة فقط U users/{NewUserForm.tsx,UsersPage.tsx,UserRow.tsx,UserRow.test.tsx,RoleCell.tsx,RoleGives.tsx,RoleSelect.tsx,PersonAccess.tsx,PersonAccess.test.tsx,NewUserForm.test.tsx}

عالج مدخل المستخدم وحواره. استهدف ٤٤ لزر الإضافة عند ٣٩٠ ووصولًا بالكيبورد وأسماء واضحة عند ١٩٥. التبويبات المشتركة لمسؤول simple-roles. لا تمنع تمرير الجدول داخليًا عند لزومه مع الحفاظ على وضوح الأسماء والأزرار.


## assistant-clarity — إعادة الفحص على الهاتف المكبّر
تضاف frontend/src/features/assistant/{PrivateFile.tsx,PrivateFile.test.tsx} عند الحاجة لتقسيم الوظيفة وضمن ملفاتك الأصلية. راجع موضع التركيز عند انتظار الملف وانتهاء الإذن في المدخلين، تجنب تعديل Dialog المشترك إلا إذا تعذر حل المشكلة محليًا واذكر لي سبب الحاجة حينها. لا تنازل عن الحجب أو التحذيرات أو وضوح النص.
