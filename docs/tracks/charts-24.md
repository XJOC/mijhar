# عرض الرسوم المحورية والشلال والتدفق والمناطق

فوّض المالك المدير إتمام الميزات وفتح محادثة لكل مهمة ومتابعتها. يجمع هذا المسار الأنواع الأربعة في عقد واحد على الفرع `track/charts-24` من `028b57ed`. تتوزع الشرائح بين محادثات مستقلة في المجلد نفسه دون تداخل. يتحمل المدير مسؤولية الدمج المحلي بعد المراجعة ونجاح الفحص الكامل. تغطي كل شريحة 3 إلى 6 ملفات. لا بناء Rust في أي محادثة فرعية ولا تبعيات جديدة. راجعنا خطة المشروع، القسم 11 وقواعد المسارات ووثيقة `docs/design/rare-charts.md`.

## حدود ملفات العرض

تحت `frontend/src/features/dashboards/charts/` لكل محادثة الملفات التالية حصراً حسب الحاجة. تتلقى المكونات `{ result: QueryResult, visual: VisualConfig, title: string, rows: number }`. يجهز المدير إعدادات العرض الصريحة. المحور الأول من `x` والقيمة من `y[0]`. المفاتيح الجديدة ثنائية اللغة يرسلها الوكيل للمدير بملف مؤقت خارج المستودع قبل دمج ملفات الترجمة.

- الشلال `WaterfallChart.tsx` و`waterfall.ts` و`waterfall.test.tsx` و`WaterfallRows.tsx` و`WaterfallPlot.tsx`. النوع `waterfall`، والخياران `first_is_total?: boolean` و`end_total?: boolean` و`better` الموجود.
- التدفق `SankeyChart.tsx` و`sankey.ts` و`sankey.test.tsx` و`SankeyPlot.tsx` و`sankeyLayout.ts` و`SankeyList.tsx`. النوع `sankey`، والحقل `target?: string` للوجهة.
- المناطق `RegionChart.tsx` و`regions.ts` و`regions.test.tsx` و`RegionTiles.tsx` و`RegionList.tsx`. النوع `map`.
- الجدول المحوري `PivotChart.tsx` و`PivotChart.test.tsx` و`PivotGrid.tsx` و`pivot.ts`، ويستخدم الحساب المدمج. النوع `pivot` و`col_col?: string` و`totals?: {rows:boolean,cols:boolean}`.

## شرائح المدير

- العقد في `frontend/src/api/types.ts` و`crates/bi-store/src/models.rs` و`crates/bi-store/src/json_fields.rs` و`crates/bi-store/src/widget_rules.rs` و`crates/bi-store/tests/widget_rules.rs` و`crates/bi-server/src/reports/rows.rs`.
- المكونات والإعدادات المشتركة والفحوص والنقل سيُحدد نطاقها قبل كل شريحة.
- يملك المدير `docs/tracks/charts-24.md` و`docs/reports/charts-24.md` ويحدّث تقرير الإنجاز في مجلد الخطط خارج المستودع.

### الترجمة والعرض والفحص المشترك

- `frontend/src/i18n/ar.json` و`frontend/src/i18n/en.json` و`frontend/src/features/editor/chartTypes.ts` و`frontend/src/components/ChartTypeIcon.tsx` و`frontend/src/features/browse/miniMarks.ts`
- `frontend/src/features/dashboards/WidgetBody.tsx` و`frontend/src/features/dashboards/charts/ChartSkeleton.tsx` و`frontend/src/features/dashboards/cardKind.ts` و`frontend/src/features/dashboards/grid.ts` و`frontend/src/features/questions/QuestionResult.tsx` و`frontend/src/features/editor/PreviewCard.tsx`
- `frontend/src/features/editor/typeConfig.ts` و`frontend/src/features/editor/typeConfig.test.ts` و`frontend/src/features/editor/ColumnsGroup.tsx` و`frontend/src/features/editor/RareColumns.tsx` و`frontend/src/features/editor/rareColumns.test.tsx` و`frontend/src/features/editor/TypeTiles.tsx`
- `frontend/src/features/editor/readerPreview.ts` و`frontend/src/features/editor/previewInput.ts` و`frontend/src/features/editor/rowsSource.ts` و`frontend/src/features/dashboards/charts/axes.ts` و`frontend/src/features/dashboards/charts/problem.ts` و`frontend/src/features/dashboards/charts/axes.test.ts`

