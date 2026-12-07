#!/usr/bin/env bash
# Saves Metabase cards, dashboards and collections to target/metabase-export/
# for the phase 1 risk report (`cargo run -p bi-engine --example metabase_risk`)
# and the import (`cargo run -p metabase-import`), which names folders after
# the collections.
# The API key reaches curl on stdin, so it never appears in the process list,
# the shell trace or the output.
set -euo pipefail

: "${METABASE_URL:?set METABASE_URL}"
: "${METABASE_API_KEY:?set METABASE_API_KEY}"
command -v jq >/dev/null || { echo "jq is required" >&2; exit 1; }

root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/target/metabase-export"
# Start clean so dashboards deleted in Metabase do not linger from older runs.
rm -rf "$out"
mkdir -p "$out/dashboards"

fetch() {
    printf 'x-api-key: %s\n' "$METABASE_API_KEY" |
        curl --silent --show-error --fail --header @- \
            --output "$2" "${METABASE_URL%/}/api/$1"
}

fetch card "$out/cards.json"
fetch dashboard "$out/dashboards.json"
fetch collection "$out/collections.json"

count=0
for id in $(jq -r '.[].id' "$out/dashboards.json"); do
    fetch "dashboard/$id" "$out/dashboards/$id.json"
    count=$((count + 1))
done

echo "saved $(jq length "$out/cards.json") cards, $count dashboards and $(jq length "$out/collections.json") collections to $out"
