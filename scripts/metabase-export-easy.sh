#!/usr/bin/env bash
# `just metabase-export` on a Mac: asks for the Metabase address and an API
# key once, keeps them in the login Keychain, and runs metabase-export.sh with
# them on every later run, so the owner types nothing after the first time.
# Without an API key it asks for the browser session value on each run and
# keeps nothing, because that value expires.
#
# The key reaches the Keychain through `security -i` on stdin, so it never
# appears in a process's arguments. `--forget` deletes both items.
set -euo pipefail
# A trace would print the key, so it stays off even under `bash -x`.
set +x

service=mijhar-metabase
root="$(cd "$(dirname "$0")/.." && pwd)"

command -v security >/dev/null || {
    echo "This command uses the macOS Keychain. Elsewhere use scripts/metabase-export.sh (docs/deploy/metabase.md)." >&2
    exit 1
}

# Prints the stored value of $1, or nothing.
stored() {
    security find-generic-password -s "$service" -a "$1" -w 2>/dev/null || true
}

# Stores $2 under $1, replacing an older value. The value goes on stdin.
store() {
    printf 'add-generic-password -U -s %s -a %s -w "%s"\n' "$service" "$1" "$2" | security -i >/dev/null
}

if [[ "${1:-}" == "--forget" ]]; then
    for account in url api-key; do
        security delete-generic-password -s "$service" -a "$account" >/dev/null 2>&1 || true
    done
    echo "حُذف عنوان Metabase ومفتاحه من سلسلة المفاتيح."
    exit 0
fi

url=$(stored url)
if [[ -z "$url" ]]; then
    read -r -p "عنوان Metabase كما تفتحه في المتصفح: " url
    url=${url%/}
    [[ "$url" == http* ]] || { echo "العنوان يبدأ بـ https:// أو http://" >&2; exit 1; }
    store url "$url"
fi

key=$(stored api-key)
if [[ -z "$key" ]]; then
    echo "الصق مفتاح API من Metabase ثم Enter (لن يظهر على الشاشة، ويُحفظ في سلسلة المفاتيح فلا يُطلب مرة أخرى)."
    echo "بلا مفتاح؟ اضغط Enter وحده، ثم الصق قيمة الجلسة من المتصفح لهذه المرة فقط."
    read -r -s -p "> " key
    echo
    # API keys are letters, digits, `_` and `-`; anything else would break the
    # quoting of the Keychain command, so it is refused.
    if [[ -n "$key" && ! "$key" =~ ^[A-Za-z0-9_+/=-]+$ ]]; then
        echo "هذا لا يشبه مفتاح API من Metabase. انسخه من جديد." >&2
        exit 1
    fi
    if [[ -n "$key" ]]; then
        store api-key "$key"
    fi
fi

if [[ -n "$key" ]]; then
    METABASE_URL="$url" METABASE_API_KEY="$key" exec "$root/scripts/metabase-export.sh"
fi
read -r -s -p "قيمة الجلسة (metabase.SESSION): " session
echo
[[ -n "$session" ]] || { echo "لم تُلصق قيمة." >&2; exit 1; }
METABASE_URL="$url" METABASE_SESSION="$session" exec "$root/scripts/metabase-export.sh"