### اختبارات العقد والتخزين

- `crates/bi-store/tests/rare_charts.rs` و`crates/bi-store/tests/widget_rules.rs` و`crates/bi-store/src/json_fields.rs`

### تحقق المحرر ورسائل التقارير

- `frontend/src/features/editor/SettingsColumn.tsx` و`frontend/src/features/editor/widgetInput.ts` و`frontend/src/features/editor/typeColumns.test.tsx` و`frontend/src/features/editor/useCardDraft.ts` و`frontend/src/features/admin/reports/CardsGroup.tsx` و`frontend/src/features/editor/rareAxes.ts`

### تصدير وطباعة الأنواع الجديدة وأدلة الاستخدام

- `frontend/src/features/export/pdf/cards.ts` و`frontend/src/features/export/pdf/cards.test.ts` و`frontend/src/features/admin/reports/CardsGroup.tsx`
- `frontend/src/features/dashboards/charts/PivotChart.tsx` و`frontend/src/features/dashboards/charts/PivotChart.test.tsx` و`frontend/src/features/dashboards/charts/PivotGrid.tsx` و`frontend/src/features/dashboards/charts/pivot.ts`

### مطابقة إعدادات الرسوم في النقل

- `tools/metabase-import/src/charts.rs` و`tools/metabase-import/src/charts/rare.rs` و`tools/metabase-import/src/charts/rare/tests.rs` و`tools/metabase-import/src/export.rs` و`tools/metabase-import/tests/tabs_and_charts.rs` و`tools/metabase-import/src/charts/rare_tests.rs`
- `scripts/metabase-export.jq` و`tools/metabase-import/tests/export_script.rs` و`tools/metabase-import/src/convert.rs` و`tools/metabase-import/tests/rare_charts.rs` و`tools/metabase-import/src/fetch/cards.rs`

### ترشيح الأسئلة وتنبيهات النقل

- `tools/metabase-import/src/fetch/filter.rs` و`tools/metabase-import/src/report/questions.rs` و`tools/metabase-import/src/report/parity.rs`

### مطابقة نتيجة الاستعلام مع خيارات الرسم

- `frontend/src/features/dashboards/charts/regionNames.ts` و`frontend/src/features/dashboards/charts/regions.ts` و`frontend/src/features/editor/rareAxes.ts` و`frontend/src/features/editor/TypeTiles.tsx`

### بيانات مطابقة أسماء المناطق العربية الثابتة عند تبديل لغة الواجهة

- `frontend/src/features/dashboards/charts/regionAliases.json` و`frontend/src/features/dashboards/charts/regionNames.ts` و`frontend/src/features/dashboards/charts/regions.ts`

### تطابق التحقق مع العرض ونقر عناوين المحوري

- `frontend/src/features/dashboards/drillContext.ts` و`frontend/src/features/dashboards/charts/PivotGrid.tsx` و`frontend/src/features/dashboards/charts/PivotChart.test.tsx` و`frontend/src/features/editor/rareAxes.ts` و`frontend/src/features/editor/rareColumns.test.tsx`

### صفحات PDF الفردية والتحقق المبكر من حدود الجدول

- `frontend/src/features/export/pdf/cardDocument.ts` و`frontend/src/features/export/pdf/cards.ts` و`frontend/src/features/export/pdf/cards.test.ts`
- `frontend/src/features/dashboards/charts/pivot.ts` و`frontend/src/features/editor/rareAxes.ts` و`frontend/src/features/editor/rareColumns.test.tsx`
