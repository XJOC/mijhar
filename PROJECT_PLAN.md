# خطة مِجهَر (Mijhar)، أداة التحليل واستعراض الجداول: الإصدار 2.18

> **الغرض:** هذه الوثيقة مصدر الحقيقة الوحيد (SSOT) للمشروع، ومكتوبة لتوجيه وكلاء AI. احفظها باسم `PROJECT_PLAN.md` في جذر المشروع.
> **الإصدار 2.5 (2026-12-06):** الاسم مِجهَر والملف التنفيذي `mijhar`، وSQLPage مصدر مفتوح معتمد للاقتباس.

> **الإصدار 2.6 (2026-12-06):** Chart.js بدل ECharts، وكاش 8 MB بلا افتراض replica، واعتماد مكتبات القسم 12، والعمل بمسارات متوازية (القسم 4-و).

> **الإصدار 2.7 (2026-12-07):** هوية بصرية جديدة في `DESIGN.md`، وشكل لكل لوحة (متلاصقة أو منفصلة) وارتفاع لكل بطاقة في v1، والسحب بالفأرة في الإصدار الثاني.

> **الإصدار 2.8 (2026-12-07):** تنسيق الأرقام بفاصل الآلاف، ورمز الريال اختياري لكل بطاقة، وألوان ثابتة للرسوم متعددة السلاسل.

> **الإصدار 2.9 (2026-12-07):** أدوات البطاقة في الجوال خلف زر واحد، وتسميات المحور الأفقي لا تميل، وعناصر من الصفحة المرجعية تُؤجَّل أو لا تُبنى.

> **الإصدار 2.10 (2026-12-07):** تصميم الإصدار الثاني يبدأ الآن بمسارات تصميم تنتج صفحات مرجعية بلا كود، والجوال يرتّب البطاقات بلا سحب.

> **الإصدار 2.11 (2026-12-07):** أداة النقل تحوّل Field Filters من Metabase إلى شروط اختيارية بصيغة مِجهَر. المحرك لا يتغير.

> **الإصدار 2.12 (2026-12-08):** SQL في محرر البطاقة وحده: لا عمود جانبي بالاستعلام بجانب اللوحة، ولا رمز خطأ تقني في الواجهة.

> **الإصدار 2.13 (2026-12-08):** البطاقة تحمل مشروعها، فاللوحة الواحدة تجمع بطاقات من أكثر من مشروع.

> **الإصدار 2.14 (2026-12-08):** الإصدار الأول يُغلق بنطاقه الحالي، والإصدار الثاني يضيف ما نستعمله في Metabase وليس عندنا.

> **الإصدار 2.15 (2026-12-08):** يُرفع منع منشئ الأسئلة بلا SQL: منشئ صغير يولّد SQL يدخل الإصدار الثاني.

> **الإصدار 2.16 (2026-12-08):** الرخصة MIT، والإصدار `v1.0.0` يُنشر الآن، وقائمة التحقق الحي تُنفَّذ بعده، وبناء الإصدار الثاني يبدأ الآن.

> **الإصدار 2.17 (2026-12-08):** عقود بناء التبويبات وبطاقات النص وأنواع الرسم الخمسة وقائمة قيم الفلتر من القاعدة.

> **الإصدار 2.18 (2026-12-08):** أداة النقل تنقل ما بُني في 2.17، ومترجم الأسئلة المبنية بالواجهة يسبق المنشئ ويكتب SQL، والمحاور الفارغة في الرسم تعني "تلقائي".

---

## 0. ما تغيّر

### في الإصدار 2.18
ما بُني في 2.17 صار على `main`، وتصدير Metabase الجديد (2026-12-08) أكّد أسماء المفاتيح والأعداد. هذا الإصدار يكتب قواعد نقله، ويصلح ما كشفه البناء والتجربة.

| البند | الإصدار 2.17 | الإصدار 2.18 |
| --- | --- | --- |
| ترتيب المنشئ والمترجم | المنشئ ثم المترجم | المترجم أولاً ويكتب SQL وحده، لأن 104 بطاقات على اللوحات و4 لوحات لا تُنقل بدونه. تعريف المنشئ يُضاف للبطاقات المترجمة حين يُبنى المنشئ |
| أداة النقل | أسئلة SQL وفلاترها | تضاف التبويبات (30 في 7 لوحات)، وبطاقات النص والعنوان (75)، وأنواع الرسم الخمسة بإعداداتها، ومصادر قيم الفلتر، والأسئلة المبنية بالواجهة (122). القواعد في المرحلة 7 من القسم 10 |
| محاور الرسم | `x` فارغ أو `y` فارغة: مشكلة بطاقة تطلب اختيار الأعمدة | "تلقائي": المتصفح يختار المحاور من أعمدة النتيجة (القسم 6). 21 رسماً منقولاً بلا محاور محفوظة كانت تعرض المشكلة |
| تصدير Metabase | حقول الأسئلة والفلاتر | يضاف جلب حقول أهداف المفاتيح الأجنبية (8 أسئلة تحتاجها) |
| فحص تبويب البطاقة عند الحفظ | قراءة منفصلة قبل الحفظ | داخل معاملة الحفظ نفسها |
| قائمة قيم فلتر مقطوعة عند 1000 صف | لا تُحفظ في الكاش، فكل فتح يصل قاعدة المشروع | تُحفظ في الكاش كالكاملة |
| تسمية قيمة الفلتر المختارة | تظهر القيمة نفسها (رقم مثلاً) حتى تُفتح القائمة | فلتر له قيمة في الرابط يطلب قائمته عند فتح اللوحة (القسم 8) |
| اسم الفلتر `tab` | مقبول، ويصطدم برابط التبويب | محجوز: `422 invalid_input` |

**لم يتغير:** الحزمة الأولى للواجهة كبرت من 139.4 إلى 144.9 kB مضغوطة بعد خطوط 2.17 الثلاثة، وكلها نصوص عربية جديدة في `ar.json`. كود الميزات نفسه يُحمَّل عند الطلب. يبقى `ar.json` ملفاً واحداً.

### في الإصدار 2.17
عقود بناء أول ثلاثة بنود من مطابقة Metabase (2026-12-08)، من اقتراحات مسارات التصميم في `docs/design/tabs.md` و`charts.md` و`filter-values.md`. شكل كل ميزة في صفحتها المرجعية، وعقدها هنا.

| البند | الإصدار 2.16 | الإصدار 2.17 |
| --- | --- | --- |
| تبويبات اللوحة | لا شيء | جدول `dashboard_tabs` وحقل `widgets.tab_id` (القسم 6، `004_tabs_cards.sql`)، ومسارات التبويبات (القسم 8) |
| بطاقة النص وبطاقة العنوان | لا شيء | نوعان في `chart_type` (`text` و`heading`)، ونصهما في `widgets.body`. لا تُشغَّلان |
| أنواع الرسم | 6 | 11: تضاف `hbar` و`combo` و`funnel` و`gauge` و`progress`. الرقم مع المقارنة وضع في `kpi` (`visual_config.kpi_mode`) لا نوع جديد |
| قائمة أنواع `chart_type` | في `CHECK` بقاعدة البيانات وفي `enum ChartType` | في `enum ChartType` وحده، حتى لا يُعاد بناء الجدول مع كل نوع جديد |
| قيم الفلتر | يكتبها المستخدم، أو قائمة ثابتة `allowed_values` | مصدر ثالث `values_query` (مشروع واستعلام)، ومسار `GET /dashboards/:id/filters/:name/values` (القسم 8) |
| كود ميزات العرض في الواجهة | غير مكتوب | يُحمَّل عند الطلب ولا يكبّر الحزمة الأولى (القسم 2، البند 8) |

**ما اختلف فيه العقد عن اقتراح التصميم، ولماذا:**
* قائمة القيم تمر بمسار تشغيل البطاقات نفسه: المنفّذ والحارس والحدود والكاش بعمره (60 ثانية)، والرد بشكل رد `run`. لا كاش ثانٍ بعمر 10 دقائق، ولا زر تحديث، ولا مسار معاينة جديد: معاينة المدير هي `preview-sql` الموجود.
* المتصفح هو من يحذف `NULL` والمكرر من القائمة ويفحص عدد أعمدتها، فلا يقرأ الخادم الصفوف مرة ثانية.
* أخطاء التبويبات تستعمل الرموز الموجودة (`conflict` و`invalid_input` و`not_found`)، والواجهة تكتب جملة التبويب في نموذجه. لا رمز خطأ جديد.
* ترتيب التبويبات بلا قيد `UNIQUE` على `position`.

### في الإصدار 2.16
قرار المالك (2026-12-08): ننشر الإصدار الأول ثم نبدأ الثاني، بلا انتظار.

| البند | الإصدار 2.15 | الإصدار 2.16 |
| --- | --- | --- |
| الرخصة | سؤال مفتوح (القسم 12) | MIT، في ملف `LICENSE` |
| نسخة الإصدار الأول | غير موسومة | وسم `v1.0.0` وإصدار GitHub الآن بقرار المالك. قائمة التحقق الحي تُنفَّذ بعده، وما يظهر فيها يُصلح في `v1.0.x` |
| بناء الإصدار الثاني | بعد إطلاق v1 | يبدأ الآن على `main` |

### في الإصدار 2.15
قرار المالك (2026-12-08): 122 من أسئلتنا الـ298 في Metabase (41%) بُنيت بالواجهة، فالمنع لا يطابق استعمالنا.

| البند | الإصدار 2.14 | الإصدار 2.15 |
| --- | --- | --- |
| منشئ الأسئلة بلا SQL | ممنوع دائماً | منشئ صغير في الإصدار الثاني (القسم 10، بعد v1، البند 5) |
| ما يبقى خارج النطاق | المنشئ كله | لغة وسيطة غير SQL، ودعم قواعد غير المعتمدة في المنشئ، والأسئلة المبنية على أسئلة، ومرحلة تلخيص ثانية |
| مترجم النقل للأسئلة المبنية بالواجهة | يحوّلها إلى SQL | يحوّلها إلى تعريف المنشئ حين يكفي، وإلى SQL حين لا يكفي |
| مشروع اللوحة معطّل ومشروع بطاقتها مفعّل | غير مكتوب | المدير يشغّل البطاقة، وغيره `403 forbidden`، كما في فتح اللوحة |

### في الإصدار 2.14
قرار المالك بعد تجربة النقل على Metabase الحقيقي (2026-12-08): كل ميزة نستعملها في Metabase، والمشهور جداً من غيرها، تدخل الإصدار الثاني. الأعداد من لوحاتنا الـ14 وأسئلتنا الـ298.

| البند | الإصدار 2.13 | الإصدار 2.14 |
| --- | --- | --- |
| إغلاق الإصدار الأول | غير مكتوب | يُغلق حين تُدمج المسارات المفتوحة (`web-clean` و`multi-project-*`) وتنجح قائمة التحقق الحي في القسم 10 |
| الإصدار الثاني | الهوية والسحب والتقارير المجدولة والبحث | يضاف إليه "مطابقة Metabase" (القسم 10، البند 5)، ويسبق PostgreSQL وSQLite في الترتيب |
| الأسئلة المبنية بالواجهة (122) | تقرير للتحويل اليدوي | مترجم في أداة النقل يحوّلها إلى SQL مرة واحدة. منشئ الاستعلامات بلا SQL يبقى ممنوعاً |

### في الإصدار 2.13
تجربة النقل على Metabase الحقيقي (2026-12-08): 4 لوحات من 14 تجمع أرقام مشروع مع أرقام قاعدة التحليلات. اللوحة كانت تتبع مشروعاً واحداً، فكانت هذه اللوحات تُرفض كاملة.

| البند | الإصدار 2.12 | الإصدار 2.13 |
| --- | --- | --- |
| مشروع البطاقة | مشروع مجلد لوحتها دائماً | حقل `widgets.project_id` (القسم 6، `003_widget_project.sql`). `NULL` = مشروع اللوحة |
| صلاحية تشغيل البطاقة | صلاحية مجلد اللوحة | صلاحية مجلد اللوحة، **ومعها** صف في `project_permissions` لمشروع البطاقة إن اختلف عن مشروع اللوحة. بدونه `403 forbidden` لتلك البطاقة وحدها |
| حدود التنفيذ والـpool والكاش والسجل | من مشروع اللوحة | من مشروع البطاقة |
| الاستعلام الواحد | على قاعدة واحدة | كما هو: لا `JOIN` بين مشروعين |
| فلاتر اللوحة | تصل إلى كل بطاقة بالاسم | كما هي |
| محرر البطاقة | بلا اختيار مشروع | قائمة "المشروع"، وافتراضها مشروع اللوحة. المعاينة وشجرة الجداول تتبعان المختار |
| نقل لوحة Metabase بطاقاتها من قاعدتين | تُرفض | تُنقل إلى مشروع أكثر بطاقاتها (عند التساوي: الأصغر رقماً في Metabase)، وكل بطاقة تحمل مشروعها |

### في الإصدار 2.12
طلب المالك واجهة نظيفة بلا SQL ظاهر (2026-12-08).

| البند | الإصدار 2.11 | الإصدار 2.12 |
| --- | --- | --- |
| لوحة الاستعلام بجانب اللوحة | عمود ثابت عرضه 360px للمدير، فيه SQL البطاقة المحددة ونتيجتها وزر الحذف | تُحذف. اللوحة بعرض الشاشة للمدير كما للمشاهد |
| تعديل البطاقة من اللوحة | "عرض الاستعلام" في أدوات البطاقة | "تعديل البطاقة" في أدواتها للمدير، يفتح المحرر |
| خطأ البطاقة أو الشاشة | جملة عربية وسطر "رمز الخطأ: `query_timeout`" | جملة عربية وحدها، و"فتح في المحرر" للمدير. الرمز يبقى في سجل الخادم وفي الـAPI |
| SQL وصيغة الفلاتر `{{...}}` | في اللوحة والمحرر | في المحرر وحده (`DESIGN.md`: The Editor-Only SQL Rule) |

