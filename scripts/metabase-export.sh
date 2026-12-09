#!/usr/bin/env bash
# Saves Metabase cards, dashboards, collections, the connection fields of its
# databases (never a password), and the fields and tables they name, to
# target/metabase-export/ for the risk report
# (`cargo run -p bi-engine --example metabase_risk`) and the import
# (`cargo run -p metabase-import`), which names folders after the collections. Steps for the owner: docs/deploy/metabase.md.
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

# Prints the responses for each id in $3 under the API path $2 as one
# filtered array of kind $1. Each id is requested once, and the responses
# stream into one jq run. `exit` makes one failed request fail the export
# instead of leaving an entry out of the array.
fetch_body() {
    for id in $3; do request "$2/$id" || exit 1; done |
        jq --slurp --arg kind "$1" --from-file "$filter"
}

# Writes the array `fetch_body` prints to $1.json. The body waits in memory
# until it is whole, so a failure leaves no half-written file.
fetch() {
    local body
    body=$(fetch_body "$1" "$2" "$3")
    printf '%s\n' "$body" >"$out/$1.json"
}

# The card list gives two files: the filtered cards and, per chart type, how
# many cards carry each chart setting key. jq counts the keys before it drops
# the settings it does not keep, so only the filtered body reaches the shell.
cards=$(request card | jq --arg kind card-files --from-file "$filter")
for part in cards viz-keys; do
    printf '%s\n' "$cards" | jq --arg part "$part" '.[$part]' >"$out/$part.json"
done
save dashboard dashboards "$out/dashboards.json"
save collection collections "$out/collections.json"
save database databases "$out/databases.json"

count=0
for id in $(jq -r '.[].id' "$out/dashboards.json"); do
    save "dashboard/$id" dashboard "$out/dashboards/$id.json"
    count=$((count + 1))
done

# Field Filters, builder questions and the dashboard filters mapped to a
# builder question name columns by field id, and builder questions name
# their tables by table id. The ids are assigned before use, so a failed jq
# run stops the export under `set -e`.
shopt -s nullglob
field_ids=$(jq -r --slurp --arg kind field-ids --from-file "$filter" \
    "$out/cards.json" "$out"/dashboards/*.json)
table_ids=$(jq -r --arg kind table-ids --from-file "$filter" "$out/cards.json")
# The field a foreign key points at is what an implicit join joins to, and
# no question needs to name it, so it is requested after the first round.
fields=$(fetch_body fields field "$field_ids")
target_ids=$(printf '%s\n' "$fields" |
    jq -r --arg kind fk-target-ids --from-file "$filter")
targets=$(fetch_body fields field "$target_ids")
# A join that adds all its table's columns needs them, though no question
# names each one.
table_fields=$(for id in $table_ids; do request "table/$id/query_metadata" || exit 1; done |
    jq --slurp --arg kind table-fields --from-file "$filter")
printf '%s\n' "$fields" "$targets" "$table_fields" |
    jq --slurp --arg kind merge-fields --from-file "$filter" >"$out/fields.json"
fetch tables table "$table_ids"

echo "saved $(jq length "$out/cards.json") cards, $count dashboards, $(jq length "$out/collections.json") collections, $(jq length "$out/fields.json") fields and $(jq length "$out/tables.json") tables, plus $(jq length "$out/databases.json") databases, to $out"
