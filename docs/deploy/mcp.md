# ربط مساعدك بمِجهَر عبر MCP

[English](#english) · [Configuration](#configuration)

**عند الترقية، حدّث الخادم والموصل معًا.** أوقف النسخ القديمة واحذف إعدادات البريد وكلمة المرور، وأنهِ الجلسات التي استُعملت معها. إذا تعذّر تحديدها فأنه كل جلسات الحساب المعني. غيّر كلمة المرور إذا خرجت من نطاق التحكم المعتمد. الإصدارات التي سجّلت الدخول كمتصفح بلا علامة لا يمكن تمييزها تلقائيًا. تجاهل أي تعليمات قديمة تطلب كلمة مرور أو تعرض مخطط القاعدة.

## ما الذي يصل للمساعد؟

يحصل على أسماء المشاركة والعمليات التي اخترتها ومعرّف عشوائي يربط المقترح بهذه القائمة. لا يرسل الموصل اسم القاعدة أو المجلد أو المخطط أو العلاقات أو الصفوف أو النتائج أو SQL. لا يستطيع المعرف وحده قراءة القائمة. قد يحتفظ المزوّد بالأسماء وبما تكتبه في المحادثة. سحب الربط يمنع الطلبات اللاحقة، ولا يسترجع ما سبق إرساله.

### إعداد المدير

تتطلب [القاعدة المحمية](fields.md) **كل الجداول والأعمدة مع كتابة SQL** والبناء في مجلد النشر وسياسة مشاركة مستقلة واختيار المستخدم. لا ربط لمن يتصفح أعمدة مختارة فقط. يشترك مدخلا الربط في إذن الجلسة نفسه. قد يلغي تغيير الصلاحيات الربط كاملًا حتى لاختيارات من قاعدة أخرى، ويبطل المراجعات المتأثرة. راجع السياسة وأصدر إذنًا جديدًا بعد عودة الأهلية.

1. افتح الإعدادات ← الأشخاص والصلاحيات ← الأدوار، ثم افتح الدور المطلوب واضغط **ضبط المشاركة** في سطر «خصوصية المساعد». يبدأ كل دور بما فيه المدير دون مشاركة.
2. راجع القاعدة والجدول ومجلد النشر. عند إعداد المشاركة لأول مرة يحدّد مِجهَر الخيار الوحيد المتاح لكل منها. إن تعدّدت الخيارات فاختر من القائمة. يتطلب الربط صلاحية كتابة SQL في القاعدة والبناء في المجلد. صلاحية المنشئ وحدها لا تكفي للقاعدة.
3. اضغط على اسم العمود لإضافته. في الجداول الطويلة ابحث بجزء من الاسم. راجع العملية المقترحة وغيّرها عند الحاجة، ثم اكتب اسم المشاركة. اختر **إضافة مقياس أو تجميع** لإضافة عنصر آخر ولو من العمود نفسه. الحد ٢٤ عنصرًا بينها مقياس واحد على الأقل. العمليات هي المجموع والمتوسط وعدّ القيم غير الفارغة والتجميع بالقيمة أو بالشهر. يمكن الجمع بين كل مقياس وكل تجميع تختاره. راجع احتمال أن تكشف مجموعة صغيرة أو فريدة عن شخص. يفضَّل مصدر مُعدّ للتقارير دون حقول شخصية.
4. اختر أسماء مشاركة فريدة حتى ٤٨ محرفًا. لا تكرر اسم عمود حساس أو بيانات شخص فيها. يقتصر اسم الجدول أو العمود على حروف وأرقام ومسافات وشرطة سفلية حتى ٦٣ بايتًا. راجع الأنواع ودلالة القيم لأن المعاينة لا تختبر النتائج. أكّد واحفظ.
5. عند التعديل، إذا فقد الدور صلاحية القاعدة أو المجلد المحفوظ، يوضح مِجهَر ما ينقصه ويترك اختيار البديل لك. تغيير القاعدة أو الجدول يمسح اختيارات الأعمدة وأسماءها من المسودة. تغيير المجلد وحده يُبقيها. راجع أي تغيير من جديد قبل الحفظ، أو ألغِ التعديل للإبقاء على الإعداد المحفوظ.
6. حفظ السياسة أو إيقافها يبطل الروابط القائمة للدور. تحديث القاعدة داخل مِجهَر يعطّل السياسات المرتبطة بها. أعد مراجعتها أيضًا عند أي تغيير خارجي للمصدر أو لمعنى الحقول.

### ربط المستخدم ومراجعة مسودة

1. افتح **حسابك ← ربط المساعد الذكي** (`/assistant`). يبقى مدخل **جديد ← استيراد مسودة لوحة ← ربط المساعد أو مراجعة اقتراحه** متاحًا للربط والمراجعة. إذا لم تتوفر مقاييس فاطلب من المدير مراجعة سياسة الدور ومنح القاعدة والمجلد.
2. اختر **Codex (TOML)** أو **عميل MCP محلي (JSON)**. أدخل مسارات Node.js و`server.mjs` والملف الخاص على جهاز المساعد. انسخ [إعداد العميل](#configuration) وادمجه مع إعداداتك. يحتفظ العميل بمسار الملف الخاص فقط. الصفحة لا تقرأ ملفاتك أو تعدّلها ولا تحفظ المسارات.
3. اختر أقل قدر لازم من الأسماء، ومنها مقياس، ثم وافق وأنشئ الإذن. اختر **عرض الملف الخاص مرة واحدة** واحفظ محتواه بمحرر محلي في المسار الخاص نفسه. لا تلصقه في محادثة أو مسودة أو إعداد العميل. بعد الإخفاء أو الإغلاق أو إعادة التحميل يلزم إصدار بديل إذا فُقد الملف. لكل جلسة إذن واحد، وإصدار بديل يبطل السابق ومقترحاته غير المنشورة.
4. أعد تشغيل العميل واطلب من المساعد استخدام `mijhar_catalog`. يقرأ مِجهَر الوقت المتبقي من الخادم حتى بعد إعادة التحميل. الحد ٣٠ دقيقة أو نهاية الجلسة، أيهما أسبق. **إذن صالح** لا يثبت أن العميل اتصل. **نجح طلب قائمة المقاييس** يثبت نجاح طلب بهذا الإذن، دون إثبات هوية العميل أو استمرار الاتصال. تتحدث الحالة كل ١٥ ثانية أثناء عرض الإذن ويمكنك اختيار **تحديث**. جرّب «استخدم المقاييس المتاحة فقط واقترح لوحة للإيراد الشهري وإجماليه».
5. الصق محتوى `draft` بإصدار ٣ فقط في **مراجعة اقتراح لوحة** من جلسة الربط نفسها وأدخل العنوان داخل مِجهَر. الحد ٨ كيلوبايت ثنائية و٢٤ سؤالًا. تعرض المراجعة الخاصة الاستعلامات التي ولّدها الخادم والقاعدة والمجلد وعدد المشاهدين الحاليين. لا تنسخها للمساعد.
6. في المصدر غير المحمي قد يرى مشاهد المجلد النتائج دون منحة قاعدة. عند الحماية يلزم أن يكون كل مشاهد مؤهّلًا لكل مصدر محمي في المقترح. تغيّر صلاحية مشاهد يستلزم مراجعة جديدة حتى إن بقي الأشخاص أنفسهم. راجع الجمهور قبل **موافقة ونشر**. تستمر أحدث مراجعة حتى عشر دقائق ضمن عمر الربط. يتطلب تغيّر المحتوى أو الجمهور مراجعة جديدة. يحفظ النشر اللوحة دون فتحها أو تشغيلها.
7. اختر **إلغاء الربط** أو سجّل الخروج واحذف ملف الإعداد الخاص. تظل اللوحات المنشورة خاضعة لصلاحيات المجلد والمصادر المحمية بعد ذلك. لا يغيّر الربط صلاحيات استعراض الجداول والأعمدة أو استيراد SQL اليدوي.

## Configuration

استخدم عميلًا محليًا موثوقًا وNode.js بإصدار 22.13 أو أحدث. ضع ملفات [الموصل](../../tools/mijhar-mcp) الأربعة معًا في مجلد موثوق. لا تحتاج إلى حزم إضافية. يمكنك معرفة مسار Node.js بالأمر `node -p "process.execPath"` على جهاز العميل.

Use a trusted local MCP host with Node.js 22.13 or later. Keep `server.mjs`, `client.mjs`, `protocol.mjs` and `tools.mjs` from [the connector](../../tools/mijhar-mcp) together. No npm installation is required. Run `node -p "process.execPath"` on the client machine to find the Node.js executable. The host starts the connector over stdio. Use absolute paths for your machine.

### Codex (TOML)

أضف القسم التالي أو حدّثه في `~/.codex/config.toml` مع الحفاظ على إعداداتك الأخرى. راجع [دليل Codex](https://developers.openai.com/codex/mcp/).

Add or update just this section of `~/.codex/config.toml`. Preserve your other entries.

```toml
[mcp_servers.mijhar]
command = "/absolute/path/to/node"
args = ["/absolute/path/to/mijhar-mcp/server.mjs"]

[mcp_servers.mijhar.env]
MIJHAR_MCP_CONFIG = "/absolute/private/path/mijhar.json"
```

### Local MCP client (JSON)

ادمج مدخل `mijhar` في `mcpServers` مع إبقاء الخوادم الأخرى. هذا المثال لعميل يقبل هذه الصيغة.

For clients that support `mcpServers`, merge the `mijhar` entry into the existing map.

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

### الملف الخاص · Private file

احفظ فقط محتوى **عرض الملف الخاص مرة واحدة** في ملف JSON الذي يشير إليه `MIJHAR_MCP_CONFIG`. احمِ المجلد خارج المشروع وبعيدًا عن أدوات المساعد. على macOS وLinux يجب أن تملك الملف وحدك بصلاحية `600`. استخدم HTTPS بلا مسار أو معاملات. يُسمح بـHTTP على المضيف المحلي فقط.

Save only the `origin` and `token` object from **Reveal private file once** to the JSON file at `MIJHAR_MCP_CONFIG`. Keep it in a protected folder outside the workspace and beyond the reach of assistant tools. On macOS and Linux use a file you own with mode `600`. Use an HTTPS origin with no path or query. HTTP is limited to localhost and loopback.

## English

**Upgrade both ends together.** Stop old clients, remove password configurations and end their sessions. Sign out all sessions for an affected account if the old sessions cannot be identified. Rotate credentials that escaped approved storage. Older password clients without a connector marker look like normal browser sign-ins. Disregard older setup instructions asking for a password or offering schema access.

A [protected database](fields-en.md) requires **all tables and columns with handwritten SQL**, build access in the destination folder, a separate sharing policy and a user selection. Browsing chosen columns cannot authorize a connection. Both entry points share one session permission. Permission changes can revoke the entire connection across databases and invalidate affected reviews. Check the policy and issue a new permission once eligible again.

1. In **Settings → People and permissions → Roles**, open the role and press **Set up sharing** on its **Assistant privacy** line. Every role starts off, including Admin. Check the active database, table and destination folder. For a new policy, Mijhar preselects a sole eligible option. Choose explicitly when several are available. Each user needs full SQL access there and build permission in the folder.
2. Pick a column by name. Use search on longer lists. Review or change the suggested operation and enter a sharing label. You can add another measure or grouping for the same column. Approve up to 24 distinct aliases, including a metric. Choose sum, average, count of non-null values, grouping by value or grouping by month. Check types, units and all combinations of metrics and groupings. Avoid identifying or very small groups. Approve only labels safe for the provider to retain. Saving or disabling a policy invalidates current links. Editing the database in Mijhar disables affected policies. Review external source changes separately.

   When a role loses access to a saved database or folder, Mijhar explains which permission is missing and leaves the replacement for you to choose. Changing the database or table clears the draft’s columns and labels. Changing only the folder keeps them. Review changes again before saving, or cancel to keep the saved policy.

3. Open **Your account → Connect an AI assistant** (`/assistant`). **New → Import a dashboard draft → Connect an assistant or review its proposal** still offers permission and review. Select Codex or a local JSON client and enter all three paths. Merge the [client configuration](#configuration) into your settings. The page neither edits your files nor saves these paths.
4. Select the minimum necessary items, including a metric. Confirm sharing and grant permission. Use **Reveal private file once** to save the private JSON separately. Never paste it into a chat, proposal or client settings. Closing, hiding or reloading ends access to this copy. If lost, create a replacement, which invalidates the previous permission and its unpublished proposals.
5. Restart the client and ask it to call `mijhar_catalog`. A valid permission lasts up to 30 minutes or until the browser session ends. The countdown uses server time even on reload. A successful catalog request confirms use of this permission without identifying the client or proving an ongoing connection. Status refreshes every 15 seconds while visible with an active permission, or on **Refresh**.
6. Ask for a dashboard using the selected labels. Only the selected labels, operations and a temporary selection identifier reach the assistant through the catalog. It receives no physical schema, SQL, rows, query results or destination. The provider may retain labels and conversation content even after revocation.
7. Paste just the returned version 3 draft into **Review a dashboard proposal** in the same session. Enter the title locally. Inspect the generated queries, destination and viewer count. Folder viewers may see results without a database grant on unprotected sources. Every viewer must qualify for every protected source in a proposal. Review again if a viewer’s rights change, even if the people stay the same. Only the latest review is valid, for up to ten minutes while the link remains valid. A change of audience or content requires a fresh review.
8. Confirm publication explicitly. No query runs on review or save. Open the dashboard from its folder to run it. Revoke the link and remove its private file when finished. Folder and protected source permissions continue to govern published results.

### Tool contract

- `mijhar_catalog({})` returns selected aliases and operations in order, plus the proposal link. Positions start at zero. The link cannot authenticate a request. The connector sends the actual credential only to the configured origin's `POST /api/v1/admin/assistant/catalog`. The server limits each credential to 60 calls per minute.
- `mijhar_propose` takes the link and 1–24 questions. Use `metric` with `chart_type: "kpi"` alone or add `dimension` for `bar`, `line` or `pie`. It rechecks the catalog and returns a version 3 draft. Import accepts up to 8 KiB. No tool can execute SQL, save a dashboard or approve a review.
- `mijhar_propose_edit` produces a version 1 suggestion locally for a question title, chart type and dashboard description. Pick the existing targets and review their impact in Mijhar. Do not include sensitive text.
- For separate manual authoring, see [the guide](../../frontend/public/llms.txt). Manual drafts are outside the connector's controls.

The local stdio connector implements [MCP 2026-07-28 discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover) and [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools). Older clients can initialize using 2025-11-25, 2025-06-18 or 2025-03-26. They get the same restricted tools. The app's catalog API is separate from MCP transport.
