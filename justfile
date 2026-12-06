set dotenv-load

# بوابة الجودة كاملة (القسم 4-د من PROJECT_PLAN.md)
check: check-rust check-web

check-rust:
    cargo fmt --all -- --check
    cargo clippy --workspace --all-targets -- -D warnings
    cargo test --workspace

check-web:
    cd frontend && npm run typecheck
    cd frontend && npm run lint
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
