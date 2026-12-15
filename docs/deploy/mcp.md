# ربط مساعدك بمِجهَر عبر MCP

[English](#english) · [Configuration](#configuration)

**عند الترقية، حدّث الخادم والموصل معًا.** أوقف النسخ القديمة واحذف إعدادات البريد وكلمة المرور، وأنهِ الجلسات التي استُعملت معها. إذا تعذّر تحديدها فأنه كل جلسات الحساب المعني. غيّر كلمة المرور إذا خرجت من نطاق التحكم المعتمد. الإصدارات التي سجّلت الدخول كمتصفح بلا علامة لا يمكن تمييزها تلقائيًا. تجاهل أي تعليمات قديمة تطلب كلمة مرور أو تعرض مخطط القاعدة.

## ما الذي يصل للمساعد؟

يحصل على أسماء المشاركة والعمليات التي اخترتها ومعرّف عشوائي يربط المقترح بهذه القائمة. لا يرسل الموصل اسم القاعدة أو المجلد أو المخطط أو العلاقات أو الصفوف أو النتائج أو SQL. لا يستطيع المعرف وحده قراءة القائمة. قد يحتفظ المزوّد بالأسماء وبما تكتبه في المحادثة. سحب الربط يمنع الطلبات اللاحقة، ولا يسترجع ما سبق إرساله.

### إعداد المدير

1. افتح الإعدادات ← الأشخاص والصلاحيات ← الأدوار ← **خصوصية المساعد**. اختر الدور ثم **ضبط المشاركة**. يبدأ كل دور بما فيه المدير دون مشاركة.
2. اختر قاعدة نشطة وجدولًا واحدًا ومجلد نشر واحدًا. يتطلب الربط صلاحية كتابة SQL في القاعدة والبناء في المجلد. صلاحية المنشئ وحدها لا تكفي للقاعدة.
3. عيّن حتى ٢٤ عنصرًا، بينها مقياس واحد على الأقل. العمليات هي المجموع والمتوسط وعدّ القيم غير الفارغة والتجميع بالقيمة أو بالشهر. يمكن الجمع بين كل مقياس وكل تجميع تختاره. راجع احتمال أن تكشف مجموعة صغيرة أو فريدة عن شخص. يفضَّل مصدر مُعدّ للتقارير دون حقول شخصية.
4. اختر أسماء مشاركة فريدة حتى ٤٨ محرفًا. لا تكرر اسم عمود حساس أو بيانات شخص فيها. يقتصر اسم الجدول أو العمود على حروف وأرقام ومسافات وشرطة سفلية حتى ٦٣ بايتًا. راجع الأنواع ودلالة القيم لأن المعاينة لا تختبر النتائج. أكّد واحفظ.
5. حفظ السياسة أو إيقافها يبطل الروابط القائمة للدور. تحديث القاعدة داخل مِجهَر يعطّل السياسات المرتبطة بها. أعد مراجعتها أيضًا عند أي تغيير خارجي للمصدر أو لمعنى الحقول.

### ربط المستخدم ومراجعة مسودة

1. اختر **جديد ← استيراد مسودة لوحة ← ربط المساعد أو مراجعة اقتراحه**. اختر أقل قدر لازم من الأسماء، ثم وافق وأنشئ الربط. لكل جلسة ربط واحد حتى ٣٠ دقيقة. إنشاء بديل يلغي السابق. يظهر ملف الإعداد الخاص عند طلبه في النافذة فقط.
2. اتبع [إعداد الموصل](#configuration). احفظ الملف خارج المستودع والمجلدات التي يستطيع المساعد قراءتها. لا تلصق الإعداد في الدردشة أو في المسودة. جرّب «استخدم المقاييس المتاحة فقط واقترح لوحة للإيراد الشهري وإجماليه».
3. الصق محتوى `draft` بإصدار ٣ فقط في **مراجعة اقتراح لوحة** من جلسة الربط نفسها وأدخل العنوان داخل مِجهَر. الحد ٨ كيلوبايت ثنائية و٢٤ سؤالًا. تعرض المراجعة الخاصة الاستعلامات التي ولّدها الخادم والقاعدة والمجلد وعدد المشاهدين الحاليين. لا تنسخها للمساعد.
4. **كل من يرى المجلد قد يرى النتائج حتى دون صلاحية على القاعدة**. راجع الجمهور قبل **موافقة ونشر**. تستمر أحدث مراجعة حتى عشر دقائق ضمن عمر الربط. يتطلب تغيّر المحتوى أو الجمهور مراجعة جديدة. يحفظ النشر اللوحة دون فتحها أو تشغيلها.
5. اختر **إلغاء الربط** أو سجّل الخروج واحذف ملف الإعداد الخاص. تظل اللوحات المنشورة خاضعة لصلاحيات المجلد المعتادة بعد ذلك. لا يغيّر الربط صلاحيات استعراض الجداول والأعمدة أو استيراد SQL اليدوي.

## Configuration

Use a trusted local MCP host and Node.js 22.13 or later. Keep the four runtime files from [the connector](../../tools/mijhar-mcp) together. No npm installation is required. Configure absolute paths for your machine and restart your host. The host starts a local process over standard input and output.

استخدم عميلًا محليًا موثوقًا وNode.js بإصدار 22.13 أو أحدث. احتفظ بملفات التشغيل الأربعة معًا. عدّل المسارات المطلقة في المثال وأعد تشغيل العميل. لا حاجة إلى تثبيت حزم إضافية.

```json
{
  "mcpServers": {
    "mijhar": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/mijhar-mcp/server.mjs"],
      "env": { "MIJHAR_MCP_CONFIG": "/absolute/private/path/mijhar.json" }
    }
  }
}
```

ضع فقط الحقلين التاليين في الملف الخاص من واجهة مِجهَر. على macOS وLinux يجب أن تملكه وحدك، بصلاحية `600`. احمِ مجلده أيضًا. استخدم HTTPS بلا مسار أو معاملات. يُسمح بـHTTP محليًا فقط.

Copy the two fields shown in Mijhar into the private file using a local editor. Protect its directory. On macOS and Linux use a file you own with mode `600`. Use an HTTPS origin with no path or query. HTTP is limited to localhost and loopback. The placeholder below cannot authenticate.

```json
{
  "origin": "https://mijhar.example.org",
  "token": "<temporary value from the Mijhar dialog>"
}
```

## English

**Upgrade both ends together.** Stop old clients, remove password configurations and end their sessions. Sign out all sessions for an affected account if the old sessions cannot be identified. Rotate credentials that escaped approved storage. Older password clients without a connector marker look like normal browser sign-ins. Disregard older setup instructions asking for a password or offering schema access.

1. In **Settings → People and permissions → Roles → Assistant privacy**, select a role and choose **Manage sharing**. Every role starts off, including Admin. Select one active database, one table and one destination folder. Each user needs full SQL access there and build permission in the folder.
2. Approve up to 24 distinct aliases, including a metric. Choose sum, average, count of non-null values, grouping by value or grouping by month. Check types, units and all combinations of metrics and groupings. Avoid identifying or very small groups. Approve only labels safe for the provider to retain. Saving or disabling a policy invalidates current links. Editing the database in Mijhar disables affected policies. Review external source changes separately.
3. Open **New → Import a dashboard draft → Connect an assistant or review its proposal**. Select the minimum necessary items and confirm. Save the revealed private settings as shown [above](#configuration) outside the workspace and assistant-readable folders. Never paste them into chat or a proposal. Replacing a link, revoking it or signing out ends access. One link per browser session lasts at most 30 minutes.
4. Ask for a dashboard using the selected labels. Only the selected labels, operations and a temporary selection identifier reach the assistant through the catalog. It receives no physical schema, SQL, rows, query results or destination. The provider may retain labels and conversation content even after revocation.
5. Paste just the returned version 3 draft into **Review a dashboard proposal** in the same session. Enter the title locally. Inspect the generated queries, destination and viewer count. Folder viewers may see results even without database access. Only the latest review is valid, for up to ten minutes while the link remains valid. A change of audience or content requires a fresh review.
6. Confirm publication explicitly. No query runs on review or save. Open the dashboard from its folder to run it. Revoke the link and remove its private file when finished. Ordinary folder permissions continue to govern published results.

### Tool contract

- `mijhar_catalog({})` returns selected aliases and operations in order, plus the proposal link. Positions start at zero. The link cannot authenticate a request. The connector sends the actual credential only to the configured origin's `POST /api/v1/admin/assistant/catalog`. The server limits each credential to 60 calls per minute.
- `mijhar_propose` takes the link and 1–24 questions. Use `metric` with `chart_type: "kpi"` alone or add `dimension` for `bar`, `line` or `pie`. It rechecks the catalog and returns a version 3 draft. Import accepts up to 8 KiB. No tool can execute SQL, save a dashboard or approve a review.
- `mijhar_propose_edit` produces a version 1 suggestion locally for a question title, chart type and dashboard description. Pick the existing targets and review their impact in Mijhar. Do not include sensitive text.
- For separate manual authoring, see [the guide](../../frontend/public/llms.txt). Manual drafts are outside the connector's controls.

The local stdio connector implements [MCP 2026-07-28 discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover) and [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools). Older clients can initialize using 2025-11-25, 2025-06-18 or 2025-03-26. They get the same restricted tools. The app's catalog API is separate from MCP transport.
