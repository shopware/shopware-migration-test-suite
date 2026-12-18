# Roadmap

Known gaps and planned work, in order. Terms are defined in [GLOSSARY.md](GLOSSARY.md).

## Next

1. **Correctness checks.** Today a run compares entity counts only, so a wrong price or a missing translation passes. Each scenario of the fixture gets hand written expected values, looked up in the target by business key. Only the listed fields are compared, so new fields in a target version do not break them. The same expected values apply to every source and target version, with an exception only where a version drops the data, as listed in `fixtures/shopware5/dropped.txt`. Entity counts stay as the breadth check. First scenarios: the variant order with a percentage voucher, the company customer with a separate shipping address paid by invoice, the guest customer and the product translations.
    - A scenario is one root record found by business key, with associations for related data. Scenarios are TypeScript files in `src/sources/<type>/scenarios/` and the source system lists them next to its entity counts.
    - Matching is partial: only listed keys are compared, arrays need the same length in any order, numbers match to 2 decimals. A failure reports every mismatch with its path.
    - Expected values never contain generated ids. They reach stable fields through associations, for example `paymentMethod.technicalName` or `country.iso`.
    - Scenarios become a check in `src/checks/` next to logs and entity counts. The verdict takes the scenario results as one more input. A shared result shape for all checks waits until more checks exist.
    - The output gains `migration/scenario-results.json` and one console line per scenario.
    - Per version exceptions are designed only for data in `fixtures/shopware5/dropped.txt` that a scenario covers, and only once a run shows a real difference.
    - A difference on the first run of a scenario is either a plugin bug, and the expected value stays, or intended behavior, and the expected value changes with a note why.
2. **More fixture data.** Customer streams, a second currency, a second main shop, and data for entities that are only covered by the log check: sales channels, properties, manufacturers, SEO URLs, cross selling and product downloads.

## Later

- **Native system content.** Plugin linked system tables such as `s_core_plugins`, `s_core_config_*`, `s_core_menu` and `s_core_acl_*` hold the 5.7 content of the fixture on every version. Native content needs the `pluginID` links remapped by plugin name. Worth it once a version specific bug points there.
- **Shopware 6 to Shopware 6.** Customers move a shop between Shopware 6 installations, for example from on premise to SaaS or PaaS and back. The plugin covers this with its Shopware 6 profile. Needs a Shopware 6 source system with its own fixture.
- **Snapshot for change detection.** Compare chosen fields of all migrated records with the last approved run, to catch changes in records no scenario covers. Decided once the correctness checks show what they miss.

## Decided

- **The connector stays unpinned.** Customers install the latest `SwagMigrationConnector`, so a red run after a connector release is a real incompatibility. The nightly reports it within a day.
- **One edited fixture for all Shopware 5 versions.** `5.7.sql` is edited, the dumps of older major versions are generated from it.
- **The plugin uses the action at `@main`.** One consumer, same team. Revisit when a second repo uses the action.
- **Expected values live with the fixture.** A plugin change that alters the migration output on purpose is followed by an update here.

## Not planned

- **Rate limits.** Testing the `429` handling needs a proxy that injects errors.
- **Volume and duration.** The fixture is small. Testing them needs a large generated fixture.
- **Premapping choices.** Every premapping takes the first available choice, so other mapping choices are not tested.
- **Magento.** No Magento source system.
