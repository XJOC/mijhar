# Allowlist for scripts/metabase-export.sh: keeps what the owner wrote in
# Metabase (question definitions, chart settings, dashboard layout, text
# cards and filter settings) and drops every other field before the
# response reaches the disk. That includes result_metadata, whose
# fingerprints hold the smallest, largest and average value of each column,
# has_field_values, and the creator and last-edit-info emails.
#
# The risk report (crates/bi-engine/examples/metabase_risk/) and the import
# (tools/metabase-import/src/export.rs) read what is kept. When either reads
# a new field, add it here too, or the export will not carry it.
#
# Usage: jq --arg kind <kind> --from-file metabase-export.jq, where kind is
# cards, card-files, dashboards, collections, dashboard, fields, tables,
# databases, notification-alerts, legacy-alerts or subscriptions.
# The kinds field-ids and table-ids read the saved files instead,
# fk-target-ids the filtered fields array, table-fields the responses of
# /api/table/<id>/query_metadata and merge-fields the filtered fields,
# their foreign key targets and the table-fields output.
#
# A key is kept only when present and never added as null: the tools give
# some missing fields a default but reject null for them. Errors name the
# JSON type only, never a value.

# Keeps the listed keys of an object. A scalar or null passes as it is. An
# array where an object belongs stops the export instead of saving it whole.
def keep($keys):
  if type == "object" then with_entries(select(.key | IN($keys[])))
  elif type == "array" then error("expected an object, got an array")
  else . end;

def each(f):
  if type == "array" then map(f)
  else error("expected an array, got \(type)") end;

# Runs f on each value of an object keyed by names, such as column or
# series names. Null passes as it is.
def each_value(f):
  if type == "object" then map_values(f)
  elif type == "null" then .
  else error("expected an object, got \(type)") end;

# Runs f on the value of $key when the object has it.
def edit($key; f):
  if type == "object" and has($key) then .[$key] |= f else . end;

# Drops, at any depth, what describes the data rather than what the owner
# wrote. A builder question carries the column statistics of its source or
# of a stage's result inside its definition.
def drop_data:
  if type == "object" then
    del(.result_metadata, .["source-metadata"], .["lib/stage-metadata"],
        .fingerprint, .has_field_values)
    | map_values(drop_data)
  elif type == "array" then map(drop_data)
  else . end;

# widget-type, dimension and required let the risk report count which Field
# Filters are in use. default stays out: it holds a value someone typed.
def template_tags:
  if type == "object" then
    map_values(keep(["type", "display-name", "widget-type", "dimension", "required", "alias"]))
  else error("expected template-tags to be an object, got \(type)") end;

# A builder question is kept whole, as an MBQL 5 stage or as the older
# inner query (query), because the translator and the builder need every
# clause. The filter values in it were typed by the question's author.
def dataset_query:
  keep(["type", "database", "native", "query", "stages"])
  | edit("native"; keep(["query", "template-tags"]) | edit("template-tags"; template_tags))
  | edit("query"; drop_data)
  | edit("stages"; each(
      if type == "object" and .["lib/type"] == "mbql.stage/mbql" then drop_data
      else keep(["lib/type", "native", "template-tags"]) | edit("template-tags"; template_tags)
      end));

# Never store nested metadata in a column reference. An invalid setting
# remains null so the importer cannot silently substitute a default.
def chart_names: type == "string" or (type == "array" and all(.[]; type == "string"));

def valid_option:
  .key as $key | .value |
  if $key == "pivot_table.column_split" then
    type == "object" and all(to_entries[];
      (.key | IN("rows", "columns", "values", "measures")) and (.value | chart_names))
  elif ($key | IN("pivot_table.show_row_totals", "pivot_table.show_column_totals",
                  "waterfall.show_total")) then type == "boolean"
  elif ($key | IN("map.type", "map.region")) then type == "string"
  else chart_names end;

