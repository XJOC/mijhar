#!/usr/bin/env bash
# Fails on AGENTS.md rules that clippy and eslint cannot express, so they do
# not depend on a human reviewer. Each violation prints as "file:line: rule",
# and every check runs before the exit so one pass lists them all.
#
# Usage: scripts/check-rules.sh [repo-dir]   check the files git tracks
#        scripts/check-rules.sh --self-test  prove each rule fails on a bad file
#        scripts/check-rules.sh --i18n-report  each language's completeness (just i18n)
#
# Plain bash 3.2 and POSIX tools only: it has to run on a stock macOS and on
# Linux without installing anything.
set -u

# The one file allowed to print with println!: CLI output the user asked for.
CLI_OUTPUT_FILE="crates/bi-server/src/cli.rs"
MAX_RUST_LINES=350
COMMIT_OWNER="XJOC"
APPROVED_DEPS="scripts/approved-deps.txt"
I18N_DIR="frontend/src/i18n"
AR_MESSAGES="$I18N_DIR/ar.json"
EN_MESSAGES="$I18N_DIR/en.json"

SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"

# Files git tracks that still exist in the working tree.
tracked_files() {
  git ls-files -- "$@" | while IFS= read -r f; do
    if [ -f "$f" ]; then printf '%s\n' "$f"; fi
  done
}

# "<line number><TAB><text>" for the non-test part of a Rust file: everything
# before the first #[cfg(test)], skipping comment lines.
rust_prod_lines() {
  awk '/^[[:space:]]*#\[cfg\(test\)\]/ { exit }
       /^[[:space:]]*\/\// { next }
       { print FNR "\t" $0 }' "$1"
}

# Integration tests and examples are not product code.
is_test_or_example() {
  case "/$1" in */tests/* | */examples/*) return 0 ;; esac
  return 1
}

check_rust_file_size() {
  tracked_files '*.rs' | while IFS= read -r f; do
    if is_test_or_example "$f"; then continue; fi
    rust_prod_lines "$f" | awk -F '\t' -v f="$f" -v max="$MAX_RUST_LINES" '
      $2 ~ /^[[:space:]]*$/ { next }
      ++n > max { printf "%s:%s: rust-file-size: non-test code is over %d lines\n", f, $1, max; exit }'
  done
}

# Prints "<ecosystem> <file> <line> <name>" for every declared dependency.
declared_deps() {
  if [ -f Cargo.toml ]; then
    awk '/^[[:space:]]*\[/ {
           hdr = $0; gsub(/[[:space:]]/, "", hdr)
           in_deps = (hdr == "[workspace.dependencies]")
           if (hdr ~ /^\[workspace\.dependencies\./) {
             name = hdr; sub(/^\[workspace\.dependencies\./, "", name); sub(/\]$/, "", name)
             print "cargo Cargo.toml " FNR " " name
           }
           next
         }
         in_deps && /^[[:space:]]*[A-Za-z0-9_-]+[[:space:]]*[.=]/ {
           name = $0; sub(/^[[:space:]]*/, "", name); sub(/[[:space:]]*[.=].*/, "", name)
           print "cargo Cargo.toml " FNR " " name
         }' Cargo.toml
  fi
  if [ -f frontend/package.json ]; then
    awk '/"(dependencies|devDependencies)"[[:space:]]*:[[:space:]]*\{/ { in_deps = ($0 !~ /\}/); next }
         in_deps && /^[[:space:]]*\}/ { in_deps = 0; next }
         in_deps && /^[[:space:]]*"[^"]+"[[:space:]]*:/ {
           name = $0; sub(/^[[:space:]]*"/, "", name); sub(/".*/, "", name)
           print "npm frontend/package.json " FNR " " name
         }' frontend/package.json
  fi
}

check_approved_deps() {
  declared_deps | while read -r eco file line name; do
    if ! grep -qxF "$eco $name" "$APPROVED_DEPS" 2>/dev/null; then
      printf '%s:%s: approved-deps: %s is not in %s\n' "$file" "$line" "$name" "$APPROVED_DEPS"
    fi
  done
}

