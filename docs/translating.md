# Translating Mijhar

The interface ships complete in English and Arabic. German, Spanish, French, Portuguese, Turkish, Russian, Japanese and Simplified Chinese were machine-translated with a fixed glossary and await review by native speakers: a correction is a pull request that changes the value in that language's file. Any language can be added: one file and one line, with no change to the code. English is the fallback: a browser language that Mijhar does not list opens in English, and a key a language leaves out shows in English.

## Add a language

1. Copy `frontend/src/i18n/en.json` to `frontend/src/i18n/<code>.json`, where `<code>` is the language's BCP 47 code, such as `fr` or `tr`.
2. Translate the values. Keep the keys, and keep placeholders such as `{count}` and `{name}` exactly as they are.
3. Add one line to the list in `frontend/src/i18n/languages.ts`:

   ```ts
   { code: 'fr', name: 'Français', dir: 'ltr', complete: false },
   ```

   `name` is the language written in itself. `dir` is `'rtl'` or `'ltr'`. Keep `complete: false`: only Arabic and English must hold every key.
4. Run `just i18n` and fix anything it reports as wrong.
5. Open a pull request with the two changed files.

You do not have to translate everything. A key you leave out shows in English, so a partial file is accepted and can grow later.

## Plural forms

A key that depends on a count comes in forms, such as `table.rows.one` and `table.rows.other`. Write the forms your language uses, named by `Intl.PluralRules`: `zero`, `one`, `two`, `few`, `many`, `other`. The browser picks the form for each count, so no rules are written per language. Always include `other`: it is used when the browser selects a form you did not write.

## Check your work

`just i18n` prints each language's completeness and the keys it lacks. `scripts/check-rules.sh` (part of `just check`) fails when a language has a key that Arabic and English do not have, or when Arabic or English lacks a key.

To see the result, run `just dev-web`, open the user menu in the top bar, and pick the language. The page reloads in it, with `lang` and `dir` set from your line in `languages.ts`.

## Adding a key (for contributors)

A new interface text goes into `ar.json` and `en.json` together, in the same change. Components read it with `t('<key>')`; no text is written in the code.
