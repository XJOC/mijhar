# توحيد أسهم حقول الاختيار

اعتمد المالك التعميم والفحص والدمج المحلي. يبدأ الفرع `track/select-arrows` من `c7fc4fd8` في مجلد عمل مستقل. يقتصر التغيير على واجهة الاختيار دون المساس بقيم الحقول أو سلوك الاستعلام أو إضافة مكتبات.

- ننقل قاعدة السهم من `frontend/src/features/builder/builder.css` إلى `frontend/src/styles/select.css` ونستوردها في `frontend/src/styles/tokens.css`. نوثّق موضع السهم والاستثناءات في `DESIGN.md`.
- نفحص الحقول الضيقة ونضبط عند الحاجة `frontend/src/features/editor/DashboardPick.tsx` و`frontend/src/features/explorer/Pager.tsx` و`frontend/src/features/explorer/SearchBar.tsx`.
- ندوّن الخطة في `docs/tracks/select-arrows.md` والنتائج في `docs/reports/select-arrows.md`.

نفحص مكونات حقيقية ببيانات مصطنعة محلية على المنفذ 5224. نتحقق من سلامة الحافة والمسافة عن النص في الاتجاهين والمظهرين وعلى الهاتف والحاسوب، ومن الأسماء الطويلة والاختيار بلوحة المفاتيح والألوان الإجبارية. نتحقق من عدم تكرار الأيقونات المخصصة وبقاء القوائم متعددة الاختيار دون سهم. نقارن حزمة البداية ونجري `just check` قبل الدمج المحلي.
