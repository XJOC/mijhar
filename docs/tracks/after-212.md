# وثائق ما بعد إصدار ٢٫١٢

**الهدف.** تُقرأ صفحات المشروع كما يجب بعد نشر `v2.12.0`، ويُضاف جرد مزايا Metabase وخارطة ما بعد ٢٫١٢. ٢٫١٣ و٢٫١٤ مقترحان لا التزام.

**الفرع:** `track/after-212`، يبدأ من فرع 2.12 المكتمل. لا يدمج نفسه ولا يُدفع: المدير يفعل ذلك بعد التحقق من النشر وقبول مراجع تصميم مستقل.

**الملفات المسموحة**

- `docs/metabase-inventory.md` و`docs/next.md`
- `docs/progress.md` و`docs/roadmap.html` و`docs/metabase-progress.html`
- `docs/tracks/after-212.md` و`docs/reports/after-212.md`
- محليًا وغير متتبّع: `target/qa-roadmap/visual.py` لتوقّع عدد البنود الجديد

لا يُعدَّل `docs/releases/v2.12.0.md` ولا `history.json` ولا `features.json`.

**الفحوص**

- `bash scripts/check-rules.sh`
- `node scripts/release-history.mjs --check`
- كل رابط نسبي في الملفات المعدّلة يصل إلى ملف موجود، ولا محارف اتجاه خفية.
- مسارات الأدلة في الجرد موجودة، وأعداد الحالات تطابق الصفوف.
- `python3 -B target/pm/screens.py roadmap` يرسم الصفحتين على أجهزة GitHub، ثم تُفحص الصور.

لا بناء Rust ولا الاختبارات الكاملة، لأن التغيير وثائق.
