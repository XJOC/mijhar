# تقرير الإغلاق: مسار server-admin

الشرائح الست اكتملت، كل شريحة في commit. الأشكال كلها مكتوبة في القسم 8 من `PROJECT_PLAN.md` قبل الكود.

**لم يُدمج المسار في `main` بعد، و`main` نفسه مكسور:**
* بعد آخر `git merge main` وصل فحص `error-codes`، ففشل بسبب رمزين بلا ترجمة: `invalid_input` و`project_permission_required`. بموافقة المالك أضفت سطريهما في `frontend/src/i18n/ar.json`، وهو استثناء من حدود المسار، فنجح `check-rules`.
* بعدها فشل `npm run typecheck`، وهو يفشل على `main` نفسه: `src/api/queryClient.ts` و`src/features/auth/LogoutButton.tsx` يستوردان `src/api/session.ts`، والملف لم يدخل git. هو موجود غير متتبَّع (`??`) في `../mijhar-wt/web-errors`، ودخل `main` من commit `d8926d5` بدونه. لم ألمسه لأنه ملف مسار آخر.
* الدمج ينتظر وصول `session.ts` إلى `main`. بعدها: `git merge main`، ثم `just check`، ثم `merge --ff-only`.

## المسارات المبنية (تحت `/api/v1`)

| المسار | الصلاحية |
|---|---|
| `GET /workspace/tree` | مستخدم |
| `GET /dashboards/{id}` | المجلد (و`sql_query` للمدير فقط) |
| `GET`, `POST /admin/users`، و`PUT /admin/users/{id}` | مدير |
| `GET`, `POST /admin/projects`، و`PUT`, `DELETE /admin/projects/{id}` | مدير |
| `GET /admin/folders?project_id=`، و`POST /admin/folders`، و`PUT`, `DELETE /admin/folders/{id}` | مدير |
| `GET /admin/permissions?user_id=` | مدير |
| `POST /admin/permissions/projects`، و`PUT`, `DELETE /admin/permissions/projects/{user_id}/{project_id}` | مدير |
| `POST /admin/permissions/folders`، و`DELETE /admin/permissions/folders/{user_id}/{folder_id}` | مدير |
| `POST /admin/dashboards`، و`PUT`, `DELETE /admin/dashboards/{id}` | مدير |
| `POST /admin/widgets`، و`PUT`, `DELETE /admin/widgets/{id}` | مدير |

## الملفات
* `PROJECT_PLAN.md`: أشكال الطلب والرد في فقرة "أشكال مشتركة" بالقسم 8 فقط.
* `frontend/src/i18n/ar.json`: مفتاحا `errors.invalid_input` و`errors.project_permission_required` فقط، بموافقة المالك.
* `crates/bi-store/src/repos/projects.rs`: أضفت `projects::get` بالمعرّف (بعد أن سمح ملف المسار بذلك).
* `crates/bi-store/src/repos/folders.rs`: أضفت `folders::get` بالمعرّف.
* `crates/bi-store/tests/projects_folders.rs`: اختبار للدالتين، ومنه حالة `NotFound`.
* `crates/bi-server/src/error.rs`: أضفت `InvalidInput` (422 `invalid_input`)، و`SourceKindUnsupported` (422)، و`Conflict` (409 `conflict`)، و`ProjectPermissionRequired` (409 `project_permission_required`).
* `crates/bi-server/src/auth/session.rs`: المستخرج `AdminUser`، وهو فحص المدير الوحيد لكل `/admin/*`.
* `crates/bi-server/src/auth/mod.rs`: `RoleName` بـserde للدور في الطلب والرد. صار `/auth/me` يستعمله بدل `role_name`، والشكل لم يتغير.
* `crates/bi-server/src/rbac.rs`: أضفت `can_see_project` (المشروع المعطّل مخفي عن غير المدير) و`has_project_grant`، وأزلت `expect(dead_code)`.
* `crates/bi-server/src/routes/input.rs` (جديد): `JsonBody` و`QueryParams` و`PathParams`. كل دخل لا يصح يصير 422 `invalid_input` عبر `AppError`، بدل رد axum النصي.
* `crates/bi-server/src/routes/mod.rs`: ربط `/admin` و`/workspace/tree` و`/dashboards/{id}`.
* `crates/bi-server/src/routes/admin/mod.rs` (جديد): موجّه الإدارة، واختبار يمر على كل مساراتها (403 لـ`viewer` و401 بلا جلسة).
* `crates/bi-server/src/routes/admin/{users,projects,folders,permissions,dashboards,widgets}.rs` (جديدة): ملف لكل مجموعة، وتحويل الصف إلى الرد في مكان واحد لكل كيان.
* `crates/bi-server/src/routes/workspace.rs` (جديد): الشجرة.
* `crates/bi-server/src/routes/dashboards.rs` (جديد): اللوحة وبطاقاتها، ويستعمل `DashboardBody` و`WidgetBody` من ملفات الإدارة.
* `crates/bi-server/src/test_support.rs`: الدالتان `api_request` و`call`، والوحدة `fixtures` (مشروع ومجلد ولوحة وبطاقة).