### في الإصدار 2.11
القياس على Metabase الحقيقي (`docs/reports/risk-mbql5.md` و`docs/reports/filter-census.md`): 298 سؤالاً، منها 176 بـSQL، و107 من هذه تستعمل Field Filter. بلا تحويلها ينتقل 69 سؤالاً فقط.

| البند | الإصدار 2.10 | الإصدار 2.11 |
| --- | --- | --- |
| Field Filters عند النقل | تُدرج في تقرير للتحويل اليدوي | أداة النقل تعيد كتابة المتغير إلى كتلة اختيارية `[[ ... ]]` على العمود الحقيقي، للأنواع الموجودة فعلاً: `date/range` و`date/month-year` و`string/=`. متغير داخل كتلة `[[ ... ]]` في Metabase يُكتب شرطه مجرداً داخل الكتلة نفسها، بلا كتلة جديدة. غيرها يبقى في التقرير |
| المحرك وقالبه | لا يعرفان Field Filters | كما هما: لا نوع فلتر جديد، ولا تغيير في `template.rs` |
| أسئلة الواجهة (بلا SQL) | تُدرج في التقرير | كما هي: 122 سؤالاً تُحوَّل يدوياً |

### في الإصدار 2.10
| البند | الإصدار 2.9 | الإصدار 2.10 |
| --- | --- | --- |
| ترتيب البطاقات وحجمها في الجوال | بالسحب، كالحاسوب | بلا سحب: طريقة أخرى يحددها تصميمها (المالك) |
| تصميم الإصدار الثاني | بعد v1 | يبدأ الآن بالتوازي بمسارات تصميم (`design-*`) تنتج صفحة مرجعية وقواعد مقترحة، بلا كود. التنفيذ بعد إطلاق v1 |

### في الإصدار 2.9
| البند | الإصدار 2.8 | الإصدار 2.9 |
| --- | --- | --- |
| أدوات البطاقة في الجوال | ثلاثة أزرار ظاهرة دائماً تأخذ من العنوان | زر "⋯" واحد يفتح قائمة بالأدوات نفسها (`DESIGN.md`) |
| تسميات المحور الأفقي | تميل 45° في الأعمدة حين تتزاحم | أفقية دائماً، وتسقط المتزاحمة، والطويلة تُقص (`DESIGN.md`) |
| بحث ⌘K، وزر "جديد" العام، وفلتر الفترة الجاهز | في الصفحة المرجعية بلا قرار | الإصدار الثاني (القسم 10) |
| وسم "بيانات تجريبية"، وتبويبا لوحة الاستعلام، ووقت التنفيذ | في الصفحة المرجعية بلا قرار | لا تُبنى: مجهر لا يأتي ببيانات تجريبية، واللوحة تعرض الاستعلام والمعاينة، والـAPI لا يعيد وقت التنفيذ |

### في الإصدار 2.8
| البند | الإصدار 2.7 | الإصدار 2.8 |
| --- | --- | --- |
| تنسيق الأرقام | كما تعيدها القاعدة | فاصل الآلاف في كل الأرقام المعروضة، إلا أعمدة المعرّفات |
| العملة | لا شيء | `visual_config.money`: الأعمدة التي تُعرض مبالغ برمز الريال السعودي، يختارها صاحب البطاقة، وفارغة افتراضياً |
| ألوان الرسوم | السلسلة الأولى بلون التمييز وما بعدها درجات منه | سلسلة واحدة بلون التمييز، وأكثر من سلسلة بلوحة ثابتة من 5 ألوان مفحوصة لعمى الألوان (`DESIGN.md`)، وما زاد يُجمع في "أخرى" |
| ألوان الرسوم للعميل | غير قابلة للتعديل | بعد v1، مع إعدادات الهوية: يختار العميل "تتبع لون العلامة" أو "ثابتة" |

### في الإصدار 2.7
| البند | الإصدار 2.6 | الإصدار 2.7 |
| --- | --- | --- |
| التصميم البصري | ألوان فاتحة وخط النظام في `tokens.css` | `DESIGN.md` مرجع واحد: داكن أولاً مع وضع فاتح مشتق، وخط اليمامة للواجهة، وJetBrains Mono للأرقام والاستعلامات. الصفحة المرجعية `docs/design/dashboard-comp.html`، ووصف المنتج في `PRODUCT.md` |
| شكل اللوحة | البطاقات بلا شكل محدد | حقل `layout` لكل لوحة: `seamed` (متلاصقة) أو `spaced` (منفصلة) |
| ارتفاع البطاقة | تلقائي | حقل `height` لكل بطاقة: 1 أو 2 أو 3 صفوف |
| السحب وتغيير الحجم بالفأرة | بعد v1 | الإصدار الثاني (القسم 10) |
| أداة التصميم لوكلاء AI | لا شيء | skill اسمها Impeccable في `.claude/skills/impeccable`، ومسارات الواجهة تلتزم بـ`DESIGN.md` |

### في الإصدار 2.6
| البند | الإصدار 2.5 | الإصدار 2.6 |
| --- | --- | --- |
| الرسوم | Apache ECharts (318 KB للواجهة) | Chart.js (200 KB)، لأن الرسوم المطلوبة بسيطة |
| replica والكاش | قرار معلّق | لا تُفترض replica؛ كاش `moka` بحد 8 MB في v1، والهدف يبقى 50 MB |
| مكتبات القسم 12 | سؤال مفتوح يمنع المرحلة 2 | معتمدة: `futures-util` و`axum-extra` و`getrandom` و`react-router` |
| ترتيب العمل | مرحلة واحدة في كل مرة | مسارات متوازية لا تتشارك الملفات، كل مسار في worktree (القسم 4-و) |
| معايير الكتابة | القسم 4 | تضاف اللغة، وقواعد Git، وحدود المسار، وتقرير الإغلاق |

### في الإصدار 2.5
| البند | الإصدار 2.4 | الإصدار 2.5 |
| --- | --- | --- |
| اسم المنتج | سؤال مفتوح | مِجهَر (Mijhar)، والملف التنفيذي `mijhar` |
| الاقتباس من مشاريع مفتوحة | غير مكتوب | SQLPage (رخصة MIT) مرجع لتحويل أنواع MySQL (القسم 3) |

### في الإصدار 2.4
| البند | الإصدار 2.3 | الإصدار 2.4 |
| --- | --- | --- |
| تحويل الصفوف | `serde_json::Value` لكل خلية | كل خلية تُكتب مباشرة في مخزن الإخراج (JSON أو CSV) |
| `max_bytes` | ما يُقاس غير مكتوب | حجم مخزن الإخراج، فيساوي الحدُّ الذاكرةَ الفعلية |
| خيوط التشغيل | افتراضي `tokio` (خيط لكل نواة) | خيطا عمل و4 خيوط blocking، و`MALLOC_ARENA_MAX=2` على glibc |
| فحص الذاكرة | المرحلة 8 فقط، ونظام القياس غير مكتوب | `just mem` من المرحلة 0، وفحص الحمل واختيار المخصص آخر المرحلة 3 على Linux |
| اتصال `sqlx` بـMySQL | افتراضيات `sqlx` | تعطيل `PIPES_AS_CONCAT` وتوقيت UTC المفروض، وكاش الجمل 16 بدل 100 |
| قاعدة التطبيق (SQLite) | pool افتراضي (10 اتصالات) | 4 اتصالات، و`cache_size` بحد 1 MB للاتصال |
| React Query | `refetchOnWindowFocus` و`staleTime` | يضاف `retry: false` |
| Clippy في الاختبارات | قواعد الإنتاج نفسها | `unwrap` و`expect` و`panic` مسموحة داخل الاختبارات (`clippy.toml`) |
| `tokio` | مستعملة وغير مكتوبة في القسم 3 | مكتوبة |

### في الإصدار 2.3
| البند | الإصدار 2.2 | الإصدار 2.3 |
| --- | --- | --- |
| `template.rs` | يُبنى في المرحلة 3 ويُستعمل في المرحلة 1 | يُبنى فعلياً في المرحلة 1 (يومان بدل يوم) |
| تعديل المشروع | الاتصالات المفتوحة تبقى بالإعدادات القديمة | الـpool يُغلق ويُزال فوراً |
| OIDC | المكتبة فقط | PKCE وstate وnonce، وقاعدة ربط الحساب، ورفض بريد مرتبط بحساب آخر |
| التنظيف | الجلسات فقط | والسجلات الأقدم من 90 يوماً، وصلاحيات المجلدات مع صلاحية المشروع |
| CSV المقطوع | سطر أخير في الملف | ترويسة `X-Truncated` وتنبيه في الواجهة؛ الملف نظيف |
| مجلد المحرك | – | `match` مباشر، بلا `trait Engine` |

### في الإصدار 2.2
| البند | الإصدار 2.1 | الإصدار 2.2 |
| --- | --- | --- |
| المحركات | MySQL، وPostgreSQL "لاحقاً" | ثلاثة معتمدة: MySQL وMariaDB في v1، ثم PostgreSQL، ثم SQLite |
| كود المحرك | موزّع (`mapper.rs` وغيره) | مجلد لكل محرك (`mysql/`)، والباقي عام |
| MySQL أم MariaDB | قرار قبل المرحلة 0 | يُكشف تلقائياً عند الاتصال، والاثنان مدعومان |
| `projects.kind` | `mysql` فقط | يقبل المحركات الثلاثة، حتى لا يُعاد بناء الجدول لاحقاً |
| ترتيب ما بعد v1 | GA4 وClarity قبل PostgreSQL | PostgreSQL ثم SQLite ثم GA4 وClarity |

### في الإصدار 2.1
| البند | الإصدار 2 | الإصدار 2.1 |
| --- | --- | --- |
| رابط MySQL | في جدول `sources` تشترك فيه المشاريع | في `projects`: لكل مشروع مستخدم MySQL وpool خاص |
| الصلاحيات | جدول واحد فيه `folder_id` قابل لـ`NULL` | `project_permissions` و`folder_permissions` |
| الفلاتر والحارس | الترتيب غير مكتوب | `params` بمحلل نصي ثم `guard`، بلا Regex |
| الحذف | `CASCADE` على المجلدات واللوحات | `RESTRICT`: المجلد يُفرَّغ قبل حذفه |
| البريد | حساس لحالة الأحرف | `COLLATE NOCASE` ويُحفظ بأحرف صغيرة |
| الدخول | `google_sub` و`/auth/google/*` | OIDC عام، وGoogle الإعداد الافتراضي |
| تصدير البطاقة | `GET` | `POST`، مع حماية CSV من المعادلات |
| الذاكرة | قياس خمول بلا طلبات | قياس بعد حمل حقيقي، وحد للاستعلامات المتزامنة |
| نقل Metabase | داخل `bi-server` | أداة مستقلة `tools/metabase-import` |
| الإنجليزية | في v1 | البنية جاهزة في v1، والترجمة بعد أسبوع التشغيل |
| قرارات معلّقة | MySQL أم MariaDB، وreplica: في آخر الوثيقة | قبل المرحلة 0 (القسم 1) |

### في الإصدار 2 (عن الإصدار 1)
الدخول بحسابات بدل كلمات المرور، ومنتج عام، واختبار خطر لنقل Metabase، وحدود القراءة بدل حقن `LIMIT`، وصيغة فلاتر Metabase، ومستعرض واقعي، ونسخة أولى أصغر، ونسخ احتياطي ونشر وقياس ذاكرة.

---

## 1. الرؤية والنطاق

**مِجهَر (Mijhar)** منصة تعمل كملف تنفيذي واحد (**Single Binary**) بذاكرة أقل من `50 MB` بعد الحمل والهدوء (RSS على Linux؛ طريقة القياس في القسم 7، البند 12). كل جهة تشغّل نسختها على خادمها. لا SaaS ولا multi-tenancy.

### المحركات المعتمدة
| المحرك | متى | لماذا |
| --- | --- | --- |
| MySQL وMariaDB | v1 | قواعدنا عليه |
| PostgreSQL | أول مرحلة بعد v1 | الأكثر استعمالاً بين المطورين (55.6% في استطلاع Stack Overflow 2025) |
| SQLite | بعده | شائع في المشاريع الصغيرة وتطبيقات Laravel |

الثلاثة يدعمها `sqlx`، فلا مكتبة اتصال أخرى. أي محرك غيرها (SQL Server، وOracle، وClickHouse) خارج النطاق حتى يطلبه عميل فعلي، لأنه يحتاج مكتبة غير `sqlx`.

### نسخة القراءة (replica): محسوم
لا تُفترض replica. كاش الخلفية القصير يدخل v1 بحد 8 MB (القسم 7، البند 9)، وهدف الذاكرة يبقى 50 MB. إن وُجدت replica لاحقاً، يكفي وضع رابطها في متغير المشروع (`env_url_key`)، بلا تغيير في الكود.

MySQL أم MariaDB ليس قراراً: المحرك يكشفه عند الاتصال (القسم 7، البند 2).

### النسخة الأولى (v1)
1. **الدخول:** OIDC، وGoogle هو الإعداد الافتراضي. المدير يضيف المستخدم ببريده قبل أن يدخل.
2. **المشاريع:** كل مشروع يرتبط بقاعدة MySQL أو MariaDB واحدة، بمستخدم قراءة خاص به ورابط اتصال خاص. فيه مجلدات (مستوى واحد) تحوي اللوحات. خوادم MySQL متعددة ممكنة لأن الرابط لكل مشروع.
3. **لوحات SQL للقراءة فقط:** بطاقات KPI وline وbar وarea وpie وجدول، مع فلاتر بصيغة Metabase.
4. **مستعرض الجداول:** تصفح، وفرز، وبحث في عمود، وقفز عبر العلاقات (FK Jump)، وتصدير CSV.
5. **الصلاحيات:** `admin` و`viewer`. صلاحية على المشروع (كل المجلدات أو بعضها، ومفتاح المستعرض)، وصلاحية على مجلدات بعينها.
6. **الواجهة بالعربية (RTL).** كل نص يمر عبر مفاتيح i18n من اليوم الأول، والإنجليزية بعد أسبوع التشغيل.
7. **نقل Metabase:** أداة مستقلة خارج `bi-server` (المرحلة 7).

