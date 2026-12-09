# تقرير إغلاق: split-fix

المسار: `track/split-fix`. إصلاح صغير بعد دمج `split-core`.

## ما تغيّر
* `scripts/mem-load.sh`: جسم المجلد بـ`parent_id`، وبطاقتا الفحص بـ`project_id`. كان `just mem` يفشل على `main` دونها.
* `PROJECT_PLAN.md` القسم 8: `widgets[].project_id` يكون `null` في بطاقتي النص والعنوان، كما يفعل الكود وأنواع الواجهة.
* `docs/tracks/split-import.md`: تصدير Metabase يحفظ `id` و`name` للمجموعة وحدهما، فأضيف إلى المسار حفظ `location` وعلامة المجموعة الشخصية.
* `docs/reports/split-fix.md`: هذا التقرير.

## الفحوص
| الفحص | النتيجة |
| --- | --- |
| `just check` | نجح: 1366 اختبار Rust، و1604 اختبارات واجهة |
| `just mem` (المنفذ 8241، MySQL مؤقتة على 33574) | نجح: 13.7 MB عند البدء، و84.8 MB بعد الدفعة، و14.0 MB بعد 60 ثانية (الحد 50). على macOS فهو مؤشر فقط |

## أسئلة مفتوحة
* لا شيء.