# A crate that names its own version would bypass the approved list, which is
# checked only against [workspace.dependencies]. A path-only dependency is a
# crate of this repository, not an outside library.
check_workspace_deps() {
  tracked_files 'crates/*/Cargo.toml' | while IFS= read -r f; do
    awk -v f="$f" '
      function report(line, name) { printf "%s:%d: workspace-deps: %s must use workspace = true\n", f, line, name }
      function close_table() { if (table != "" && !table_ok) report(table_line, table); table = "" }
      /^[[:space:]]*\[/ {
        close_table()
        hdr = $0; gsub(/[[:space:]]/, "", hdr)
        in_deps = (hdr ~ /^\[(.*\.)?(dev-|build-)?dependencies\]$/)
        if (hdr ~ /^\[(.*\.)?(dev-|build-)?dependencies\./) {
          table = hdr; sub(/^.*dependencies\./, "", table); sub(/\]$/, "", table)
          table_ok = 0; table_line = FNR
        }
        next
      }
      table != "" && /^[[:space:]]*workspace[[:space:]]*=[[:space:]]*true/ { table_ok = 1 }
      in_deps && /^[[:space:]]*[A-Za-z0-9_-]+[[:space:]]*[.=]/ {
        if ($0 ~ /^[[:space:]]*[A-Za-z0-9_-]+\.workspace[[:space:]]*=[[:space:]]*true/) next
        if ($0 ~ /\{.*workspace[[:space:]]*=[[:space:]]*true.*\}/) next
        if ($0 ~ /\{.*path[[:space:]]*=/ && $0 !~ /(version|git|registry)[[:space:]]*=/) next
        name = $0; sub(/^[[:space:]]*/, "", name); sub(/[[:space:]]*[.=].*/, "", name)
        report(FNR, name)
      }
      END { close_table() }' "$f"
  done
}

check_allow_reason() {
  tracked_files '*.rs' | while IFS= read -r f; do
    awk -v f="$f" '
      /#!?\[allow\(/ && prev !~ /^[[:space:]]*\/\// {
        printf "%s:%d: allow-reason: #[allow] needs a comment on the line above\n", f, FNR
      }
      { prev = $0 }' "$f"
  done
  tracked_files '*.js' '*.jsx' '*.mjs' '*.cjs' '*.ts' '*.tsx' | while IFS= read -r f; do
    awk -v f="$f" '
      /eslint-disable/ && !/eslint-disable.*--[[:space:]]+[^[:space:]*]/ {
        printf "%s:%d: allow-reason: eslint-disable needs \"-- <reason>\"\n", f, FNR
      }' "$f"
  done
}

# The engine streams rows: a whole result set or a JSON tree per cell would
# break the memory budget on large tables.
check_engine_memory() {
  tracked_files 'crates/bi-engine/src/*.rs' | while IFS= read -r f; do
    rust_prod_lines "$f" | awk -F '\t' -v f="$f" '
      $2 ~ /fetch_all/ {
        printf "%s:%s: engine-memory: fetch_all holds every row; read rows one by one with fetch\n", f, $1
      }
      $2 ~ /serde_json::(Value([^A-Za-z0-9_]|$)|\{([^}]*[ ,])?Value[ ,}])/ {
        printf "%s:%s: engine-memory: serde_json::Value per cell; write cells to the output buffer\n", f, $1
      }'
  done
}

# dbg! is left to clippy (dbg_macro = "deny"), which already covers it.
# Examples are developer tools that print their report, like tests.
check_print_macros() {
  tracked_files '*.rs' | while IFS= read -r f; do
    if [ "$f" = "$CLI_OUTPUT_FILE" ]; then continue; fi
    if is_test_or_example "$f"; then continue; fi
    rust_prod_lines "$f" | awk -F '\t' -v f="$f" -v cli="$CLI_OUTPUT_FILE" '
      $2 ~ /(^|[^A-Za-z0-9_])e?print(ln)?!/ {
        printf "%s:%s: print-macro: log with tracing; only %s prints CLI output\n", f, $1, cli
      }'
  done
}

