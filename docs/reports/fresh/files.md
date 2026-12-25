# الملفات التي تغيّرت

كل المسارات تحت `frontend/src/` ما لم يُكتب غيرها. الجديد عليه (+) والمحذوف عليه (-). الاختبارات بجانب ملفاتها، وما تغيّر من عقودها في `tests.md`.

## الأساس المشترك

- `styles/tokens.css`: الأرضية والأسطح، وارتفاع عناصر التحكم من قيمة واحدة (44px على الجوال)، وشكلا البطاقات، والحركات.
- `assets/fonts/alyamama-figures.woff2` (+): الأرقام بخط الواجهة نفسه، وفيه علامة الريال.
- `App.tsx`: مسار إضافة قاعدة.
- `api/queryClient.ts`: الطلب يُرسل حتى حين يقول المتصفح إنه بلا اتصال، فيظهر الفشل فورًا مع زر إعادة.
- `api/session.ts`: انتقال واحد إلى صفحة الدخول عند انتهاء الجلسة.
- `i18n/ar.json` و`en.json`: النصوص. `i18n/index.ts`: تصغير أول الكلمة داخل الجملة (`inside`).
- `i18n/de.json` و`es.json` و`fr.json` و`ja.json` و`pt.json` و`ru.json` و`tr.json` و`zh.json`: حذف المفاتيح التي زالت، وإعادة صياغة ما تغيّر معناه.

**`components/`**
- `AppLayout.tsx` و`Breadcrumbs.tsx`: الهيكل العام ومسار الصفحة.
- `Button.tsx`: زر الحذف الهادئ في الصفوف، وزر ينتظر ويحتفظ بالتركيز (`WAITING`).
- `ConfirmAction.tsx`: سؤال التأكيد يأخذ التركيز ويعيده، وEscape يعني «لا».
- `Popover.tsx` و`menu.ts` (+) و`menuFocus.ts`: سطح واحد للقوائم، والأسهم وEscape داخلها.
- `DataTable.tsx` و`tableColumns.ts` و`tableStyles.ts` و`ColumnResize.tsx`: عرض كل عمود من محتواه واسمه، والأرقام على آخر خانة.
- `FurtherColumns.tsx` (+): علامة في آخر رأس الجدول تقود إلى الأعمدة التي لم تظهر بعد.
- `EmptyState.tsx` و`ErrorState.tsx` و`FailedBox.tsx` (نُقل إليها) و`QueryView.tsx` و`Skeleton.tsx`: شكل واحد للفارغ والخطأ والتحميل.
- `Riyal.tsx` و`riyalShape.ts` (+): رسم الريال مشترك بين الشاشة والملف المطبوع.
- `form.tsx` و`PickList.tsx` و`ToastHost.tsx` و`icons.tsx`: الحقول وقوائم الاختيار والرسائل والأيقونات.
- `useCopy.ts` (+): النسخ ورسالته. `useIsPhone.ts` (+): فحص الجوال، وحدّ عرضه `PHONE`.

## اللوحة

