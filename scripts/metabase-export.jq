# Allowlist for scripts/metabase-export.sh: keeps only the fields the risk
# report (crates/bi-engine/examples/metabase_risk/analysis.rs) and the import
# (tools/metabase-import/src/export.rs) read, and drops every other field
# before the response reaches the disk. That includes result_metadata, whose
# fingerprints hold the smallest, largest and average value of each column,
# and the creator and last-edit-info emails.
#
# When either tool reads a new field, add it here too, or the export will
# not carry it.
#
# Usage: jq --arg kind <cards|dashboards|collections|dashboard|fields> --from-file metabase-export.jq
# The kind field-ids reads the saved cards.json instead of a response.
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

# Runs f on the value of $key when the object has it.
def edit($key; f):
  if type == "object" and has($key) then .[$key] |= f else . end;

# widget-type, dimension and required let the risk report count which Field
# Filters are in use. default stays out: it holds a value someone typed.
def template_tags:
  if type == "object" then
    map_values(keep(["type", "display-name", "widget-type", "dimension", "required", "alias"]))
  else error("expected template-tags to be an object, got \(type)") end;

def dataset_query:
  keep(["type", "database", "native", "stages"])
  | edit("native"; keep(["query", "template-tags"]) | edit("template-tags"; template_tags))
  | edit("stages"; each(
      keep(["lib/type", "native", "template-tags"]) | edit("template-tags"; template_tags)));

def card:
  keep(["id", "name", "display", "database_id", "collection_id", "collection",
        "dataset_query", "visualization_settings"])
  | edit("collection"; keep(["name"]))
  | edit("dataset_query"; dataset_query)
  | edit("visualization_settings"; keep(["graph.dimensions", "graph.metrics",
        "pie.dimension", "pie.metric", "scalar.field"]));

def dashcard:
  keep(["card_id", "card", "row", "col", "size_x", "size_y", "sizeX", "sizeY",
        "dashboard_tab_id", "parameter_mappings"])
  | edit("card"; card)
  | edit("parameter_mappings"; each(keep(["parameter_id", "target"])));

# fingerprint holds column statistics and has_field_values hints at the
# values, so only what names the column and its type is kept.
def field:
  keep(["id", "name", "base_type", "table"]) | edit("table"; keep(["name", "schema"]));

# The id in a variable's dimension, in either shape: ["field", 123, null] or
# MBQL 5's ["field", {...}, 123]. A column named instead of numbered has no
# id to request, so it gives nothing.
def field_id:
  if type == "array" and .[0] == "field" then .[1:3][] | numbers else empty end;

def field_ids:
  [ each(.dataset_query | objects | (.native, .stages[]?) | objects
         | .["template-tags"] | objects | .[] | objects | .dimension | field_id) | .[] ]
  | unique | .[];

# Older Metabase versions call the dashcards list ordered_cards.
def dashboard:
  if type != "object" then error("expected a dashboard object, got \(type)") else . end
  | keep(["id", "name", "description", "collection_id", "collection", "parameters",
          "dashcards", "ordered_cards", "tabs"])
  | edit("collection"; keep(["name"]))
  | edit("parameters"; each(keep(["id", "name"])))
  | edit("dashcards"; each(dashcard))
  | edit("ordered_cards"; each(dashcard))
  | edit("tabs"; each(keep(["id", "position"])));

if $kind == "cards" then each(card)
# The script reads only the ids from the dashboard list.
elif $kind == "dashboards" then each(keep(["id"]))
elif $kind == "collections" then each(keep(["id", "name"]))
elif $kind == "dashboard" then dashboard
# The script slurps the field responses into one array.
elif $kind == "fields" then each(field)
elif $kind == "field-ids" then field_ids
else error("unknown kind \($kind)") end
