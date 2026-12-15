# خصوصية مساعد مِجهَر

اعتمد المالك في ١٥ ديسمبر ٢٠٢٦ تنفيذ طبقة المقاييس والربط المقيد، وأبقى صلاحيات التصفح العادي مستقلة للمدير. يبدأ التنفيذ من 426e4673 في track/mcp-privacy. المسارات السابقة مدمجة بلا بناء نشط. الترحيل 025، وبناء خاص في CARGO_TARGET_DIR="$PWD/target" ومنافذ 18695 و18696 و18697 لبيانات SQLite اصطناعية محلية فقط. لا نشر أو تثبيت مهارات خارجية.

## الملفات والشرائح

- العقد والتقرير في PROJECT_PLAN.md وdocs/tracks/mcp-privacy.md وdocs/reports/mcp-privacy.md.
- تخزين محلي محدود في crates/bi-store/migrations/025_assistant.sql وcrates/bi-store/src/repos/{mod,assistant,permissions,projects,draft_import}.rs. إعادة استعمال معاملة المسودات وقراءة المشاهدين.
- إغلاق الجلسة السابقة في crates/bi-server/src/auth/{signin,signin/tests,session}.rs. تعريف المسارات في crates/bi-server/src/routes/admin/mod.rs وcrates/bi-server/src/routes/mod.rs.
- السياسة والربط في crates/bi-server/src/routes/admin/assistant/{mod,policy,grant,tests}.rs.
- مقترحات المقاييس في crates/bi-server/src/routes/admin/assistant/{proposal,review,review_tests}.rs وcrates/bi-server/src/routes/admin/{draft_import,draft_import/validation}.rs.
- موصل دون كلمات مرور في tools/mijhar-mcp/{client,tools,protocol,server}.mjs واختبارات العقد في tools/mijhar-mcp/{tools,server,privacy}.test.mjs. تُنقل اختبارات مسودات SQL السابقة إلى السياق المحلي دون إبقاء أداة SQL مكشوفة.
- إدارة السياسة في frontend/src/features/admin/roles/RolesPage.tsx وfrontend/src/features/assistant/{api.ts,Policy.tsx,Fields.tsx} والنصوص في frontend/src/i18n/{ar,en}.json.
- ربط المستخدم ومراجعة المسودة في frontend/src/features/questions/DraftPreview.tsx وfrontend/src/features/assistant/{Assistant.tsx,Review.tsx,Assistant.test.tsx}.
- دليل التشغيل في docs/deploy/mcp.md وfrontend/public/llms.txt وREADME.md.

## القبول

الرفض الافتراضي لكل دور، اختيار مجموعة من الحقول، انتهاء وسحب الربط وتغيير السياسة والدور، حجب الوجهات والأسماء والعلاقات، تقييد المعدل والأثر، رفض SQL وكل مرجع خارج القائمة، مراجعة محلية مرتبطة بالمستخدم والجلسة والجمهور قبل النشر، وعدم فتح اللوحة تلقائيًا. اختبارات MCP وواجهة عربية وإنجليزية وجوال وحاسوب وسِمتان وjust check وjust mem بمصدر SQLite اصطناعي. كل فحص يدون في التقرير.
