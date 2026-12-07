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

# الخادم في وضع التطوير على BIND_ADDR
dev-server:
    cargo run -p bi-server

# الواجهة في وضع التطوير، وتحوّل /api إلى الخادم
dev-web:
    cd frontend && npm run dev

# فحص الذاكرة: حمل ثم هدوء ثم قراءة RSS. الحد الرسمي يُقاس على Linux بهدوء 60 ثانية.
mem quiet="60":
    cargo build --release -p bi-server
    QUIET_SECONDS={{quiet}} scripts/mem-check.sh

# فحص الذاكرة الرسمي: الحمل نفسه داخل صورة Docker على Linux (glibc مع MALLOC_ARENA_MAX=2)
mem-linux quiet="60":
    QUIET_SECONDS={{quiet}} scripts/mem-linux.sh

# اختبارات المحرك الحية على MySQL 8 وMariaDB 11 في Docker، ثم تُحذف الحاويتان
test-db *args:
    scripts/test-db.sh {{args}}