**قاعدة الموعد:** إن لم تعمل v1 على بياناتنا خلال 3 أسابيع من بدء المرحلة 2، نتوقف ونقيّم الرجوع إلى SQLPage.

### بعد v1 (بالترتيب في القسم 10)
الإصدار الثاني أولاً (مطابقة Metabase ثم بقية بنوده)، ثم الإنجليزية ووثائقها، ثم PostgreSQL، ثم SQLite، ثم GA4 وMicrosoft Clarity. من الإصدار الثاني: سحب البطاقات وتغيير حجمها بالفأرة، والتقارير المجدولة، وبحث ⌘K وزر "جديد" وفلتر الفترة الجاهز.

### ممنوع دائماً
* منشئ أسئلة له لغة وسيطة غير SQL، أو يولّد استعلاماً لا يمر بالحارس والقالب (الخطة 2.15 رفعت المنع عن منشئ يولّد SQL).
* أي كتابة على قواعد المشاريع (`INSERT / UPDATE / DELETE / DDL`).
* صلاحيات على مستوى الصف (Row-Level Security) وmulti-tenancy.

---

## 2. التوسع: مفتوح بالتصميم، مغلق بالنطاق

1. **نقاط التوسع قوائم مغلقة (`enum`)، لا plugins:** `SourceKind { MySql }` و`ChartType`. إضافة نوع = variant جديد مع اختباراته، و`match` يجبر المترجم على تغطيته في كل مكان. الـvariant يُضاف حين يُبنى محركه، لا قبل.
2. **كود كل محرك في مجلده:** إعداد الجلسة، وتحويل الأنواع، ولهجة SQL وعلامة المتغير والاقتباس، والدوال الممنوعة، واستعلامات الفهرس، كلها في `bi-engine/src/<engine>/`. لا `if mysql` خارج هذا المجلد وخارج `match` في `source.rs`. إضافة محرك = مجلد جديد وvariant جديد.
3. **الدخول عبر OIDC القياسي:** أي مزود (Google، وMicrosoft Entra، وKeycloak، وAuthentik) يعمل بالإعدادات وحدها، بلا كود لكل مزود.
4. **لا trait له تطبيق واحد، ولا إعداد لم يُطلب.**
5. **لا شيء خاص بجهة معينة في الكود:** الأسماء ونطاقات البريد والروابط كلها من الإعدادات.
6. **عقود مرقّمة:** المسارات تحت `/api/v1`، وملفات migrations مرقمة ولا تُعدَّل بعد دمجها.
7. **النصوص:** كل نص ظاهر في ملف ترجمة (`ar.json` في v1). كل خطأ له رمز ثابت (`code`) تترجمه الواجهة، ولا يُبنى الرمز من أجزاء وقت التشغيل.
8. **ما يخص العرض يعمل في المتصفح ويُحمَّل عند الطلب (الخطة 2.17):** أنواع الرسم، والتبويبات، وبطاقات النص، وقائمة قيم الفلتر، ومنشئ الأسئلة تُبنى في الواجهة. الخادم يحفظ إعدادها ويشغّل الاستعلام، ولا يحمل منطق عرض. كود كل ميزة منها في جزء (chunk) يُحمَّل حين تُفتح شاشته أو تظهر بطاقته، وتقرير كل مسار واجهة يذكر حجم الحزمة الأولى (`npm run build`) قبله وبعده.

---

## 3. المكدس التقني المثبّت

> **قاعدة للـAI:** يُمنع إضافة أي مكتبة (crate أو حزمة npm) خارج هذه القائمة دون سطر موافقة مكتوب في هذا الملف.

### الخلفية (Rust)
* **التشغيل:** `tokio` (runtime يُبنى يدوياً في `main.rs` بخيطي عمل؛ القسم 7، البند 12).
* **الويب:** `axum` (HTTP/1 فقط، لأن الخادم خلف reverse proxy) + `tower` + `tower-http`.
* **قواعد البيانات:** `sqlx` (ميزات `mysql`, `sqlite`, `runtime-tokio`, `tls-rustls`, `chrono`, `rust_decimal`, `json`, `migrate`, `macros`). `macros` يلزم `migrate!` وحده. الاستعلامات بدوال وقت التشغيل (`sqlx::query_as`)، لا بماكرو `query!` الذي يطلب قاعدة وقت البناء. ميزة `postgres` تُضاف في مرحلة PostgreSQL. `sqlite` موجودة أصلاً لقاعدة التطبيق، وتخدم مصادر SQLite لاحقاً.
* **تحليل SQL:** `sqlparser` (لهجة `MySqlDialect`، وميزة `visitor` التي تجلب `sqlparser_derive` وقت البناء: الحارس يزور الـAST بها بدل زيارة يدوية).
* **الدخول:** `openidconnect`، مع `reqwest` (rustls فقط، بلا OpenSSL). الكوكي عبر `axum-extra` (ميزة `cookie` فقط)، ومعرّف الجلسة من `getrandom`، ويُخزَّن في SQLite كـSHA-256 عبر `sha2`، حتى لا تحمل القاعدة ولا نسخها الاحتياطية جلسة صالحة.
* **أخرى:** `rust-embed`، و`clap`، و`tracing` + `tracing-subscriber`، و`thiserror`، و`serde` + `serde_json`، و`futures-util` (قراءة صفوف `sqlx` واحداً واحداً).
* **الكاش:** `moka` بحد 8 MB (القسم 7، البند 9).
* **للاختبارات فقط (dev-dependency):** `tempfile`.

### مصادر مفتوحة نقتبس منها
* **SQLPage** (`github.com/sqlpage/SQLPage`، رخصة MIT، الإصدار 0.48): الملف `src/webserver/database/sql_to_json.rs` مرجع لجدول تحويل أنواع MySQL في `mysql/types.rs` (`DECIMAL` و`BIT` والأنواع `UNSIGNED` و`JSON` والتواريخ) ولاختباراته. يُنقل المنطق لا الملف، لأنه مكتوب على نسخة أخرى من `sqlx` ويُخرج `serde_json::Value`. كل ملف فيه كود منقول يذكر المصدر والرخصة في أوله.
* **لا نبني فوق SQLPage نفسه:** يتصل بقاعدة واحدة لكل نسخة، ودخوله OIDC بلا PKCE وبلا فحص `email_verified`.
* لا يُنسخ كود من مشروع آخر دون سطر هنا. ومشاريع AGPL (مثل Metabase) لا يُنسخ منها شيء، لأن رخصتها تنتقل إلى مِجهَر.

