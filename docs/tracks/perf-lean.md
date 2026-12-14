# الجولة الثانية للأداء والحجم

تفويض المالك للبحث والتنفيذ والدمج المحلي مستمر. الأساس `ebb7e8c1` ونتائجه في [الجولة الأولى](../reports/perf-main.md). الهدف الاستكشافي خفض مقاييس تلك الجولة إلى النصف قدر الإمكان مع حفظ الدقة والاستقرار والمزايا.

## نطاق الملفات

- هذا الملف و`docs/reports/perf-lean.md` للنطاق والدليل ونتائج الاختبارات.
- في الذاكرة `crates/bi-server/src/query/cache.rs` و`crates/bi-server/src/cleanup.rs` و`crates/bi-engine/src/limits.rs` و`crates/bi-store/src/db.rs` و`crates/bi-server/src/state.rs` حسب ما تثبته القياسات، مع اختبارات في موضعها. لا تقليل للتزامن أو مدة الكاش أو حدود الحمل والنتائج.
- في نقل الأصول وحجمها `crates/bi-server/src/assets.rs` و`crates/bi-server/src/assets/encoding.rs` و`crates/bi-server/Cargo.toml` و`Cargo.lock` و`frontend/vite.config.ts` و`frontend/scripts/compress.mjs` و`frontend/package.json` عند الحاجة. تقتصر التبعيات المباشرة على القسم الثالث من الخطة. لا مساس بإعداد إصدار قائم أو بأوامر النشر.
- عند ثبوت فائدة ضبط المخصص `Dockerfile` و`deploy/mijhar.service` و`docs/deploy/install.md`.

## القبول

اعزل التجارب في `track/perf-lean` مع مجلد Rust خاص للمسار. افحص القرص قبل البناء، وبناء إصدار واحد في الوقت نفسه لقياسات ضرورية فقط. راقب Linux arm64 في وضع الشحن والقياس عبر `just mem-linux` وقارن بالأساس في البيئة نفسها. استعمل بذور 200 ألف صف الأصلية، 226 طلباً و60 ثانية والحد 50 MiB، و`just mem` على قاعدة حقيقية، و`just check` بعد دمج main. المنافذ 8342 و8343 و5382 و33682 فقط بعد التحقق. لا بيانات مستخدمين. لا نشر. يُحذف فقط ما أنشأه المسار وتُترك شجرة العمل للمدير.