# The UI shows a server error as errors.<code> from the translation file, so a
# code without a key reaches the user as a generic message. Codes are the
# string literals in `fn code` (EngineError, StoreError, LoginError) and in
# AppError's `fn status_and_code`.
check_error_codes() {
  tracked_files 'crates/*/src/*.rs' | while IFS= read -r f; do
    rust_prod_lines "$f" | awk -F '\t' '
      !in_fn && $2 ~ /fn (status_and_)?code\(/ { in_fn = 1; depth = 0 }
      in_fn {
        s = $2
        while (match(s, /"[a-z][a-z0-9_]*"/)) {
          print $1 "\t" substr(s, RSTART + 1, RLENGTH - 2)
          s = substr(s, RSTART + RLENGTH)
        }
        line = $2
        opened = gsub(/\{/, "", line); closed = gsub(/\}/, "", line)
        depth += opened - closed
        if (depth <= 0 && opened + closed > 0) in_fn = 0
      }' | while IFS="$(printf '\t')" read -r line code; do
      for messages in "$AR_MESSAGES" "$EN_MESSAGES"; do
        if ! grep -qF "\"errors.$code\":" "$messages" 2>/dev/null; then
          printf '%s:%s: error-codes: %s has no errors.%s in %s\n' "$f" "$line" "$code" "$code" "$messages"
        fi
      done
    done
  done
}

# The keys of a translation file, one per line. Plural forms (`x.one`, `x.other`)
# become `x.#`, because each language has the forms its own grammar needs.
i18n_keys() {
  sed -n 's/^  "\([^"]*\)":.*/\1/p' "$1" | sed -E 's/\.(zero|one|two|few|many|other)$/.#/' | sort -u
}

# Prints the plural forms a file holds for each base key that differ from what
# the language needs: Arabic uses all six, English two. $1 file, $2 forms.
i18n_plural_problems() {
  sed -En 's/^  "([^"]*)\.(zero|one|two|few|many|other)":.*/\1 \2/p' "$1" | awk -v want="$2" '
    { forms[$1] = forms[$1] " " $2 }
    END {
      n = split(want, w, " ")
      for (base in forms) {
        # A lone ".other" is an ordinary key such as "chart.other", not a plural.
        if (forms[base] == " other") continue
        for (i = 1; i <= n; i++) if (forms[base] !~ (" " w[i] "($| )")) printf "%s: %s.%s\n", base, base, w[i]
        m = split(forms[base], h, " ")
        for (i = 1; i <= m; i++) if (want !~ ("(^| )" h[i] "($| )")) printf "%s: %s.%s\n", base, base, h[i]
      }
    }' | sort -u
}

# Arabic and English hold every key, and any other language only keys that
# exist in both, so a key cannot appear in a language the reference lacks.
check_i18n_keys() {
  [ -f "$AR_MESSAGES" ] && [ -f "$EN_MESSAGES" ] || return 0
  ar_keys=$(i18n_keys "$AR_MESSAGES")
  en_keys=$(i18n_keys "$EN_MESSAGES")
  printf '%s\n' "$ar_keys" | comm -23 - <(printf '%s\n' "$en_keys") | sed "s#^#$EN_MESSAGES:1: i18n-keys: missing key #"
  printf '%s\n' "$en_keys" | comm -23 - <(printf '%s\n' "$ar_keys") | sed "s#^#$AR_MESSAGES:1: i18n-keys: missing key #"
  i18n_plural_problems "$AR_MESSAGES" "zero one two few many other" | sed "s#^#$AR_MESSAGES:1: i18n-keys: plural form #"
  i18n_plural_problems "$EN_MESSAGES" "one other" | sed "s#^#$EN_MESSAGES:1: i18n-keys: plural form #"
  tracked_files "$I18N_DIR/*.json" | while IFS= read -r f; do
    case "${f##*/}" in ar.json | en.json) continue ;; esac
    i18n_keys "$f" | comm -23 - <(printf '%s\n' "$ar_keys") | sed "s#^#$f:1: i18n-keys: key not in ar.json and en.json #"
  done
}

