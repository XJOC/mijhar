#!/usr/bin/env bash
# Fills every table of a local trial database with random rows that follow
# each column's type, so dashboards moved from Metabase have something to show
# without any real data. Load the schema first (no rows), then run this.
#
# Usage: scripts/fake-fill.sh --database <name> [--rows 2000] [--seed 1]
#
# The client runs inside the database container, so the machine needs Docker
# only. Connection, as seen from inside that container:
#   FAKE_DB_CONTAINER  default mijhar-trial-db-mariadb-1
#   FAKE_DB_HOST       127.0.0.1 or localhost only (default 127.0.0.1)
#   FAKE_DB_PORT       default 3306
#   FAKE_DB_USER, FAKE_DB_PASSWORD   an account that may write
#
# Refuses a database with a non-empty table, with no way around it: running it
# by mistake on a real server must not be able to mix fake rows into real ones.
# The same seed gives the same rows on the same day; dates follow today.
set -euo pipefail

DATABASE=""
ROWS=2000
SEED=1
MAX_ROWS=1000000

usage() {
  echo "usage: scripts/fake-fill.sh --database <name> [--rows 2000] [--seed 1]" >&2
  exit 2
}

die() {
  echo "fake-fill: $*" >&2
  exit 1
}

while [ $# -gt 0 ]; do
  case "$1" in
  --database | --rows | --seed) [ $# -ge 2 ] || usage ;;
  *) usage ;;
  esac
  case "$1" in
  --database) DATABASE=$2 ;;
  --rows) ROWS=$2 ;;
  --seed) SEED=$2 ;;
  esac
  shift 2
done

