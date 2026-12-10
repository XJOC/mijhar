# تقرير إغلاق: perm-web

المسار: `track/perm-web`. الهدف (الخطة 2.32): دور واحد لكل شخص فيه كل الصلاحيات، في الواجهة. لا Rust، ولا مكتبة جديدة، ولا تغيير في الخادم.

## ما صار يعمل

* **صفحة واحدة "الأشخاص والصلاحيات"** بسطر واحد في القائمة الجانبية، وثلاثة عروض لكل منها عنوانه: `/settings/people` و`/settings/people/roles` و`/settings/people/folders`. محرر الدور في `/settings/people/roles/:id`. الروابط القديمة تحوّل إليها، و`?user=` القديم يصل إلى سطر الشخص.
* **الأشخاص:** دور واحد يُختار عند الإضافة (بلا قيمة مسبقة) ويُغيَّر من سطره مع "تراجع"، وتحته جملة ما يعطيه.
* **الأدوار:** "لا | يشاهد | يبني" للمجلدات، و"لا شيء | يستخدمها" للقواعد. دور المدير مقفل: "كل شيء". "مشاهد" دور عادي.
* **المجلدات:** تختار مجلداً فترى تحته الأدوار، ومستوى كل منها، ومن أي مجلد جاءت المنحة، وعدد أصحابه. طلبان فقط (`/admin/roles` والشجرة) مهما كثرت المجلدات.
* **من يبني** يضيف مجلداً من "جديد" وصفحة المجلد، ويسمّي ويرتّب وينقل ويحذف الفارغ تحت ما يبني فيه. لا مشروع جديد، ولا تغيير للمجلد الممنوح. النقل المقفل يظهر بجملة.
* **SQL لمن يستخدم القاعدة:** محرر SQL، ومصدر الصفوف، و"تحرير SQL" من بطاقة المنشئ، والعمود المحسوب، واستعلام قيم الفلتر. وعلى قاعدة لا يستخدمها: العرض وحده بجملة.

## ما أُصلح أولاً (إتلاف البيانات)

كل بند كُتب له اختبار فشل قبل إصلاحه (`features/editor/cardPayload.test.ts`)، ثم جُرِّب على خادم حي وقُرئت النتيجة بحساب المدير.

1. حفظ من يستخدم القاعدة كان يرسل `rows_sql: null` فيحذف مصدر الصفوف. صار يعيده كما وصله، ومنه تغيير العرض والارتفاع من قائمة البطاقات.
2. وكان يرسل `sql_query` فارغاً على بطاقة SQL (`422`)، وكان تغيير الحجم من القائمة يرسل SQL بطاقة المنشئ (`403`). صار SQL البطاقة يعود كما وصل، وبطاقة المنشئ بلا `sql_query`.
3. استعلام قيم الفلتر على قاعدة يستخدمها كان مقفلاً عليه. صار له، وغيره يرسل الفلتر بلا `values_query`.
4. المعاينة كانت ترسل `widget_id` (`422`). حُذف.

## انحرافات واختيارات

1. **الجملة لا تسمّي القاعدة اللازمة.** المسار يطلب جملة تسمّيها، والخادم لا يرسل لمن لا يستخدم القاعدة اسمها (الشجرة تحمل المستخدَمة وحدها، واللوحة تحمل رقمها فقط). الجملة تقول: "تقرأ قاعدة بيانات لا يستخدمها دورك". إصلاحه حقل في الخادم، مثل `database_name` على البطاقة لمن يبني. لم ألمس `crates/`.
2. **على لوحة فيها SQL من قاعدة لا يستخدمها** تُقفل كل فلاترها المحفوظة، ولو كان استعلام قيمها على قاعدة يستخدمها. هذا قفل الخادم (`filters_locked`)، والشاشة تقول السبب. قد يستغربه المالك على لوحة تجمع قاعدتين.
3. **قائمة "…" لمجلد في صفحة الأب** كانت تُقص عند بداية الصفحة (موجود قبل هذا المسار للمدير). صار من يبني يعتمد عليها فأصلحتها بخاصية واحدة في `RowMenu`.
4. اقتراح القيم في المنشئ: المدير بـSQL، وغيره بالتعريف كما في العقد (القسم 8).
5. حد الأدوار على الشاشة صار 500 كالخادم، والعدّاد يعرض العدد وحده بلا "من".

