# تقرير مسار ui-notes: ملاحظات المالك على القائمة والإعدادات والتصفح

2026-12-10. مسار واجهة فقط: لا Rust، ولا تغيير في قاعدة التخزين ولا في شكل أي طلب، ولا مكتبة جديدة.

## ما صار

1. **سهم المشاريع والمجلدات** يظهر على كل صف فيه مجلدات أو لوحات، وفتحه يعرض المجلدات ثم اللوحات. المفتوح تلقائياً هو الطريق إلى اللوحة المفتوحة، وفي صفحة المجلد ما فوقه فقط. مع مشروع واحد تختفي لوحاته الجذرية من القائمة وأنت في صفحته.
2. **«عام» و«الهوية»** صارتا صفحة «الهوية والمظهر»، و«شكل البطاقات» خطوتها الخامسة بنفس «حفظ» و«إلغاء». العناوين القديمة تصل إليها.
3. **«قواعد البيانات»** رابط واحد في القائمة إلى `/data`، وهي صفحة جديدة بشبكة القواعد. لا قواعد ولا جداول في القائمة. بند الإعدادات صار «اتصالات قواعد البيانات».
4. **الرئيسية وصفحات المجلدات و`/data` و`/data/:id`** تتبع شكل البطاقات المحفوظ.
5. **النص القديم** في `report.fix.database` صُحح، ومعه تلميح اسم القاعدة الذي كان يقول إنه يظهر في القائمة الجانبية.

## الملفات

| الملف | ما تغيّر |
|---|---|
| `workspace/FolderBranch.tsx` | السهم لكل صف له محتوى، واللوحات بعد المجلدات |
| `workspace/ProjectsTree.tsx` | صفحة المجلد لا تفتح المجلد نفسه |
| `workspace/treeModel.ts` | قاعدة `seesDatabases` وحذف ما لم يعد يُستعمل |
| `workspace/Sidebar.tsx` | الرابط الواحد بدل شجرة البيانات |
| `workspace/DatabasesLink.tsx` | جديد: رابط «قواعد البيانات» وحالته في الصفحات التابعة |
| `workspace/navStyles.ts` | صنف صف القسم |
| `workspace/DataTree.tsx`، `OpenTables.tsx`، `data/DataEntry.tsx` | حُذفت |
| `workspace/DataGuard.tsx` | المدير يمر ولو بلا قواعد |
| `workspace/data/DatabasesPage.tsx` | جديد: صفحة `/data` بحالاتها الأربع |
| `workspace/data/DatabasePage.tsx`، `DataCrumbs.tsx` | المسار يرجع إلى `/data`، والشبكة تتبع الشكل |
| `workspace/data/grids.ts` | `useGridShape`: المكان الواحد لشبكة التصفح وخليتها |
| `workspace/data/TableCell.tsx`، `dataModel.ts` | الخلية تأخذ صنفها من الشبكة، و`byName` انتقلت إليه وحُذف `entryDatabase` |
| `workspace/currentProject.ts` | حُذف حقل `table` الذي لم يعد له قارئ |
| `workspace/useDrawer.ts`، `useRevealCurrent.ts` | يجدان العنصر الحالي ولو كان قسماً |
| `workspace/settingsPages.ts`، `SettingsGroup.tsx`، `legacyRoutes.ts`، `lazyPages.tsx`، `App.tsx` | البند الواحد والمسارات و`/data` |
| `browse/HomeRecent.tsx`، `DashboardTile.tsx`، `FolderGroup.tsx`، `MapParts.tsx` | تتبع شكل البطاقات مع هياكل التحميل |
| `settings/GeneralPage.tsx` | حُذف |
| `admin/identity/ShapeStep.tsx` | جديد: خطوة «شكل البطاقات» |
| `admin/identity/draft.ts`، `useIdentityDraft.ts` | الشكل ضمن المسودة، والعودة إلى هوية مجهر لا تمسه |
| `admin/identity/save.ts`، `useSaveIdentity.ts` | `PUT /admin/settings` حين يتغير الشكل فقط |
| `admin/identity/StepColumn.tsx`، `ChartStep.tsx`، `ui.tsx`، `stepText.ts` | خمس خطوات، وبلاطة اختيار مشتركة |
| `admin/identity/IdentityPage.tsx`، `IdentityEditor.tsx`، `PageHead.tsx` | تنتظر الشكل المحفوظ، والزر «حفظ» |
| `admin/identity/PreviewStage.tsx`، `PreviewFrame.tsx`، `PreviewBoard.tsx` | المعاينة بالشكل المختار |
| `i18n/ar.json`، `en.json` | النصوص |
| `DESIGN.md` | القائمة وصفحة `/data` وشبكات التصفح وإعدادات الهوية |
| الاختبارات | جديدة: `DatabasesLink`، `DatabasesPage`، `grids`، `IdentityPage`. محدّثة: الشجرة والمسارات والمسودة والحفظ. حُذف `DataTree.test` مع سلوكه |