# Each language's share of the reference keys, then the keys it lacks.
i18n_report() {
  ref=$(printf '%s\n%s\n' "$(i18n_keys "$AR_MESSAGES")" "$(i18n_keys "$EN_MESSAGES")" | sort -u)
  total=$(printf '%s\n' "$ref" | wc -l | tr -d ' ')
  for f in "$I18N_DIR"/*.json; do
    missing=$(printf '%s\n' "$ref" | comm -23 - <(i18n_keys "$f"))
    lacks=$(printf '%s' "$missing" | grep -c .)
    echo "${f##*/}: $(( (total - lacks) * 100 / total ))% ($((total - lacks)) of $total keys)"
    if [ "$lacks" -gt 0 ]; then printf '%s\n' "$missing" | sed 's/^/  missing: /'; fi
  done
}

# Files that may hold Arabic letters in code, each with its reason. A shown
# string belongs in the translation files, so an entry is for text that is
# data about Arabic itself.
arabic_allowed() {
  case $1 in
    # Data about Arabic, not words shown to a person.
    frontend/src/features/dashboards/valueSearch.ts) return 0 ;;  # letter folding table for searching values
    frontend/src/features/dashboards/filters.ts) return 0 ;;      # "،" also separates typed filter values
    frontend/src/features/workspace/initial.ts) return 0 ;;       # the article "ال" is skipped for a monogram
  esac
  return 1
}

# Arabic letters in the code of a screen show in every language. Comments and
# tests may hold Arabic, and so may i18n/ (the translation files and their
# tests).
check_arabic_in_code() {
  pattern=$(printf '[\330-\333][\200-\277]')
  tracked_files 'frontend/src/*.ts' 'frontend/src/*.tsx' | while IFS= read -r f; do
    case $f in */i18n/* | *.test.ts | *.test.tsx) continue ;; esac
    if arabic_allowed "$f"; then continue; fi
    awk '
      { line = $0; out = ""
        while (line != "") {
          if (in_block) {
            i = index(line, "*/")
            if (i == 0) { line = ""; break }
            line = substr(line, i + 2); in_block = 0; continue
          }
          b = index(line, "/*"); l = match(line, /(^|[ \t;{(,])\/\//)
          if (l > 0) { l += (substr(line, l, 1) == "/" ? 0 : 1) }
          if (b > 0 && (l == 0 || b < l)) { out = out substr(line, 1, b - 1); line = substr(line, b + 2); in_block = 1; continue }
          if (l > 0) { out = out substr(line, 1, l - 1); line = ""; continue }
          out = out line; line = ""
        }
        print FNR "\t" out
      }' "$f" | LC_ALL=C grep -E "$pattern" | LC_ALL=C awk -F '\t' -v f="$f" '
      { printf "%s:%s: arabic-in-code: Arabic text in code; put it in ar.json and read it with t()\n", f, $1 }'
  done
}

# Grep prints "file:line:text"; keep the location and name the rule.
grep_tracked() {
  rule=$1 message=$2 pattern=$3
  tracked_files | tr '\n' '\0' | LC_ALL=C xargs -0 grep -nHIE -e "$pattern" /dev/null 2>/dev/null |
    LC_ALL=C awk -F: -v r="$rule" -v m="$message" '{ printf "%s:%s: %s: %s\n", $1, $2, r, m }'
}

# U+200E, U+200F, U+061C, U+202A..U+202E and U+2066..U+2069 as UTF-8 bytes.
# Written as octal escapes so this file holds none of them.
check_bidi_chars() {
  pattern=$(printf '\342\200[\216\217]|\330\234|\342\200[\252-\256]|\342\201[\246-\251]')
  grep_tracked bidi-chars "invisible text-direction character" "$pattern"
}