**`features/dashboards/`**
- `DashboardHeader.tsx` و`DashboardContent.tsx` و`DashboardSkeleton.tsx`: الاسم وأفعاله على سطر واحد، والتحميل بشكل اللوحة نفسها.
- `BoardBar.tsx` (+) و`TabStrip.tsx` و`TabBoard.tsx` و`TabNotices.tsx` و`tabs.ts`: التبويبات والفلاتر في شريط يبقى عند التمرير.
- `ActionWords.tsx` (+) و`RefreshAction.tsx` (+) و`BoardRefresh.tsx` (+) و`pageLink.ts` (+) و`toolStyles.ts` و`runTime.ts`: كلمات أقصر حين يضيق المكان، ووقت آخر تحديث على زره، ونسخ رابط الصفحة.
- `FilterBar.tsx` و`FilterField.tsx` و`LinkedFields.tsx` و`PeriodChip.tsx` و`ChipWords.tsx` (+) و`filterChip.ts`: شريحة الفلتر، اسمها فوق قيمتها على الجوال.
- `ValueListFilter.tsx` و`ValueListContent.tsx` و`ValuePanelShell.tsx` و`ValueRows.tsx` و`ValueChosen.tsx` و`ValueFooter.tsx`: قائمة قيم الفلتر، وزر التطبيق ظاهر دائمًا.
- `WidgetCard.tsx` و`WidgetHeader.tsx` و`WidgetBody.tsx` و`CardBody.tsx` و`CardStates.tsx` و`grid.ts` و`cardKind.ts` و`headerPeriod.ts`: البطاقة بشكليها، والرقم الأول على لون المؤسسة، والفترة والوحدة بجانب العنوان.
- `CardMenu.tsx` و`cardTools.ts` و`AlertBell.tsx` و`AlertRows.tsx` و`ReportsMenuItem.tsx` و`ReportsMenuRows.tsx` و`DownloadMenu.tsx` و`BoardLinkAction.tsx`: قائمة البطاقة وأفعالها بأسمائها.
- `EnlargedCard.tsx` (+) و`FormSwitch.tsx` (+) و`drawingFace.ts` (+): البطاقة المكبّرة، وتبديل الشكل باسمه وصورته.
- `CardSign.tsx` (+): علامة نوع البطاقة حيث لا تُرسم بياناتها.
- `MarkButton.tsx` و`MarkMenu.tsx` و`MarkTable.tsx` و`menuPlacement.ts` (ضغطة إغلاق القائمة لا تمر إلى ما تحتها) و`DrillProvider.tsx` و`drillContext.ts` و`BoardReturnGate.tsx`: الضغط على جزء من الرسم، وعودة التركيز إليه.
- `Lock.tsx` و`RichText.tsx` و`TextCards.tsx`: قفل اللوحة وبطاقات النص. `linkedFixtures.ts`: بيانات اختبار الفلاتر المرتبطة.

**`features/dashboards/charts/`**
- `KpiCard.tsx` و`KpiSeriesCard.tsx` و`kpiParts.tsx` و`kpi.ts` و`kpiSeries.ts` و`figure.ts` و`figureWidth.ts` (+): الرقم بحجم مكانه، والمقارنة جملة تحته.
- `NumberList.tsx` (+) و`numbersAcross.ts` (+): بطاقة رقم نتيجتها عدة أعمدة تعرضها كلها بأسمائها.
- `PeriodComparison.tsx` و`ProgressCard.tsx` و`GaugeCard.tsx` و`gauge.ts`: مقارنة الفترات والتقدم والعدّاد بالمقاس نفسه.
- `TrendLine.tsx` و`trend.ts` و`foot.ts` (+) و`plotWords.ts` (+) و`plotFace.ts` (+) و`plotMarks.ts` (+): الرسم يكتب قيمه وأسماء فتراته على علاماته.
- `ResultChart.tsx` و`chartConfig.ts` و`chartData.ts` و`ComboChart.tsx` و`combo.ts` و`comboConfig.ts` و`pieConfig.ts` (+): إعداد الرسوم، والمحاور بعرض أسمائها واتجاهها.
- `BarList.tsx` و`HBarChart.tsx` و`hbar.ts` و`barLayout.ts` و`FunnelChart.tsx`: الأشرطة أسماء وأرقام، وطولها بنسبة رقمها.
- `PieNames.tsx` و`PieTotal.tsx` و`ChartLegend.tsx` و`ChartTooltip.tsx` و`readerText.ts`: الاسم والرقم والنسبة معًا.
- `PivotChart.tsx` و`PivotGrid.tsx` و`PivotLevelsGrid.tsx` و`PivotSourceView.tsx` و`pivot.ts` و`pivotLevelGrid.ts` و`pivotTotals.ts` و`matrix.ts` (+) و`columnsInView.ts` (+) و`addsUp.ts` (+): الجدول الملوّن، وعدد الأعمدة خارج النظر، والمجموع حيث يصحّ وحده.
- `RegionList.tsx` و`RegionTiles.tsx` و`regions.ts` و`SankeyList.tsx` و`SankeyPlot.tsx` و`sankey.ts` و`WaterfallPlot.tsx` و`WaterfallRows.tsx` و`waterfall.ts`: الخريطة والتدفق والشلال بالشكل نفسه.
- `forms.ts` (+): الأشكال التي يُبدَّل بينها الجواب. `format.ts` و`dates.ts` (+): كتابة الأرقام والتواريخ. `palette.ts` و`theme.ts`: الألوان. `problem.ts` و`ChartProblemView.tsx`: سبب تعذّر الرسم.

