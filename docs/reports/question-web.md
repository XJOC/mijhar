# تقرير: question-web

الأسئلة المحفوظة (2.33) في الواجهة. لا تعديل في Rust ولا مكتبة جديدة.

## ما صار موجوداً

* صفحة السؤال: الاسم، والفلاتر وقيمها في الرابط، والرسم، و"تحديث"، واللوحات التي هو فيها. ولمن يبني: "تعديل"، و"أضف إلى لوحة"، و"حذف". الحذف المرفوض يسمّي اللوحات ويعدّ ما لا يراه.
* محرر السؤال هو محرر البطاقة نفسه: المجلد بجانب الاسم، وSQL أو المنشئ، وتبويب "فلاتر السؤال" بمكوّنات فلاتر اللوحة، و"من فلتر السؤال" في المنشئ، بلا عرض ولا ارتفاع.
* "جديد › سؤال"، وقسم "الأسئلة" في صفحة المجلد، و"أسئلة" في ⌘K.
* على اللوحة: علامة على بطاقة السؤال، و"افتح السؤال"، و"احفظ كسؤال"، و"سؤال محفوظ" في قائمة "إضافة بطاقة". وبطاقة السؤال ترسل مكانها وحده.
* سجل الاستعلامات: المصدر "سؤال محفوظ" ومجموعته. ونص رفض حذف المجلد والقاعدة يذكر الأسئلة.

## التشغيل الحي

خادم هذا الفرع على 8282 بمخزن مؤقت، وMariaDB 11.4 مؤقتة على 33622 ببيانات مختلقة، وVite على 5321، وChromium بلا واجهة. جرى فيه:

* سؤال بالمنشئ ("المبيعات حسب المدينة") وسؤال بـSQL فيه فلتر المدينة من استعلام قيم.
* إضافتهما إلى لوحتين من صفحة السؤال، وتعديل الأول فظهر الاسم الجديد على اللوحتين.
* "احفظ كسؤال" لبطاقة، وإضافة سؤال من محرر اللوحة، والمكان والحجم من قائمته (الطلب `PUT` فيه المكان وحده).
* حذف مرفوض بأسماء اللوحات، وحذف مجلد فيه أسئلة مرفوض.
* بانٍ لا يستخدم القاعدة: لا "أضف إلى لوحة" ولا "جديد › سؤال"، ويعدّل الاسم والشكل ويحفظ، ويرى "ولوحة واحدة لا تراها" عند الحذف.
* رابط عام على لوحة: قفل السؤال بجملته للباني.
* `/cards/:id/edit` لبطاقة محفوظة حوّل إلى السؤال، وفتح لوحة لا يطلب `/questions`.
* بانٍ يستخدم القاعدة وليس مديراً: سؤال بالمنشئ (يرسل `sql_query` فارغاً والخادم يكتبه)، وإضافته إلى تبويب من صفحته، وترتيب بطاقته في وضع الترتيب وحفظه، وحذف سؤال ليس على لوحة.

الصور في `docs/reports/question-web/` (1440 و390 بالوضعين للصفحة والمجلد والمحرر واللوحة، وغيرها مفرد).

## ما قررته زيادةً على ملف المسار

1. "افتح السؤال" من بطاقة يحمل قيم فلاتر اللوحة في الرابط.
2. "أضف إلى لوحة" لمن يبني في أي مجلد ويستخدم قاعدة السؤال، و"تعديل" و"حذف" لمن يبني في مجلد السؤال.
3. بعد الإضافة من صفحة السؤال تُفتح اللوحة على البطاقة الجديدة محاطة، كنتيجة البحث. ومقاسها: عمود للمؤشر وعمودان لغيره.
4. المجلد في المحرر بجانب الاسم، كاختيار اللوحة في "سؤال من هذا الجدول". ومعاينة السؤال بطاقة وحدها بعرض الصفحة.
5. ارتفاع الرسم في صفحة السؤال بنوعه: المؤشر صف من صفوف اللوحة، والرسم البياني 2.4، والقائمة والجدول بقدر صفوفهما حتى 3.
6. من لا يستخدم القاعدة لا يرى خانة النقر في محرر السؤال، لأن الخادم يبقيها كالمحفوظ.
7. كلمات "البطاقة" و"اللوحة" في المحرر والمنشئ وقائمة القيم تصير "السؤال" من جدول واحد (`features/questions/words.ts`).
8. صفوف قائمة "إضافة بطاقة" كانت تتداخل منذ تكبير الخط. أصلحتها حين نقلت القائمة.

## لم يُعمل أو لم يُتحقق منه

