# تقرير: identity-letter

أيقونة لسان المتصفح كانت تأخذ أول حرف من اسم المؤسسة، فكل اسم يبدأ بـ"ال" يعطي "ا". الآن تتخطى "ال" كما تفعل الأحرف الدائرية في الواجهة (`initialOf`).

* `crates/bi-server/src/identity/page.rs`: دالة `letter_of` واختبارها.
* `DESIGN.md` و`PROJECT_PLAN.md`: سطر لكل منهما.

الفحص: `just check` قبل الدمج. لم يُشغَّل `just test-db` ولا `just mem`: لا يمس مسار الاستعلام.
