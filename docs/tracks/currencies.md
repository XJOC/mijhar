# عملة المؤسسة: اختيارها من الإعدادات

**الهدف:** يختار المدير عملة المؤسسة من «الإعدادات ← الهوية والمظهر»، فتظهر علامتها بجانب كل مبلغ: البطاقات والرسوم والجداول وPDF وبريد التقارير والتنبيهات.

**القرار:** المالك في 2026-12-25: «المفروض كل العلامات»، ثم «اتوقع تحديد العملة من الإعدادات». فالعملة إعداد واحد للمؤسسة، لا خيار في كل بطاقة. ثم قال: «موب لازم كل العملات»، فالقائمة عشرون عملة شائعة، الخليج أولًا. الريال السعودي هو الافتراضي، ولا يتغير شيء على خادم لم يختر غيره.

**الفرع:** `track/currencies` من `main` على الجهاز.

## المبادئ

- **DRY:** مكوّن واحد للمبلغ (`Amount`) وملف واحد للعملة (`currency.ts`)، ودالة واحدة لوحدة البريد (`mail/format.rs`).
- **KISS:** قائمة واحدة في صفحة موجودة. لا شاشة جديدة.
- **YAGNI:** لا تحويل للقيم، ولا عملة لكل بطاقة، ولا إعداد لمكان العلامة.
- **SSOT:** مفتاح `currency` في `app_settings`، ويقرؤه المتصفح من `<html data-currency>`.
- **الأداء:** لا مكتبة: الأسماء والعلامات من `Intl` في المتصفح. ولا استعلام على قواعد المشاريع.

## الملفات

- `crates/bi-store/src/repos/settings.rs`.
- `crates/bi-server/src/identity.rs` و`identity/` و`routes/identity.rs` و`routes/identity/tests.rs`.
- `crates/bi-server/src/mail/format.rs` و`alerts/` و`reports/`: وحدة المبلغ في البريد.
- `frontend/src/components/`: `currency.ts` و`Amount.tsx` و`DataTable.tsx` و`tableColumns.ts` واختباراتها.
- `frontend/src/features/admin/identity/` و`features/identity/applyIdentity.ts` و`api/identity.ts` و`api/types.ts`.
- `frontend/src/features/dashboards/charts/` و`headerPeriod.ts` و`features/export/pdf/` و`features/catalog/`: ما يعرض مبلغًا.
- `frontend/src/i18n/*.json` العشرة.
- `PROJECT_PLAN.md` و`DESIGN.md` و`docs/progress.md` وهذا الملف و`docs/reports/currencies.md`.

## القبول

1. الاختيار يظهر في المعاينة قبل الحفظ، وفي كل البطاقات والبريد وPDF بعده، بلا وميض للريال عند فتح الصفحة.
2. خادم بلا إعداد يعرض الريال كما كان.
3. رمز غير صحيح يُرفض بـ422.
4. مراجع تصميم مستقل يقبل الشاشة.
