# ثماني لغات بترجمة آلية

طلب المالك أن يكون مِجهَر عالمياً، وأن تُترجم واجهته إلى اللغات الرئيسية بأسرع طريقة. الترجمة بنموذج Gemini عبر الخطة المجانية، بقاموس مصطلحات ثابت لكل لغة، ثم فحص آلي.

## الملفات

- `frontend/src/i18n/de.json` و`es.json` و`fr.json` و`pt.json` و`tr.json` و`ru.json` و`ja.json` و`zh.json`: الترجمات.
- `frontend/src/i18n/languages.ts`: سطر لكل لغة، بعلامة `complete: false` لأنها لم تُراجَع من متحدثين أصليين.
- `README.md` و`README.ar.md` و`docs/translating.md`: ذكر اللغات الثماني وأنها ترجمة آلية تنتظر المراجعة.
- `docs/tracks/translations.md` و`docs/reports/translations.md`.

## الأداء

كل لغة ملف يُحمَّل فقط حين تُختار (`import.meta.glob` في `index.ts`)، فلا يزيد حجم التحميل الأول لأحد.
