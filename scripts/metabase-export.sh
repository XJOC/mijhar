#!/usr/bin/env bash
# Saves Metabase cards, dashboards, collections and the fields that Field
# Filters name to target/metabase-export/ for the phase 1 risk report (`cargo run -p bi-engine --example metabase_risk`)
# and the import (`cargo run -p metabase-import`), which names folders after
# the collections. Steps for the owner: docs/deploy/metabase.md.
#
# Signs in with METABASE_SESSION, the metabase.SESSION cookie of a browser
# that is already signed in, or with METABASE_API_KEY. The secret reaches curl
# on stdin, so it never appears in the process list, the shell trace or the
# output.
#
# Each response goes from curl through metabase-export.jq in a pipe, and only
# the fields the two tools read are written. The raw response never touches
# the disk, not even as a temporary file.
set -euo pipefail
# A trace would print the secret, so it stays off even under `bash -x`.
set +x

: "${METABASE_URL:?set METABASE_URL}"
if [[ -n "${METABASE_API_KEY:-}" ]]; then
    auth_header=x-api-key
    auth_secret=$METABASE_API_KEY
elif [[ -n "${METABASE_SESSION:-}" ]]; then
    auth_header=X-Metabase-Session
    auth_secret=$METABASE_SESSION
else
    echo "set METABASE_SESSION (the metabase.SESSION cookie from the browser) or METABASE_API_KEY" >&2
    exit 1
fi
command -v jq >/dev/null || { echo "jq is required" >&2; exit 1; }

root="$(cd "$(dirname "$0")/.." && pwd)"
filter="$root/scripts/metabase-export.jq"
out="$root/target/metabase-export"
# Start clean so dashboards deleted in Metabase do not linger from older runs.
rm -rf "$out"
mkdir -p "$out/dashboards"

# Prints the raw response of one API path. Every caller pipes it straight
# into jq.
request() {
    printf '%s: %s\n' "$auth_header" "$auth_secret" |
        curl --silent --show-error --fail --header @- "${METABASE_URL%/}/api/$1"
}

# Writes the filtered response of one API path to a file. The filtered body
# waits in memory until jq succeeds, so a failed request or an unexpected
# shape stops the script without leaving a half-written file.
save() {
    local body
    body=$(request "$1" | jq --arg kind "$2" --from-file "$filter")
    printf '%s\n' "$body" >"$3"
}

save card cards "$out/cards.json"
save dashboard dashboards "$out/dashboards.json"
save collection collections "$out/collections.json"

count=0
for id in $(jq -r '.[].id' "$out/dashboards.json"); do
    save "dashboard/$id" dashboard "$out/dashboards/$id.json"
    count=$((count + 1))
done

# Field Filters name their column by field id. Each id is requested once, and
# the responses stream into one jq run that keeps the allowed keys of each.
# `exit` makes one failed request fail the export instead of leaving a field
# out of the file.
field_ids=$(jq -r --arg kind field-ids --from-file "$filter" "$out/cards.json")
fields=$(for id in $field_ids; do request "field/$id" || exit 1; done |
    jq --slurp --arg kind fields --from-file "$filter")
printf '%s\n' "$fields" >"$out/fields.json"

echo "saved $(jq length "$out/cards.json") cards, $count dashboards, $(jq length "$out/collections.json") collections and $(jq length "$out/fields.json") fields to $out"
