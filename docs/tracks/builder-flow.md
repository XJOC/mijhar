# منشئ الأسئلة والبطاقات

اعتمد المالك النسخة الثانية التفاعلية وطلب التنفيذ والدمج المحلي. نوحّد التجربة في محرر السؤال والبطاقة ونحافظ على وضع SQL وصلاحيات المشاهدة والبناء. هذه دفعات الملفات المعنية، الجذور كما يلي.

- الخطة والعقد والتصميم والإغلاق في `docs/tracks/builder-flow.md` و`PROJECT_PLAN.md` و`DESIGN.md` و`docs/reports/builder-flow.md`.
- الربط المركب في `crates/bi-store/src/builder/{mod,validate,generate}.rs` و`tools/metabase-import/src/mbql/write/definition/columns.rs` و`crates/bi-store/tests/builder_refs.rs`.
- حفظ عرض الجدول في `crates/bi-store/src/{json_fields,widget_rules,table_columns,lib}.rs` و`crates/bi-store/tests/widget_rules.rs`.
- تحت `frontend/src`، تعريف وتوليد الربط في `api/builder.ts` و`features/builder/{generate.ts,validateRefs.ts,missing.ts,cases.json,generate.test.ts}`.
- الجدول في `api/types.ts` و`components/{DataTable.tsx,DataTable.test.tsx,tableColumns.ts,tableColumns.test.ts,ColumnResize.tsx}`.
- عرض النتيجة في `features/dashboards/{WidgetBody,MarkTable}.tsx` و`features/editor/{typeConfig.ts,PreviewArea.tsx,TableDisplay.tsx,TableDisplay.test.tsx}`.
- تحت `frontend/src/features/editor`، تخطيط البناء في `{WidgetEditor,SettingsColumn,BuilderSide,SourceTabs,WidgetEditorPage.test,QuestionEditorPage.test}.tsx`.
- في المجلد نفسه، التحكم في `BuilderQueryPanel.tsx` و`BuilderQueryPanel.test.tsx` و`useBuilderCard.ts` و`builderHistory.ts` و`builderHistory.test.ts`.
- تحت `frontend/src/features/builder`، البداية والخطوات في `{QuestionPanel,QuestionPanel.test,TablePanel,StepSection,StepData,StepChoices}.tsx`.
- في المجلد نفسه، اختيار العلاقات في `{Pill,JoinPanels,Panels,JoinKeys,JoinStats}.tsx` و`builder.css`.
- في المجلد نفسه، أمثلة مرتبطة بالفهرس ومعاينة المراحل في `{starters.ts,starters.test.ts,stageQuery.ts,stageQuery.test.ts,StagePreview.tsx,BuilderContext.tsx}`.
- الانتقال من الرسم إلى صفوفه في `frontend/src/features/editor/{PreviewDrill.tsx,drillQuestion.ts,drillQuestion.test.ts}`، وترجمات `frontend/src/i18n/{ar,en}.json`.

لا مكتبات أو ترحيل. يعاد استعمال مولد الاستعلام والتحقق والتشغيل مع تعريف صريح وإبقاء أسماء العرض منفصلة. لا حساب مسبق لأحجام الربط، فالقياس بطلب المستخدم فقط. المعاينة المرحلية محدودة بعشرة صفوف ولا تستبدل نتيجة السؤال. سجل التراجع لآخر ثلاثين تعديلًا. اختبار بيانات محلية معزولة على MySQL في 33518 والخادم 8173 وواجهة 5223. تشغيل just check وjust mem على 8174 في CARGO_TARGET_DIR="$PWD/target" الخاص. مراجعة العربية والإنجليزية واللونين والهاتف، والحجم قبل وبعد. لا رفع أو نشر.