**`features/dashboards/arrange/`**
- `ArrangeMode.tsx` و`ArrangeChrome.tsx` و`ArrangePanel.tsx` و`MatchWidths.tsx` (+) و`useArrangeEntry.ts` و`words.ts`: الترتيب فوق اللوحة نفسها، وتوحيد عرض المؤشرات منها.
- `BoardMap.tsx` و`CardOverlay.tsx` و`boardLook.tsx` و`dragGhost.ts` و`resize.ts`: الخريطة، وزاوية المقاس على حافة البطاقة.

**`features/dashboards/rows/` و`share/`**
- `rows/RowsHeader.tsx` و`RowsPanel.tsx` و`RowsScope.tsx`: صفحة الصفوف بسطر أفعال اللوحة.
- `share/SharePanel.tsx` و`PanelShell.tsx` و`ShareCreate.tsx` و`ShareReady.tsx` و`ShareList.tsx` و`PublicTag.tsx`: نافذة الرابط العام.

## السؤال وإنشاؤه

**`features/questions/`**
- `QuestionPage.tsx` و`QuestionHeader.tsx` و`QuestionResult.tsx` و`AnswerStage.tsx` (+) و`words.ts`: الجواب يملأ الصفحة، وفوقه الاسم والحقائق والأفعال.
- `QuestionDashboards.tsx` و`AddToDashboardDialog.tsx` و`SaveAsQuestionDialog.tsx`: اللوحات التي تعرضه، وإضافته إلى لوحة.
- `DraftPreview.tsx` و`DraftReview.tsx` و`EditReview.tsx`: مراجعة مسودة المساعد وتعديله.

**`features/builder/`**
- `DeskFrame.tsx` (+) و`DeskLayout.tsx` (+) و`DeskSide.tsx` (+) و`DeskMore.tsx` (+) و`builder.css`: مكتب السؤال: الخطوات بجانب الجواب، و«المزيد».
- `QuestionSteps.tsx` (+) و`Step.tsx` (+) و`TableStep.tsx` (+) و`StepChoices.tsx` و`Pill.tsx` و`PillWords.tsx`: الخطوات الخمس.
- `StartFrame.tsx` (+) و`TableStart.tsx` (+) و`CatalogWay.tsx` (+) و`leadTables.ts` (+) و`starters.ts`: بداية السؤال: بحث وقائمة واحدة، وأسئلة جاهزة.
- `MeasurePanels.tsx` و`BreakdownPanel.tsx` و`ConditionPanel.tsx` و`OrderPanels.tsx` و`ColumnPanel.tsx` و`ColumnsPanel.tsx` و`ComputedPanel.tsx` و`TablePanel.tsx` و`JoinPanels.tsx` و`Panel.tsx` و`Panels.tsx` و`Options.tsx`: محررات الخطوات، والاختيار يُطبَّق فورًا.
- `ValueEditors.tsx` و`ValuePick.tsx` (+) و`conditionModel.ts` و`useValueSuggestions.ts`: قيم الشرط، والمكتوب يُحسب من لحظة كتابته.
- `ResultName.tsx` (+) و`outputNames.ts` (+) و`defaultNames.ts` و`labels.ts` و`fnWords.ts` (+) و`sortWords.ts` (+): الأسماء في السؤال والنتيجة والترتيب.
- `ColumnMenu.tsx` (+) و`columnActions.ts` (+) و`columnItem.ts` (+) و`columnKind.ts` و`columnPicker.ts`: قائمة رأس العمود، والبحث في الأعمدة.
- `JoinKeys.tsx` و`JoinSentence.tsx` و`JoinStats.tsx` و`RepeatWarning.tsx` (+) و`LinkedSql.tsx`: الربط وتحذير تكرار الصفوف.
- `suggestVisual.ts` و`defOps.ts` و`previewScheduler.ts` و`panelState.ts` و`useBuilderData.ts` و`BuilderContext.tsx` و`StagePreview.tsx` و`ui.tsx` و`builderIcons.tsx`: اقتراح الشكل والمعاينة وما يجمعها. `testShelf.tsx` (+): بيانات اختبار.
- `QuestionPanel.tsx` و`StepData.tsx` و`StepSection.tsx` و`SuggestedValues.tsx` (-): حلّ محلها ما سبق.