check_secret_files() {
  tracked_files | while IFS= read -r f; do
    case "${f##*/}" in
      .env.example) ;;
      .env | .env.*) printf '%s:1: secret-file: .env files must not be tracked\n' "$f" ;;
      id_rsa | id_dsa | id_ecdsa | id_ed25519 | *.p12 | *.pfx)
        printf '%s:1: secret-file: private key file is tracked\n' "$f" ;;
    esac
  done
  grep_tracked secret-file "private key in a tracked file" '-----BEGIN ([A-Z0-9]+ )*PRIVATE KEY-----'
}

# One name on the history. A machine's default account may be another, so a
# clone without its own user.name would commit under it. GitHub's web merges
# keep the author and commit as "GitHub". A shallow clone holds the last commit.
check_commit_owner() {
  git log --format='%h|%an|%cn' 2>/dev/null | awk -F '|' -v owner="$COMMIT_OWNER" '
    $2 != owner || ($3 != owner && $3 != "GitHub") {
      printf "%s:1: commit-owner: made by %s, committed by %s; every commit here is by %s\n", $1, $2, $3, owner
    }'
}

run_checks() {
  cd "$1" 2>/dev/null || { echo "check-rules: no such directory: $1" >&2; exit 2; }
  git rev-parse --is-inside-work-tree >/dev/null 2>&1 || { echo "check-rules: not a git repository: $1" >&2; exit 2; }
  out=$(
    check_rust_file_size
    check_approved_deps
    check_workspace_deps
    check_allow_reason
    check_engine_memory
    check_print_macros
    check_bidi_chars
    check_secret_files
    check_error_codes
    check_i18n_keys
    check_arabic_in_code
    check_commit_owner
  )
  if [ -n "$out" ]; then
    printf '%s\n' "$out"
    echo "check-rules: $(printf '%s\n' "$out" | wc -l | tr -d ' ') violation(s)" >&2
    exit 1
  fi
  echo "check-rules: OK"
}

# A repository that passes every rule, including the cases each rule allows.
make_fixture() {
  d=$1
  mkdir -p "$d/scripts" "$d/frontend/src/i18n" "$d/frontend/src/features/dashboards" "$d/crates/app/src" "$d/crates/app/examples" "$d/crates/bi-engine/src" \
    "$d/docs" "$d/${CLI_OUTPUT_FILE%/*}"
  git init -q "$d"
  printf '[workspace.dependencies]\nserde = "1"\n' >"$d/Cargo.toml"
  printf '# approved\ncargo serde\nnpm react\n' >"$d/$APPROVED_DEPS"
  printf '{\n  "dependencies": {\n    "react": "^19"\n  },\n  "devDependencies": {}\n}\n' >"$d/frontend/package.json"
  printf '[dependencies]\nserde.workspace = true\nbi-engine = { path = "../bi-engine" }\n[dev-dependencies]\nserde = { workspace = true, features = ["derive"] }\n' \
    >"$d/crates/app/Cargo.toml"
  printf '// Kept for the plugin API.\n#[allow(dead_code)]\nfn unused() {}\n\n#[cfg(test)]\nmod tests {\n    #[test]\n    fn prints() {\n        println!("tests may print");\n    }\n}\n' \
    >"$d/crates/app/src/lib.rs"
  printf 'pub fn run() {}\n' >"$d/crates/bi-engine/src/lib.rs"
  printf 'impl E {\n    pub fn code(&self) -> &'"'"'static str {\n        match self {\n            Self::Gone => "not_found",\n        }\n    }\n}\n\nfn label() -> &'"'"'static str {\n    "not_a_code"\n}\n' \
    >"$d/crates/app/src/error.rs"
  printf '{\n  "errors.not_found": "x",\n  "rows.one": "a",\n  "rows.other": "b"\n}\n' >"$d/$EN_MESSAGES"
  printf '{\n  "errors.not_found": "x",\n  "rows.zero": "a",\n  "rows.one": "a",\n  "rows.two": "a",\n  "rows.few": "a",\n  "rows.many": "a",\n  "rows.other": "b"\n}\n' >"$d/$AR_MESSAGES"
  printf '{\n}\n' >"$d/$I18N_DIR/fr.json"
  printf 'fn main() {\n    println!("report");\n}\n' >"$d/crates/app/examples/report.rs"
  printf 'pub fn done() {\n    println!("admin created");\n}\n' >"$d/$CLI_OUTPUT_FILE"
  printf '// eslint-disable-next-line no-console -- dev server output\nconsole.log(1);\n' >"$d/frontend/src/main.ts"
  printf '// تعليق بالعربية\n/* وكتلة\n   بالعربية */\nconst a = 1; // سطر\n' >"$d/frontend/src/comment.ts"
  printf 'const sample = "نص";\n' >"$d/frontend/src/i18n/words.ts"
  printf 'const sample = "نص";\n' >"$d/frontend/src/words.test.ts"
  printf 'const letters = { أ: 1 };\n' >"$d/frontend/src/features/dashboards/valueSearch.ts"
  printf 'KEY=\n' >"$d/.env.example"
  printf 'ملاحظات بالعربية مع English\n' >"$d/docs/notes.md"
}