## بوابة الجودة

نجح الجدول أدناه كاملاً قبل آخر دمج من `main`. بعد الدمج وإضافة الترجمة: `check-rules` وfmt وclippy واختبارات Rust و`npm run lint` تنجح. أما `npm run typecheck` و`npm run build` فيفشلان بسبب `session.ts` الناقص من `main`.

| الفحص | النتيجة |
|---|---|
| `scripts/check-rules.sh` (والاختبار الذاتي) | نجح |
| `cargo fmt --check` | نجح |
| `cargo clippy --workspace --all-targets -D warnings` | نجح |
| `cargo test --workspace` | نجح (`bi-server` وحده 88 اختباراً) |
| `npm run typecheck` | نجح |
| `npm run lint` | نجح |
| `npm run build` | نجح |
| `just mem 5` | نجح: 10.7 MB بعد الهدوء (على macOS، فالرقم يدل على الاتجاه فقط) |

أكبر ملف كود هو `routes/admin/projects.rs`، وجزؤه غير الاختباري تحت 200 سطر.

## افتراضات وأسئلة مفتوحة
1. **ترجمة الرمزين أُضيفت بموافقة المالك:** "بعض الحقول غير صحيحة، راجعها وأعد المحاولة"، و"امنح المستخدم صلاحية على المشروع أولاً، ثم على المجلد". الرموز الأخرى (`conflict` و`not_found` و`source_kind_unsupported`) مترجمة أصلاً في `main`.
2. **لا `DELETE` للمستخدم:** `bi-store` لا يحذف المستخدمين، والتعطيل بـ`is_active` يسقط جلساته فوراً. ولا مسار لفك ربط OIDC بعد ("لا يُعاد ربطه إلا من المدير" في القسم 7): يحتاج دالة في `bi-store` ومساراً، ولم يطلبه ملف المسار.
3. **`PUT /admin/users/{id}`:** يغيّر `role` و`is_active` فقط، لأن `users::update` لا يغيّر الاسم.
4. **النقل غير مدعوم:** المجلد لا ينتقل بين المشاريع، ولا اللوحة بين المجلدات، ولا البطاقة بين اللوحات، لأن دوال `update` في `bi-store` لا تنقل. لذلك لا يحمل جسم `PUT` الحقل الأب.
5. **لا قائمة إدارية للوحات والبطاقات:** القائمة من `/workspace/tree` و`GET /dashboards/{id}` (المدير يرى فيها كل شيء ومعه `sql_query`)، حتى لا يوجد مساران بالمعنى نفسه.
6. **`kind`:** يُفحص في `bi-server` مقابل قائمة ثابتة `["mysql"]` في `routes/admin/projects.rs`، لأن `bi-server` لا يعتمد على `bi-engine` في هذا المسار. حين يربطه `server-query`، الأفضل أن تحل محلها قراءة `SourceKind`. `EngineError::SourceKindUnsupported` يستعمل الرمز نفسه.
7. **إبطال الـpool** عند تعديل المشروع أو تعطيله، و`POST /admin/projects/{id}/test`: لم يُبنيا، فهما في مسار `server-query` حسب ملف المسار.
8. **منح مجلد لمستخدم غير موجود:** يرد 409 `project_permission_required` لا 404، لأن صلاحياته فارغة. يُصلح بـ`users::get` إن أردت 404.
9. **`AdminUser` يأتي أول معامل في كل دالة إدارة:** فيُرفض `viewer` بـ403 قبل قراءة المسار أو الجسم. الاختبار يرسل جسماً فارغاً ليتحقق من هذا.
10. **حدث أثناء العمل:** بعد الشريحة 4 تغيّر ملف المسار ليسمح بدوال `get` في `bi-store`. كنت قد كتبت حلاً مؤقتاً (`lookup.rs` يمر على المشاريع)، فحذفته واستعملت `projects::get` و`folders::get`.

لم أحذف الـworktree `../mijhar-wt/server-admin` ولا `target/` الخاص به، وتركتهما لك بعد مراجعة `main`.