**`features/editor/`: السؤال والبطاقة**
- `QuestionEditorPage.tsx` و`QuestionEditor.tsx` و`WidgetEditorPage.tsx` و`WidgetEditor.tsx` و`CardEditor.tsx` و`EditorHeader.tsx`: الصفحتان على المكتب نفسه.
- `BuilderSide.tsx` و`BuilderQueryPanel.tsx` و`AnswerLine.tsx` (+) و`AnswerArea.tsx` (+) و`DeskAnswer.tsx` (+) و`DeskShapes.tsx` (+) و`HistoryButtons.tsx` (+): سطر الأدوات فوق الجواب، والأشكال، والتراجع.
- `PreviewBody.tsx` (+) و`previewParts.ts` (+) و`standingAnswer.ts` (+) و`RunFailure.tsx` (+) و`FramedCard.tsx` (+) و`PreviewCard.tsx` و`PreviewBoard.tsx` و`PreviewDrill.tsx` و`MarkRows.tsx` (+): المعاينة، والجواب السابق يبقى حتى يصل الجديد، والفشل يُقال مرة.
- `heldDrawing.ts` (+) و`matrixSuggestion.ts` (+) و`typeConfig.ts` و`rareAxes.ts` و`TypeTiles.tsx`: الشكل المختار يتبع سؤاله.
- `SqlDesk.tsx` (+) و`SqlAnswer.tsx` (+) و`SqlEditor.tsx` و`sqlEditorSetup.ts` و`SqlTables.tsx` و`QueryPanel.tsx` و`RunBar.tsx` و`RunButton.tsx` و`EditorTabs.tsx` (+) و`SourceTabs.tsx` و`TrialValues.tsx` (+): شاشة SQL والجداول بجانبها.
- `SettingsColumn.tsx` و`ColumnsGroup.tsx` و`ComboColumns.tsx` و`ProgressColumns.tsx` و`columnControls.tsx` و`fieldControls.tsx` و`TableDisplay.tsx` و`ClickGroup.tsx` و`SizeSelect.tsx` و`WidthPicker.tsx` و`PeriodSettings.tsx` و`ViewerLook.tsx`: إعدادات العرض.
- `QuestionFilters.tsx` و`ValuesPreview.tsx` و`ValuesQueryEditor.tsx` و`useQuestionFilters.ts`: فلاتر السؤال.
- `SaveQuestionDialog.tsx` (+) و`FolderPick.tsx` (+) و`useLeaveGuard.ts` (+) و`editorStatus.ts` و`useCardDraft.ts` و`useBuilderCard.ts` و`useBuilderPreview.ts` و`useRowUnit.ts` و`drillQuestion.ts` و`widgetInput.ts` و`cardLabels.ts`: الحفظ، وسؤال الخروج بلا حفظ.
- `TextEditorPage.tsx` و`TextEditorSettings.tsx` و`TextEditorWriter.tsx` و`TextPreview.tsx` و`AddCardMenu.tsx`: محرر النص والعنوان.
- `PreviewArea.tsx` و`PreviewTabs.tsx` و`QuestionPreview.tsx` (-): حلّ محلها ما سبق.

**`features/editor/`: صفحة تعديل اللوحة**
- `DashboardEditorPage.tsx` و`BoardAbout.tsx` (+) و`OpenPanel.tsx` (+): الاسم والوصف من قلم واحد.
- `WidgetsSection.tsx` و`PlanHead.tsx` (+) و`BoardPlan.tsx` (+) و`PlanTile.tsx` (+) و`TileTools.tsx` (+) و`widgetList.ts`: مخطط اللوحة وأدوات كل بطاقة فيه.
- `EditorTabStrip.tsx` و`TabMenu.tsx` و`DeleteTabPanel.tsx` و`DeleteDashboardSection.tsx` و`useTabEditing.ts` و`useSaveDashboard.ts`: التبويبات والحذف والحفظ.
- `FiltersSection.tsx` و`FilterList.tsx` و`FilterRow.tsx` و`FilterWorkbench.tsx` و`useFilterDrafts.ts`: فلاتر اللوحة مغلقة حتى تُضغط.
- `CardList.tsx` و`DescriptionSection.tsx` و`WidgetRow.tsx` (-): حلّ محلها المخطط و`BoardAbout`.

