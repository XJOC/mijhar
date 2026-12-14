# وضوح الربط في منشئ الأسئلة

اعتمد المالك الإصلاح والدمج المحلي بعد الفحص. نبدأ من `59c80a79` في فرع مستقل. تعالج الدفعات التالية العرض فقط، بلا تغيير في الاستعلامات أو الصلاحيات أو المكتبات.

- داخل `frontend/src/features/builder`، مكونات النافذة المشتركة والاختيارات في `Panel.tsx` و`Options.tsx` و`ui.tsx` و`builder.css` و`Panel.test.tsx`.
- في المجلد نفسه قائمة الاقتراحات والربط اليدوي في `JoinPanels.tsx` و`JoinKeys.tsx` و`JoinPanels.test.tsx` ومعها `frontend/src/i18n/{ar,en}.json`.
- في المجلد نفسه خطوات السؤال في `StepSection.tsx` و`StepData.tsx` و`QuestionPanel.test.tsx` وعناوين النتائج في `frontend/src/features/editor/{TableDisplay,TableDisplay.test}.tsx`.
- توثيق السلوك والفحوص في `DESIGN.md` و`docs/{tracks,reports}/builder-layout.md`.

نعيد حالة الصورة على بيانات مصطنعة في متصفح محلي على المنفذ 5224. نتحقق من المقاسات والاتجاهين والمظهرين، الأسماء الطويلة ومفاتيح الجداول في الاتجاهين، البحث والرجوع ولوحة المفاتيح، وموضع النافذة والأسهم في الهاتف والشاشة القصيرة. نقارن حزمة البداية ونجري `just check` مع مجلد البناء المشترك. لا نشر.

أثناء الفحص أشار المالك إلى سهم قاعدة البيانات أعلى المحرر. يشمل التصحيح حاوية `frontend/src/features/editor/WidgetEditor.tsx` المعتمدة سابقاً في مسار `builder-flow` لحصر تنسيق القوائم في محرر السؤال والبطاقة، مع `frontend/src/features/builder/builder.css` و`DESIGN.md`. تختبر أسهم القاعدة والمجلد مع الأسماء الطويلة والاتجاهين قبل الدمج.