[ -n "$DATABASE" ] || usage
case "$DATABASE" in *[\`\'\"\\]*) die "the database name may not hold quotes or backslashes" ;; esac
case "$ROWS" in '' | *[!0-9]*) die "--rows takes a whole number" ;; esac
case "$SEED" in '' | *[!0-9]*) die "--seed takes a whole number" ;; esac
[ ${#ROWS} -le 7 ] && [ ${#SEED} -le 18 ] || die "--rows or --seed is too large"
ROWS=$((10#$ROWS))
[ "$ROWS" -ge 1 ] && [ "$ROWS" -le $MAX_ROWS ] || die "--rows must be between 1 and $MAX_ROWS"

HOST=${FAKE_DB_HOST:-127.0.0.1}
PORT=${FAKE_DB_PORT:-3306}
CONTAINER=${FAKE_DB_CONTAINER:-mijhar-trial-db-mariadb-1}
case "$HOST" in
127.0.0.1 | localhost) ;;
*) die "FAKE_DB_HOST must be 127.0.0.1 or localhost: this script fills local trial servers only" ;;
esac
# A remote Docker engine would make "local" mean someone else's server.
case "${DOCKER_HOST:-}" in
'' | unix://*) ;;
*) die "DOCKER_HOST points to a remote engine; use the local one" ;;
esac
case "$PORT" in '' | *[!0-9]*) die "FAKE_DB_PORT takes a number" ;; esac
: "${FAKE_DB_USER:?set FAKE_DB_USER}" "${FAKE_DB_PASSWORD:?set FAKE_DB_PASSWORD}"

CLIENT=$(docker exec "$CONTAINER" sh -c 'command -v mariadb || command -v mysql' 2>/dev/null) ||
  die "no MySQL client in container $CONTAINER (is it running?)"
# The MariaDB client warns on every call that a local TCP login without TLS
# skips the certificate check; the server is in the same container.
TLS_ARGS=()
case "$CLIENT" in */mariadb) TLS_ARGS=(--skip-ssl-verify-server-cert) ;; esac

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# The password travels in the environment of `docker exec`, never in its
# arguments, so `ps` does not show it.
client() {
  MYSQL_PWD="$FAKE_DB_PASSWORD" docker exec -i -e MYSQL_PWD "$CONTAINER" "$CLIENT" \
    --host="$HOST" --port="$PORT" --user="$FAKE_DB_USER" ${TLS_ARGS[@]+"${TLS_ARGS[@]}"} \
    --default-character-set=utf8mb4 --batch --raw --skip-column-names "$@"
}

# Backtick-quotes an identifier.
qi() {
  printf '`%s`' "${1//\`/\`\`}"
}

# Arabic words go only into utf8 columns; latin1 would refuse them.
WORDS_EN="'alpha','beta','north','south','report','order','client','note','river','stone','green','light','field','paper','cloud','metal'"
WORDS_AR="'alpha','beta','north','south','report','order','client','note','مركز','طلب','عميل','تقرير','شمال','جنوب','ملاحظة','فرع'"
# Short text columns usually hold a status or a kind: 8 values make filters
# and group-bys find matches.
CATS_EN="'active','pending','paid','closed','new','draft','cancelled','done'"
CATS_AR="'active','pending','paid','closed','نشط','معلق','مدفوع','مغلق'"
# Times count back from the end of today, not from NOW(), so a second run with
# the same seed on the same day writes the same rows.
END_OF_TODAY="TIMESTAMP(CURDATE(), '23:59:59')"

pow10() {
  local p=1 i
  for ((i = 0; i < $1; i++)); do p=$((p * 10)); done
  echo "$p"
}

# The numbers 1..ROWS as derived table `s`, from a cross join of digits:
# one statement per table, no loop over rows.
sequence() {
  local last=$((ROWS - 1)) i from="" sum="1" place=1
  local digit="(SELECT 0 d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
    UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9)"
  for ((i = 0; i < ${#last}; i++)); do
    from="$from${from:+, }$digit d$i"
    sum="$sum + d$i.d * $place"
    place=$((place * 10))
  done
  printf '(SELECT %s AS n FROM %s) s WHERE s.n <= %s' "$sum" "$from" "$ROWS"
}

# Counts the members of an ENUM or SET type such as enum('a','it''s').
member_count() {
  local body=${1#*(}
  body=${body%)*}
  body=${body//\'\'/}
  body=${body//@/}
  body=${body//\',\'/@}
  body=${body//[!@]/}
  echo $((${#body} + 1))
}

# A few random words; $1 is the hash and $2 the word list.
sentence() {
  printf "CONCAT_WS(' ', ELT(1 + %s MOD 16, %s), ELT(1 + (%s DIV 16) MOD 16, %s), ELT(1 + (%s DIV 256) MOD 16, %s))" \
    "$1" "$2" "$1" "$2" "$1" "$2"
}

# A number in 0..2^32-1 that depends on the seed, the column and the row.
# MD5, not CRC32: CRC32 is linear, so every column would repeat the same
# pattern over the rows and group-bys of two columns would line up.
row_hash() {
  printf "CAST(CONV(LEFT(MD5(CONCAT('%s:%s:%s%s:', s.n)), 8), 16, 10) AS UNSIGNED)" "$SEED" "$ti" "$ci" "$1"
}

# Sets EXPR to the value of the current column for row s.n, from the fields
# build_inserts read. Fails for a type it does not know.
column_expr() {
  local h max=1000000 words=$WORDS_EN cats=$CATS_EN
  h=$(row_hash "")
  case "$charset" in utf8*)
    words=$WORDS_AR
    cats=$CATS_AR
    ;;
  esac
  case "$dtype" in
  # Small numbers such as a percentage, under the CHECKs these often carry.
  tinyint) max=100 ;;
  smallint) max=32767 ;;
  esac
  local int="tinyint smallint mediumint int integer bigint" num="decimal numeric float double real"
  local str="char varchar tinytext text mediumtext longtext" kind=other
  case " $int " in *" $dtype "*) kind=int ;; esac
  case " $num " in *" $dtype "*) kind=num ;; esac
  case " $str " in *" $dtype "*) kind=str ;; esac

  if [ "$json" = 1 ]; then
    EXPR="JSON_OBJECT('n', s.n, 'tag', ELT(1 + $h MOD 8, $CATS_EN))"
    return
  fi
  # Keys come from the row number, so they stay unique.
  if [ "$uniq" = 1 ]; then
    case "$kind:$dtype" in
    int:* | num:*) EXPR="s.n" && return ;;
    str:*) EXPR="CAST(s.n AS CHAR)" && return ;;
    *:date) EXPR="CURDATE() - INTERVAL s.n DAY" && return ;;
    *:datetime | *:timestamp) EXPR="$END_OF_TODAY - INTERVAL s.n MINUTE" && return ;;
    esac
  fi
  # References point at a row that exists, so JOINs find matches.
  if [ "$fk" = 1 ] || [ "${col%_id}" != "$col" ]; then
    local top=$ROWS
    [ "$max" -lt "$top" ] && top=$max
    case "$kind" in
    int) EXPR="1 + $h MOD $top" && return ;;
    str) EXPR="CAST(1 + $h MOD $ROWS AS CHAR)" && return ;;
    esac
  fi
  type_expr "$h" "$max" "$words" "$cats"
}

# The value by type alone. Arguments: hash, integer maximum, words, categories.
type_expr() {
  local h=$1 bits
  case "$dtype" in
  tinyint) case "$ctype" in "tinyint(1)"*) EXPR="$h MOD 2" ;; *) EXPR="$h MOD $(($2 + 1))" ;; esac ;;
  smallint | mediumint | int | integer | bigint) EXPR="$h MOD $(($2 + 1))" ;;
  decimal | numeric)
    bits=$((prec - scale))
    [ "$bits" -gt 6 ] && bits=6
    EXPR="TRUNCATE($h / 4294967296 * $(pow10 "$bits"), $scale)"
    ;;
  float | double | real) EXPR="ROUND($h / 4294967296 * 10000, 2)" ;;
  char | varchar)
    if [ "$maxlen" -le 32 ]; then
      EXPR="LEFT(ELT(1 + $h MOD 8, $4), $maxlen)"
    else
      EXPR="LEFT($(sentence "$h" "$3"), $maxlen)"
    fi
    ;;
  tinytext | text | mediumtext | longtext) EXPR=$(sentence "$h" "$3") ;;
  date) EXPR="CURDATE() - INTERVAL ($h MOD 730) DAY" ;;
  datetime | timestamp) EXPR="$END_OF_TODAY - INTERVAL ($h MOD 63072000) SECOND" ;;
  time) EXPR="SEC_TO_TIME($h MOD 86400)" ;;
  year) EXPR="YEAR(CURDATE()) - $h MOD 2" ;;
  bit)
    bits=$prec
    [ "$bits" -gt 31 ] && bits=31
    EXPR="$h MOD $((1 << bits))"
    ;;
  enum) EXPR="1 + $h MOD $(member_count "$ctype")" ;;
  set)
    bits=$(member_count "$ctype")
    [ "$bits" -gt 31 ] && bits=31
    EXPR="$h MOD $((1 << bits))"
    ;;
  *) return 1 ;;
  esac
}

# Writes the INSERT of the table just read, or records why it is skipped.
flush_table() {
  if [ -n "$skip" ]; then
    printf '%s\tunsupported column type\n' "$table" >>"$WORK/skipped"
  elif [ -z "$cols" ]; then
    printf '%s\tno column to fill\n' "$table" >>"$WORK/skipped"
  else
    printf 'INSERT INTO %s (%s) SELECT %s FROM %s;\n' "$(qi "$table")" "$cols" "$exprs" "$SEQUENCE" >>"$WORK/fill.sql"
    printf '%s\n' "$table" >>"$WORK/planned"
  fi
}

# Reads the column list (one tab-separated line per column, by table) and
# writes fill.sql, planned and skipped. The helpers above read its locals.
build_inserts() {
  local table="" ti=0 ci=0 cols="" exprs="" skip="" EXPR
  local t col dtype ctype nullable maxlen prec scale charset gen uniq fk json
  while IFS=$'\t' read -r t col dtype ctype nullable maxlen prec scale charset gen uniq fk json; do
    if [ "$t" != "$table" ]; then
      [ -n "$table" ] && flush_table
      table=$t ti=$((ti + 1)) ci=0 cols="" exprs="" skip=""
    fi
    ci=$((ci + 1))
    [ "$gen" = 1 ] || [ -n "$skip" ] && continue
    if ! column_expr; then
      [ "$nullable" = YES ] || {
        skip=1
        continue
      }
      EXPR=NULL
    fi
    if [ "$nullable" = YES ] && [ "$EXPR" != NULL ]; then
      EXPR="IF($(row_hash :z) MOD 100 < 5, NULL, $EXPR)"
    fi
    cols="$cols${cols:+, }$(qi "$col")"
    exprs="$exprs${exprs:+, }$EXPR"
  done
  [ -z "$table" ] || flush_table
}

# Prints "index<TAB>result" for a query run on each table of a list.
per_table() {
  local i=0 t
  while IFS= read -r t; do
    i=$((i + 1))
    printf "$2\n" "$i" "$(qi "$t")"
  done <"$1" | client "$DATABASE"
}

refuse_non_empty() {
  per_table "$WORK/tables" 'SELECT %d FROM %s LIMIT 1;' >"$WORK/non-empty"
  [ -s "$WORK/non-empty" ] || return 0
  echo "fake-fill: refusing $DATABASE: these tables already hold rows:" >&2
  awk 'NR == FNR { bad[$1]; next } FNR in bad { print "  " $0 }' "$WORK/non-empty" "$WORK/tables" >&2
  exit 1
}

client -e "SELECT TABLE_NAME FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = '$DATABASE' AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME" >"$WORK/tables"
[ -s "$WORK/tables" ] || die "$DATABASE has no tables, or this user cannot see it"
refuse_non_empty

# Empty fields would shift `read`, so every field has a value. MariaDB keeps
# a JSON column as LONGTEXT with a json_valid() check. In each unique key one
# column takes the row number, the first wide enough to hold it: that alone
# keeps the key unique, and a narrow one beside it (a TINYINT phase number)
# keeps a value that fits.
client -e "SELECT c.TABLE_NAME, c.COLUMN_NAME, LOWER(c.DATA_TYPE), LOWER(c.COLUMN_TYPE), c.IS_NULLABLE,
    COALESCE(c.CHARACTER_MAXIMUM_LENGTH, 0), COALESCE(c.NUMERIC_PRECISION, 0), COALESCE(c.NUMERIC_SCALE, 0),
    COALESCE(c.CHARACTER_SET_NAME, '-'), COALESCE(c.GENERATION_EXPRESSION, '') <> '',
    EXISTS (SELECT 1 FROM information_schema.STATISTICS x WHERE x.TABLE_SCHEMA = c.TABLE_SCHEMA
      AND x.TABLE_NAME = c.TABLE_NAME AND x.COLUMN_NAME = c.COLUMN_NAME AND x.NON_UNIQUE = 0
      AND x.SEQ_IN_INDEX = (SELECT MIN(y.SEQ_IN_INDEX) FROM information_schema.STATISTICS y
        JOIN information_schema.COLUMNS w ON w.TABLE_SCHEMA = y.TABLE_SCHEMA
          AND w.TABLE_NAME = y.TABLE_NAME AND w.COLUMN_NAME = y.COLUMN_NAME
        WHERE y.TABLE_SCHEMA = x.TABLE_SCHEMA AND y.TABLE_NAME = x.TABLE_NAME AND y.INDEX_NAME = x.INDEX_NAME
          AND LOWER(w.DATA_TYPE) NOT IN ('tinyint', 'smallint', 'year', 'bit', 'enum', 'set'))),
    EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE k WHERE k.TABLE_SCHEMA = c.TABLE_SCHEMA
      AND k.TABLE_NAME = c.TABLE_NAME AND k.COLUMN_NAME = c.COLUMN_NAME AND k.REFERENCED_TABLE_NAME IS NOT NULL),
    LOWER(c.DATA_TYPE) = 'json' OR (LOWER(c.DATA_TYPE) = 'longtext' AND EXISTS (
      SELECT 1 FROM information_schema.CHECK_CONSTRAINTS j WHERE j.CONSTRAINT_SCHEMA = c.TABLE_SCHEMA
      AND j.CHECK_CLAUSE LIKE CONCAT('%json_valid(\`', c.COLUMN_NAME, '\`)%')))
  FROM information_schema.COLUMNS c JOIN information_schema.TABLES t
    ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE'
  WHERE c.TABLE_SCHEMA = '$DATABASE' ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION" >"$WORK/columns"

SEQUENCE=$(sequence)
: >"$WORK/fill.sql"
: >"$WORK/planned"
: >"$WORK/skipped"
build_inserts <"$WORK/columns"

# Errors may quote values, so they are counted through the row counts below
# and never printed.
{
  echo "SET SESSION FOREIGN_KEY_CHECKS = 0;"
  cat "$WORK/fill.sql"
  echo "SET SESSION FOREIGN_KEY_CHECKS = 1;"
} | client --force "$DATABASE" >/dev/null 2>&1 || true

filled=0 total=0
if [ -s "$WORK/planned" ]; then
  per_table "$WORK/planned" 'SELECT %d, COUNT(*) FROM %s;' >"$WORK/counts"
  while IFS=$'\t' read -r i n; do
    if [ "$n" -gt 0 ]; then
      filled=$((filled + 1)) total=$((total + n))
    else
      printf '%s\tinsert failed\n' "$(sed -n "${i}p" "$WORK/planned")" >>"$WORK/skipped"
    fi
  done <"$WORK/counts"
fi

skipped=$(wc -l <"$WORK/skipped" | tr -d ' ')
echo "fake-fill: $DATABASE: filled $filled tables with $total rows, skipped $skipped"
if [ "$skipped" -gt 0 ]; then
  echo "skipped tables:"
  awk -F '\t' '{ print "  " $1 " (" $2 ")" }' "$WORK/skipped"
fi