* جُرّب في Chromium بلا واجهة وحده: لا Safari ولا Firefox ولا قارئ شاشة، ولم تُفتح الواجهة بالإنجليزية في المتصفح (مفاتيحها كاملة).
* القاعدة المجرَّبة MariaDB وحدها: لا PostgreSQL ولا SQLite.
* قفل التنبيه، وحد 5,000 سؤال، ورسالة "محفوظة من قبل": لم تُجرَّب حية، وأحوالها في اختبارات الواجهة أو الخادم.
* صفحة السؤال لا تعرض تنزيلاً ولا صفوف نقر، ولا تنبيه ولا رابط عام على سؤال وحده، كما في العقد.
* لم يُشغَّل `just mem`: لا تغيير في الخادم ولا في مسار الاستعلام.
* المراجع: صفحتا السؤال والمجلد في Metabase من معرفتي بهما، لا من فتحهما في هذه الجلسة.

## الأداء

ما يطلبه `index.html` عند أول تحميل (JS وCSS)، وملف اللغة الذي يُحمَّل بعده مباشرة، قبل هذا المسار ثم بعده:

| | قبل (`f4f112e`) | بعد | الفرق |
| --- | --- | --- | --- |
| أول تحميل، خام | 574,127 B (49 ملفاً) | 579,448 B (51 ملفاً) | +5,321 |
| أول تحميل، gzip | 173,440 B | 176,105 B | +2,665 |
| ملف العربية، خام | 178,672 B | 191,284 B | +12,612 |
| ملف العربية، gzip | 42,343 B | 44,933 B | +2,590 |

الزيادة سطور المسارات الثلاثة وأغلفتها الكسولة، وCSS الشاشات الجديدة، ومفاتيح الترجمة (وفيها ثلاثة من دمج واجهة SQLite). والملفان الجديدان في القائمة إعادة تقطيع (`editing` و`hooks` كانا داخل أجزاء أخرى)، لا طلبات أسئلة. أجزاء الأسئلة بعد الضغط: الصفحة 4.1 kB، والمحرر 3.2 kB، والنوافذ الثلاث 1.2 إلى 1.5 kB.

* صفحة السؤال ومحرره ونوافذ اللوحة أجزاء تُحمَّل حين تُفتح.
* فتح لوحة لا يطلب شيئاً جديداً: جُرّب على الخادم الحي، ولا طلب إلى `/questions`.
* قائمة الأسئلة تُطلب في صفحة مجلد فيه أسئلة، وعند فتح نافذة "سؤال محفوظ" وحدهما.

## الفحوص

`just check` كاملاً بعد دمج `main` حتى `eb155d41`: نجح.

| الفحص | النتيجة |
| --- | --- |
| `check-rules` | نجح (أول تشغيل رفض صيغ جمع إنجليزية زائدة، فحُذفت) |
| `cargo fmt --all -- --check` | نجح |
| `cargo clippy --workspace --all-targets -- -D warnings` | نجح |
| `cargo test --workspace` | 1780 نجحت، 0 فشلت |
| `npm run typecheck` و`lint` | نجحا |
| `npm run test` | 1956 نجحت (كانت 1920 قبل المسار) |
| `npm run build` | نجح |

نُظّفت حزم الأربع من المجلد المشترك قبل أول بناء.

## أسئلة للمالك

1. خانة "السماح بالنقر" في محرر البطاقة لمن لا يستخدم قاعدتها لا أثر لها، لأن الخادم يبقي المحفوظ. هذا قديم وتركته. توصيتي: تُخفى.
2. "سؤال من هذا الجدول" في المستعرض ما زال ينشئ بطاقة على لوحة، لا سؤالاً محفوظاً. توصيتي: يبقى كما هو حتى تطلبه.

## ما تغيّر

كل المسارات تحت `frontend/src` إلا ما ذُكر.

### جديد
* `api/questionTypes.ts` و`api/questions.ts`: أنواع الأسئلة وطلباتها ومفاتيح كاشها.
* `components/Dialog.tsx` و`components/PickList.tsx`: النافذة وقائمة الاختيار للنوافذ الثلاث.
* `features/questions/QuestionPage.tsx` و`QuestionHeader.tsx` و`QuestionResult.tsx` و`QuestionDashboards.tsx`: صفحة السؤال.
* `features/questions/RemoveQuestion.tsx`: الحذف ورفضه بأسماء اللوحات.
* `features/questions/AddToDashboardDialog.tsx` و`AddQuestionDialog.tsx` و`SaveAsQuestionDialog.tsx`: النوافذ الثلاث، و`lazyDialogs.tsx` و`lazyPage.tsx` تحمّلانها عند الحاجة، و`SaveError.tsx` جملة رفض الخادم.
* `features/questions/placing.ts` و`access.ts`: مقاس البطاقة المضافة ومكانها، وما يُعرض لمن.
* `features/questions/words.ts`: كلمات السؤال مكان كلمات البطاقة.
* `features/editor/CardEditor.tsx` و`useSaveCard.ts`: ما كان في `WidgetEditor.tsx` و`useCardDraft.ts` من خاص البطاقة.
* `features/editor/QuestionEditor.tsx` و`QuestionEditorPage.tsx` و`QuestionFilters.tsx` و`QuestionPreview.tsx`: محرر السؤال.
* `features/editor/questionInput.ts` و`useQuestionFilters.ts` و`useSaveQuestion.ts`: ما يُرسل، وفلاتر السؤال، والحفظ.
* `features/editor/AddCardMenu.tsx`: قائمة "إضافة بطاقة"، خرجت من `CardList.tsx`.
* `features/browse/FolderQuestions.tsx`: قسم الأسئلة في المجلد.
* `features/dashboards/CardBody.tsx`: حالات تشغيل البطاقة، تقرؤها اللوحة وصفحة السؤال.
* `features/dashboards/useBoardFacts.ts`: اسم قاعدة البطاقة، ومن يُعرض له "احفظ كسؤال".
* اختبارات: `features/questions/savedCard.test.ts` (ما يُرسل لبطاقة محفوظة في كل إجراء)، و`QuestionPage.test.tsx` (أحوال الصفحة)، و`features/editor/questionInput.test.ts` (الجسم بحسب الصلاحية)، و`savedQuestionCard.test.tsx` (تحويل `/cards/:id/edit` وقائمة المحرر).