**`features/catalog/` و`create/` و`results/`**
- `CatalogPage.tsx` و`ModelList.tsx` (+) و`ModelPage.tsx` (+) و`catalogParts.tsx` (+) و`DerivedQuestions.tsx` و`DerivedForm.tsx` و`Metrics.tsx` و`MetricEditor.tsx` و`PlaceMetric.tsx` و`ModelEditor.tsx` و`ModelReview.tsx` و`catalogFolder.ts` و`catalogRoute.ts`: فهرس النماذج بطاقات وصفحات.
- `create/NewButton.tsx` و`CreateDialog.tsx` و`newItems.ts`: قائمة «جديد» في مجموعات.
- `results/useResultTools.tsx`: نسخ الجواب وتنزيله من «المزيد».

## التصفح والعام

- `features/workspace/`: `TopBar.tsx` و`Sidebar.tsx` و`ProjectsTree.tsx` و`FolderBranch.tsx` و`Favorites.tsx` و`FilterField.tsx` و`Drawer.tsx` و`Monogram.tsx` و`BrandMark.tsx` و`navStyles.ts` و`treeModel.ts` و`useRevealCurrent.ts`: الشريط والقائمة الجانبية. `AccountMenu.tsx` و`LanguageSwitch.tsx` و`ThemeChoice.tsx`: قائمة الحساب. `SettingsLayout.tsx` و`settingsPages.ts` و`pageLayout.ts` و`lazyPages.tsx`: صفحات الإعدادات وعرضها. `TreeRows.tsx` (-).
- `features/workspace/data/`: `DatabasesPage.tsx` و`DatabasePage.tsx` و`dataModel.ts` و`grids.ts`: القواعد والجداول، والمسمّى والممتلئ أولًا.
- `features/browse/`: `HomePage.tsx` و`HomeRecent.tsx` و`DashboardTile.tsx` و`Mini.tsx` و`Mark.tsx` (+) و`miniMarks.ts` و`spans.ts`: الرئيسية ومصغّرات اللوحات. `FolderMapPage.tsx` و`FolderHead.tsx` و`FolderGroup.tsx` و`FolderQuestions.tsx` و`MapParts.tsx` و`RowMenu.tsx` و`StarButton.tsx` و`folderMenu.ts` و`dashboardMenu.ts` و`MoveDialog.tsx` و`NameForm.tsx` و`DashboardTitleControls.tsx`: صفحة المجلد وأفعالها.
- `features/explorer/`: `TableView.tsx` و`TableHeader.tsx` و`TableExport.tsx` و`TableAdminActions.tsx` و`FilterBadge.tsx` و`ApproxRows.tsx` و`LabelsPanel.tsx` و`LabelField.tsx` و`NamePair.tsx`: صفحة الجدول، وفي رأس العمود اسماه.
- `features/find/`: `Search.tsx` و`SearchDialog.tsx` و`SearchTabs.tsx` و`ResultRow.tsx`: البحث.
- `features/public/`: `PublicPage.tsx` و`PublicShell.tsx` و`PublicBoard.tsx` و`PublicCard.tsx` و`PublicContent.tsx` و`PublicStates.tsx` و`FilterChips.tsx`: الصفحة العامة بالشكل الجديد. `RevokeConfirm.tsx` و`linkMaker.ts` (+): إلغاء الرابط ومن أنشأه.
- `features/trash/`: `TrashPage.tsx` و`TrashRow.tsx`. `features/auth/`: `LoginAlert.tsx` و`LogoutButton.tsx` و`authUi.tsx`. `features/identity/derive.ts`: لون المؤسسة على الأرضية الجديدة.
- `features/assistant/`: `Assistant.tsx` و`AssistantPage.tsx` و`Fields.tsx` و`Policy.tsx`: المدير يُقاد إلى دوره حين لا يشارك شيئًا.