## الفحوص (بعد `git merge main`)

| الفحص | النتيجة |
|---|---|
| `just check` | نجح: check-rules وfmt وclippy `-D warnings`، و1611 اختبار Rust، و1903 اختبارات واجهة في 248 ملفاً، وtypecheck وlint وbuild |
| `just mem` و`just test-db` | لم يُشغَّلا: لا Rust ولا مسار استعلام |
| كاشف impeccable | بلا ملاحظات على المكوّنات المعدّلة، وهو فحص نصي فقط لا يقيس التباين ولا أحجام الخط |

## حجم الحزمة الأولى

كل ما يرجع إليه `index.html` من JS وCSS ومعه ملف العربية.

| | قبل | بعد | الفرق |
|---|---|---|---|
| بلا ضغط | 754,574 بايت | 752,525 بايت | -2,049 |
| gzip | 216,438 بايت | 214,351 بايت | -2,087 |

## التحقق الحي

خادم على 8251 بمخزن مؤقت، وVite على 5291، وMariaDB 11.4 مؤقتة على 33582 بجداول وأسماء مختلقة. حُذفت كلها بعد التصوير، ولم يُلمس المنفذ 8080 ولا بيانات التجربة.

تحققت من: حفظ الشكل وحده يرسل `PUT /admin/settings` وحده، وفشله بعد نجاح الهوية يعرض رسالة الفشل الجزئي ثم تعيد المحاولة إرسال الشكل وحده، والعودة إلى هوية مجهر تبقي الشكل المختار، و`/settings` و`/settings/general` و`/admin` تصل إلى الهوية، وطلب `/data` ممن لا قاعدة له يعيده إلى الرئيسية، والمشاهد لا يرى زر الاتصالات. وبالعين: 1440 و390، والفاتح، والإنجليزية. لم أجرّب Safari ولا Firefox ولا قارئ شاشة.

## قرارات لم ينص عليها الملف

* زر «حفظ الهوية» صار «حفظ»، لأن الصفحة تحفظ الشكل أيضاً. وعُدّل معه وصف الصفحة ورسالة فشل الحفظ.
* تغيير الشكل وحده لا يرسل `PUT /admin/identity`. ويُحفظ الشكل بعد الهوية: إن رُفضت الهوية لم يُرسل، والرسالة «لم يتغير شيء».
* رابط «قواعد البيانات» يبقى مظللاً في صفحة القاعدة وصفحة الجدول (`aria-current="true"`).
* خطوة الشكل تُعلَّم منجزة حين يكون الشكل «منفصلة».

## أسئلة مفتوحة وملاحظات

* بحسب القاعدة 1: من كان في لوحة داخل مجلد ثم ضغط اسم المجلد، ينطوي صف المجلد في القائمة لأن صفحته تعرض ما فيه. إن بدا هذا غريباً فالبديل إبقاء ما كان مفتوحاً.
* قبل وصول `GET /settings` في أول تحميل تُرسم الشبكة «متلاصقة» (سلوك اللوحات نفسه). لم أفحص أثر ذلك على شبكة بطيئة.
* `docs/design/navigation.md` و`identity-comp.html` ما زالا يصفان الشكل القديم، وهما خارج ملفات المسار.

## الصور (`docs/reports/ui-notes/`)

`admin-1440-home-seamed` و`admin-1440-home-spaced`، و`admin-1440-folder-sidebar`، و`admin-1440-databases` (ومعها `-light` و`-empty`) و`admin-1440-database`، و`viewer-1440-databases`، و`admin-1440-identity-shape` (ومعها `-partial` و`-en`)، و`admin-390-drawer` و`admin-390-databases` و`admin-390-identity-shape`.