# An empty commit in a fixture. $1 directory, $2 author, $3 committer.
commit_as() {
  GIT_AUTHOR_NAME=$2 GIT_COMMITTER_NAME=$3 GIT_AUTHOR_EMAIL=a@example.invalid GIT_COMMITTER_EMAIL=a@example.invalid \
    git -C "$1" -c commit.gpgsign=false commit -q --allow-empty --no-verify -m "chore: sample"
}

# Each "case:rule" breaks one rule in a clean fixture.
SELF_TEST_CASES="rust-file-size:rust-file-size approved-deps-cargo:approved-deps
  approved-deps-npm:approved-deps workspace-deps:workspace-deps allow-reason-rust:allow-reason
  allow-reason-eslint:allow-reason engine-memory-fetch:engine-memory engine-memory-value:engine-memory
  print-macro:print-macro bidi-chars:bidi-chars secret-file-env:secret-file secret-file-key:secret-file
  error-codes:error-codes error-codes-en:error-codes|i18n-keys i18n-missing-en:i18n-keys i18n-missing-ar:i18n-keys
  i18n-plural-en:i18n-keys i18n-plural-ar:i18n-keys i18n-extra-language:i18n-keys
  arabic-string:arabic-in-code arabic-jsx:arabic-in-code arabic-after-comment:arabic-in-code
  commit-author:commit-owner commit-committer:commit-owner"

