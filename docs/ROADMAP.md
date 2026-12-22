# Roadmap

Known gaps and planned work, in order. Terms are defined in [GLOSSARY.md](GLOSSARY.md).

## Next

1. **More fixture data.** Customer streams, a second currency, a second main shop, and data for entities that are only covered by the log check: sales channels, properties, manufacturers, SEO URLs, cross selling and product downloads.

## Later

- **Native system content.** Plugin linked system tables such as `s_core_plugins`, `s_core_config_*`, `s_core_menu` and `s_core_acl_*` hold the 5.7 content of the fixture on every version. Native content needs the `pluginID` links remapped by plugin name. Worth it once a version specific bug points there.
- **Shopware 6 to Shopware 6.** Customers move a shop between Shopware 6 installations, for example from on premise to SaaS or PaaS and back. The plugin covers this with its Shopware 6 profile. Needs a Shopware 6 source system with its own fixture.
- **Snapshot for change detection.** Compare chosen fields of all migrated records with the last approved run, to catch changes in records no scenario covers. Decided once the correctness checks show what they miss.

## Decided

- **The connector stays unpinned.** Customers install the latest `SwagMigrationConnector`, so a red run after a connector release is a real incompatibility. The nightly reports it within a day.
- **One edited fixture for all Shopware 5 versions.** `5.7.sql` is edited, the dumps of older major versions are generated from it.
- **The plugin uses the action at `@main`.** One consumer, same team. Revisit when a second repo uses the action.
- **Scenarios check correctness with hand written expected values.** One root record per scenario, found by business key, compared partially: listed keys only, arrays in any order, numbers to 2 decimals. Expected values never hold generated ids. The same values apply to every source and target version. A difference is either a plugin bug, and the expected value stays, or intended behavior, and the value changes with a note why. Plugin bugs found so far are in [PLUGIN_BUGS.md](PLUGIN_BUGS.md). They are off by default and enabled with `--scenarios` until those bugs are fixed. Per version exceptions only for data in `fixtures/shopware5/dropped.txt` that a scenario covers and that the plugin cannot know. None exist yet.
- **Expected values live with the fixture.** A plugin change that alters the migration output on purpose is followed by an update here.

## Not planned

- **Rate limits.** Testing the `429` handling needs a proxy that injects errors.
- **Volume and duration.** The fixture is small. Testing them needs a large generated fixture.
- **Premapping choices.** Every premapping takes the first available choice, so other mapping choices are not tested.
- **Magento.** No Magento source system.
