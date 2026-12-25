# Question builder

The builder's rules are in `DESIGN.md`, "Question builder" and "Card editor (update)". The headings below are the ones code comments point to. The saved definition is `BuilderDef` in the code, which holds where an older drawing (`builder-comp.html`) differs.

## Column picker
One list behind one search: the table's own columns, a line per linked table that opens to its columns, then the keys. Picking a column of an unlinked table joins it. A sum, average or deviation lists numbers; smallest and largest list numbers and dates; a distinct count lists numbers, text and dates. A breakdown leaves JSON columns out.

## Joins
Suggested tables first, or a manual join. Each kind is named by the rows it keeps (`JoinPanels.tsx`). Removing a join removes what depends on it.

## Summary
"احسب" holds the measures and "قسّم حسب" the breakdowns. The first date breakdown brings an ascending sort on it, and a first measure split by words brings a descending sort on the measure. Both sorts are visible pills that can be removed.

## Conditions by column type
The operators each type offers are `OPS_BY_KIND` in `conditionModel.ts`, described in `DESIGN.md`.

## Moving to SQL
See `DESIGN.md`, "Question builder", Moving to SQL.

## The pill-to-SQL link
See `DESIGN.md`, "Question builder". The motion is in `builder.css`.

## Card editor (update)
See `DESIGN.md`, "Card editor (update)".
