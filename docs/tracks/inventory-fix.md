# تصحيح صف في جرد Metabase

**الهدف.** صف «خطوط وأعمدة ومساحة وأعمدة أفقية» في [الجرد](../metabase-inventory.md) يقول «مكتملة / لا شيء». والإصدار 2.12 لا يرسم سلسلة لكل قيمة في عمود ثانٍ، فيصير «جزئية»، وتتبعه الأعداد حيث كُتبت.

**الفرع:** `track/inventory-fix` من `main`. وثائق فقط، بلا كود.

**الملفات:** `docs/metabase-inventory.md` و`docs/next.md` و`docs/metabase-progress.html` و`docs/roadmap.html` و`docs/tracks/inventory-fix.md` و`docs/reports/inventory-fix.md`.

**القبول:** الأعداد تطابق صفوف الجرد، و`check-rules` ناجح، والفحص الكامل على GitHub ناجح، ومراجع مستقل يقبل صفحة `metabase-progress.html` بعد تغيّر عددين فيها، وصفحة `roadmap.html` بعد حذف كلمة.