## اختبارات حُذفت أو تغيّر معناها، بسببها

**أُلغيت المنح الشخصية (2.32)، فحُذفت شاشاتها واختباراتها:**
* `permissionInput.test.ts`: `keeps folders and databases apart`، و`reads what was added as grants to view and to browse`، و`reads a whole number and nothing else`.
* `personAccess.test.ts`: `holds the granted folders and those above them, nothing under a grant`، و`says which grant is the role and which was added`، و`marks an addition the role already covers, and where from`، و`names the folder that grants it, and whether the role does`، و`says a folder is named only, or not seen at all`، و`puts what is seen first and counts the rest`، و`a seen folder is fixed in the picker and its children are not offered`، و`only the highest of the chosen folders are added`.
* `grants.test.ts`: `a person has the stronger of their role and their own grants` (حُذفت `combined`).

**تغيّر العقد فأُعيدت كتابتها:**
* `userInput.test.ts`: دور واحد برقمه بدل `role` و`role_id` ودور مكتوب.
* `builderRoles.test.tsx`: "من ليس مديراً لا يكتب SQL" صارت "يكتبه على ما يستخدمه دوره". انتقل اختبار `cardAccess` واختبار `withoutSql` إلى `cardPayload.test.ts`.
* `roleName.test.ts`: "مشاهد" و`viewer` لم يعودا اسمين محجوزين.
* `sentence.test.ts` و`losses.test.ts`: "يتصفح" صارت "يستخدم".
* `roles.test.tsx` و`newChoices.test.ts`: من يبني ينشئ المجلدات.

## ما تغيّر، ملفاً ملفاً

كل المسارات تحت `frontend/src/` ما لم يُذكر غير ذلك.

### الأشخاص والصلاحيات
* `features/admin/access/AccessPage.tsx` (جديد): رأس الصفحة وعروضها الثلاثة.
* `features/admin/access/FoldersPage.tsx` (جديد): شجرة المجلدات وأحوالها الأربعة.
* `features/admin/access/FolderRoles.tsx` (جديد): الأدوار تحت المجلد المختار.
* `features/admin/access/rolesOfFolder.ts` واختباره (جديدان): من يرى المجلد ومن أين.
* `features/admin/access/folderRows.ts` واختباره (جديدان): ما يظهر من الشجرة طيّاً وبحثاً.
* `features/admin/access/lazyRoute.tsx` (جديد): كل شاشات الصفحة أجزاء تُحمَّل حين تُفتح.
* `features/admin/users/UsersPage.tsx`: أول العروض، من قراءة واحدة للأدوار والشجرة والأشخاص.
* `features/admin/users/{NewUserForm,RoleCell,RoleSelect,RoleGives,UserRow}.tsx`: دور واحد وجملته.
* `features/admin/users/roleSentences.ts` (جديد): جملة كل دور، تُحسب مرة للشاشة.
* `features/admin/users/userInput.ts` واختباره: `role_id` وحده.
* `features/admin/roles/RolesPage.tsx` و`RoleListRow.tsx`: دور المدير وحده في "جاهزة"، والعناوين الجديدة.
* `features/admin/roles/RoleEditorPage.tsx`: دور المدير مقفل.
* `features/admin/roles/RoleEditor.tsx` و`RoleTrail.tsx` (جديد): العناوين والمسار إلى الصفحة.
* `features/admin/roles/SideColumn.tsx`: "لا شيء | يستخدمها"، وما يقدر عليه من يبني.
* `features/admin/roles/{FolderName,PersonMark,SentenceStrip}.tsx`: اسم المجلد يصير زراً حيث يُختار، وحُذف ما كان لشاشة الشخص.
* `features/admin/roles/LevelWord.tsx` (جديد): من ملف الوسوم المحذوف.
* `features/admin/roles/{roleName,sentence,grants}.ts` واختباراتها: اسم دور المدير، و"يستخدم"، وحذف `combined`.
* `features/admin/roles/BrowseSwitch.tsx` و`lazyRoute.tsx` (حُذفا).
* `features/admin/permissions/` (حُذف المجلد كله: 13 ملفاً).
* `features/admin/adminQueries.ts` و`features/admin/projects/ProjectPage.tsx`: لا طلبات منح شخصية.

