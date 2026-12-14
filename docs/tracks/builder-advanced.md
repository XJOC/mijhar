# توسعة منشئ الأسئلة

اعتمد المالك المسار والدمج المحلي بعد فحصه. يتفرع من نسخة `builder-flow` المختبرة ويزامن `main` بعد دمجها. أراجع الخطة والفروق بين كل دفعة، ولا يعدّل المسار إلا الملفات التالية.

- العقد والإغلاق في `PROJECT_PLAN.md` و`DESIGN.md` و`docs/{tracks,reports}/builder-advanced.md`.
- تعريف المراحل وتوليدها في `crates/bi-store/src/builder/{mod,validate,generate,stages}.rs`، وعند الحاجة `{condition,condition_sql,sql_text}.rs` هناك.
- اختبارات `crates/bi-store/tests/{widget_builder,builder_refs,builder_stages}.rs`، وتهيئة النقل في `tools/metabase-import/src/mbql/write/definition/{mod,columns,conditions}.rs`.
- عند الحاجة لمعالجة الخادم `crates/bi-server/src/routes/{questions,preview,builder_card_tests}.rs`.
- تحت `frontend/src` أنواع `api/builder.ts` وترجمتا `i18n/{ar,en}.json`.
- تحت `frontend/src/features/builder` توليد وتحقق `{generate,generate.test,validate,validateRefs,conditionSql}.ts` ومراحل `{stages,stages.test,stageQuery,stageQuery.test}.ts` وعمليات `{defOps,joinDirection,missing,columnInfo}.ts`.
- هناك أيضاً واجهة الربط `{JoinKeys,JoinPanels,JoinSentence,JoinStats,StepData}.tsx` والشروط والتجميع `{StepChoices,MeasurePanels,BreakdownPanel,ConditionPanel,ComputedPanel,PillWords}.tsx` والمصادر `{Panels,QuestionPanel,QuestionPanel.test,TablePanel,Stages}.tsx`.
- تحت `frontend/src/features/editor` ملفات `{useBuilderCard,drillQuestion,drillQuestion.test}.ts` و`{BuilderSide,QuestionEditorPage.test,WidgetEditorPage.test}.tsx`.

نحافظ على SQL القديم عند غياب الحقول الاختيارية. نضيف اختيار كل الشروط الثابتة أو أحدها، والمقارنات في مفاتيح الربط، والتجميع الرقمي والتراكم، ثم البناء على النتيجة والسؤال المحفوظ القابل للبناء. إعادة استخدام تعريف السؤال ضمن نفس القاعدة بعد التحقق من الصلاحية، مع توضيح استقلال النسخة. لا ترحيل ولا مكتبة جديدة. يُحد العمق وحجم التعريف وتبقى الفلاتر الاختيارية مستقلة. لا حمل جديد على قاعدة البيانات دون اختيار المستخدم.

البناء الخاص `CARGO_TARGET_DIR="$PWD/target"`. التحقق عبر `just check` و`just mem` ومقارنة الحزمة واختبار التحرير والحفظ بالعربية والإنجليزية. قاعدة MySQL تجريبية مستقلة على 33518، الخدمة 8173 والمعاينة 5223 وقياس الذاكرة 8174 بعد تنظيف المسار السابق. تقرير عربي وحدود واضحة. لا نشر.
