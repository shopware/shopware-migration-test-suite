# Roadmap

Known gaps and planned work, in order. Terms are defined in [GLOSSARY.md](GLOSSARY.md).

## Next

1. **Native schemas.** Every version runs on its own tables instead of the 5.7 schema of the fixture, 5.7 included. The fixture stays one dump. At source start it is imported into a temporary database, and for every table both have, the native table is emptied and the shared columns are copied in strict SQL mode. `s_core_snippets` and `s_schema_version` keep their native content. The source log names every skipped table and every dropped column that holds data. On 5.4 to 5.6 this drops for example `regulation_price`, and on 5.4 also `s_order.invoice_shipping_tax_rate` and `s_order_details.articleDetailID`.
2. **Correctness checks.** Today a run compares entity counts only, so a wrong price or a missing translation passes. Each scenario of the fixture gets hand written expected values, looked up in the target by business key. Only the listed fields are compared, so new fields in a target version do not break them. The same expected values apply to every source and target version, with an exception only where a column does not exist in a version. Entity counts stay as the breadth check. First scenarios: the variant order with a percentage voucher, the company customer with a separate shipping address paid by invoice, the guest checkout and the English translations.
    - A scenario is one root record found by business key, with associations for related data. Scenarios are TypeScript files in `src/sources/<type>/scenarios/` and the source system lists them next to its entity counts.
    - Matching is partial: only listed keys are compared, arrays need the same length in any order, numbers match exactly. A failure reports every mismatch with its path.
    - Expected values never contain generated ids. They reach stable fields through associations, for example `paymentMethod.technicalName` or `country.iso`.
    - Logs, entity counts and scenarios each become a check in `src/checks/` with one shared result shape. `runner.ts` only drives the migration.
    - The output gains `migration/scenario-results.json` and one console line per scenario.
    - Per version exceptions are designed only when the native schemas show a real difference.
3. **More fixture data.** Customer streams, a second currency, a second main shop, and data for entities that are only covered by the log check: sales channels, properties, manufacturers, SEO URLs, cross selling and product downloads.

## Later

- **Native system content.** Plugin linked system tables such as `s_core_plugins`, `s_core_config_*`, `s_core_menu` and `s_core_acl_*` keep the 5.7 content of the fixture on every version. Native content needs the `pluginID` links remapped by plugin name. Worth it once a version specific bug points there.
- **Shopware 6 to Shopware 6.** Customers move a shop between Shopware 6 installations, for example from on premise to SaaS or PaaS and back. The plugin covers this with its Shopware 6 profile. Needs a Shopware 6 source system with its own fixture.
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
- **Magento.** No Magento source system.