### البطاقات واللوحات
* `features/editor/cardAccess.ts` و`useBuilderCard.ts`: ثلاث درجات: المدير، ومن يستخدم القاعدة، والعرض وحده.
* `features/editor/widgetInput.ts`: `sentCard`، مكان واحد لما يُرسل من البطاقة.
* `features/editor/cardPayload.test.ts` (جديد).
* `features/editor/{useCardDraft,useBuilderPreview}.ts`: الحفظ والمعاينة بالقواعد الجديدة.
* `features/editor/{CardList,WidgetRow}.tsx`: تغيير الحجم والترتيب بالقواعد نفسها، ووسم "قاعدة خارج دورك".
* `features/editor/{WidgetEditor,WidgetEditorPage,SettingsColumn,PreviewArea,PreviewCard,BuilderSide,BuilderQueryPanel,RunBar}.tsx`: SQL ومصدر الصفوف لمن يستخدم القاعدة.
* `features/editor/{filterInput,useFilterDrafts}.ts` و`{FiltersSection,FilterRow,ValuesSource,ValuesQueryEditor}.tsx`: استعلام القيم على القواعد المستخدمة.
* `features/editor/{builderRoles,ValuesQueryEditor}.test.tsx`: على العقد الجديد.
* `features/builder/{BuilderContext,QuestionPanel,StepData}.tsx` و`useValueSuggestions.ts` واختبار `QuestionPanel`: العمود المحسوب لمن يستخدم القاعدة.
* `features/dashboards/{DashboardContent,TabNotices,ValueListFilter,ValueListPanel,ValueNotes}.tsx`: سؤال عن `can_build` والقاعدة بدل `role`.

### المجلدات لمن يبني
* `features/workspace/treeModel.ts`: `managesFolder`.
* `features/browse/{editing.ts,EditingScope.tsx}`: ما يُفتح له من التغييرات.
* `features/browse/{folderMenu.ts,moveModel.ts}`: قائمة المجلد، ووجهة النقل.
* `features/browse/{FolderHead,FolderBody,FolderGroup,MoveHost,MoveDialog,RowMenu}.tsx`: الأزرار والنقل وجملة القفل.
* `features/browse/useBrowseActions.ts`: حذف مجلد يحدّث الأدوار.
* `features/create/{newChoices,newItems}.ts` و`CreateDialog.tsx`: "مجلد جديد" لمن يبني.
* `features/browse/roles.test.tsx` و`features/create/newChoices.test.ts`.

### التنقل والأنواع والنصوص
* `App.tsx`: مسارات الصفحة الواحدة.
* `api/{types,roleTypes}.ts`: `role_id` و`is_admin`، وحذف أنواع المنح الشخصية.
* `features/workspace/{settingsPages,legacyRoutes,lazyPages}.ts*` واختباراتها و`SettingsGroup.test.tsx`: سطر واحد وتحويل القديم.
* `features/workspace/AccountMenu.tsx`: اسم دور الشخص.
* `features/mail/{RecipientsPicker.test.tsx,recipients.test.ts}`: `role_id` رقم.
* `i18n/{ar,en}.json` و`reservedRoleNames.ts`: النصوص الجديدة، وحُذف ما لم يعد يُقرأ.
* `README.md` و`SECURITY.md` و`PRODUCT.md`: سطر الأدوار ومن يكتب SQL.