### الواجهة (TypeScript Strict)
* `Vite` + `React 19` + `TypeScript` (`strict: true`).
* `Tailwind CSS` بالخصائص المنطقية فقط (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`)، لا `left` ولا `right`.
* `Chart.js` (الحزمة `chart.js` مباشرة، بلا غلاف React)، و`CodeMirror 6` (`@codemirror/lang-sql`)، و`@tanstack/react-table` + `@tanstack/react-virtual`، و`@tanstack/react-query`، و`react-router`.
* **لاختبارات الواجهة فقط (devDependency):** `vitest`، للدوال الصافية (تحويل النتائج إلى رسوم، وحساب KPI، والتنسيق). بلا `jsdom` وبلا مكتبة اختبار مكونات.
* **إعداد React Query الإلزامي:** `refetchOnWindowFocus: false` و`staleTime` بين 3 و5 دقائق، حتى لا يتضاعف الحمل على MySQL مع كل تنقل. و`retry: false`، لأن الافتراضي يعيد الاستعلام الفاشل 3 مرات، فيصير الاستعلام المنتهية مهلته أربعة؛ زر الإعادة في الواجهة يكفي.

**لماذا React:** المنتج لجهات غير فريقنا، والمحرر والمستعرض يحتاجان تفاعلاً غنياً.

---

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

### و. اللغة وGit والمسارات المتوازية
1. **اللغة:** الكود والمعرّفات والتعليقات ورسائل commit بالإنجليزية. الخطة وملفات `docs/tracks/` والكلام مع المالك بالعربية. نصوص الواجهة في `ar.json` وحده.
2. **مسار واحد = worktree واحد = فرع واحد** باسم `track/<name>`. لا commit على `main`، ولا `push --force`، ولا `rebase`. لجلب الجديد: `git merge main`.
   * **المسار يدمج نفسه** حين تنتهي شرائحه: (1) `git merge main` داخل الـworktree، وحلّ أي تعارض بإبقاء سطور الطرفين. (2) `just check` كاملاً بعد الدمج. (3) `git -C "$(git rev-parse --git-common-dir)/.." merge --ff-only track/<name>`. إن رُفض لأن `main` تقدّم، أعد من (1).
   * قبل الدمج: `git status --short` فارغ تماماً. ملف جديد غير متتبَّع (`??`) يعني أن `main` سينكسر عند غيرك وإن نجح الفحص عندك.
   * لا يُدمج مسار و`just check` فاشل، ولا يُستعمل غير `--ff-only`، ولا يُعدَّل شيء في مجلد `main` مباشرة. المدير يراجع `main` بعد الدمج ويفتح مسار إصلاح إن وجد خللاً.
3. **حدود المسار:** عدّل فقط الملفات المكتوبة في ملف مسارك. إن احتجت ملفاً خارجها، توقف واكتب السبب في تقريرك؛ لا تعدّله.
4. **استثناء واحد:** `Cargo.toml` في الجذر يقبل سطراً جديداً تحت `[workspace.dependencies]` لمكتبة من القسم 3، بأقل ميزات تلزم. لا يُعدَّل فيه سطر موجود. `Cargo.lock` و`package-lock.json` يتغيران تبعاً. واستثناء ثانٍ: المسار الذي يضيف رمز خطأ في Rust يضيف سطر ترجمته `errors.<code>` في `frontend/src/i18n/ar.json` في المسار نفسه، لأن `check-rules` يُفشل رمزاً بلا ترجمة.
5. **Conventional Commits:** مثل `feat(engine/template): reject nested optional blocks`. commit صغير لكل خطوة تعمل، حتى يُستكمل العمل من آخر commit إن انقطعت المحادثة. بلا سطور `Co-authored-by`.
6. **الظهور:** `pub` لما يستعمله crate آخر فقط، والباقي `pub(crate)` أو خاص.
7. **السجل:** `tracing` وحده. `println!` فقط لإخراج أوامر CLI التي طلبها المستخدم.
8. **الاختبارات:** اختبار الوحدة في الملف نفسه (`#[cfg(test)] mod tests`)، واختبار التكامل في `tests/`. لا شبكة في الاختبارات إلا قاعدة يحددها ملف المسار. الملفات المؤقتة عبر `tempfile`.
9. **لا يُمرَّر فحص بإضعافه:** لا حذف اختبار، ولا `#[ignore]`، ولا تعطيل lint لإخفاء تحذير.
10. **القرص:** `target/` لكل worktree يأخذ نحو 2 GB، فكل مسار ينظّف وراءه:
   * مسار لا يعدّل Rust (واجهة أو وثائق أو سكربتات) يبني في المجلد المشترك: `export CARGO_TARGET_DIR="$PWD/../target"`، وقبل أول `just check` ينفّذ `cargo clean -p bi-engine -p bi-store -p bi-server -p metabase-import`، لأن ما بناه worktree آخر هناك يحمل مساره المطلق فتفشل اختبارات تقرأ ملفات من القرص. مسار يعدّل Rust يبني في مجلده: `export CARGO_TARGET_DIR="$PWD/target"`.
   * **بعد نجاح `--ff-only` مباشرة**، وقبل كتابة أي رد: احذف `target/` الخاص بمسارك، وحاويات Docker وصورها التي أنشأتها، وأوقف أي خادم شغّلته. لا تحذف المجلد المشترك ولا ما أنشأه غيرك.
   * لا بناء `--release` إلا حين يطلبه ملف المسار (`just mem`)، ويُحذف `target/release` بعده.
   * المدير يحذف الـworktree بعد مراجعة `main`، ولا يفتح أكثر من 3 مسارات تعدّل Rust في وقت واحد.
11. **تقرير الإغلاق (بالعربية)، في ملف `docs/reports/<name>.md` يُدمج مع المسار** (المدير لا يرى نص المحادثة، ويقرأ هذا الملف فقط): ما تغيّر ملفاً ملفاً بسطر لكل ملف، ونتيجة كل فحص في البند د (ما لم يُشغَّل يُذكر صراحة، ولا يُدّعى نجاحه)، والافتراضات والأسئلة المفتوحة.

---

## 5. هيكل المشروع

```text
mijhar/
├── Cargo.toml                  # Workspace + strict Clippy lints
├── clippy.toml                 # يسمح بـunwrap وexpect وpanic داخل الاختبارات فقط
├── AGENTS.md                   # القسم 4 من هذه الوثيقة
├── CLAUDE.md                   # سطر واحد يستورد AGENTS.md
├── PROJECT_PLAN.md             # هذه الوثيقة
├── .env.example                # كل متغير موثّق، بلا أسرار
├── justfile                    # أمر check يجمع بوابة الجودة، وأمر mem لفحص الذاكرة
├── scripts/mem-check.sh        # حمل ثم هدوء ثم قراءة RSS
├── docs/tracks/                # ملف لكل مسار متوازٍ: الهدف والملفات المسموحة وشرط القبول
├── crates/
│   ├── bi-engine/              # المحرك: لا يعرف HTTP
│   │   └── src/
│   │       ├── lib.rs
│   │       ├── error.rs        # EngineError
│   │       ├── source.rs       # SourceKind + pool لكل مشروع (Lazy + max_connections)؛ يوجّه إلى مجلد المحرك
│   │       ├── template.rs     # محلل قالب الفلاتر: {{param}} و[[ ... ]] والقوائم (علامة المتغير من المحرك)
│   │       ├── guard.rs        # فحص AST عبر sqlparser (بعد template)؛ القواعد الخاصة من المحرك
│   │       ├── limits.rs       # حد الصفوف والحجم وقت القراءة + حد التزامن
│   │       ├── executor.rs     # التنفيذ + المهلة + إغلاق الاتصال المقطوع + السجل
│   │       ├── csv.rs          # التصدير + حماية المعادلات
│   │       ├── explorer.rs     # المنطق العام: Whitelist + FK + Pagination
│   │       └── mysql/          # كل ما يخص MySQL وMariaDB، ولا شيء منه خارج هذا المجلد
│   │           ├── session.rs  # كشف MariaDB، والقراءة فقط، ومتغير قتل الاستعلام
│   │           ├── types.rs    # كتابة كل خلية مباشرة في مخزن الإخراج (JSON أو CSV)، بلا serde_json::Value
│   │           ├── dialect.rs  # لهجة sqlparser، وعلامة المتغير `?`، والاقتباس، والدوال الممنوعة
│   │           └── catalog.rs  # استعلامات INFORMATION_SCHEMA والعدد التقريبي
│   ├── bi-store/               # SQLite والمستودعات
│   │   ├── migrations/001_init.sql
│   │   └── src/{lib.rs, db.rs, models.rs, repos/}
│   └── bi-server/              # Axum + CLI + الواجهة المدمجة
│       └── src/
│           ├── main.rs         # الإقلاع + أوامر CLI
│           ├── config.rs
│           ├── error.rs        # AppError إلى HTTP
│           ├── auth/           # OIDC + جلسة الكوكي + فحص Origin + dev-login (ميزة تطوير فقط)
│           ├── rbac.rs
│           ├── routes/
│           └── assets.rs       # rust-embed + SPA fallback
├── tools/
│   └── metabase-import/        # أداة نقل مستقلة؛ تكتب عبر bi-store كمكتبة، لا تدخل bi-server
└── frontend/
    └── src/
        ├── api/                # عميل HTTP + الأنواع
        ├── i18n/               # ar.json (en.json بعد v1)
        ├── components/
        ├── features/{auth, dashboards, editor, explorer, admin}/
        └── styles/             # tokens
```

**أوامر `mijhar`** (الملف التنفيذي الذي يبنيه `bi-server`): `create-admin --email`، و`backup <path>`.

**لا `trait Engine`:** `source.rs` يستدعي دوال `mysql::*` عبر `match` مباشر على `SourceKind`. وجود مجلد `mysql/` ليس سبباً لتجريد؛ يُعاد النظر حين يوجد محركان فعلاً وتتكرر الفروع.

---

## 6. مخطط SQLite (`001_init.sql`)

> عند فتح كل اتصال: `PRAGMA foreign_keys = ON;` و`PRAGMA journal_mode = WAL;` و`PRAGMA cache_size = -1024;` (1 MB بدل 2 MB الافتراضية).
> الـpool: 4 اتصالات كحد أقصى (افتراضي `sqlx` هو 10، ولكل اتصال كاش صفحاته).
> **مهمة التنظيف الدورية** (عند الإقلاع ثم كل ساعة): حذف الجلسات المنتهية، وحذف `query_logs` الأقدم من 90 يوماً.

```sql
CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- يُحفظ بأحرف صغيرة، ويُقارَن بلا حساسية لحالة الأحرف
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL DEFAULT '',
    -- يُملآن عند أول دخول ناجح؛ sub فريد داخل مزود واحد فقط
    oidc_issuer TEXT,
    oidc_sub TEXT,
    role TEXT NOT NULL CHECK (role IN ('admin', 'viewer')),
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (oidc_issuer, oidc_sub)
);

CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    -- المحركات الثلاثة المعتمدة؛ تغيير CHECK في SQLite يتطلب إعادة بناء الجدول، فتُكتب كلها الآن.
    -- التطبيق يرفض نوعاً لم يُبنَ محركه بعد (رمز source_kind_unsupported).
    kind TEXT NOT NULL DEFAULT 'mysql' CHECK (kind IN ('mysql', 'postgres', 'sqlite')),
    -- اسم متغير البيئة الذي يحوي رابط مستخدم القراءة الخاص بهذا المشروع؛ لا كلمات مرور هنا
    env_url_key TEXT NOT NULL UNIQUE,
    -- اسم القاعدة في MySQL وPostgreSQL؛ 'main' في SQLite
    db_name TEXT NOT NULL,
    max_connections INTEGER NOT NULL DEFAULT 3,
    max_rows INTEGER NOT NULL DEFAULT 5000,
    max_bytes INTEGER NOT NULL DEFAULT 8388608,
    query_timeout_ms INTEGER NOT NULL DEFAULT 10000,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE folders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_folders_project ON folders(project_id);

CREATE TABLE dashboards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    -- JSON يطابق struct DashboardFilters: الاسم، النوع text|number|date، القيم المسموحة، متعدد أم لا
    filters_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_dashboards_folder ON dashboards(folder_id);

CREATE TABLE widgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- حذف لوحة بعد تأكيد المدير يحذف بطاقاتها
    dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    chart_type TEXT NOT NULL CHECK (chart_type IN ('kpi', 'line', 'bar', 'area', 'pie', 'table')),
    sql_query TEXT NOT NULL,
    -- JSON يطابق struct VisualConfig: المحاور والألوان والتنسيق
    visual_config_json TEXT NOT NULL DEFAULT '{}',
    -- الشبكة ثابتة من 4 أعمدة في v1
    position INTEGER NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 2 CHECK (width BETWEEN 1 AND 4),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_widgets_dashboard ON widgets(dashboard_id);

CREATE TABLE project_permissions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    -- 1 = كل مجلدات المشروع؛ 0 = المجلدات في folder_permissions فقط
    all_folders INTEGER NOT NULL DEFAULT 0,
    can_browse_tables INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, project_id)
);

CREATE TABLE folder_permissions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, folder_id)
);

CREATE TABLE query_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    widget_id INTEGER REFERENCES widgets(id) ON DELETE SET NULL,
    source TEXT NOT NULL CHECK (source IN ('dashboard', 'explorer', 'editor', 'export')),
    duration_ms INTEGER NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('ok', 'error', 'timeout', 'blocked', 'truncated')),
    error_code TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_query_logs_created ON query_logs(created_at DESC);
```

### `002_layout.sql`
`001_init.sql` مدموج ولا يُعدَّل، فالحقلان الجديدان في ملف ثانٍ:

```sql
-- شكل اللوحة: seamed = البطاقات يفصلها خط رفيع، spaced = مسافة وإطار لكل بطاقة
ALTER TABLE dashboards ADD COLUMN layout TEXT NOT NULL DEFAULT 'seamed'
    CHECK (layout IN ('seamed', 'spaced'));
-- ارتفاع البطاقة بعدد صفوف الشبكة
ALTER TABLE widgets ADD COLUMN height INTEGER NOT NULL DEFAULT 2
    CHECK (height BETWEEN 1 AND 3);
-- بطاقة المؤشر يكفيها صف واحد
UPDATE widgets SET height = 1 WHERE chart_type = 'kpi';
```

### `003_widget_project.sql`
```sql
-- مشروع البطاقة حين يختلف عن مشروع لوحتها. NULL = مشروع اللوحة.
-- RESTRICT: المشروع لا يُحذف وبطاقة في لوحة مشروع آخر تقرأ منه.
ALTER TABLE widgets ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE RESTRICT;
```
البطاقة التي يساوي مشروعها مشروع لوحتها تُحفظ `NULL` دائماً، حتى لا يكون للحالة الواحدة شكلان.

**صلاحية البطاقة من مشروع آخر:** من يفتح اللوحة يشغّل بطاقة من مشروع آخر إن كان مديراً، أو كان له صف في `project_permissions` لذلك المشروع والمشروع مفعّل. غير ذلك `403 forbidden` للبطاقة وحدها، وبقية اللوحة تعمل. القاعدة في `rbac.rs` وحده.

**قاعدة الصلاحية:** المستخدم يرى مجلداً إن كان له صف في `project_permissions` بـ`all_folders = 1`، أو صف في `folder_permissions` لذلك المجلد مع صف في `project_permissions` لمشروعه. المستعرض يتبع `can_browse_tables` فقط. هذه القاعدة في `rbac.rs` وحده.

**حذف صلاحية المشروع:** حذف صف من `project_permissions` يحذف صفوف المستخدم نفسه في `folder_permissions` لمجلدات ذلك المشروع، في المعاملة (transaction) نفسها. هكذا لا تعود صلاحيات قديمة حين يُضاف المستخدم للمشروع من جديد.

### `004_tabs_cards.sql`
التبويبات، وبطاقتا النص والعنوان، وأنواع الرسم الجديدة (الخطة 2.17). SQLite لا يعدّل `CHECK` في مكانه، فيُعاد بناء `widgets` مرة واحدة، وتخرج قائمة `chart_type` من `CHECK`: مكانها `enum ChartType` وحده، والعمود يُقرأ ويُكتب عبره.

```sql
-- تبويبات اللوحة، مرتبة بـposition ثم id
CREATE TABLE dashboard_tabs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
    position INTEGER NOT NULL DEFAULT 0,
    UNIQUE (dashboard_id, name)
);

CREATE TABLE widgets_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    -- NULL = لوحة بلا تبويبات. حذف التبويب يحذف بطاقاته؛ نقلها قبله عمل المستودع.
    tab_id INTEGER REFERENCES dashboard_tabs(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    chart_type TEXT NOT NULL,
    sql_query TEXT NOT NULL,
    -- نص بطاقة النص أو العنوان، وNULL لغيرهما
    body TEXT,
    visual_config_json TEXT NOT NULL DEFAULT '{}',
    position INTEGER NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 2 CHECK (width BETWEEN 1 AND 4),
    height INTEGER NOT NULL DEFAULT 2 CHECK (height BETWEEN 1 AND 3),
    project_id INTEGER REFERENCES projects(id) ON DELETE RESTRICT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((chart_type IN ('text', 'heading')) = (body IS NOT NULL)),
    CHECK (chart_type NOT IN ('text', 'heading') OR (sql_query = '' AND project_id IS NULL)),
    CHECK (chart_type <> 'text' OR length(body) BETWEEN 1 AND 5000),
    CHECK (chart_type <> 'heading'
           OR (length(body) BETWEEN 1 AND 120 AND instr(body, char(10)) = 0 AND width = 4 AND height = 1))
);
INSERT INTO widgets_new (id, dashboard_id, title, chart_type, sql_query, visual_config_json,
                         position, width, height, project_id, created_at, updated_at)
SELECT id, dashboard_id, title, chart_type, sql_query, visual_config_json,
       position, width, height, project_id, created_at, updated_at FROM widgets;
-- حذف الجدول القديم يفرّغ query_logs.widget_id (ON DELETE SET NULL)، فتُحفظ الروابط وتُعاد بعده.
CREATE TEMP TABLE log_widgets AS SELECT id, widget_id FROM query_logs WHERE widget_id IS NOT NULL;
DROP TABLE widgets;
ALTER TABLE widgets_new RENAME TO widgets;
UPDATE query_logs SET widget_id = (SELECT widget_id FROM log_widgets WHERE log_widgets.id = query_logs.id)
WHERE id IN (SELECT id FROM log_widgets);
DROP TABLE log_widgets;
CREATE INDEX idx_widgets_dashboard ON widgets(dashboard_id);
```

**قاعدة التبويبات (في المستودع وحده):** لوحة بلا تبويبات: `tab_id` لكل بطاقاتها `NULL`. لوحة بتبويبات: تبويبان على الأقل، ولا بطاقة بلا تبويب. أول تبويبين يُنشآن معاً وتنتقل كل البطاقات إلى الأول. حذف تبويب من اثنين يحذف الآخر أيضاً، وتبقى بطاقاته بلا تبويب. كل عملية في معاملة واحدة. فحص تبويب البطاقة عند إنشائها أو تعديلها يجري داخل معاملة الحفظ نفسها (الخطة 2.18).

**بطاقة النص والعنوان:** `chart_type` هو `text` أو `heading`، والنص في `body`. `title` و`sql_query` فارغان، و`project_id` هو `NULL`، و`visual_config_json` بلا محاور (`x` فارغ و`y` قائمة فارغة). لا تُشغَّلان ولا تُصدَّران. العنوان بعرض اللوحة (`width = 4`) وارتفاع صف (`height = 1`).

**`filters_json`:** يضاف إلى `DashboardFilter` حقل اختياري `values_query` فيه `project_id` و`sql`. فلتر محفوظ قبل هذا التغيير يُقرأ بلا استعلام. `allowed_values` غير الفارغة و`values_query` لا يجتمعان.

**`visual_config_json`:** تضاف إلى `VisualConfig` حقول اختيارية (القسم 8): `kpi_mode` و`better` و`goal` و`range` و`lines` و`second_axis`. بطاقة محفوظة قبل هذا التغيير تُقرأ بافتراضاتها.

**المحاور التلقائية (الخطة 2.18):** في رسم يحتاج محاور، `x` فارغ أو `y` قائمة فارغة يعني "تلقائي": المتصفح يختار من أعمدة النتيجة، ولا يتغير شيء في الخادم ولا في المحفوظ.
* العمود رقمي إن كانت كل خلاياه غير الفارغة أرقاماً أو نصوص أرقام (`DECIMAL` يصل نصاً).
* `x` هو أول عمود غير رقمي، أو العمود الأول إن كانت كلها رقمية. `y` الأعمدة الرقمية الباقية حتى 5، وعمود واحد في الدائرة والقمع والمؤشر بسلسلة زمنية والعدّاد وشريط التقدم.
* إن لم يبقَ عمود رقمي، أو كانت النتيجة فارغة، تظهر حالة البطاقة كما اليوم.
* محور محفوظ لا يُستبدل. محرر البطاقة يعرض ما اختير تلقائياً، ولا يحفظه إلا إن غيّره المدير.

---

## 7. نموذج الأمان

1. **المحرك هو الحد الحقيقي:** لكل مشروع مستخدم قراءة خاص ورابطه في `.env` تحت `env_url_key`. مشروعان لا يشتركان في مستخدم ولا في pool.

   | المحرك | مستخدم القراءة | الجلسة | قتل الاستعلام البطيء |
   | --- | --- | --- | --- |
   | MySQL | `GRANT SELECT ON db_x.*` | `SET SESSION TRANSACTION READ ONLY` | `max_execution_time` (بالميلي ثانية) |
   | MariaDB | مثل MySQL | مثل MySQL | `max_statement_time` (بالثواني) |
   | PostgreSQL (بعد v1) | `GRANT CONNECT` و`USAGE` على المخطط و`SELECT` على جداوله | `default_transaction_read_only = on` | `statement_timeout` |
   | SQLite (بعد v1) | الملف يُفتح `mode=ro` | `PRAGMA query_only = ON` | لا خادم يقتله؛ يُحسم في مرحلته (القسم 10) |

2. **الجلسة:** عند فتح كل اتصال: إعداد القراءة فقط ومتغير قتل الاستعلام من الجدول أعلاه. MySQL أم MariaDB يُكشف من `SELECT VERSION()` (يحوي `MariaDB`). `tokio::time::timeout` فوقهما يوقف الانتظار في Rust فقط، والخادم هو من يقتل الاستعلام.
   * **إبطال الـpool:** أي تعديل أو تعطيل للمشروع من `/admin/projects/:id` يُغلق الـpool الخاص به ويزيله من الذاكرة فوراً، فيُفتح من جديد بالإعدادات الجديدة عند الطلب التالي. الاستعلامات الجارية تكمل حتى مهلتها.
   * **خيارات `sqlx` (`MySqlConnectOptions`):** `sqlx` يضيف افتراضياً `PIPES_AS_CONCAT` إلى `sql_mode` ويفرض `time_zone = '+00:00'`. الأول يغيّر معنى `||` من OR إلى دمج نصوص، والثاني يغيّر نتيجة `NOW()` و`CURDATE()` وقيم `TIMESTAMP`. نعطلهما (`pipes_as_concat(false)` و`timezone(None)`) حتى يعمل الاستعلام كما يعمل في عميل MySQL عادي، ومنه Metabase بإعداده الافتراضي. لذلك تُقرأ `DATETIME` و`TIMESTAMP` بلا تحويل (`NaiveDateTime`).
   * `statement_cache_capacity(16)` بدل 100 الافتراضية، لأن كل اتصال يحتفظ بكاشه.
3. **الحدود وقت القراءة:** القراءة تتوقف عند `max_rows` أو `max_bytes`، ثم يُغلق الاتصال صراحةً (`close().await` على اتصال الـpool) ولا يعود إليه. لا يُعدَّل نص الاستعلام. النتيجة المقطوعة تُعلَّم `truncated` في الواجهة والسجل.
   * **`max_bytes` هو حجم مخزن الإخراج** (JSON أو CSV) الذي تُكتب فيه الخلايا مباشرة، لا حجم الصفوف الخام. هكذا يساوي الحدُّ الذاكرةَ المحجوزة فعلاً.
   * المخزن قطع ثابتة الحجم (64 KB) تُرسل كما هي في جسم الاستجابة، لا `Vec` واحد يتضاعف حجمه وينسخ محتواه عند كل توسعة.
   * شكل استجابة التنفيذ: `{"columns": [...], "rows": [[...], ...], "truncated": false}`. اسم العمود يُكتب مرة واحدة، لا في كل صف.
4. **حد التزامن:** `MAX_CONCURRENT_QUERIES` (افتراضياً 4) بـ`tokio::sync::Semaphore` على مستوى الخادم. ذروة الذاكرة تقارب `4 × max_bytes` (32 MB بالافتراضيات)، لأن المخزن هو الإخراج نفسه وليس نسخة وسيطة. فالحد يمنع 100 طلب متزامن من استهلاك مئات الـMB.
5. **مسار الاستعلام بترتيب ثابت:** `template.rs` ثم `guard.rs` ثم `executor.rs`.
   * **`template.rs`:** محلل نصي (lexer) يعرف السلاسل النصية (`'...'` و`"..."`)، وأسماء Backticks، والتعليقات (`--` و`#` و`/* */`). يحذف كتلة `[[ ... ]]` كاملة إن كانت أي قيمة فيها فارغة، ويستبدل `{{name}}` بـ`?`، والقائمة متعددة القيم بـ`?, ?, ?` (100 قيمة كحد أقصى). يرفض الكتل المتداخلة وغير المغلقة والمتغير غير المعرّف. لا Regex.
   * الأنواع: `text` و`number` و`date`. Field Filters الخاصة بـMetabase لا يعرفها المحرك: أداة النقل تحوّلها إلى كتل اختيارية بهذه الأنواع (الخطة 2.11).
6. **الحارس (`guard.rs`) خط أول، لا الحد:** يعمل على SQL الناتج من `template.rs`:
   1. جملة واحدة فقط.
   2. `Statement::Query` فقط (`SELECT` أو `WITH`).
   3. لا قاعدة غير قاعدة المشروع (`other_db.table` مرفوض).
   4. رفض `INTO OUTFILE` و`INTO DUMPFILE` و`LOAD_FILE` و`SLEEP` و`BENCHMARK` و`GET_LOCK`.
   5. ما لا يحلله `sqlparser` يُرفض برمز `sql_unsupported` ويُسجَّل.
   * يُمنع استخدام Regex لفحص أمان SQL.
7. **المستعرض:**
   * أسماء الجداول والأعمدة تُفحص مقابل نسخة من `INFORMATION_SCHEMA` (Strict Whitelist)، ثم تُحاط بـBackticks. قيم البحث تُربط (`bind`).
   * البحث في عمود واحد يختاره المستخدم.
   * التصفح بـ`LIMIT n+1` لمعرفة وجود صفحة تالية، والعدد الكلي تقريبي من `TABLE_ROWS`. حد الصفحة 200 صف.
8. **التصدير CSV:**
   * تصدير البطاقة `POST` (الفلاتر في الجسم، ويمر بفحص `Origin`). تصدير جدول المستعرض `GET` لأن معاملاته قصيرة.
   * **التصديران يُطلبان من JavaScript (`fetch`) ويُنزَّلان كـBlob،** لا برابط مباشر، حتى تقرأ الواجهة الترويسة أدناه.
   * الحد نفسه: `max_rows` و`max_bytes`. النتيجة المقطوعة ترسل ترويسة `X-Truncated: true` مع `X-Row-Count`، والواجهة تعرض: "تم تصدير أول 5,000 صف فقط". **الملف نفسه لا يحوي أي سطر غير البيانات.**
   * **حماية المعادلات:** خلية **نصية** تبدأ بـ`=` أو `+` أو `-` أو `@` أو Tab أو CR تُسبق بعلامة `'`. الأعمدة الرقمية لا تُمس، حتى لا تفسد الأرقام السالبة.
   * `UTF-8 BOM` لـExcel العربي.
9. **كاش الخلفية:** نتيجة كل بطاقة تُحفظ 60 ثانية بمفتاح (البطاقة + قيم الفلاتر)، بحد حجم كلي 8 MB يُحسب بالبايت. نتيجة أكبر من 1 MB لا تُحفظ. فحص الصلاحية يسبق قراءة الكاش دائماً.
10. **الويب:**
    * الكوكي `HttpOnly` و`Secure` و`SameSite=Lax`.
    * كل طلب يغيّر شيئاً يُرفض إن كان `Origin` غير الرابط المضبوط.
    * الدخول يقبل فقط `email_verified = true` وبريداً موجوداً ونشطاً في `users`. اختيارياً: `ALLOWED_EMAIL_DOMAINS`.
    * **تدفق OIDC:** PKCE وstate وnonce إلزامية. تُحفظ في كوكي مؤقتة `HttpOnly` عمرها 10 دقائق، وتُحذف في `/callback` بعد التحقق، نجح أم فشل.
    * **ربط الحساب:**
      1. الدخول الأول: يُربط `(oidc_issuer, oidc_sub)` بصف البريد المطابق الذي `oidc_sub` فيه فارغ.
      2. كل دخول بعده: يُبحث المستخدم بـ`(oidc_issuer, oidc_sub)` وحده، لا بالبريد.
      3. بريد صفه مربوط بـ`sub` آخر يُرفض برمز `account_linked_elsewhere`، ولا يُعاد ربطه إلا من المدير.
11. **الدخول في التطوير والاختبار:**
    * الاختبارات تنشئ الجلسات مباشرة عبر `bi-store`، بلا مزود OIDC.
    * التطوير المحلي: مسار `/auth/dev-login` داخل ميزة Cargo اسمها `dev-login`. بناء release مع هذه الميزة يفشل عمداً (`compile_error!` عند `not(debug_assertions)`).
12. **الذاكرة:**
    * **الهدف:** RSS أقل من 50 MB على Linux بعد 100 طلب متزامن ثم 60 ثانية هدوء (`just mem`). القياس على macOS يبيّن الاتجاه فقط، لأن مخصص الذاكرة هناك مختلف.
    * **الخيوط:** خيطا عمل (`worker_threads = 2`) و4 خيوط blocking. على glibc يفتح كل خيط arena خاصة به في المخصص، وتبقى محجوزة بعد الذروة؛ فعدد الخيوط جزء من ميزانية الذاكرة. ملفا النشر (systemd وDocker) يضبطان `MALLOC_ARENA_MAX=2`.
    * **المخصص:** مخصص النظام حتى يثبت القياس غير ذلك. آخر المرحلة 3 يُقارَن على Linux: glibc مع `MALLOC_ARENA_MAX=2`، و`mimalloc`، و`jemalloc` مع `background_thread` (بدونه ينتظر التنظيف نشاط تخصيص جديداً، فلا يحدث في الهدوء). يُعتمد الأقل RSS بعد الهدوء، ويُكتب سطر موافقته في القسم 3.

---

## 8. عقود الـAPI

كل المسارات تحت `/api/v1`، وتتطلب جلسة صالحة إلا مسارات الدخول.

| المجموعة | المسار | الصلاحية | الوظيفة |
| :--- | :--- | :--- | :--- |
| **Auth** | `GET /auth/oidc/start`, `GET /auth/oidc/callback`, `POST /auth/logout`, `GET /auth/me` | عام / مستخدم | الدخول والخروج والمستخدم الحالي |
| **Workspace** | `GET /workspace/tree` | مستخدم | المشاريع والمجلدات واللوحات المسموحة فقط، و`can_browse_tables` |
| **Dashboards** | `GET /dashboards/:id` | المجلد | اللوحة وبطاقاتها |
| **Execution** | `POST /widgets/:id/run` | المجلد | تنفيذ البطاقة مع الفلاتر |
| **Export** | `POST /widgets/:id/export.csv` | المجلد | تصدير البطاقة مع الفلاتر |
| **Editor** | `POST /projects/:id/preview-sql` | `admin` | معاينة SQL قبل حفظه |
| **Explorer** | `GET /projects/:id/schema` | المستعرض | الجداول والأعمدة والعلاقات (وللإكمال التلقائي) |
| **Explorer** | `GET /projects/:id/tables/:table/rows` | المستعرض | `page`, `per_page`, `sort_by`, `sort_dir`, `search_col`, `search`, `filter_col`, `filter_val` |
| **Explorer** | `GET /projects/:id/tables/:table/export.csv` | المستعرض | تصدير الجدول بالمعاملات نفسها |
| **Admin** | `/admin/projects`, `/admin/folders`, `/admin/dashboards`, `/admin/widgets`, `/admin/users`, `/admin/permissions` | `admin` | إدارة الكيانات، و`POST /admin/projects/:id/test` لاختبار الاتصال |

حذف مشروع أو مجلد غير فارغ يرد `409` برمز `not_empty`.

**أشكال مشتركة** (الخادم والواجهة يلتزمان بها حرفياً؛ أي شكل جديد يُكتب هنا قبل استعماله):

```jsonc
// كل خطأ، مع رمز HTTP المناسب. الواجهة تترجم code من ar.json (المفتاح errors.<code>).
{ "code": "not_empty" }

// GET /auth/me
{ "id": 1, "email": "a@x.com", "name": "…", "role": "admin" }   // role: "admin" | "viewer"

// GET /workspace/tree: المسموح للمستخدم فقط، مرتباً
// المشاريع بالاسم، والمجلدات بـsort_order، واللوحات بالعنوان. مشروع معطّل لا يظهر لغير المدير.
// المدير يرى كل المشاريع والمجلدات، و can_browse_tables عنده true دائماً.
{ "projects": [
    { "id": 1, "name": "…", "slug": "…", "can_browse_tables": true,
      "folders": [ { "id": 1, "name": "…", "dashboards": [ { "id": 1, "title": "…" } ] } ] }
] }

// GET /dashboards/:id: اللوحة وبطاقاتها مرتبة بـposition.
// sql_query للمدير فقط؛ الحقل يغيب كلياً لغيره.
// مجلد غير مسموح، أو مشروع معطّل لغير المدير: 403 forbidden. لوحة غير موجودة: 404 not_found.
{ "id": 1, "folder_id": 1, "title": "…", "description": "…", "layout": "seamed",
  "filters": [ { "name": "city", "label": "…", "kind": "text", "multiple": false, "allowed_values": [],
                 "values_query": { "project_id": 1, "sql": "SELECT id, name FROM cities" } } ],
  "tabs": [ { "id": 1, "name": "…", "position": 0 } ],
  "widgets": [ { "id": 1, "dashboard_id": 1, "tab_id": 1, "title": "…", "chart_type": "bar", "sql_query": "SELECT …",
                 "body": null, "visual_config": { "x": "day", "y": ["total"] }, "position": 0, "width": 2, "height": 2,
                 "project_id": 1 } ] }
// widgets[].project_id: مشروع البطاقة الفعلي دائماً (رقم، لا null)، ولو كان مشروع اللوحة.
// filters[].kind: "text" | "number" | "date"
// layout: "seamed" | "spaced"
// chart_type: "kpi" | "line" | "bar" | "area" | "pie" | "table" | "hbar" | "combo" | "funnel" | "gauge" | "progress" | "text" | "heading"
// tabs (الخطة 2.17): مرتبة بـposition ثم id، وفارغة للوحة بلا تبويبات. widgets[].tab_id: null للوحة بلا تبويبات.
// widgets[].body: نص بطاقة text أو heading، وnull لغيرهما. يصل لكل من يفتح اللوحة.
// filters[].values_query: null حين لا استعلام للقيم. sql داخله للمدير فقط؛ يغيب لغيره كما يغيب sql_query.
```

**مسارات الإدارة (`/admin/*`)**: كلها للمدير وحده، وغيره `403 forbidden`.
* `GET` للقائمة، و`POST` للإنشاء (`201` مع الكيان)، و`PUT /:id` للتعديل الكامل (`200` مع الكيان)، و`DELETE /:id` (`204` بلا جسم). لا `PATCH`.
* جسم الطلب يرفض أي حقل غير مكتوب هنا، وكل حقوله إلزامية. دخل لا يصح (حقل ناقص أو غير معروف، أو نوع خاطئ، أو قيمة خارج حدها، أو معرّف غير رقمي في المسار): `422 invalid_input`.
* كيان غير موجود: `404 not_found`. قيمة فريدة مكررة: `409 conflict`. "غير فارغ" في الأشكال أدناه يعني نصاً فيه حرف غير المسافات.

```jsonc
// User. GET /admin/users يعيد [User] مرتبة بالبريد
// is_linked: هل للمستخدم هوية OIDC مربوطة (oidc_sub). الهوية نفسها (sub وissuer) لا تُرسل.
{ "id": 1, "email": "a@x.com", "name": "…", "role": "viewer", "is_active": true, "is_linked": false }
// POST /admin/users. البريد فيه @ بين جزأين غير فارغين وبلا مسافات، ويُحفظ بأحرف صغيرة.
// البريد نفسه بحالة أحرف أخرى: 409 conflict. name قد يكون فارغاً.
{ "email": "a@x.com", "name": "…", "role": "viewer" }
// PUT /admin/users/:id. البريد والاسم لا يتغيران هنا.
// المدير على نفسه: role غير "admin" أو is_active = false يرد 409 conflict.
{ "role": "viewer", "is_active": false }
// لا DELETE للمستخدم: يُعطَّل بـis_active، فتسقط جلساته.
// POST /admin/users/:id/unlink بلا جسم: يفرّغ oidc_issuer وoidc_sub ويحذف كل جلسات المستخدم،
// فيُربط من جديد بأول دخول بعده (القسم 7، البند 10). يرد 200 مع User. مستخدم غير مربوط يرد 200 بلا تغيير.
// مستخدم غير موجود: 404 not_found. المدير على نفسه: 409 conflict، حتى لا يُخرج نفسه دون طريق عودة مضمون.

// Project. GET /admin/projects يعيد [Project] مرتبة بالاسم. env_url_key اسم المتغير لا قيمته.
{ "id": 1, "name": "…", "slug": "sales", "kind": "mysql", "env_url_key": "SALES_DB_URL", "db_name": "sales",
  "max_connections": 3, "max_rows": 5000, "max_bytes": 8388608, "query_timeout_ms": 10000, "is_active": true }
// POST /admin/projects و PUT /admin/projects/:id: الجسم هو Project بلا id.
// name وdb_name غير فارغين. slug من [a-z0-9-]، وenv_url_key من [A-Z0-9_]. الحدود الأربعة أكبر من صفر.
// kind غير "mysql": 422 source_kind_unsupported. slug أو env_url_key مكرر: 409 conflict.
// DELETE مشروع فيه مجلدات: 409 not_empty.

// Folder. GET /admin/folders?project_id=1 يعيد [Folder] مرتبة بـsort_order
{ "id": 1, "project_id": 1, "name": "…", "sort_order": 0 }
// POST /admin/folders. name غير فارغ.
{ "project_id": 1, "name": "…", "sort_order": 0 }
// PUT /admin/folders/:id. المجلد لا ينتقل إلى مشروع آخر.
{ "name": "…", "sort_order": 0 }
// DELETE مجلد فيه لوحات: 409 not_empty.

// Permissions. GET /admin/permissions?user_id=1
{ "projects": [ { "user_id": 1, "project_id": 1, "all_folders": false, "can_browse_tables": true } ],
  "folders": [ { "user_id": 1, "folder_id": 3, "project_id": 1 } ] }
// POST /admin/permissions/projects يرد 201 مع الصف نفسه. صف مكرر: 409 conflict.
{ "user_id": 1, "project_id": 1, "all_folders": false, "can_browse_tables": true }
// PUT /admin/permissions/projects/:user_id/:project_id يرد 200 مع الصف كاملاً
{ "all_folders": true, "can_browse_tables": false }
// DELETE /admin/permissions/projects/:user_id/:project_id يحذف معه صلاحيات المستخدم على مجلدات المشروع.
// POST /admin/permissions/folders يرد 201 مع { "user_id", "folder_id", "project_id" }.
// بلا صف في project_permissions لمشروع المجلد: 409 project_permission_required. صف مكرر: 409 conflict.
{ "user_id": 1, "folder_id": 3 }
// DELETE /admin/permissions/folders/:user_id/:folder_id

// Dashboard. القائمة من GET /workspace/tree، والقراءة من GET /dashboards/:id.
// POST /admin/dashboards يرد 201 مع اللوحة بلا widgets: { "id", "folder_id", "title", "description", "layout", "filters" }
{ "folder_id": 1, "title": "…", "description": "", "layout": "seamed", "filters": [ … ] }   // filters بشكل GET /dashboards/:id
// PUT /admin/dashboards/:id يرد 200. اللوحة لا تنتقل إلى مجلد آخر.
{ "title": "…", "description": "", "layout": "seamed", "filters": [ … ] }
// title غير فارغ، وlayout من "seamed" و"spaced". كل filters[].name غير فارغ وفريد داخل اللوحة، وإلا 422 invalid_input.
// الاسم tab محجوز لرابط التبويب (?tab=) ويُرفض بالرمز نفسه (الخطة 2.18).
// filters[].values_query اختياري (غيابه أو null = بلا استعلام): { "project_id": 1, "sql": "SELECT …" }.
// sql غير فارغ، والمشروع موجود، وallowed_values فارغة معه، وإلا 422 invalid_input.
// DELETE /admin/dashboards/:id يحذف بطاقاتها وتبويباتها معها.

// Tab (الخطة 2.17). القائمة في GET /dashboards/:id. كل عملية في معاملة واحدة، وقاعدتها في القسم 6.
// POST /admin/dashboards/:id/tabs يرد 201 مع التبويب الجديد { "id", "name", "position" }.
{ "name": "…" }                      // لوحة فيها تبويبات: يضاف في آخرها
{ "name": "…", "first_name": "…" }   // لوحة بلا تبويبات: يُنشأ تبويبان، first_name أولهما وتنتقل إليه كل بطاقاتها
// first_name إلزامي للوحة بلا تبويبات وممنوع لغيرها. الاسم غير فارغ ولا يزيد على 60 حرفاً. وإلا 422 invalid_input.
// اسم مكرر في اللوحة نفسها: 409 conflict.
// PUT /admin/tabs/:id يرد 200 مع التبويب. position مكانه الجديد من 0، وبقية تبويبات اللوحة تُرقَّم حوله.
{ "name": "…", "position": 0 }
// DELETE /admin/tabs/:id يرد 204. مع ?move_to=<tab_id> تنتقل بطاقاته إلى آخر ذلك التبويب، وبدونه تُحذف معه.
// move_to ليس تبويباً آخر في اللوحة نفسها: 422 invalid_input.

// Widget. القائمة من GET /dashboards/:id.
// POST /admin/widgets يرد 201 مع البطاقة بشكل widgets[] في GET /dashboards/:id، ومعها sql_query.
{ "dashboard_id": 1, "title": "…", "chart_type": "bar", "sql_query": "SELECT …",
  "visual_config": { "x": "day", "y": ["total"], "money": ["total"] }, "position": 0, "width": 2, "height": 2,
  "project_id": 2 }
// project_id اختياري في POST وPUT: غيابه أو null = مشروع اللوحة. مشروع غير موجود: 422 invalid_input.
// visual_config.money اختياري (غيابه = قائمة فارغة): أسماء أعمدة تُعرض مبالغ بالريال. كل اسم غير فارغ وغير مكرر، وإلا 422 invalid_input.
// PUT /admin/widgets/:id يرد 200. الجسم نفسه بلا dashboard_id: البطاقة لا تنتقل إلى لوحة أخرى.
// title وsql_query غير فارغين، وwidth من 1 إلى 4، وheight من 1 إلى 3، وchart_type من القائمة أعلاه، وإلا 422 invalid_input.
// DELETE /admin/widgets/:id

// حقول الخطة 2.17 في POST وPUT، وكل مخالفة فيها 422 invalid_input:
// tab_id اختياري (غيابه أو null = بلا تبويب): تبويب من اللوحة نفسها حين يكون لها تبويبات، وnull حين لا يكون.
// body اختياري (غيابه أو null)، وإلزامي في text وheading:
//   text: body من 1 إلى 5000 حرف.
//   heading: body من 1 إلى 120 حرفاً بلا سطر جديد، وwidth = 4، وheight = 1.
//   في النوعين: title وsql_query فارغان، وproject_id غائب أو null، وvisual_config = { "x": null, "y": [] }.
// حقول اختيارية في visual_config (غيابها = الافتراضي):
//   kpi_mode: "single" | "series"، في kpi فقط. الافتراضي "single".
//             "series" يقرأ عمود تاريخ في x وعمود رقم واحداً في y، ويقارن آخر صف بالذي قبله.
//   better: "up" | "down"، في kpi وprogress وgauge. الافتراضي "up".
//   goal: { "value": "500000" } أو { "column": "monthly_target" }، إلزامي في progress وممنوع في غيره.
//         value رقم عشري مكتوب نصاً وأكبر من صفر. column اسم عمود غير فارغ.
//   range: { "min": "0", "max": "100", "cuts": ["60", "80"] }، إلزامي في gauge وممنوع في غيره.
//          أرقام عشرية مكتوبة نصاً، وحدّان بالضبط، وmin < cuts[0] < cuts[1] < max.
//   lines: ["rate"]، إلزامي في combo وممنوع في غيره: أعمدة من y تُرسم خطوطاً، غير فارغة وليست كل y.
//   second_axis: true | false، في combo فقط. غيابه = تلقائي: محور ثانٍ حين يختلف أكبر القيم بأكثر من 10 مرات.
```

**التنفيذ والتصدير والمعاينة واختبار الاتصال:**

```jsonc
// POST /widgets/:id/run و POST /widgets/:id/export.csv. الصلاحية: المجلد (كما في GET /dashboards/:id)،
// ومعها صلاحية مشروع البطاقة إن اختلف عن مشروع اللوحة (القسم 6).
// filters: قيم فلاتر لوحة البطاقة بالاسم، والقيم نصوص دائماً. فلتر غائب أو قائمة فارغة = بلا قيمة.
// اسم ليس من فلاتر اللوحة، أو قيمة خارج allowed_values حين لا تكون فارغة: 422 invalid_input.
// قيمة فلتر له values_query لا تُفحص على قائمته: رابط قديم أو قيمة بعد حد القائمة يعملان.
// بطاقة text أو heading: 422 invalid_input في run وexport.
{ "filters": { "city": ["الرياض"], "from": ["2024-01-01"] } }

// GET /dashboards/:id/filters/:name/values (الخطة 2.17): قائمة قيم فلتر له values_query.
// الصلاحية كصلاحية run: المجلد، ومعها صلاحية مشروع الاستعلام إن اختلف عن مشروع اللوحة.
// فلتر غير موجود في اللوحة، أو بلا values_query: 404 not_found.
// يشغّل الاستعلام بلا قيم فلاتر، بحدود مشروعه، وبما لا يزيد على 1000 صف و256 KB.
// يمر بما يمر به تشغيل البطاقة: القالب والحارس والمنفّذ وحد التزامن والكاش (60 ثانية، ضمن الـ8 MB)
// وسجل الاستعلامات (source = dashboard، بلا widget_id). حفظ اللوحة يُسقط ما في الكاش من قوائمها.
// قائمة مقطوعة عند 1000 صف تُحفظ في الكاش كالكاملة (الخطة 2.18)؛ نتيجة بطاقة مقطوعة لا تُحفظ كما كانت.
// المتصفح يطلب القائمة حين يُفتح الفلتر. فلتر له قيمة في الرابط يطلبها عند فتح اللوحة ليعرض تسمية القيمة
// بدل القيمة نفسها؛ فلتر بلا قيمة لا يطلب شيئاً حتى يُفتح (الخطة 2.18).
// الرد بشكل رد run أدناه. المتصفح يقرأ العمود الأول قيمة والثاني (إن وُجد) تسمية، ويحذف NULL والمكرر،
// ويعرض جملة عربية إن لم يكن عدد الأعمدة 1 أو 2. معاينة المدير قبل الحفظ عبر preview-sql.

// رد run و preview-sql (200): ناتج المحرك كما هو، يُرسل قطعاً.
// truncated = true حين تُقطع النتيجة عند max_rows أو max_bytes. رقم صحيح أكبر من 2^53 - 1 يُكتب نصاً، وكل DECIMAL يُكتب نصاً بخاناته كما في القاعدة ("47.10").
{ "columns": ["day", "total"], "rows": [["2024-01-01", 12]], "truncated": false }

// رد export.csv (200): Content-Type: text/csv; charset=utf-8. الملف: UTF-8 BOM، ثم سطر الأعمدة، ثم البيانات فقط.
// Content-Disposition: attachment; filename="widget-<id>.csv"
// X-Row-Count: عدد الصفوف في الملف، دائماً. X-Truncated: true عند القطع فقط، ويغيب في غيره.

// POST /projects/:id/preview-sql. للمدير فقط، بحدود المشروع نفسها، ولا يمر بالكاش.
// filters بشكل filters في GET /dashboards/:id، وvalues بشكل filters في run.
{ "sql": "SELECT … [[WHERE city = {{city}}]]", "filters": [ … ], "values": { "city": ["الرياض"] } }

// POST /admin/projects/:id/test، بلا جسم. يعمل على المشروع المعطّل أيضاً، ليُختبر قبل تفعيله.
// نجاح (200):
{ "ok": true }
// فشل: رمز الخطأ وحده، بلا نص الخادم وبلا الرابط، مثل 503 { "code": "source_unavailable" }.

// رموز حالة أخطاء التنفيذ (run وexport.csv وpreview-sql وtest):
//   422: template_* و sql_* و query_failed و column_unreadable و output_too_small و source_kind_unsupported
//   503: source_not_configured و source_unavailable و unavailable.   504: query_timeout
//   409 project_inactive: تنفيذ على مشروع معطّل (المدير؛ غيره يرى 403 forbidden كما في اللوحة).
```

**المستعرض:**

```jsonc
// الصلاحية في المسارات الثلاثة: can_browse_tables على المشروع، والمدير دائماً.
// بلا can_browse_tables، أو مشروع غير ظاهر للمستخدم (غير موجود أو معطّل أو بلا صف صلاحية): 403 forbidden.
// المدير على مشروع معطّل: 409 project_inactive. المدير على مشروع غير موجود: 404 not_found.

// GET /projects/:id/schema (200). الجداول والـview مرتبة بالاسم، والأعمدة بترتيب الجدول.
// approx_rows تقدير الخادم (TABLE_ROWS)، وnull للـview. type اسم النوع بلا حجم ("varchar" لا "varchar(100)").
// relations: المفاتيح الأجنبية إلى جداول القاعدة نفسها؛ المفتاح المركّب علاقة لكل عمود.
// لا يُسجَّل في query_logs. فهرس فوق حدوده (1000 جدول أو 20000 عمود أو 5000 علاقة): 422 catalog_too_large.
{ "tables": [
    { "name": "orders", "approx_rows": 100,
      "columns": [ { "name": "id", "type": "int", "primary_key": true },
                   { "name": "customer_id", "type": "int", "primary_key": false } ],
      "relations": [ { "column": "customer_id", "ref_table": "customers", "ref_column": "id" } ] }
] }

// GET /projects/:id/tables/:table/rows?page=1&per_page=50&sort_by=id&sort_dir=desc&search_col=note&search=…&filter_col=customer_id&filter_val=3
// :table اسم الجدول بترميز URL، ويطابق اسماً من /schema حرفياً (حالة الأحرف معتبرة). كذلك أسماء الأعمدة.
// page (من 1) وper_page (من 1 إلى 200) إلزاميان. كل زوج يُرسل كاملاً أو يغيب كاملاً:
// sort_by مع sort_dir ("asc" | "desc")، وsearch_col مع search، وfilter_col مع filter_val.
// معامل غير مكتوب هنا، أو نصف زوج، أو page وper_page ليسا عددين صحيحين غير سالبين: 422 invalid_input.
// search نص يُبحث عنه حرفياً داخل العمود (% و_ بلا معنى خاص)، وsearch فارغ = بلا بحث.
// filter_val مساواة تامة، للقفز عبر علاقة. الترتيب بعد sort_by بالمفتاح الأساسي، فلا يتكرر صف بين صفحتين.
// رد 200: ناتج المحرك كما هو، يُرسل قطعاً، بشكل رد run.
{ "columns": ["id", "customer_id", "note"], "rows": [[1, 2, "order 1"]], "truncated": false }
// X-Has-Next: true | false، في كل رد 200. false أيضاً حين truncated = true، لأن القراءة توقفت قبل أن تعرف.
// العدد الكلي التقريبي من approx_rows في /schema. يُكتب صف query_logs بالمصدر explorer لكل صفحة.

// GET /projects/:id/tables/:table/export.csv بالمعاملات نفسها، وpage وper_page فيه اختياريان ولا أثر لهما.
// الملف كل الصفوف بالفرز والبحث والفلتر نفسها، مقطوعاً عند max_rows أو max_bytes للمشروع.
// Content-Type وX-Row-Count وX-Truncated والـBOM كما في export.csv للبطاقة.
// Content-Disposition: attachment; filename*=UTF-8''<اسم الجدول بترميز النسبة المئوية>.csv
// يُكتب صف query_logs بالمصدر export.

// رموز أخطاء المستعرض: 404 explorer_unknown_table (جدول ليس في /schema).
//   422: explorer_unknown_column و explorer_invalid_page (page 0، أو per_page 0 أو فوق 200) و catalog_too_large.
//   وباقي أخطاء التنفيذ (503 و504) كما في الجدول أعلاه.
```

بلا جلسة صالحة: `401` برمز `unauthenticated`. بلا صلاحية: `403` برمز `forbidden`.

---

## 9. الواجهة والتجربة

* **الاتجاه:** `dir="rtl"` في v1. الخصائص المنطقية وحدها، حتى يعمل `ltr` حين تُضاف الإنجليزية. محرر SQL دائماً `ltr`. الأرقام والمعرّفات والتواريخ بـ`tabular-nums`.
* **التصميم البصري:** `DESIGN.md` هو المرجع الوحيد للألوان والخطوط والمسافات والمكوّنات، والصفحة المرجعية `docs/design/dashboard-comp.html`. ما لا يرد فيه يُسأل عنه ولا يُخترع. ما في الصفحة المرجعية ولا يُبنى في v1 مذكور في فقرة "Not built in v1" في `DESIGN.md`.
* **الشبكة:** 4 أعمدة ثابتة (عمودان في الجوال)، وصفوف بارتفاع ثابت. البطاقات مرتبة بـ`position`، وتمتد `width` عموداً و`height` صفاً. البطاقة التي يزيد محتواها على ارتفاعها تمرّر داخلها.
* **الأرقام:** فاصل الآلاف في كل رقم معروض (المؤشر، ومحاور الرسوم وتلميحاتها، والجداول، والمستعرض)، وتبقى خانات `DECIMAL` كما هي ("1,786.80"). يُستثنى عمود معرّف: اسمه `id` أو ينتهي بـ`_id`، أو مفتاح أساسي أو أجنبي في المستعرض. ملفات CSV تبقى أرقاماً خاماً بلا فاصل ولا رمز.
* **الريال:** أعمدة `visual_config.money` تُعرض برمز الريال السعودي الرسمي (رمز ساما 2025)، رسماً SVG مضمّناً لا حرفاً قد لا يوجد في الخط، ومكانه ومسافته حسب دليل ساما، ونصه البديل "ريال سعودي" لقارئ الشاشة.
* **شكل اللوحة:** `layout` يختاره صاحب اللوحة من المحرر: متلاصقة (خط رفيع بين البطاقات) أو منفصلة (مسافة وإطار لكل بطاقة). العرض والارتفاع يُضبطان من المحرر بقوائم، لا بالسحب.
* **بطاقة KPI:** عمود واحد = القيمة. عمودان (`current_value`, `previous_value`) = نسبة التغير بسهم ولون أخضر أو أحمر.
* **FK Jump:** خلية عمودها مرتبط بجدول آخر تصير رابطاً لذلك الجدول مفلتراً على قيمتها، مع زر رجوع.
* **الفلاتر في الرابط:** قيم الفلاتر تُكتب في URL لمشاركة اللوحة كما هي.
* **حداثة البيانات:** كل بطاقة تعرض وقت آخر تنفيذ وزر تحديث وزر CSV.
* **الحذف:** حذف لوحة يطلب تأكيداً. المجلد والمشروع لا يُحذفان قبل تفريغهما.

---

## 10. خارطة التنفيذ

> **قاعدة:** المراحل تُقسَّم إلى مسارات متوازية لا تتشارك الملفات (ملفات `docs/tracks/`). كل مسار يدمج نفسه بعد بوابة الجودة (القسم 4-و-2)، والمدير يراجع `main` بعد الدمج. مسار يعتمد على آخر لا يبدأ قبل دمجه.

### المرحلة 0: التأسيس
* Workspace وقواعد Clippy، و`AGENTS.md`، و`justfile`.
* الواجهة: Vite + React + TS strict + Tailwind + i18n (`ar.json`) + tokens + إعداد React Query.
* `scripts/mem-check.sh` وأمر `just mem`: خط أساس الذاكرة قبل أي قاعدة بيانات.
* **القبول:** `/api/v1/health` يرد، والبناء ينجح، وكل الفحوص بلا تحذير، و`just mem` يمر.

### المرحلة 1: اختبار الخطر (يومان)
* بناء `template.rs` الفعلي باختباراته (القسم 7، البند 5): نصوص فيها `[[` و`{{`، وتعليقات، وكتل متداخلة وغير مغلقة. لا نسخة مؤقتة تُرمى.
* تصدير Metabase: `GET /api/card`، و`GET /api/dashboard`، و`GET /api/dashboard/:id` لكل لوحة.
* تمرير SQL كل سؤال على `template.rs` ثم `sqlparser`، وقياس نسبة الرفض.
* عدّ الأسئلة المبنية بالواجهة بلا SQL، والأسئلة التي تستعمل Field Filters، والفلاتر المربوطة باللوحات.
* **القرار:** إن رُفض أكثر من 5% من أسئلة SQL، نقرر قبل المتابعة: تحسين الحارس، أو تخفيفه والاعتماد على صلاحيات MySQL.

### المرحلة 2: SQLite والدخول والصلاحيات
* Migrations تلقائية، و`create-admin --email`، وتنظيف الجلسات.
* OIDC (Google افتراضياً) والجلسات وفحص `Origin` و`dev-login`.
* مستودعات المشاريع والمجلدات والمستخدمين والصلاحيات، وقاعدة الصلاحية في `rbac.rs`.
* **اختبارات تكامل تثبت:** `viewer` لا يرى مشروعاً أو مجلداً غير مسموح، ولا يفتح المستعرض إن كان `can_browse_tables = 0`، ولا يصل إلى `/admin/*`، وبريد غير مضاف يُرفض، و`Omar@x.com` و`omar@x.com` مستخدم واحد، وstate أو nonce خاطئ يُرفض، وبريد مربوط بـ`sub` آخر يُرفض، وحذف صلاحية المشروع يحذف صلاحيات مجلداته، وتعديل المشروع يبطل الـpool، وبناء release مع `dev-login` يفشل.

### المرحلة 3: المحرك
* `guard.rs` أولاً بالاختبارات (TDD)، فوق `template.rs` المبني في المرحلة 1: جمل متعددة، و`DELETE/UPDATE/DROP`، و`other_db.tbl`، والدوال الممنوعة، وCTEs، وكل أسئلة Metabase من المرحلة 1.
* `mysql/types.rs` مع اختبار كل نوع، و`mysql/session.rs` مع اختبار MySQL وMariaDB كليهما، و`limits.rs` مع حد التزامن، و`executor.rs` مع الإغلاق الصريح والسجل، و`csv.rs` مع اختبارات المعادلات والأرقام السالبة.
* **فحص الذاكرة على Linux (داخل Docker):** `mem-check.sh` يُوسَّع إلى 100 طلب متزامن ومتنوع، بعضها يُقطع عند `max_bytes`، ثم 60 ثانية هدوء. إن تجاوز RSS حد 50 MB، يُقارَن المخصص (القسم 7، البند 12) ويُحسم قبل المرحلة 4.

### المرحلة 4: محرك المستعرض والـAPIs
* كاش نتائج البطاقات (القسم 7، البند 9)، ويمر بـ`just mem`.
* قراءة `TABLES` و`COLUMNS` و`KEY_COLUMN_USAGE` في نسخة قصيرة العمر.
* التصفح والفرز والبحث في عمود والفلترة للقفز، والتصدير.

### المرحلة 5: الواجهة الأساسية والمستعرض
* الدخول، والهيكل (شجرة المشاريع)، وشاشات الإدارة، والمستعرض.
* **القبول:** `viewer` يدخل بحساب Google، ويتصفح جداول مشروعه فقط، ويقفز بين الجداول، ويصدّر CSV يفتح في Excel بالعربية سليماً.

### المرحلة 6: المحرر واللوحات
* CodeMirror مع الإكمال التلقائي من `/schema`.
* شاشة البطاقة: المعاينة، ونوع الرسم، والمحاور، والعرض والترتيب.
* صفحة اللوحة بـChart.js، والفلاتر ومزامنتها مع الرابط.

### المرحلة 7: نقل Metabase (`tools/metabase-import`)
* أداة مستقلة تقرأ ملفات تصدير Metabase وتكتب عبر `bi-store` كمكتبة: أسئلة SQL تصير بطاقات، ولوحات Metabase تصير لوحات بالترتيب نفسه، وفلاترها المربوطة تصير فلاتر اللوحة.
* Field Filters من الأنواع `date/range` و`date/month-year` و`string/=` تُحوَّل إلى كتل اختيارية على العمود الحقيقي (الخطة 2.11). الأسئلة المبنية بالواجهة، وField Filters من نوع آخر، تُدرج في تقرير للتحويل اليدوي.
* لوحة بطاقاتها من أكثر من قاعدة تُنقل إلى مشروع أكثر بطاقاتها، وكل بطاقة تحمل مشروعها (الخطة 2.13).
* **القبول:** كل لوحة منقولة تعرض الأرقام نفسها التي في Metabase.

**ما أضافته الخطتان 2.17 و2.18** (أسماء المفاتيح مؤكدة من تصدير 2026-12-08). ما لا يُنقل يُذكر في التقرير باسمه وسببه:
* **التبويبات:** لوحة فيها تبويبان أو أكثر تُنقل بتبويباتها بالاسم والترتيب، وكل بطاقة في تبويبها. تبويب لم تُنقل منه أي بطاقة لا يُنشأ، وإن بقي أقل من تبويبين نُقلت اللوحة بلا تبويبات. اسم مكرر يأخذ لاحقة رقمية، واسم أطول من 60 حرفاً يُقص. اللوحة وتبويباتها وبطاقاتها تُكتب في معاملة واحدة، وقاعدة التبويبات تبقى في المستودع.
* **بطاقات النص والعنوان:** `heading` تصير بطاقة عنوان و`text` بطاقة نص، بنصها كما هو، في مكانها. عنوان أطول من 120 حرفاً أو فيه سطر جديد يصير بطاقة نص. نص أطول من 5000 حرف، وبطاقات `iframe` و`link`، لا تُنقل. لوحة لم يُنقل منها أي سؤال لا تُنقل ولو كان فيها نص.
* **أنواع الرسم:**

  | `display` في Metabase | في مِجهَر | الإعدادات المقروءة |
  | --- | --- | --- |
  | `row` | `hbar` | `graph.dimensions` و`graph.metrics` |
  | `combo` | `combo` | `graph.dimensions` و`graph.metrics`. `lines` من `series_settings.<عمود>.display` حين يكون `line` أو `area`، و`second_axis` حين يكون `axis` هو `right` |
  | `funnel` | `funnel` | `funnel.dimension` و`funnel.metric` إن وُجدا |
  | `gauge` | `gauge` | `gauge.segments`: `min` من أول شريحة و`max` من آخرها، و`cuts` أول حد داخلي وآخر حد داخلي |
  | `progress` | `progress` | `progress.goal` إلى `goal.value` |
  | `smartscalar` | `kpi` بـ`kpi_mode: "series"` | `scalar.field`، و`scalar.switch_positive_negative` إلى `better: "down"` |

  * إعداد لا يمر بفحص `visual_config` (شرائح أقل من ثلاث، أو هدف غير موجب) يجعل البطاقة `kpi`.
  * فحص `visual_config` وحدود نص البطاقة تنتقل إلى `bi-store` ليستعملها الخادم والأداة معاً، ولا تُنسخ.
  * مقارنة غير "الفترة السابقة"، والتكديس (`stackable.stack_type`)، والألوان، لا تُنقل. الأنواع `object` و`map` و`pivot` و`sankey` و`scatter` و`waterfall` تبقى جدولاً.
* **مصادر قيم الفلتر:** `values_source_type = static-list` يصير `allowed_values` (القيمة دون تسميتها). فلتر نصي بـ`values_query_type = list` وبلا مصدر، مربوط بعمود واحد، يصير `values_query` بنص `SELECT DISTINCT` على ذلك العمود في مشروع بطاقته. `isMultiSelect: false` يجعله باختيار واحد. القيمة الافتراضية للفلتر لا تُنقل.
* **مترجم الأسئلة المبنية بالواجهة:** يحوّل تعريف السؤال (`stages` بصيغة MBQL 5) إلى نص SQL واحد لـMySQL وMariaDB، فيصير بطاقة SQL كغيرها. **يرفض ولا يخمّن:** ما لا تغطيه القواعد يبقى في التقرير مع أول سبب.
  * **الأسماء والقيم:** كل اسم بين `` ` ``، واسم فيه `` ` `` يُرفض. القيم التي كتبها صاحب السؤال تدخل نصاً حرفياً مهرَّباً أو رقماً مفحوصاً، وقيمة فيها `{{` أو `[[` تُرفض.
  * **المصدر:** جدول من `tables.json` في قاعدة السؤال، أو سؤال آخر يُترجم ويصير استعلاماً فرعياً (حتى 3 مستويات؛ سؤال SQL بلا متغيرات يُستعمل كما هو، وبمتغيرات يُرفض). المرحلة الثانية استعلام فوق الأولى.
  * **الربط:** `inner-join` و`left-join` بشروط مساواة بين عمودين. الربط الضمني (`source-field`) يصير `LEFT JOIN` على هدف المفتاح الأجنبي من `fields.json`، وهدف غير موجود في التصدير يُرفض.
  * **الشروط:** `=` و`!=` و`<` و`>` و`<=` و`>=` و`between` و`in` و`not-in` و`is-null` و`not-null` و`is-empty` و`not-empty` و`contains` و`does-not-contain` و`starts-with` و`ends-with` و`and` و`or` و`not` و`time-interval` (يوم وشهر وربع وسنة). كما في Metabase: `!=` و`not-in` و`does-not-contain` تُبقي صفوف `NULL`، وتاريخ بلا وقت على عمود وقت يعني اليوم كله، ويُكتب مدى (`>=` و`<`) حتى يُستعمل الفهرس.
  * **التلخيص:** `count` و`sum` و`avg` و`min` و`max` و`distinct`، بأسماء الأعمدة التي يسميها Metabase (`count` و`sum` وهكذا، والمكرر `_2`). التقسيم بعمود، أو بتاريخ (يوم وشهر وربع وسنة) يعيد أول يوم في الفترة. بلا ترتيب صريح يُرتَّب الناتج بأعمدة التقسيم.
  * **غيرها:** الأعمدة المختارة (`fields`)، والترتيب، والحد، وتعابير `case` و`datetime-diff` و`now` و`coalesce` والحساب.
  * **يُرفض:** `metric` و`binning` و`relative-time-interval` والأسبوع، والصيغة القديمة (`query`)، وكل عبارة غير مذكورة هنا.
  * **فلاتر اللوحة المربوطة بعمود:** كل فلتر مربوط يصير كتلة اختيارية `[[AND …]]` في شرط مرحلته، بدالة الشرط نفسها التي تحوّل Field Filters. المربوط عبر مفتاح أجنبي يصير `IN (SELECT …)` داخل الكتلة.
  * **المحاور:** الإعداد المحفوظ إن كانت أسماؤه بين أعمدة الناتج، وإلا أول عمود تقسيم وأعمدة التلخيص.
  * **التصدير:** `scripts/metabase-export.sh` يجلب أيضاً حقول أهداف المفاتيح الأجنبية.

### المرحلة 8: التغليف والنشر
* الواجهة داخل الملف التنفيذي (`rust-embed`)، وDockerfile متعدد المراحل، ومثال ملف `systemd`، وHTTPS خلف reverse proxy موثّق بالعربية.
* أمر `backup <path>` بـ`VACUUM INTO`، وتوثيق نسخ احتياطي يومي.
* **فحص الذاكرة النهائي:** فحص المرحلة 3 نفسه على صورة Docker النهائية. المخصص محسوم منذ المرحلة 3؛ فالفشل هنا تراجع يُبحث عنه في ما أُضيف بعدها.
* **قبول v1 (الخطة 2.14): قائمة التحقق الحي**، وكلها على بيئة حقيقية لا على جهاز التطوير:
  1. دخول Google OIDC حقيقي ببريد مسموح وبريد مرفوض.
  2. صورة Docker على خادم amd64، وملف `systemd` على خادم Linux، خلف HTTPS.
  3. اللوحات المنقولة من Metabase تعمل على القواعد الحقيقية بمستخدم القراءة، وأرقام خمس بطاقات تُقارن يدوياً بـMetabase.
  4. اللمس على جوال حقيقي، وملف CSV يُفتح في Excel بالعربية سليماً.
  5. `just mem` على الخادم الحقيقي تحت 50 MB بعد الهدوء.
* **استعمال الفريق له بدل Metabase أسبوعاً كاملاً** صار قبول الإصدار الثاني، لأنه يحتاج بنود مطابقة Metabase (بعد v1، البند 5).

### بعد v1
1. **الإنجليزية:** `en.json`، واختبار كل الشاشات بـ`ltr`، ووثائق التثبيت بالإنجليزية.
2. **PostgreSQL:** مجلد `postgres/` وvariant جديد، وميزة `postgres` في `sqlx`.
   * **الأنواع:** `uuid` و`jsonb` والمصفوفات و`timestamptz` و`interval` و`numeric`.
   * **المحلل:** علامة المتغير `$1, $2` بدل `?`، والأسماء بين `"..."`، والنصوص `$$...$$` و`E'...'`.
   * **الحارس:** رفض `pg_sleep` و`pg_read_file` و`pg_ls_dir` و`lo_import` و`dblink`، والسماح بالمخططات (schemas) المضبوطة للمشروع فقط.
   * **المستعرض:** العدد التقريبي من `pg_class.reltuples`.
3. **SQLite:** مجلد `sqlite/` وvariant جديد.
   * الملف يُفتح للقراءة فقط، ومساره يجب أن يكون داخل مجلد مسموح (`SQLITE_ALLOWED_DIR`).
   * **مشكلة معروفة:** لا خادم يقتل الاستعلام البطيء، وانتهاء المهلة في Rust لا يوقفه. تُحسم طريقة الإيقاف (مثل `sqlite3_interrupt`) أول هذه المرحلة.
4. **GA4 وMicrosoft Clarity (كل البيانات في مكان واحد):** crate جديد `bi-sync` بمهمة سحب يومية إلى قاعدة `analytics` منفصلة يكتب فيها السحب وحده، بمستخدم MySQL خاص بالكتابة. مستخدم القراءة لكل مشروع يُعطى `SELECT` عليها، والحارس يسمح لكل مشروع بقائمة قواعد إضافية. يضيف `SyncSource { Ga4, Clarity }`.
   * **Clarity:** 10 طلبات يومياً لكل مشروع، وآخر 1 إلى 3 أيام فقط. ما قبل أول سحب يضيع ولا يُسترجع.
   * **GA4:** Data API بحساب خدمة (service account)، ويمكن سحب البيانات القديمة.
5. **الإصدار الثاني:** إعدادات الهوية للعميل (الاسم والشعار ولون التمييز، وألوان الرسوم "تتبع لون العلامة" أو "ثابتة")، وسحب البطاقات وتغيير حجمها بالفأرة على الحاسوب، وطريقة بلا سحب للجوال (المكتبة إن لزمت تُضاف إلى القسم 3 حينها)، وتصدير اللوحات بـYAML، وشاشة سجل الاستعلامات، والتقارير المجدولة، وبحث ⌘K في اللوحات والجداول، وزر "جديد" العام في الشريط العلوي، وفلتر فترة جاهز (آخر 7 أو 30 أو 90 يوماً).
   * **مطابقة Metabase (الخطة 2.14)، بهذا الترتيب.** كل بند واجهة يبدأ بمسار تصميم (`design-*`) ثم مسار بناء، وأداة النقل تُحدَّث معه لتنقل الشكل نفسه:
     1. **تبويبات اللوحة** (7 لوحات فيها 30 تبويباً) و**بطاقات النص والعناوين** (77 بطاقة).
     2. **أنواع رسم:** رقم مع مقارنة بالفترة السابقة (16)، وأعمدة أفقية (14)، ورسم مركّب أعمدة مع خط (3)، وقمع (3)، وعدّاد وشريط تقدم (3). كلها بـChart.js دون مكتبة جديدة.
     3. **قائمة قيم الفلتر من القاعدة:** استعلام يحدده المدير للفلتر، بحدود المشروع والكاش، بدل كتابة القيم يدوياً.
     4. **مترجم الأسئلة المبنية بالواجهة** في أداة النقل (122 سؤالاً) ثم **منشئ الأسئلة (الخطة 2.15)**. الترتيب انعكس في الخطة 2.18.
        * المنشئ يعمل في المتصفح ويولّد نص SQL لـMySQL وMariaDB يمر بالحارس والقالب والحدود كأي استعلام. الخادم لا يتغير.
        * يغطي: جدولاً وربط جداول أخرى (مع اقتراح الربط من المفاتيح الأجنبية)، وشروطاً حسب نوع العمود ومنها فلاتر اللوحة، وتلخيصاً (عدد ومجموع ومتوسط وأصغر وأكبر) مقسّماً حسب عمود أو تاريخ (يوم وأسبوع وشهر وسنة)، وعموداً محسوباً بتعبير SQL، وترتيباً وحداً للصفوف.
        * البطاقة تحفظ تعريف المنشئ (JSON بـ`struct` و`deny_unknown_fields`) بجانب SQL المولَّد، فتُفتح في المنشئ من جديد. تعديل النص باليد يفصلها عن المنشئ وتصير SQL فقط.
        * زر في مستعرض الجداول يفتح المنشئ على الجدول المعروض.
        * المترجم يكتب SQL، وقواعده في المرحلة 7. حين يُبنى المنشئ يُضاف تعريفه إلى البطاقات المترجمة التي يكفيها، وما لا يُترجم يبقى في التقرير.
     5. **النقر على الرسم:** يفلتر اللوحة بالقيمة، أو يفتح صفوف التفصيل.
     6. **التنبيهات:** رسالة حين يتجاوز رقم بطاقة حداً، مع التقارير المجدولة.
     7. **تصدير Excel وPDF** للبطاقة واللوحة، و**رابط مشاركة عام** للوحة يُلغى من الإدارة.
     8. **أنواع نادرة عندنا** (Sankey 2، وشلال 1، وخريطة 1، وجدول محوري 1): تُبنى إن بقيت مطلوبة بعد ما سبق، وقد تحتاج مكتبة تُضاف إلى القسم 3 حينها.

---

## 11. بروتوكول توجيه الـAI

1. **التخطيط قبل التنفيذ:** قبل كل مرحلة، يقرأ الوكيل `PROJECT_PLAN.md` ويقدم خطة بالملفات التي سيعدلها فقط، ويُوافق عليها قبل الكود.
2. **شرائح صغيرة:** كل مهمة من 3 إلى 6 ملفات كحد أقصى.
3. **المحلل (المرحلة 1) والحارس (المرحلة 3) بالاختبارات أولاً**، مع أسئلة Metabase الحقيقية.
4. **مراجعة `git diff`** بين المهام: دالة تطول بلا سبب، أو مكتبة خارج القسم 3، أو تجريد لا يخدم طلباً حالياً.
5. **حدّث هذه الوثيقة فقط عند تغيّر قرار حقيقي.**

---

## 12. أسئلة مفتوحة (لا تمنع البدء)

لا أسئلة مفتوحة. الرخصة حُسمت في الخطة 2.16: MIT.
