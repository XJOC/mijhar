# أداء أسرع وذاكرة أقل بلا تغيير في المزايا

طلب المالك في 2026-12-24 مراجعة المشروع وتحسين السرعة والحجم واستهلاك الذاكرة، بلا فقد أي ميزة ولا كسر أي سلوك. الأساس `main` عند `a912c8f8`. كل تعديل يُقاس قبله وبعده، وما لا يُثبت القياس نفعه لا يدخل. لا شاشة تتغيّر، ولا مسار API، ولا صلاحية، ولا migration، ولا مكتبة جديدة.

## ما يتغيّر

1. **زمن الرد:** إلغاء تأخير الكتابة في مقابس الخادم (`TCP_NODELAY`)، وترك سؤال قاعدة المشروع «هل ما زلت متصلة؟» قبل كل استعلام حين استُعمل الاتصال قبل أقل من ثانية.
2. **الذاكرة بعد الهدوء:** مهمة الكنس القائمة تعيد إلى النظام صفحات الذاكرة المحرّرة، وتحذف قوائم الجداول المنتهية. وعدّاد محاولات الدخول يحفظ بصمة ثابتة الطول بدل نص البريد المُرسَل.
3. **أول فتح للواجهة:** فحص الجلسة يبدأ مع الصفحة بدل انتظار ملف اللغة، وهوية الجهة لا تُطلب مرتين، واللغات الثماني الجزئية تصل في ملف واحد.
4. **الجداول الكبيرة:** لا يُعاد رسم الجدول عند تمرير لا يغيّر صفوفه الظاهرة، ومخطط الأشرطة يقيس بمئتي صف بدل كل الصفوف.
5. **الحجم:** تجارب على إعدادات البناء في Linux. لا يُعتمد منها إلا ما ينقص الحجم بلا أثر على زمن الاستعلام.

## الملفات

- `docs/tracks/perf-light.md` و`docs/reports/perf-light.md`، و`PROJECT_PLAN.md` (جملة `unsafe` في القسم 3 وسطر الذاكرة في القسم 7، البند 12)، و`docs/deploy/https.md` (ضغط ردود الـAPI في أمثلة الخادم الوسيط).
- `crates/bi-server/src/`: `main.rs` و`heap.rs` (جديد) و`cleanup.rs` و`state.rs` و`auth/attempts.rs`.
- `crates/bi-engine/src/`: `source.rs` و`mysql/session.rs` و`postgres/session.rs` و`postgres/read.rs` و`postgres/types.rs` و`sqlite/session.rs` و`sqlite/types.rs` و`sqlite/authorizer.rs` (سطر في تعليقه).
- `crates/bi-store/src/db.rs`.
- `Cargo.toml` (قسم `[profile.release]` وحده) و`Dockerfile`، إن أثبتت تجارب الحجم نفعها.
- `frontend/vite.config.ts` و`frontend/tsconfig.json`، و`frontend/src/startup.ts`، و`frontend/src/api/session.ts`، و`frontend/src/i18n/` (`index.ts` و`index.test.ts` و`languages.ts`).
- `frontend/src/features/auth/`: `useMe.ts` و`useMe.test.ts` (جديد) و`AuthGuard.test.tsx`.
- `frontend/src/components/`: `DataTable.tsx` و`DataTableWindow.ts` و`DataTableWindow.test.ts`.
- `frontend/src/features/dashboards/charts/`: `HBarChart.tsx` و`PivotGrid.tsx` و`newTypes.test.tsx`.
- `frontend/src/features/dashboards/boardClass.ts` (جديد) ومن يستورد منه: `grid.ts` و`grid.test.ts` و`DashboardSkeleton.tsx` و`TabBoard.tsx`، و`features/public/` (`PublicBoard.tsx` و`PublicStates.tsx`)، و`features/editor/` (`PreviewBoard.tsx` و`QuestionPreview.tsx` و`TextPreview.tsx`).

## القبول

- `just check` كامل على الشجرة المدمجة، و`just mem-linux` بالإعداد المشحون: الاستقرار بعد 60 ثانية أقل من خط الأساس (43.2 ميجابايت)، والذروة لا تزيد.
- مقارنة أزمنة الرد على Linux بالبيانات نفسها قبل وبعد، بالتناوب، لفتح لوحة وبطاقة مخزّنة وبطاقة غير مخزّنة.
- مقارنة حجم أول تحميل وعدد طلباته لكل صفحة، وتجربة فعلية في متصفح بلا واجهة بالعربية والإنجليزية ولغة جزئية.
- اختبارات قواعد البيانات الحية لأن إعداد الاتصال تغيّر (`just test-db`).
- الدمج بعد الاتفاق مع مسار الإصدار 2.12 على وقته، لأن كل تقدّم في `main` يعيد فحوصه كاملة.