## الأداء

* الحزمة الأولى (JS وCSS التي يحمّلها `index.html`): قبل 571,882 بايتاً (171,592 مضغوطة)، وبعد 571,658 (171,744). لا فرق يُذكر.
* أجزاء الصفحة: `AccessPage` 1.1 KB، و`UsersPage` 11.3، و`RolesPage` 9.5، و`FoldersPage` 5.9، و`RoleEditorPage` 24.0 (كان مع شاشة الصلاحيات 19.2 + 19.3).
* لا طلب لكل مجلد أو شخص. الأشخاص: ثلاثة طلبات. المجلدات: طلبان.

## الفحوص

| الفحص | النتيجة |
| --- | --- |
| `just check` | نجح في المرة الثانية: `check-rules`، و`fmt`، و`clippy -D warnings`، و1618 اختبار Rust، و`typecheck` و`lint`، و1913 اختبار واجهة، و`build` |
| `just mem` | لم يُشغَّل: لا تغيير في مسار الاستعلام |
| `just test-db` | لم يُشغَّل: المحرك لم يتغير |

* **المرة الأولى فشل اختبار Rust واحد** هذا المسار لا يمسه: `bi-server/tests/public_links.rs`، اختبار `cancelling_a_link_stops_a_card_even_with_its_result_in_the_cache` (`Disconnected`). مرّ ثلاث مرات وحده، ثم مرّ الفحص كله. يبدو توقيتاً تحت الحمل (كان مسار آخر يبني ويشغّل حاويات). يستحق نظرة من صاحب الخادم.
* بُني Rust في المجلد المشترك بلا معلومات تنقيح (`CARGO_PROFILE_DEV_DEBUG=0`) لضيق القرص.

## التشغيل الحي

خادم على 8272 بمخزن مؤقت جديد، وMySQL 8.4 مؤقتة على 33612 بقاعدتين ومستخدم قراءة لكل منهما، وVite على 5311. دوران يبنيان: "قسم المبيعات" يستخدم قاعدة المتجر، و"منسق اللوحات" لا يستخدم أي قاعدة. كل ما يلي نجح من الشاشة وقُرئ بحساب المدير:

* حفظ بطاقة SQL وبطاقة منشئ وتغيير الحجم من القائمة: SQL ومصدر الصفوف والسؤال كما كانت، بالدورين.
* حفظ فلتر قيمه من استعلام ومعاينة قيمه، وحفظ وصف اللوحة ممن لا يستخدم القاعدة: الاستعلام باقٍ.
* "تحرير SQL" من بطاقة منشئ ثم تشغيلها.
* مجلد جديد، وتسمية، وترتيب، ونقل، وحذف. ونقل مجلد فيه لوحة برابط عام: جملة القفل.
* تغيير دور شخص و"تراجع"، وإضافة شخص، وحفظ قاعدة "يستخدمها" ثم "لا شيء".
* الروابط القديمة السبعة تصل، ولا خطأ في الصفحة ولا طلب مرفوض إلا `403` المتوقع للنقل المقفل.

الصور في `docs/reports/perm-web/` (31 صورة، 1440 و390 بالوضعين).

## أسئلة مفتوحة

1. اسم القاعدة في جملة "العرض وحده" (البند 1 أعلاه): هل يرسله الخادم؟
2. `DESIGN.md` (قسم Roles) و`docs/design/roles.md` و`roles-comp.html` ما زالت تصف الصفحات الثلاث والمنح الشخصية. خارج حدود ملفاتي.
3. `README.md` تحت "What is in 1.0.0" أبقيت فيه وصف 1.0.0 وأضفت جملة تقول إن الإصدار 2 يستبدله.
