# تقرير الإغلاق: مسار store

دُمج الفرع `track/store` في `main` (الـcommit `0046ab4`). `just check` نجح في الـworktree قبل الدمج.

## الـcommits (5)
1. `291270d` المخطط والاتصال والـmigrations.
2. `fc1823a` إصلاح: `unwrap` كان في دالة اختبار مشتركة فرفضه clippy. فشل clippy لم يظهر بسبب الـpipe فدخل الـcommit الأول، وهذا الـcommit يصلحه.
3. `03af1be` المستخدمون والجلسات.
4. `5d75bdc` المشاريع والمجلدات والصلاحيات.
5. `1da9350` التنظيف.

## ما تغيّر، ملفاً ملفاً
| الملف | التغيير |
| --- | --- |
| `Cargo.toml` | سطران جديدان فقط: `sqlx` و`tempfile`. لم يُعدَّل سطر موجود |
| `Cargo.lock` | إضافات فقط. تحققت أن نسخة أي مكتبة موجودة لم تتغير |
| `crates/bi-store/Cargo.toml` | `sqlx` و`thiserror`، و`tempfile` و`tokio` للاختبارات |
| `migrations/001_init.sql` | منسوخ آلياً من كتلة SQL في القسم 6، حرفياً |
| `src/db.rs` | `open(path)`: pool بحد 4 اتصالات، وعند فتح كل اتصال `foreign_keys` و`WAL` و`cache_size=-1024`، ثم تشغيل الـmigrations |
| `src/error.rs` | `StoreError` مع `code()` ثابت، وتحويل أخطاء `sqlx` في مكان واحد |
| `src/models.rs` | كل جدول وstruct تحويله، وأيضاً `ActiveSession` و`UserPermissions` |
| `src/repos/users.rs` | إنشاء، وبحث بالبريد، وبحث بـOIDC، وربط `sub`، وقائمة، وتعديل الدور والتفعيل |
| `src/repos/sessions.rs` | إنشاء، وقراءة الجلسة السارية لمستخدم نشط، وحذف |
| `src/repos/projects.rs` و`folders.rs` | إنشاء وتعديل وقائمة وحذف، والحذف يعيد `not_empty` إن كان للسجل أبناء |
| `src/repos/permissions.rs` | منح صلاحية المشروع وتعديلها وحذفها، والحذف يحذف صلاحيات المجلدات في المعاملة نفسها. ومنح صلاحية المجلد وحذفها، وقراءة صلاحيات مستخدم |
| `src/repos/cleanup.rs` | حذف الجلسات المنتهية، وحذف السجلات الأقدم من 90 يوماً |
| `tests/*.rs` (6 ملفات) | 20 اختباراً، كلها على قاعدة مؤقتة عبر `tempfile` |

أكبر ملف كود غير اختبار 111 سطراً، وأطول دالة أقل من 40 سطراً.

## نتيجة الفحوص (البند د)
* `cargo fmt --check`: نجح.
* `cargo clippy -D warnings`: نجح.
* `cargo test --workspace`: نجح، 20 اختباراً.
* `npm run typecheck` و`lint` و`build`: نجحت كلها، بعد `npm ci` مرة واحدة.
* `just mem` لم يُشغَّل، لأن المسار لا يمس مسار الاستعلام (البند هـ-4).

## انحرافات عن ملف المسار
1. **أضفت ميزة `macros` في `sqlx`.** ماكرو `migrate!` في 0.9 لا يعمل بدونها، وهو الذي يضم الـmigrations داخل الملف التنفيذي. لا أستعمل `query!`.
2. **حذف المجلد أو المشروع غير الفارغ:** SQLite لا يعيد هنا رمز خطأ FK العادي (787) بل 1811، لأنه ينفذ `RESTRICT` عبر trigger داخلي. لذلك `restricted()` في `error.rs` يفحص الرمزين معاً.

## الافتراضات
* `expires_at` بتوقيت UTC (`NaiveDateTime`)، ويُقارن بـ`datetime('now')`.
* حذف جلسة غير موجودة لا يُعدّ خطأ، حتى ينجح الخروج بعد التنظيف.
* `link_oidc` يعيد `conflict` في حالتين: إن كان الصف مربوطاً من قبل، أو إن كانت الهوية مربوطة بمستخدم آخر.
* `Project.kind` نص لا `enum`، حتى لا يتكرر `SourceKind` الموجود في المحرك. لذلك نوع خاطئ يرفضه `CHECK` فيظهر `internal`، وعلى `bi-server` أن يتحقق من النوع قبل الحفظ.
* لم أجد خطأ في مخطط القسم 6.

## أسئلة مفتوحة
1. **سطر `sqlx` في `Cargo.toml` مشترك.** مسار المحرك سيحتاج إضافة ميزات `mysql` و`tls-rustls` و`rust_decimal` و`json` إليه، وهذا تعديل لسطر موجود، والقاعدة و-4 تمنعه. من يعدّل السطر؟
2. **ميزة `sqlite` في 0.9** تشمل `load-extension` و`deserialize` و`unlock-notify`. الميزة `sqlite-bundled` أصغر وتكفي. هل نستبدلها؟
3. **لا دوال `get` بالمعرّف** للمستخدم والمشروع والمجلد، لأن المسار لم يطلبها، و`bi-server` سيحتاجها غالباً. تُضاف في `bi-store` أم في مسار `server-auth`؟

## الدوال العامة التي سيستعملها `bi-server`
* **الاتصال والأخطاء:**
  * `db::open(&Path) -> SqlitePool`
  * `StoreError` وفيه `code()`، وقيمه: `not_found` و`not_empty` و`conflict` و`internal`
* **الأنواع (`models`):** `Role` و`User` و`ActiveSession` و`Project` و`Folder` و`ProjectPermission` و`FolderPermission` و`UserPermissions`
* **المستخدمون (`repos::users`):** `create` و`find_by_email` و`find_by_oidc` و`link_oidc` و`list` و`update`
* **الجلسات (`repos::sessions`):** `create` و`find_active` و`delete`
* **المشاريع (`repos::projects`):** `ProjectInput` و`create` و`update` و`list` و`delete`
* **المجلدات (`repos::folders`):** `create` و`update` و`list` و`delete`
* **الصلاحيات (`repos::permissions`):** `grant_project` و`update_project` و`revoke_project` و`grant_folder` و`revoke_folder` و`for_user`
* **التنظيف (`repos::cleanup`):** `delete_expired_sessions` و`delete_old_query_logs`