# Match the Rust fetch filter, including the flag for options left out.
def card_settings($rare):
  ["pivot_table.column_split", "pivot_table.show_row_totals", "pivot_table.show_column_totals",
   "sankey.source", "sankey.target", "sankey.value",
   "waterfall.dimension", "waterfall.metric", "waterfall.show_total",
   "map.type", "map.region", "map.dimension", "map.metric"] as $extra
  | . as $before
  | keep(["graph.dimensions", "graph.metrics", "pie.dimension", "pie.metric", "scalar.field",
          "stackable.stack_type", "stackable.stacked", "graph.show_goal", "graph.goal_value",
          "funnel.dimension", "funnel.metric", "funnel.type", "gauge.segments", "progress.goal",
          "scalar.comparisons", "scalar.switch_positive_negative",
          "column_settings", "series_settings"] + (if $rare then $extra else [] end))
  | if $rare and type == "object" then
      with_entries(if (.key | IN($extra[])) and (valid_option | not) then .value = null else . end)
      | if length < ($before | length) then .["mijhar.chart_options_omitted"] = true else . end
    else . end
  | edit("series_settings"; each_value(keep(["display", "axis"])));

# type tells a model from a question; older Metabase versions mark a model
# with dataset instead.
def card:
  keep(["id", "name", "display", "type", "dataset", "database_id", "collection_id",
        "collection", "dataset_query", "visualization_settings"])
  | edit("collection"; keep(["name"]))
  | edit("dataset_query"; dataset_query)
  | ((.display? // null) | IN("pivot", "map", "sankey", "waterfall")) as $rare
  | edit("visualization_settings"; card_settings($rare));

# Where a collection sits and whether it is one user's own. location is the
# path of the ids above it, such as /4/7/. personal says only that it has an
# owner: Metabase's personal_owner_id is never kept.
def collection:
  if type != "object" then error("expected a collection object, got \(type)") else . end
  | . as $raw
  | keep(["id", "name", "location"])
  | . + {personal: ($raw.personal_owner_id != null)};

def count_each: group_by(.) | map({key: .[0], value: length}) | from_entries;

# The option names under a setting keyed by column or series names.
def option_names($setting): [.[$setting] | objects | .[] | objects | keys[]] | unique;

# For each chart type, how many cards carry each chart setting, by key name
# only: no value leaves this filter. The keys of column_settings and
# series_settings are column and series names, so their option names are
# counted instead. Runs on the raw response, before card drops the keys it
# does not keep.
def viz_keys:
  each(objects
       | {display: (.display // "(missing)" | tostring),
          settings: (.visualization_settings | objects // {})})
  | group_by(.display)
  | map({key: .[0].display, value: {
      cards: length,
      keys: (map(.settings | keys[]) | count_each),
      column_settings: (map(.settings | option_names("column_settings")[]) | count_each),
      series_settings: (map(.settings | option_names("series_settings")[]) | count_each)}})
  | from_entries;

def click_behavior: keep(["type", "linkType", "targetId", "parameterMapping"]);

# What a click on one column of a table does is set under that column's
# settings. Columns without a click behavior are left out.
def column_clicks:
  each_value(keep(["click_behavior"]) | edit("click_behavior"; click_behavior))
  | if type == "object" then with_entries(select(.value | objects | length > 0)) else . end;

# A dashboard card's own settings: the text of a text or heading card, the
# target of a link card, a title of its own and what a click does.
def dashcard_settings:
  keep(["text", "virtual_card", "link", "card.title", "click_behavior", "column_settings"])
  | edit("virtual_card"; keep(["display"]))
  | edit("click_behavior"; click_behavior)
  | edit("column_settings"; column_clicks);

# card_id in a mapping names the card it fills, which differs from the
# dashboard card's own for a card in its series.
def dashcard:
  keep(["card_id", "card", "row", "col", "size_x", "size_y", "sizeX", "sizeY",
        "dashboard_tab_id", "parameter_mappings", "visualization_settings", "series"])
  | edit("card"; card)
  | edit("parameter_mappings"; each(keep(["parameter_id", "card_id", "target"])))
  | edit("visualization_settings"; dashcard_settings)
  | edit("series"; each(keep(["id"])));

# A dashboard filter with where its values come from (a list the owner
# typed or a question's column) and its default, which the owner chose.
def parameter:
  keep(["id", "name", "type", "slug", "sectionId", "default", "values_source_type",
        "values_source_config", "values_query_type", "filteringParameters", "isMultiSelect"]);

# fingerprint holds column statistics and has_field_values hints at the
# values, so only what names the column, its type and its table is kept.
# display_name is what the owner wrote in Metabase's data model; the import
# turns it into the column's label.
def field:
  keep(["id", "name", "display_name", "base_type", "table", "table_id", "fk_target_field_id"])
  | edit("table"; keep(["name", "schema"]));

def table: keep(["id", "name", "display_name", "schema", "db_id"]);

def text_or_null: if type == "string" then . else null end;

# A port is a number, or digits in a string in some versions.
def port_or_null:
  if type == "number" then .
  elif type == "string" and test("^[0-9]+$") then tonumber
  else null end;

# Where the import finds or creates a project. Each field is picked by its
# name from `details`, and none is copied whole: the password, the SSH tunnel
# keys, the SSL keys and certificates and the extra connection options live
# there and must never reach the disk. ssl and tunnel say only whether the
# database uses them, always as true or false.
def database:
  if type != "object" then error("expected a database object, got \(type)") else . end
  | ((.details | objects) // {}) as $details
  | {id: (.id | numbers // error("a database has no numeric id")),
     name: (.name | text_or_null),
     engine: (.engine | text_or_null),
     host: ($details.host | text_or_null),
     port: ($details.port | port_or_null),
     dbname: ($details.dbname | text_or_null),
     user: ($details.user | text_or_null),
     ssl: ($details.ssl == true),
     tunnel: ($details["tunnel-enabled"] == true)};

# Metabase answers {data: [...], total: n}; versions before 0.41 answer with
# the array itself.
def databases:
  (if type == "object" then .data else . end)
  | each(database);

# The field ids a clause names, in either shape: ["field", 123, {...}] or
# MBQL 5's ["field", {...}, 123], and the foreign key an implicit join goes
# through (source-field). A column named instead of numbered gives nothing.
def field_refs:
  .. | arrays | select(.[0] == "field") | .[1:3][]
  | (numbers, (objects | .["source-field"] | numbers));

# Reads the saved cards.json and dashboards/*.json, slurped in that order:
# the fields Field Filters and builder questions name, and those a
# dashboard filter is mapped to or takes its values from.
def field_ids:
  [ (.[0] | each(.dataset_query)), (.[1:][] | [.parameters, .dashcards, .ordered_cards])
    | field_refs ]
  | unique | .[];

# Reads the filtered fields array: the fields their foreign keys point at
# that the array does not hold yet.
def fk_target_ids:
  ([.[].id]) as $held
  | [.[] | .fk_target_field_id | numbers | select(IN($held[]) | not)]
  | unique | .[];

# Reads the saved cards.json: the tables a builder question reads, in its
# source or in a join. A question built on another question names it as
# "card__123" or with source-card, which gives nothing here.
def table_ids:
  [ each(.dataset_query) | .. | objects | .["source-table"] | numbers ] | unique | .[];

# Reads the table responses with their fields: the columns of each table a
# question reads or joins, for a join that adds all its table's columns.
# Only what names a column, its type and its table is kept, and the
# columns Metabase marks sensitive or retired are left out.
def table_fields:
  [ .[] | (.id | numbers // error("a table has no numeric id")) as $table
    | (.fields | arrays // error("a table response has no fields list"))[]
    | select((.visibility_type // "") | IN("sensitive", "retired") | not)
    | keep(["id", "name", "base_type", "table_id"])
    | .table_id //= $table ];

# Reads three arrays: the fields questions name, the fields their foreign
# keys point at, and the table-fields output. A field a question names keeps
# its fuller record.
def merge_fields:
  (.[0] + .[1]) as $named
  | ([$named[].id]) as $held
  | $named + [.[2][] | select(.id | IN($held[]) | not)];

# Whether Metabase gave the dashboard a public link, and whether it allows
# embedding. The link's UUID is never kept: it opens the dashboard's data on
# the old server, so only the fact that one existed reaches the disk.
def share_flags:
  {has_public_link: ((.public_uuid | type) == "string" and (.public_uuid | length) > 0),
   enable_embedding: (.enable_embedding == true)};

# Older Metabase versions call the dashcards list ordered_cards.
def dashboard:
  if type != "object" then error("expected a dashboard object, got \(type)") else . end
  | . as $raw
  | keep(["id", "name", "description", "collection_id", "collection", "parameters",
          "dashcards", "ordered_cards", "tabs"])
  | edit("collection"; keep(["name"]))
  | edit("parameters"; each(parameter))
  | edit("dashcards"; each(dashcard))
  | edit("ordered_cards"; each(dashcard))
  | edit("tabs"; each(keep(["id", "name", "position"])))
  | . + ($raw | share_flags);

# Alerts and dashboard subscriptions. Metabase answers them with whole
# records: the Slack channel, the webhook with its address and headers, the
# creator, the card's results. Nothing is copied whole here. Each field is
# built by name, and of a recipient only the email address is read, from an
# email channel only, so no token or address of another kind can follow.

def emails($list): [$list[] | strings | select(contains("@"))] | unique;

# "channel/email" in the newer API, "email" in the older one.
def channel_name: (text_or_null // "unknown") | ltrimstr("channel/");

# The addresses one recipient of the newer API stands for: a user, an
# address typed by hand, or the members of a group.
def recipient_emails:
  emails([.user.email?, .details.value?, .permissions_group.members[]?.email]);

# One channel of the newer API. A recipient that gives no address, such as a
# group whose members the response does not list, is counted.
def handler($schedules):
  (.channel_type | channel_name) as $type
  | (if $type == "email" then [.recipients[]? | recipient_emails] else [] end) as $found
  | {type: $type,
     recipients: ($found | add // [] | unique),
     unresolved: ([$found[] | select(length == 0)] | length),
     schedules: $schedules};

def notification_alert:
  ([.subscriptions[]?
    | select(.type == "notification-subscription/cron")
    | {cron: (.cron_schedule | text_or_null)}]) as $schedules
  | {id: .id,
     card_id: (.payload.card_id // error("an alert names no card")),
     condition: (.payload.send_condition | text_or_null),
     send_once: (.payload.send_once == true),
     channels: [.handlers[]? | select(.active != false) | handler($schedules)]};

# The newer list also holds Metabase's own mails and, in time, other kinds.
def notification_alerts:
  each(select(.payload_type == "notification/card" and .active != false)
       | notification_alert);

# One channel of the older API, with its own schedule.
def pulse_channel:
  (.channel_type | channel_name) as $type
  | {type: $type,
     recipients: (if $type == "email" then emails([.recipients[]?.email]) else [] end),
     unresolved: 0,
     schedules: [{every: (.schedule_type | text_or_null),
                  hour: (.schedule_hour | numbers // null),
                  day: (.schedule_day | text_or_null),
                  frame: (.schedule_frame | text_or_null)}]};

def pulse_channels: [.channels[]? | select(.enabled != false) | pulse_channel];

def legacy_alert:
  {id: .id,
   card_id: (.card.id // error("an alert names no card")),
   condition: (if .alert_condition == "rows" then "has_result"
               elif .alert_above_goal == true then "goal_above"
               else "goal_below" end),
   send_once: (.alert_first_only == true),
   channels: pulse_channels};

def legacy_alerts: each(select(.archived != true) | legacy_alert);

# A filter value is text, a number or a list of them.
def filter_value:
  if type == "array" then map(select(type | IN("string", "number", "boolean")))
  elif type | IN("string", "number", "boolean") then .
  else null end;

def subscription:
  {id: .id,
   name: (.name | text_or_null),
   dashboard_id: (.dashboard_id | numbers // null),
   parameters: [.parameters[]? | {id: .id, value: (.value | filter_value)}],
   channels: pulse_channels,
   skip_if_empty: (.skip_if_empty == true),
   csv: ([.cards[]? | .include_csv == true] | any),
   xlsx: ([.cards[]? | .include_xls == true] | any)};

def subscriptions: each(select(.archived != true) | subscription);

if $kind == "cards" then each(card)
# The script splits this into cards.json and viz-keys.json.
elif $kind == "card-files" then {cards: each(card), "viz-keys": viz_keys}
# The script reads only the ids from the dashboard list.
elif $kind == "dashboards" then each(keep(["id"]))
elif $kind == "collections" then each(collection)
elif $kind == "dashboard" then dashboard
# The script slurps the field and table responses into one array each.
elif $kind == "fields" then each(field)
elif $kind == "tables" then each(table)
elif $kind == "databases" then databases
elif $kind == "notification-alerts" then notification_alerts
elif $kind == "legacy-alerts" then legacy_alerts
elif $kind == "subscriptions" then subscriptions
elif $kind == "field-ids" then field_ids
elif $kind == "fk-target-ids" then fk_target_ids
elif $kind == "table-ids" then table_ids
elif $kind == "table-fields" then table_fields
elif $kind == "merge-fields" then merge_fields
else error("unknown kind \($kind)") end
