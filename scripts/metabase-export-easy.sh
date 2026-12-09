#!/usr/bin/env bash
# `just metabase-export` on a Mac: asks for the Metabase address and an API
# key once, keeps them in the login Keychain, and runs metabase-export.sh with
# them on every later run, so the owner types nothing after the first time.
# Without a stored key it asks for one pasted value: an API key is kept, a
# browser session value is used for that run only, because it expires.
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
if [[ -n "$key" ]]; then
    METABASE_URL="$url" METABASE_API_KEY="$key" exec "$root/scripts/metabase-export.sh"
fi

# One prompt takes either value: Metabase API keys start with `mb_`, and
# anything else is the browser session, used for this run only because it
# expires. Telling them apart here keeps a session value out of the Keychain.
echo "الصق قيمة الجلسة (metabase.SESSION) أو مفتاح API، ثم Enter. لن يظهر شيء على الشاشة."
read -r -s -p "> " secret
echo
[[ -n "$secret" ]] || { echo "لم تُلصق قيمة." >&2; exit 1; }
if [[ "$secret" == mb_* ]]; then
    # Anything outside these characters would break the quoting of the
    # Keychain command, so it is refused.
    [[ "$secret" =~ ^[A-Za-z0-9_+/=-]+$ ]] || { echo "هذا لا يشبه مفتاح API من Metabase. انسخه من جديد." >&2; exit 1; }
    store api-key "$secret"
    echo "حُفظ المفتاح، فلن يُطلب مرة أخرى."
    METABASE_URL="$url" METABASE_API_KEY="$secret" exec "$root/scripts/metabase-export.sh"
fi
METABASE_URL="$url" METABASE_SESSION="$secret" exec "$root/scripts/metabase-export.sh"
