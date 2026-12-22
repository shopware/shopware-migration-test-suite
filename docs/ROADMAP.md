# Roadmap

Known gaps and planned work, in order. Terms are defined in [GLOSSARY.md](GLOSSARY.md).

## Next

**More scenarios.** Few and rich: one per root record, enriched with as much data as stays readable. A split only when one record cannot hold both cases, or when a known bug would hide other values, because a mismatch inside a list prints the whole list. "Suspected" marks a plugin bug or gap found by reading the code, not confirmed by a run yet.

Products:

1. **The full product `SW10012`.** Base price, cross selling and a review exist. Needs graduated and customer group prices, list price, purchase price, 7 percent tax, EAN, dimensions, delivery time, SEO texts, translation, properties, free text fields, a cover with a real file, a customer and an answer on the review. Suspected: max purchase 0 makes a product unbuyable, reviews lose their customer.
2. **The full variant product `SW10009.8M`.** Parent, 12 variants, options, properties, own covers, the property and the variant group `Size` as one group. Needs a variant with a list price and a sold out variant.
3. **Variant of a deactivated product `SW10007.1`.** Needs article 7 set to inactive. Suspected: the variant stays active.

Customers and orders:

4. **The full customer.** New business customer of the English shop: customer group H, VAT id, birthday, title, two addresses, a German state, wishlist, last login. Suspected: the last login is dropped.
5. **The full order.** New net order of that customer: completed, paid, shipped, tracking code, comments, 19 and 7 percent tax, a download product with its file. Suspected: the position price is calculated from gross, the internal comment is dropped.
6. **Order of a deleted customer.** New. Suspected: the name and email core requires are missing.
7. **The invoice of order 20001,** added to the existing scenario: number, type, date and file. Suspected: the date is dropped.

Vouchers and shipping:

8. **The full voucher.** New: fixed amount, used and unused individual codes, dates, minimum value, product limit, customer group, one shop, free shipping. Suspected: a used code without a known customer is valid again.
9. **Voucher `FIXTURE10`.** 10 percent without product, group or shop limits. Has to be migrated after the full voucher. Suspected: product limits leak into the next voucher.
10. **Shipping method "Standard shipping".** Price, availability rule, translated name. Suspected: net equals gross, the translation is skipped.

Shop:

11. **The full category.** New: parent, image, text, SEO texts, external link, inactive, hidden, translation. Suspected: "open in new tab" is dropped.
12. **SEO URL `lebensmittel/`.** A redirect in German. Suspected: every URL is written in the system language.
13. **Number range for orders.** Continues after the last source order number.
14. **The second main shop.** New: own category tree, a new language, a second currency, a net customer group.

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
- **Data the plugin does not migrate.** Shopping worlds, shop pages, product streams, mail templates, themes, payment methods, sales channel domains, product exports, sortings, users and snippets get no scenario.
- **Regulation prices.** The plugin never writes them, and Shopware 5.4 to 5.6 have no column for them.
