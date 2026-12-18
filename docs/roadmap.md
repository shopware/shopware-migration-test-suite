# Roadmap

Known gaps and planned work, in order. Terms are defined in [GLOSSARY.md](GLOSSARY.md).

## Next

1. **Clean the Shopware 5 fixture.** 32 `s_articles_img` rows have no media or point to a missing `s_media` row, and 36 variant image rows point to a missing parent. They are leftovers from a re-import and cause the 44 `SWAG_MIGRATION_CONVERT_CHILD_ENTITY_FAILED` warnings for `product_media` on every run. Deleting them should bring warnings to zero.
2. **Warnings fail a run.** Like errors, unless the code is passed with `allow-log-code`. Info entries still pass. The GitHub Action gains an `allow-log-code` input.
3. **Native schemas for 5.4 to 5.6.** Every version runs on its own tables instead of the 5.7 schema. The fixture stays one 5.7 dump. It is imported into a temporary database and only the columns that exist in the native table are copied. Data in 5.7 only columns, for example `regulation_price` and `invoice_shipping_tax_rate`, is missing on older versions.
4. **Correctness checks.** Today a run compares entity counts only, so a wrong price or a missing translation passes. Each scenario of the fixture gets hand written expected values, looked up in the target by business key. Only the listed fields are compared, so new fields in a target version do not break them. The same expected values apply to every source and target version, with an exception only where a column does not exist in a version. Entity counts stay as the breadth check. First scenarios: the variant order with a percentage voucher, the company customer with a separate shipping address paid by invoice, the guest checkout and the English translations.
    - A scenario is one root record found by business key, with associations for related data. Scenarios are TypeScript files in `src/sources/<type>/scenarios/` and the source system lists them next to its entity counts.
    - Matching is partial: only listed keys are compared, arrays need the same length in any order, numbers match exactly. A failure reports every mismatch with its path.
    - Expected values never contain generated ids. They reach stable fields through associations, for example `paymentMethod.technicalName` or `country.iso`.
    - Logs, entity counts and scenarios each become a check in `src/checks/` with one shared result shape. `runner.ts` only drives the migration.
    - The output gains `migration/scenario-results.json` and one console line per scenario.
    - Per version exceptions are designed only when the native schemas show a real difference.
5. **More fixture data.** Customer streams, a second currency, a second main shop, and data for entities that are only covered by the error check: sales channels, properties, manufacturers, SEO URLs, cross selling and product downloads.

## Later

- **Snapshot for change detection.** Compare chosen fields of all migrated records with the last approved run, to catch changes in records no scenario covers. Decided once the correctness checks show what they miss.

## Decided

- **The connector stays unpinned.** Customers install the latest `SwagMigrationConnector`, so a red run after a connector release is a real incompatibility. The nightly reports it within a day.
- **One fixture for all Shopware 5 versions.** A dump per version would multiply fixture upkeep.
- **The plugin uses the action at `@main`.** One consumer, same team. Revisit when a second repo uses the action.
- **Expected values live with the fixture.** A plugin change that alters the migration output on purpose is followed by an update here.

## Not planned

- **Rate limits.** Testing the `429` handling needs a proxy that injects errors.
- **Volume and duration.** The fixture is small. Testing them needs a large generated fixture.
- **Premapping choices.** Every premapping takes the first available choice, so other mapping choices are not tested.
- **Other source systems.** Shopware 6 and Magento sources are not built.