## الإعدادات (`features/admin/`)

- `AdminGuard.tsx` و`AdminPage.tsx` و`EditorHeader.tsx` و`SettingLine.tsx` (+) و`RowNote.tsx` (+) و`RowsLoading.tsx` (+): أجزاء مشتركة: سطر الإعداد، وملاحظة الصف، والتحميل.
- `access/AccessPage.tsx` و`FoldersPage.tsx`: صفحة الأشخاص والصلاحيات وتبويبها الثالث.
- `users/`: `UsersPage.tsx` و`AddPerson.tsx` (+) و`NewUserForm.tsx` و`PersonRow.tsx` (+) و`PersonSettings.tsx` (+) و`RoleLine.tsx` (+) و`PasswordLine.tsx` (+) و`PasswordDialog.tsx` و`LinkLine.tsx` (+): صف لكل شخص يُفتح ما تحته. `UserRow.tsx` و`RoleCell.tsx` و`UnlinkAction.tsx` (-).
- `roles/`: `RolesPage.tsx` و`RoleListRow.tsx` و`RoleEditorPage.tsx` و`RoleEditor.tsx` و`RoleHeader.tsx` و`RoleLines.tsx` (+) و`SideColumn.tsx` و`SentenceStrip.tsx` و`sentence.ts` و`FolderRows.tsx` و`FolderSheet.tsx` و`FolderName.tsx` و`SearchField.tsx` و`ViewSwitch.tsx` و`LevelControl.tsx` و`ProtectedDatabase.tsx` و`PersonMark.tsx` و`LeaveDialog.tsx`: قائمة الأدوار وصفحة الدور. `DeleteStrip.tsx` (-).
- `projects/`: `ProjectsPage.tsx` و`NewProjectPage.tsx` (+) و`ProjectPage.tsx` و`ProjectLines.tsx` (+) و`ProjectForm.tsx` و`ConnectionFields.tsx` و`RareFields.tsx` (+) و`TestResult.tsx` (+) و`ProjectRequestError.tsx` و`projectInput.ts` و`address.ts` (+) و`formGrid.ts` (+): القواعد قائمة، وإضافتها صفحة، والحفظ يختبر. `ConnectionTest.tsx` (-).
- `signin/`: `SignInPage.tsx` و`PasswordMethod.tsx` (+) و`ProviderMethod.tsx` (+) و`GoogleClientForm.tsx` و`AllowedEmail.tsx` (+) و`NewPeople.tsx` (+) و`googleInput.ts` و`signInInput.ts`: سطر لكل إعداد يُحفظ وحده. `GoogleSettings.tsx` و`SignInForm.tsx` (-).
- `fields/`: `FieldsPage.tsx` و`RoleDecisions.tsx` و`RoleRow.tsx` (+) و`RoleChoice.tsx` و`ChosenColumns.tsx` (+) و`FieldPicker.tsx` و`ColumnList.tsx` و`ColumnNames.tsx` (+) و`names.ts` (+) و`fieldPicks.ts` و`decisions.ts`: ما يراه كل دور. `ImpactReview.tsx` و`ImpactList.tsx` و`impactGroups.ts` (+) و`Removal.tsx` و`Tick.tsx` (+) و`useFieldReview.ts` و`LocalRevoke.tsx` و`SuspendSource.tsx`: أثر الحفظ والسحب والتعليق.
- `alerts/`: `AlertsPage.tsx` و`AlertTable.tsx` و`AlertInspector.tsx` و`InspectorActions.tsx` و`ProblemBlock.tsx` و`useManualCheck.ts` و`alertView.ts`: القائمة وتفاصيلها. `AlertEditorPage.tsx` و`AlertEditor.tsx` و`EditorSettings.tsx` و`GroupShell.tsx` و`CardGroup.tsx` و`ConditionGroup.tsx` و`NumberPanel.tsx` و`NumberNow.tsx` و`alertDraft.ts` و`alertSentence.ts`: المحرر.
- `reports/`: `ReportsPage.tsx` و`ReportTable.tsx` و`ReportInspector.tsx` و`InspectorControls.tsx` و`ReportProblemBlock.tsx` و`ReportEditorPage.tsx` و`ReportEditor.tsx` و`ReportGroup.tsx` و`PeriodField.tsx` و`TimingGroup.tsx` و`ReportPreviewColumn.tsx` و`ReportMessagePage.tsx`: التقارير بالشكل نفسه.
- `querylog/`: `LogHeader.tsx` و`LogTabs.tsx` و`LogStates.tsx` و`FilterChip.tsx` و`CardsTable.tsx` و`GroupRow.tsx` و`GroupDetail.tsx` و`RunRow.tsx` و`RunDetail.tsx` و`RunStrip.tsx` و`StripBlock.tsx` و`marks.tsx` و`groupVerdict.ts` و`logWords.ts` و`runWords.ts`: سجل الاستعلامات.
- `identity/`: `NameStep.tsx` و`ShapeStep.tsx` و`Step.tsx` و`ColorField.tsx` و`LogoSlot.tsx` و`PageHead.tsx` و`PreviewBoard.tsx` و`PreviewFrame.tsx` و`TokenTable.tsx` و`ui.tsx`: الهوية، ومعاينتها بأجزاء اللوحة الحقيقية.
- `layouts/MetabaseLayoutsPage.tsx` و`LayoutReview.tsx`، و`links/PublicLinksPage.tsx` و`LinkRow.tsx`: تخطيطات Metabase والروابط العامة.

