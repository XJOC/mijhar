# تقرير الإغلاق: مسار engine-output

المسار اكتمل ودُمج في `main` بـ`--ff-only` (آخر commit: `894e5d1`). مرّ `just check` كاملاً بعد الدمج، ومرّ `just mem` قبله.

## الملفات
* `crates/bi-engine/src/limits.rs` (جديد): فيه `Limits` و`Cell` و`Output`. المخزن مقسّم إلى قطع بحجم 64 KB، ويقبل الصف كاملاً أو يحذفه كله. وفيه أيضاً `QueryLimiter` المبني على `tokio::sync::Semaphore`.
* `crates/bi-engine/src/json.rs` (جديد): `JsonWriter` يكتب الشكل `{"columns","rows","truncated"}`، ويهرّب الأحرف الخاصة ومنها U+2028 وU+2029.
* `crates/bi-engine/src/csv.rs` (جديد): `CsvWriter` يكتب BOM في أول الملف، ويقتبس حسب RFC 4180، ويحمي الخلايا النصية من المعادلات، ويحمي أسماء الأعمدة كذلك.
* `crates/bi-engine/src/error.rs`: إضافة فقط، `OutputTooSmall` برمز `output_too_small` و`Unavailable` برمز `unavailable`.
* `crates/bi-engine/src/lib.rs`: إضافة فقط، `pub mod csv` و`json` و`limits`.
* `crates/bi-engine/Cargo.toml` و`Cargo.lock`: إضافة سطر `tokio.workspace = true`.

عند دمج `main` تعارضت إضافاتي مع إضافات `engine-guard` في `error.rs` و`lib.rs` و`Cargo.toml` و`Cargo.lock`، فأبقيت سطور الطرفين كلها.

## الدوال العامة التي سيستعملها `mysql/types.rs` و`executor.rs`
```rust
pub struct Limits { pub max_rows: u64, pub max_bytes: usize }
pub enum Cell<'a> { Null, Int(i64), UInt(u64), Decimal(&'a str), Float(f64), Text(&'a str), Bool(bool) }
pub struct Output { pub chunks: Vec<Vec<u8>>, pub rows: u64, pub truncated: bool }

impl JsonWriter /* و CsvWriter بالتوقيعات نفسها */ {
    pub fn new<'c>(limits: Limits, columns: impl IntoIterator<Item = &'c str>) -> Result<Self, EngineError>;
    pub fn begin_row(&mut self) -> bool;   // false = توقف عن القراءة
    pub fn cell(&mut self, cell: Cell<'_>);
    pub fn end_row(&mut self) -> bool;     // false = الصف لم يتسع فحُذف، والناتج مقطوع
    pub fn finish(self) -> Output;
}

impl QueryLimiter {
    pub fn new(slots: usize) -> Self;
    pub async fn acquire(&self) -> Result<SemaphorePermit<'_>, EngineError>;
}
```
حلقة المنفّذ: `while begin_row() { خلية بعد خلية؛ if !end_row() { break } }` ثم `finish()`.

## بوابة الجودة (بعد آخر دمج)

| الفحص | النتيجة |
|---|---|
| `cargo fmt --check` | نجح |
| `cargo clippy -D warnings` | نجح. ملاحظة: الـcommit الأول وحده فيه تحذيرات dead_code، واختفت في الـcommit الثاني |
| `cargo test --workspace` | نجح. `bi-engine` فيه 80 اختباراً، منها 31 لهذا المسار. اختبارات الحارس و`metabase_risk` نجحت أيضاً |
| `npm run typecheck` و`lint` و`build` | نجحت |
| `just mem` | نجح بقيمة 1.5 MB بعد الهدوء. قيس على macOS فيبيّن الاتجاه فقط. والكود الجديد غير موصول بالخادم بعد، فالرقم هو خط الأساس |

## الافتراضات
* `truncated` لا يُعلَّم عند بلوغ `max_rows` إلا إذا وُجد صف بعده. فالنتيجة التي فيها `max_rows` صفاً بالضبط لا تُعلَّم مقطوعة.
* الترويسة تُحسب من `max_bytes`. وفي JSON تُحجز 20 بايتاً للإغلاق، فيبقى الناتج صالحاً حتى حين يُقطع.
* حد التزامن 0 يُرفع إلى 1، حتى لا تنتظر الاستعلامات كلها إلى الأبد.
* في CSV تُكتب القيمة المنطقية `true` أو `false`، و`f64` غير المنتهي يصير خلية فارغة.

## أسئلة مفتوحة
1. **`DECIMAL` في JSON يُكتب رقماً كما هو.** النص يحفظ الأرقام كلها، لكن `JSON.parse` في المتصفح يفقد الدقة بعد نحو 16 رقماً، وكذلك في `u64` الكبيرة. هل تكتبه الواجهة نصاً؟ هذا قرار لمسار الواجهة.
2. **رمزا الخطأ الجديدان `output_too_small` و`unavailable` يحتاجان مفتاحين في `ar.json`.** الملف خارج حدود هذا المسار.
3. **الـworktree `../mijhar-wt/engine-output` ومجلد `target/` فيه لم يُحذفا.** تركتهما للمدير.
