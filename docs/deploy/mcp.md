# ربط مساعدك بمِجهَر عبر MCP

[English instructions](#english)

إذا كان مساعدك يدعم خوادم MCP المحلية، يستطيع الاطلاع على أسماء الجداول والأعمدة والعلاقات التي يسمح بها دورك، وإعداد مسودة لوحة من سؤال واحد أو عدة أسئلة. جرّب الطلب التالي بعد الإعداد.

> أريد لوحة عربية لمتابعة المبيعات. اعرض لي القواعد والمجلدات المتاحة واسألني عن وجهة اللوحة وتعريف المبيعات. راجع أعمدة الجداول المناسبة، ثم اعرض مسودة فيها إجمالي المبيعات وأعمدة حسب المدينة وفلتر للمنطقة. أعطني ملف JSON صالحًا للاستيراد، واذكر الافتراضات خارج الملف.

## الإعداد المحلي

1. استخدم مِجهَر ٢٫٧٫١ أو أحدث، وحسابك العادي الذي يدعم الدخول بكلمة مرور. يتطلب إعداد مسودة «يبني» في المجلد و«مع SQL» على القاعدة. مستوى «المنشئ» أو «تصفّح» يكفي لوصف الجداول المسموحة. إن كان الدخول محصورًا بموفر الهوية، استخدم [دليل المساعدات](../../frontend/public/llms.txt) مع وصف تسمح بمشاركته يدويًا.
2. ثبّت Node.js 22 أو أحدث على جهاز المساعد. احتفظ بنسخة من مجلد [الأداة](../../tools/mijhar-mcp) من المصدر مع ملفاتها الأربع `server.mjs` و`protocol.mjs` و`client.mjs` و`tools.mjs`. لا حزم إضافية. لا يلزم تثبيت شيء في حاوية مِجهَر.
3. أنشئ ملف JSON خاصًا بك خارج المستودع ومجلدات المساعد المشتركة، واجعل قراءته مقصورة عليك. في macOS وLinux استخدم صلاحية `600`. اكتب فيه الحقول الثلاثة الموضحة أدناه باستخدام محرر محلي. يجب أن يطابق `origin` عنوان مِجهَر العام الموثوق لديك، دون مسار. يتطلب الاتصال HTTPS باستثناء عنوان الجهاز المحلي. لا تضع محتوى الملف في المحادثة أو إعدادات المساعد أو سطر الأوامر.
4. اضبط خادم MCP المحلي حسب [المثال المشترك](#configuration)، وعدّل مسارَي الملفين إلى مسارين مطلقين على جهازك. أعد تشغيل المساعد. جرّب طلب «اعرض وجهات مجهر المتاحة فقط». يمكن أن تصل أسماء القواعد والمجلدات والجداول والأعمدة إلى مزوّد المساعد، فاستخدم عميلًا تثق به وتأكد من السماح بمشاركة هذه البيانات.
5. عند استلام المسودة افتح **جديد ← استيراد مسودة لوحة**. ارفع محتوى `draft` وحده أو الصقه، واختر المجلد وقاعدة لكل مصدر. راجع الوجهة ومن يشاهد اللوحة، ثم افتح كل سؤال وافحص SQL، واضغط **موافقة وحفظ** إن وافقت.

تحتوي المسودة على ١ إلى ٢٤ سؤال SQL على لوحة واحدة. تُحفظ الأسئلة مع اللوحة. للسؤال المستقل وحده يمكنك نسخ استعلامه إلى «جديد ← استعلام SQL». المعاينة تفحص الشكل والصلاحيات والاستعلامات دون تنفيذها. لا يعرف الملف معرّفات وجهتك. إذا غيرت المجلد أو القاعدة في مجهر، تعاد المعاينة بالوجهة الجديدة لكل الأسئلة، فتأكد من توافق المحرك والجداول وتعريف الأرقام فيها. إغلاق المعاينة يلغي الحفظ. تُشغَّل أسئلة اللوحة عندما تفتحها بعد الاعتماد.

## لوحة بتبويبات أو بأكثر من قاعدة

استخدم مجهر والموصل من إصدار ٢٫٩٫٠ أو أحدث لدعم النسخة ٢ من المسودات. يدعم إصدار مجهر ٢٫٨٫١ النسخة ١ فقط، وهي لوحة بلا تبويبات على قاعدة واحدة. يستمر الموصل بإنتاج النسخة ١ لهذا النوع من اللوحات.

> جهّز لوحة بتبويبي «المبيعات» و«المرتجعات». استخدم قاعدة المتجر للسؤال الأول وقاعدة المحاسبة للثاني. وضّح لي خارج الملف أي قاعدة أختار لكل مصدر عند فتح المسودة.

يمكن لكل سؤال تحديد `project_id` خاص به، وإلا يستخدم القاعدة الافتراضية للطلب. يختار المساعد من القواعد التي تسمح بكتابة SQL. عند استخدام التبويبات يرسل اسم `tab` لكل سؤال، مع اسمين مختلفين على الأقل. يأتي ترتيبها بحسب أول ظهور في الأسئلة. عند الاستيراد اختر قاعدة مختلفة لكل مصدر مثل `Source 1` و`Source 2`، وراجع أسماء القواعد في المعاينة. عند تشابه الأسماء على نفس الخادم طابق رقم القاعدة مع قائمة `sources` المرافقة للملف. تختلف الأرقام بين الخوادم. كل سؤال يقرأ من قاعدة واحدة.

## تعديل سؤال محفوظ ووصف لوحة

حدّث الخادم والموصل معًا إلى نسخة تتضمن أداة `mijhar_propose_edit` وخيار «مراجعة تعديل المساعد» في قائمة السؤال. أعد تشغيل الموصل لفتح جلسة محدودة بالوجهات والمخطط ومعاينة الإنشاء. أداة الاقتراح تعمل محليًا حتى دون تسجيل الدخول. لا تعرف أسماء الأسئلة واللوحات المحفوظة ولا تقرأ محتواها. شارك فقط النصوص التي تسمح بإرسالها إلى المساعد.

> استخدم mijhar_propose_edit لاقتراح عنوان «الزيارات حسب المدينة» ورسم أعمدة، ووصف اللوحة «ملخص الزيارات في المدن خلال الأسبوع الجاري». أعطني محتوى draft وحده.

1. افتح السؤال المحفوظ في مجهر. من قائمة «…» اختر «مراجعة تعديل المساعد»، واختر لوحة تعرض السؤال ويمكنك تعديلها. تحتاج إلى صلاحية البناء في مجلد السؤال ومجلد اللوحة.
2. الصق المسودة أو افتح ملف JSON حتى ٤ كيلوبايت ثم اضغط «معاينة المسودة». يقتصر الملف على الحقول في المثال أدناه. العنوان حتى ١٢٠ حرفًا والوصف حتى ٢٤٠ حرفًا، وكلاهما مطلوب. يجب أن يتوافق نوع الرسم مع إعدادات السؤال المحفوظة.
3. قارن الفروق. يظهر تغيّر السؤال في اللوحات الأخرى أيضًا، حتى المحجوبة أو التي تُستعاد من المهملات. يتغيّر الوصف على اللوحة المختارة وحدها. عند الموافقة حدّد مربع المراجعة واضغط «موافقة وتطبيق». يمكنك رفض المسودة أو إغلاق النافذة دون تعديل الأصل.
4. إذا تغيّر الأصل أو مواضع السؤال أو مرّت عشر دقائق، أعد المعاينة وتحقق من الفروق مرة أخرى. إن انقطع الرد تستطيع إعادة الضغط بعد الخطأ دون كتابة التغييرات مرتين. لمراجعة الأرقام استخدم صفحة السؤال، فالمعاينة نفسها لا تنفّذ الاستعلام.

```json
{
  "version": 1,
  "question": { "title": "الزيارات حسب المدينة", "chart_type": "bar" },
  "dashboard": { "description": "ملخص الزيارات في المدن خلال الأسبوع الجاري." }
}
```

## Configuration

Use a private file outside the repository. Replace the empty fields locally. Use owner-only access on your operating system. On macOS or Linux, the connector checks ownership and rejects group or public permissions.

```json
{
  "origin": "https://mijhar.example.org",
  "email": "",
  "password": ""
}
```

The MCP host starts the connector over standard input and output. This example uses the common `mcpServers` layout. Adapt the field names to your host.

```json
{
  "mcpServers": {
    "mijhar": {
      "command": "node",
      "args": ["/absolute/path/to/mijhar-mcp/server.mjs"],
      "env": { "MIJHAR_MCP_CONFIG": "/absolute/private/path/mijhar.json" }
    }
  }
}
```

## English

1. Use Mijhar 2.7.1 or later and an account that supports password sign-in. Drafts require **Build** in the folder and **With SQL** on the database. **Builder** and **Browse** allow schema inspection. On identity-provider-only installations, follow the [manual guide](../../frontend/public/llms.txt) and supply approved schema details yourself.
2. Install Node.js 22 or later on the assistant’s machine. Keep the four runtime files from [the connector directory](../../tools/mijhar-mcp) together. No additional packages or changes to the Mijhar container are required.
3. Follow [Configuration](#configuration) above. Use your trusted instance’s exact public HTTPS origin without a path. HTTP is accepted for loopback only. Enter your account details only in a private file using a local editor. Keep it outside shared assistant folders, chat, command arguments and source control.
4. Set both absolute paths in the MCP host, then restart the host. Only connect an approved assistant. Your provider may receive database, folder, table and column names. Ask it to list your Mijhar destinations first.
5. Ask for a dashboard with one or more SQL questions. Copy only the returned `draft` object into **New → Import a dashboard draft**. Choose one database per source and a shared folder, confirm the audience, open every question and review its SQL before **Approve and save**. For a standalone question, copy its SQL into **New → SQL query**.

The file omits destination IDs. Changing the folder or database in Mijhar triggers a new preview for the whole dashboard. Verify that the chosen database has the intended engine, tables and business definitions. Preview checks structure, permissions and SQL without executing queries. Closing it leaves no content. Approval creates the dashboard and its saved questions together. Opening the dashboard then runs its questions.

## Tools

| Tool | Input | Output |
| --- | --- | --- |
| `mijhar_workspace` | Optional `offset` | Active databases with engine and SQL grant, then buildable folder paths |
| `mijhar_schema` | `project_id`, optional `table` and `offset` | Table names, or columns and foreign keys for an exact table name |
| `mijhar_preview` | `folder_id`, `project_id`, `title`, 1–24 `questions`, optional `description` and `filters` | Destination names and a portable `draft` for review |
| `mijhar_propose_edit` | `question.title`, `question.chart_type`, `dashboard.description` | A local version 1 edit proposal with no IDs. No sign-in or network request |

For tabs or multiple databases, use the connector and server from Mijhar 2.9.0 or later. Mijhar 2.8.1 supports only version 1. The connector still produces version 1 for a single database without tabs.

Override the default `project_id` on individual questions to use another database with SQL access. Each query uses one database. For tabs, supply `tab` on every question and use at least two names. Tabs follow the first appearance of each name. Keep the returned `sources` list beside the file to match each label to a distinct database during import. Use the local database ID to tell identical names apart on the same installation. IDs can differ on another server.

The first two tools return up to 50 items. Pass `next_offset` back as `offset` until it is null. Each question needs `title`, `sql_query` and `chart_type`. A question’s `filters` lists names declared on the dashboard. Optional `width` spans 1–24 units and `height` spans 1–3 rows. The assistant receives no sample records. It cannot execute or save questions through these tools.

### Edit a saved question and a dashboard

Update both the server and connector to a build with the edit proposal tool and the **Review assistant edits** menu item. Restart the connector to open a session restricted to the first three tools. The proposal tool has no access to saved questions or dashboards. Share only text you are authorized to send to the assistant.

Ask the assistant for a new title (up to 120 characters), a compatible chart type and a dashboard description (up to 240 characters). Open the saved question, select **… → Review assistant edits**, then choose a dashboard showing it. You need Build access in both folders. Paste the returned `draft` alone or open a JSON file up to 4 KiB, following the example above.

Review the differences and affected dashboards. A shared question changes everywhere it appears, including hidden and restored dashboards. The description changes only on the selected dashboard. Check the acknowledgement and choose **Approve and apply**, or reject the draft. The preview runs no queries. Preview again after ten minutes or if the content or placement changed. Retrying after a lost response will not apply the same edit twice.

Each process uses one local configuration and signs in on first network use. After a rejected or expired sign-in, check the private file and restart the connector. The service rechecks current permissions on each request. Closing standard input requests sign-out. The connector reads up to 8 KiB of configuration and accepts 512 KiB per protocol message, 256 KiB per generated preview and 8 MiB per Mijhar response. Each HTTP request has a 15-second timeout.

The connector implements the [MCP initialization flow](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle), [stdio transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) and [tool calls](https://modelcontextprotocol.io/specification/2025-11-25/server/tools).