### معدَّل
* `api/types.ts`: `question` على البطاقة و`question_count` على المجلد. `api/search.ts`: `questions`. `api/queryLog.ts`: مصدر `question`.
* `App.tsx` و`features/workspace/pageLayout.ts`: المسارات الثلاثة، والمحرر بلا قائمة جانبية.
* `features/editor/WidgetEditor.tsx`: صار سطح العمل المشترك. `useCardDraft.ts` و`useCardRuns.ts` و`usePreview.ts`: لا تعرف أبطاقة تحرّر أم سؤالاً.
* `features/editor/EditorHeader.tsx` و`SourceTabs.tsx` و`PreviewArea.tsx` و`PreviewCard.tsx` و`SettingsColumn.tsx`: تقبل الحالتين، وتبويب ثالث للفلاتر.
* `features/editor/useFilterDrafts.ts`: قائمة الفلاتر مفصولة عن حفظ اللوحة.
* `features/editor/widgetList.ts`: بطاقة السؤال ترسل مكانها. `widgetInput.ts`: `SavedContent`، و`sentCard` للبطاقة والسؤال.
* `features/editor/WidgetEditorPage.tsx` و`WidgetRow.tsx` و`CardList.tsx` و`deleteQuestion.ts` و`closedPage.tsx`: بطاقة السؤال في المحرر وقائمته.
* `features/editor/NewCardFromTablePage.tsx` و`lazyRoutes.tsx`: الأسماء الجديدة.
* `features/editor/ClickGroup.tsx` و`RunBar.tsx` و`FilterList.tsx` و`FilterRow.tsx` و`FilterWorkbench.tsx` و`PreviewTabs.tsx` و`RowsSourcePanel.tsx` و`ValuesPreview.tsx` و`ValuesQueryEditor.tsx` و`BuilderQueryPanel.tsx`: كلماتها بحسب ما يُحرَّر.
* `features/builder/ConditionPanel.tsx` و`FilterSource.tsx` و`MissingNotes.tsx` و`StepChoices.tsx`: مثلها.
* `features/dashboards/WidgetCard.tsx` و`WidgetHeader.tsx` و`CardMenu.tsx` و`cardTools.ts` و`CardStates.tsx` و`TabBoard.tsx` و`DashboardContent.tsx`: العلامة وأداتا السؤال.
* `features/dashboards/FilterBar.tsx` و`ValueListFilter.tsx` و`ValueListPanel.tsx` و`ValueNotes.tsx` و`ValueChosen.tsx` و`useFilterValues.ts`: الفلاتر للوحة أو لسؤال.
* `features/dashboards/charts/ChartProblemView.tsx`: جملة العمود الناقص بحسب ما يُعرض.
* `features/browse/FolderBody.tsx` و`FolderGroup.tsx` و`FolderHead.tsx` و`ConfirmStrips.tsx` و`useBrowseActions.ts` و`features/workspace/treeModel.ts`: الأسئلة وعددها ورفض حذف المجلد.
* `features/create/NewButton.tsx` و`newChoices.ts` و`newItems.ts`: "جديد › سؤال".
* `features/find/indexModel.ts` و`matches.ts` و`rows.ts` و`destination.ts` و`ResultRow.tsx` و`SearchTabs.tsx` و`SearchStates.tsx`: نتائج الأسئلة.
* `features/admin/querylog/logView.ts` و`logWords.ts` و`runWords.ts` و`GroupDetail.tsx`: مصدر السؤال.
* `components/icons.tsx`: علامة السؤال المحفوظ وأيقونة الفتح.
* `i18n/ar.json` و`en.json`: المفاتيح الجديدة، ونصوص البحث ورفض حذف القاعدة والمجلد.
* اختبارات موجودة عُدّلت لتطابق الأنواع الجديدة (حقل `questions`، وعدّاد `question`، و`owner` للفلاتر، و`runSaved` بدل `runCard`) وزيدت حالات البحث والأدوات و"جديد". لم يُحذف اختبار.
* `DESIGN.md`: قسم "Saved questions" وسطر في "New".
