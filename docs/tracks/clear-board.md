# مسار clear-board

اعتمد المالك تصور «الواضح» وأمر بالتنفيذ في 14 ديسمبر 2026. نحتفظ بشجرة المشاريع والمجلدات والمفضلة ومدخل قواعد البيانات المستقل والصلاحيات. لا اختيار للأعمدة في وضع القراءة. المعاينة أثناء الترتيب وتوحيد عرض المؤشرات في التبويب المفتوح، مع الحفظ والتراجع. يحافظ الترحيل على الموقع والنسبة والارتفاع والترتيب. لا بيانات تجريبية في المنتج.

## الملفات المسموح بها حسب الشريحة
كل سطر مجموعة عمل، والأسماء بعد المسار تقع تحته. تشمل اختبارات الملفات المذكورة واختبارات العقد القائمة التي تثبت حدود النظام القديم، مع نقل أمثلة الحد نفسه إلى المكافئ الجديد.

- `docs/tracks/clear-board.md` و`PROJECT_PLAN.md` و`DESIGN.md` و`docs/reports/clear-board.md`.
- `crates/bi-store/` داخل `migrations/021_board_units.sql` و`src/widget_rules.rs` و`src/repos/arrangement.rs` و`src/repos/widgets/write.rs` و`tests/arrange_migration.rs`.
- `crates/bi-store/tests/` داخل `arrangement.rs` و`widgets.rs` و`widget_builder.rs` و`dashboards.rs` و`questions_migration.rs`.
- `crates/bi-server/src/routes/` داخل `admin/arrangement.rs` و`admin/widgets/tests.rs` و`text_card_tests.rs` و`dashboards.rs`.
- `tools/metabase-import/` داخل `src/convert.rs` و`src/text_cards.rs` و`tests/import.rs`.
- `frontend/src/features/dashboards/` داخل `grid.ts` و`grid.test.ts` و`units.ts`، و`frontend/src/features/browse/Mini.tsx` واختباره.
- `frontend/src/features/dashboards/arrange/` داخل `placement.ts` و`geometry.ts` و`boardLook.tsx` و`BoardMap.tsx` و`gesture.ts` و`words.ts`.
- المجلد نفسه داخل `SizeControls.tsx` و`CardOverlay.tsx` و`ArrangePanel.tsx` و`session.ts` و`useSpeaker.ts` و`ArrangeMode.tsx`.
- المجلد نفسه داخل `placement.test.ts` و`session.test.ts` و`resize.test.ts` و`geometry.test.ts` و`mounted.test.tsx`.
- `frontend/src/i18n/` داخل `ar.json` و`en.json` و`list.ts`، ومعها `frontend/src/features/editor/cardLabels.ts` و`widgetList.ts` و`WidthPicker.tsx`.
- `frontend/src/features/editor/` داخل `SettingsColumn.tsx` و`TextEditorSettings.tsx` و`WidgetRow.tsx` و`PreviewBoard.tsx` و`TextPreview.tsx` و`boardRow.ts`.
- المجلد نفسه داخل `textCardInput.ts` و`questionInput.ts` و`widgetInput.ts` و`frontend/src/features/questions/placing.ts`.
- `frontend/src/features/export/pdf/` داخل `geometry.ts` و`cardDocument.ts` و`document.ts` و`plan.ts` واختبارات العرض.
- `frontend/src/features/dashboards/` داخل `DashboardHeader.tsx` و`PagePadding.tsx` و`WidgetCard.tsx` و`WidgetHeader.tsx` و`FilterBar.tsx` و`TextCards.tsx`.
- `frontend/src/features/workspace/` داخل `Sidebar.tsx` و`TopBar.tsx` و`navStyles.ts` و`TreeRows.tsx` و`FolderBranch.tsx` و`frontend/src/styles/tokens.css`.
- `frontend/src/features/browse/` داخل `HomeRecent.tsx` و`HomePage.tsx` و`DashboardTitleControls.tsx` و`DashboardTile.tsx` و`Mini.tsx`.
- `frontend/src/features/dashboards/charts/` داخل `KpiCard.tsx` و`kpiParts.tsx` و`frontend/src/features/dashboards/useBoardLayout.ts`.

## التحقق
تشغيل `just check` واختبار ترقية SQLite وحفظ أثلاث متجاورة ومنع التراكب وتراجع موحد، وفحص المتصفح بالعربية والإنجليزية على الهاتف والحاسوب وحجم الحزمة. البناء في `$PWD/target`. لا مساس باتصال أو بيانات حقيقية أو بمسار تنفيذ الاستعلام.
