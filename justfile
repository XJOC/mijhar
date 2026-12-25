set dotenv-load

# بوابة الجودة كاملة (القسم 4-د من PROJECT_PLAN.md)
check: check-rules check-rust check-web

# قواعد AGENTS.md التي لا يفرضها clippy ولا eslint. الاختبار الذاتي أولاً، حتى لا يمرّ فحص معطّل.
check-rules:
    scripts/check-rules.sh --self-test
    scripts/check-rules.sh

check-rust:
    cargo fmt --all -- --check
    cargo clippy --workspace --all-targets -- -D warnings
    cargo test --workspace

check-web:
    cd frontend && npm run typecheck
    cd frontend && npm run lint
    cd frontend && npm run test
    cd frontend && npm run build

# نسبة اكتمال كل لغة ومفاتيحها الناقصة (docs/translating.md)
i18n:
    scripts/check-rules.sh --i18n-report

# الخادم في وضع التطوير على BIND_ADDR
dev-server:
    cargo run -p bi-server

# الواجهة في وضع التطوير، وتحوّل /api إلى الخادم
dev-web:
    cd frontend && npm run dev

# الإصدار الكامل: الواجهة أولاً لأن الخادم يضمّها وقت الترجمة، ثم target/release/mijhar
release:
    cd frontend && npm ci && npm run build
    cargo build --release --locked -p bi-server

# فحص الذاكرة: حمل ثم هدوء ثم قراءة RSS. الحد الرسمي يُقاس على Linux بهدوء 60 ثانية.
# بلا MEM_DB_URL (قاعدة فيها scripts/mem-seed.sql) يقيس /health وحده ويطبع ذلك.
mem quiet="60":
    cargo build --release -p bi-server
    QUIET_SECONDS={{quiet}} scripts/mem-check.sh

# فحص الذاكرة الرسمي: 100 طلب متنوع على مسار الاستعلام داخل Docker على Linux، مع MySQL مؤقتة.
# cases: arena2 (الصورة كما تُشحن) وglibc (بلا MALLOC_ARENA_MAX) وtrim، مفصولة بمسافة.
# لقياس صورة منشورة دون إعادة بناء المصدر استخدم MEM_RELEASE_IMAGE=ghcr.io/xjoc/mijhar:v2.7.1 just mem-linux
mem-linux quiet="60" cases="arena2":
    QUIET_SECONDS={{quiet}} MALLOC_CASES="{{cases}}" scripts/mem-linux.sh

# فحص الترقية: خادم آخر إصدار منشور يصنع بيانات تجريبية، ثم يفتحها خادم هذا الفرع، ثم تُستعاد النسخة الاحتياطية على المنشور.
# للترقية من إصدار أقدم: RELEASE=v2.10.0 just upgrade-linux
upgrade-linux:
    scripts/upgrade-linux.sh

# مكدس حارس SQL في بناء الإصدار: ما يأخذه كل مستوى يتغير مع المترجم و`sqlparser` وطريقة البناء، ولا يظهر في بناء التطوير
test-stack:
    cargo test --release --locked -p bi-engine --lib guard::nesting

# اختبارات المحرك الحية على MySQL 8 وMariaDB 11 في Docker، ثم تُحذف الحاويتان
test-db *args:
    scripts/test-db.sh {{args}}

# تصدير Metabase بأمر واحد على Mac: العنوان ومفتاح API يُسألان أول مرة ويُحفظان في سلسلة المفاتيح (--forget يحذفهما)
metabase-export *args:
    scripts/metabase-export-easy.sh {{args}}
