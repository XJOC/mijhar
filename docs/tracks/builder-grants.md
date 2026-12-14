# فصل المنشئ عن SQL وإصدار ٢٫٧٫٠

اعتمد المالك التنفيذ والنشر وتحديث الإصدار. اعتمد المدير الملفات أدناه قبل التنفيذ. يبقى دور واحد للشخص، ويختار المدير مستوى مستقلًا لكل قاعدة. تستمر المنح السابقة، وتبقى الإدارة كاملة. تتاح الجداول فقط في المستوى الأوسط على مصدر لا يدعم المنشئ. نصوص SQL اليدوية ومصادر الصفوف والقيم والتعبيرات الحرة تتطلب المستوى الأعلى. لا تغيير في حسابات المستخدمين أو الدخول. يشمل الإصدار ما استقر في الفرع الرئيسي دون الفروع الخاصة.

## حدود العمل

تُنفّذ الملفات على شرائح صغيرة. أسماء الملفات في كل بند نسبةً إلى المجلد المذكور، والأقواس تجمع الملفات في مجلد واحد.

- التخزين في `crates/bi-store` ضمن `migrations/023_builder_grants.sql` و`src/{models.rs,repos/permissions.rs,repos/roles.rs}`، والاختبارات `tests/{role_common/mod.rs,role_permissions.rs,roles_migration.rs,roles_only_migration.rs,sign_in_accounts.rs,builder_grants.rs}`.
- قواعد الخادم في `crates/bi-server/src` ضمن `rbac.rs` و`rbac/locks.rs` و`test_support/{roles.rs,fixtures.rs}` و`routes/{workspace.rs,build.rs,preview.rs,questions.rs,dashboards.rs,build_tests/mod.rs,build_tests/builder_grants.rs}`.
- تطبيق الحقوق في `crates/bi-server/src/routes/admin` ضمن `dashboards.rs` و`draft_import.rs` و`questions.rs` و`widgets.rs` و`widgets/{build.rs,body.rs,place.rs,save.rs}`.
- الأنواع والنصوص في `frontend/src` ضمن `api/{roleTypes.ts,types.ts}` و`i18n/{ar.json,en.json}`.
- شاشة الدور في `frontend/src/features/admin` ضمن `roles/{grants.ts,grants.test.ts,testTree.ts,useRoleDraft.ts,RoleEditor.tsx,SideColumn.tsx,losses.ts,losses.test.ts,sentence.ts,sentence.test.ts}` و`users/{PersonAccess.tsx,PersonAccess.test.tsx}`.
- إنشاء السؤال والبطاقة في `frontend/src/features` ضمن `create/{NewButton.tsx,newItems.ts,newChoices.ts,newChoices.test.ts}` و`workspace/data/DatabasePage.tsx` و`questions/{QuestionHeader.tsx,access.ts,AddQuestionDialog.tsx,DraftPreview.tsx}` و`builder/{QuestionPanel.tsx,BuilderContext.tsx,StepData.tsx,Panels.tsx}`.
- محرر `frontend/src/features/editor` ضمن `cardAccess.ts` و`cardAccess.test.ts` و`useBuilderCard.ts` و`useCardDraft.ts` و`widgetInput.ts` و`cardPayload.test.ts` و`WidgetEditorPage.tsx` و`NewCardFromTablePage.tsx` و`QuestionEditorPage.tsx` و`QuestionEditor.tsx` و`CardEditor.tsx` و`WidgetEditor.tsx` و`BuilderSide.tsx` و`BuilderQueryPanel.tsx` و`BuilderQueryPanel.test.tsx` و`SourceTabs.tsx` و`SettingsColumn.tsx` و`FiltersSection.tsx` و`QuestionFilters.tsx` و`useFilterDrafts.ts` و`ValuesQueryEditor.tsx` و`FilterWorkbench.tsx` و`PreviewArea.tsx` و`AddCardMenu.tsx` و`CardList.tsx`.
- التوثيق والإصدار في الجذر ضمن `PROJECT_PLAN.md` و`DESIGN.md` و`PRODUCT.md` و`README.md` و`README.ar.md` و`Cargo.toml` (رقم الإصدار المعتمد فقط) و`Cargo.lock` و`docs/releases/v2.7.0.md` و`docs/tracks/builder-grants.md` و`docs/reports/builder-grants.md`.

التحقق ببيانات مصطنعة ومخزن معزول على ٥٤٩٧، واختبارات للأدوار والترقية والواجهة و`just check` و`just mem` على ١٨٥٩٧. نحتفظ ببيانات التشغيل خارج المسار. بعد الدمج يراجع المدير محتوى الإصدار ويرفع الفرع والوسم ويتابع الحزم.
