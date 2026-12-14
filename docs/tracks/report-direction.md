# تنظيف اتجاه تقرير التكامل

الفحص العام على `main` يرفض علامات اتجاه غير مرئية في أربعة أسطر من تقرير الجولة. نحذف هذه العلامات وحدها من `docs/reports/focus-implementation.md` ونوثّق النتيجة في `docs/reports/report-direction.md` والخطة في `docs/tracks/report-direction.md`. لا يتغير كود الإنتاج أو نص التقرير المرئي. نتحقق بمقارنة المحارف ثم `just check` كاملًا.