## البريد والملفات

- `features/mail/`: `MessageShell.tsx` و`EmailFrame.tsx` و`EmailPreview.tsx` و`StateNote.tsx` و`LeavePage.tsx` و`RecipientsPicker.tsx` و`RecipientRoster.tsx` و`DateValueEditor.tsx` و`CountSegments.tsx` و`alertText.ts` و`alertTime.ts`: معاينة الرسالة، وصفحة إيقافها، والمستلمون.
- `features/export/`: `ExportPanel.tsx` و`ReceiptStrip.tsx`.
- `features/export/pdf/`: `document.ts` و`cardDocument.ts` و`cards.ts` و`chrome.ts` و`geometry.ts` و`render.ts` و`fonts.ts` و`palette.ts` و`bodies.ts` و`figures.ts` (+) و`kpiBodies.ts` (+) و`trendBody.ts` (+) و`barBodies.ts` (+) و`tableBody.ts` (+) و`plots.ts` و`pie.ts` و`pieDetails.ts` و`riyal.ts` (بدل `riyal.tsx`): الملف المطبوع بشكل الشاشة، والأرقام بكل خاناتها.

## الخادم (`crates/bi-server/`)

- `src/identity/palette.rs`: لون المؤسسة على الأرضية الجديدة. `page_tests.rs` و`vector_tests.rs` و`src/routes/identity/tests.rs` و`tests/fixtures/identity_vectors.json`: قيم الاختبار تبعًا له.
- `src/routes/admin/fields/impact/channels.rs` و`channels/mail.rs` و`channels/assistant.rs`: سطر الأثر يحمل اسم التقرير أو التنبيه أو لوحة الرابط.
- `src/routes/admin/fields/impact/items.rs`: الدور الذي يعود بأقل مما كان له يُقال إنه يخسر.
- `src/routes/admin/fields/impact/tests.rs` و`channels/tests.rs`: اختبارات ذلك.
- `src/reports/rows.rs`: بطاقة رقم من عدة أعمدة تُرسل كلها بأسمائها. `src/reports/email/html.rs`: ملاحظة «أعمدة أخرى في اللوحة».

## الوثائق

- `DESIGN.md` و`docs/design/{alerts,builder,charts,field-access,field-preview,filter-values,navigation,rare-charts,roles,share,tabs}.md`: الشاشات كما هي الآن.
- `PROJECT_PLAN.md`: القرار، وما تغيّر من سطور العقد في القسمين 8 و9.
- `README.md` و`README.ar.md` و`docs/analytics.md` و`docs/analytics.ar.md` و`docs/deploy/{fields,fields-en,install,mcp,metabase,metabase-en}.md`: خطوات القواعد والصلاحيات بأسمائها الجديدة.
- `docs/tracks/fresh.md` و`docs/reports/fresh.md` و`docs/reports/fresh/`: المطلوب والتقرير.