break_rule() {
  d=$1
  case $2 in
    rust-file-size) awk 'BEGIN { for (i = 0; i <= 350; i++) print "fn f" i "() {}" }' >"$d/crates/app/src/big.rs" ;;
    approved-deps-cargo) printf 'left-pad = "1"\n' >>"$d/Cargo.toml" ;;
    approved-deps-npm) printf '{\n  "devDependencies": {\n    "left-pad": "^1"\n  }\n}\n' >"$d/frontend/package.json" ;;
    workspace-deps) printf 'rand = { path = "../rand", version = "0.8" }\n' >>"$d/crates/app/Cargo.toml" ;;
    allow-reason-rust) printf 'fn a() {}\n#[allow(dead_code)]\nfn b() {}\n' >"$d/crates/app/src/other.rs" ;;
    allow-reason-eslint) printf '// eslint-disable-next-line no-console\nconsole.log(2);\n' >"$d/frontend/src/other.ts" ;;
    engine-memory-fetch) printf 'pub async fn rows() { q.fetch_all(&pool).await; }\n' >>"$d/crates/bi-engine/src/lib.rs" ;;
    engine-memory-value) printf 'use serde_json::{json, Value};\n' >>"$d/crates/bi-engine/src/lib.rs" ;;
    print-macro) printf 'pub fn shout() {\n    println!("hi");\n}\n' >"$d/crates/app/src/shout.rs" ;;
    bidi-chars) printf 'mark \342\200\217 here\n' >>"$d/docs/notes.md" ;;
    secret-file-env) printf 'SECRET=1\n' >"$d/.env" ;;
    secret-file-key) printf -- '-----BEGIN %s-----\nabc\n' 'PRIVATE KEY' >"$d/docs/key.txt" ;;
    error-codes) for f in "$AR_MESSAGES" "$EN_MESSAGES"; do printf '{\n  "errors.unknown": "x"\n}\n' >"$d/$f"; done ;;
    error-codes-en) printf '{\n  "errors.other": "x"\n}\n' >"$d/$EN_MESSAGES" ;;
    i18n-missing-en) printf '{\n  "errors.not_found": "x"\n}\n' >"$d/$EN_MESSAGES" ;;
    i18n-missing-ar) printf '{\n  "errors.not_found": "x",\n  "extra": "y"\n}\n' >"$d/$EN_MESSAGES" ;;
    i18n-plural-en) printf '{\n  "errors.not_found": "x",\n  "rows.one": "a",\n  "rows.few": "a",\n  "rows.other": "b"\n}\n' >"$d/$EN_MESSAGES" ;;
    i18n-plural-ar) printf '{\n  "errors.not_found": "x",\n  "rows.one": "a",\n  "rows.other": "b"\n}\n' >"$d/$AR_MESSAGES" ;;
    arabic-string) printf 'const label = "نص";\n' >"$d/frontend/src/label.ts" ;;
    arabic-jsx) printf 'export const A = () => <b>نص</b>;\n' >"$d/frontend/src/A.tsx" ;;
    arabic-after-comment) printf '/* x */ const label = "نص"; // y\n' >"$d/frontend/src/label.ts" ;;
    commit-author) commit_as "$d" "someone-else" "$COMMIT_OWNER" ;;
    commit-committer) commit_as "$d" "$COMMIT_OWNER" "someone-else" ;;
    i18n-extra-language) printf '{\n  "only_here": "y"\n}\n' >"$d/$I18N_DIR/fr.json" ;;
  esac
}

# Prints a failure reason, or nothing when the fixture behaved as expected.
expect_result() {
  dir=$1 rule=$2
  out=$("$SELF" "$dir" 2>/dev/null)
  status=$?
  if [ -z "$rule" ]; then
    if [ "$status" -ne 0 ]; then printf 'clean fixture failed:\n%s\n' "$out"; fi
    return
  fi
  if [ "$status" -ne 1 ]; then printf 'expected exit 1, got %s\n' "$status"; return; fi
  if printf '%s\n' "$out" | grep -Evq ": ($rule): "; then printf 'unexpected output:\n%s\n' "$out"; fi
  if ! printf '%s\n' "$out" | grep -Eq ": ${rule%%|*}: "; then printf 'no %s violation:\n%s\n' "${rule%%|*}" "$out"; fi
}

self_test() {
  tmp=$(mktemp -d "${TMPDIR:-/tmp}/check-rules.XXXXXX") || exit 2
  trap 'rm -rf "$tmp"' EXIT
  make_fixture "$tmp/clean"
  commit_as "$tmp/clean" "$COMMIT_OWNER" "$COMMIT_OWNER"
  commit_as "$tmp/clean" "$COMMIT_OWNER" "GitHub"
  git -C "$tmp/clean" add -A
  failed=0
  reason=$(expect_result "$tmp/clean" "")
  if [ -n "$reason" ]; then echo "self-test clean: $reason"; failed=1; fi
  for pair in $SELF_TEST_CASES; do
    name=${pair%%:*} rule=${pair#*:}
    make_fixture "$tmp/$name"
    break_rule "$tmp/$name" "$name"
    git -C "$tmp/$name" add -A
    reason=$(expect_result "$tmp/$name" "$rule")
    if [ -n "$reason" ]; then echo "self-test $name: $reason"; failed=1; fi
  done
  if [ "$failed" -ne 0 ]; then exit 1; fi
  echo "check-rules self-test: OK"
}

case "${1:-}" in
  --self-test) self_test ;;
  --i18n-report) i18n_report ;;
  -h | --help) sed -n '2,11p' "$0" ;;
  *) run_checks "${1:-.}" ;;
esac
