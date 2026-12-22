# Plugin bugs

Bugs in SwagMigrationAssistant found by the scenario checks and by probes on the same migrated data. Each entry names the source data, what a native Shopware 6 shop would hold, what the migration writes, the plugin code behind it and how to reproduce it.

| #   | Bug                                                | Sources | Plugin code                         | Caught by        | Status |
| --- | -------------------------------------------------- | ------- | ----------------------------------- | ---------------- | ------ |
| 1   | Orders have no tax breakdown                       | all     | `OrderConverter.php:231-238`        | Order 20001      | open   |
| 2   | Order customer has no company                      | all     | `OrderConverter.php:151-170`        | Order 20002      | open   |
| 3   | Variants hide the product translations             | all     | `ProductConverter.php:1473`         | Variant SW10005  | open   |
| 4   | Shipping tax rate derived from gross               | 5.4     | `OrderConverter.php:209`            | Order 20001      | fixed  |
| 5   | Salutations `ms` and `not_defined` not preselected | all     | `SalutationReader.php:150-164`      | none, premapping | open   |
| 6   | Variant line items have no options                 | all     | `OrderConverter.php:889`            | none, probe      | open   |
| 7   | Sales channels ship to one country only            | all     | `SalesChannelConverter.php:151-157` | none, probe      | open   |

## Setup used

- Source: Shopware 5.7.14 with the fixture `fixtures/shopware5/5.7.sql`. Bug 4 needs 5.4.6. Bugs 1 to 3 show on every source from 5.4.6 to 5.7.14 and on both targets 6.7.2.2 and 6.7-latest.
- Target: `dockware/shopware:6.7-latest`, which was Shopware 6.7.16.2.
- Plugin: SwagMigrationAssistant 20.0.0, the latest release. The cited files are identical in trunk `0be7732b`, so the line numbers hold for both.
- Core references point to the Shopware trunk checkout `df36229ec1a`.

Run the migration with `--keep`, so the target stays up for the API requests below:

```bash
bun run proof --source shopware5:5.7.14 --target 6.7-latest --plugin SwagMigrationAssistant:20.0.0 --scenarios --keep
```

The run prints the target URL at the end and removes the containers once you press Enter. `6.7-latest` moves on, so a newer Shopware version may behave differently. Every request below needs an admin token from `POST /api/oauth/token` with `grant_type: password`, `client_id: administration`, user `admin`, password `shopware`.

## Recalculation

Bugs 1, 4 and 6 disappear once Shopware recalculates an order, bug 2 stays. Checked on orders 20001 to 20003 from 5.7.14 and 5.4.6 with `POST /api/_action/order/<id>/recalculate` in a separate version. The totals did not change. According to the administration code a plain save does not recalculate, only changes such as line items, shipping costs or promotions do. An untouched order keeps the wrong data.

## 1. Migrated orders have no tax breakdown

**Scenario:** Order 20001, mismatch `price.calculatedTaxes: expected [{"taxRate":19,"tax":4.21}], got []`.

**Source data:** `s_order` id 4, order number 20001. `invoice_amount` 26.4, `invoice_amount_net` 22.19, `invoice_shipping` 3.9, `invoice_shipping_net` 3.28, `invoice_shipping_tax_rate` 19. Two lines in `s_order_details`, both with `tax_rate` 19: the variant SW10009.6 at 25 and the voucher FIXTURE10 at -2.5.

**Expected:** `order.price.calculatedTaxes` holds one entry for 19 percent with a tax of 4.21, the sum of the line taxes 3.99 and -0.40 and the shipping tax 0.62. A native checkout always writes the tax per rate there.

**Actual:** `order.price.calculatedTaxes` is `[]`. The line items and the shipping costs have their taxes, only the order total has none. The payment has none either: `transactions[0].amount.calculatedTaxes` is `[]`, because line 428 copies the taxes of the order price.

**Cause:** `src/Profile/Shopware/Converter/OrderConverter.php:231-238` builds the order `CartPrice` with `new CalculatedTaxCollection([])`. The line items get taxes from `TaxCalculator` in `getLineItems` (line 844 onwards) and the shipping costs from line 212, but nobody sums them for the order. The empty collection exists since the file was created and no test pins it as intended.

**Impact:** The core invoice template `src/Core/Framework/Resources/views/documents/includes/summary.html.twig:30` prints one tax line per entry of `order.price.calculatedTaxes`. An invoice created in Shopware 6 for a migrated order shows net and total but no tax line. Not checked: generating such an invoice by hand.

**Reproduce:**

```http
POST /api/search/order
{
  "filter": [{ "type": "equals", "field": "orderNumber", "value": "20001" }],
  "associations": { "lineItems": {}, "transactions": {} }
}
```

`data[0].price.calculatedTaxes` is `[]`, while `data[0].lineItems[*].price.calculatedTaxes` and `data[0].shippingCosts.calculatedTaxes` are filled.

**Fix idea:** Merge the calculated taxes of all line items and the shipping costs into the order price, for example with `CalculatedTaxCollection::merge`. The payment then gets them too.

## 2. Orders of company customers have no company on the order customer

**Scenario:** Order 20002, mismatch `orderCustomer.company: expected "Example Company GmbH", got null`.

**Source data:** `s_order` id 7, order number 20002, customer jane@example.com. Its billing address in `s_order_billingaddress` id 2 has `company` "Example Company GmbH" and `ustid` DE123456789. The migrated customer has `company` "Example Company GmbH" and `accountType` business.

**Expected:** `orderCustomer.company` is "Example Company GmbH". A native checkout copies the customer company into the order customer in `src/Core/Checkout/Cart/Order/Transformer/CustomerTransformer.php:57`.

**Actual:** `orderCustomer.company` is `null`. The VAT id arrives correctly in `orderCustomer.vatIds`, and the billing address has the company.

**Cause:** `src/Profile/Shopware/Converter/OrderConverter.php:151-170` fills `email`, `firstName`, `lastName`, `customerNumber` and the salutation of the order customer, but never `company`. Lines 254 and 279 add the VAT ids.

**Impact:** The administration order list shows and searches `orderCustomer.company`, see `src/Administration/Resources/app/administration/src/module/sw-order/page/sw-order-list/index.js:391-396`. Migrated orders of company customers show no company there and cannot be found by it.

**Reproduce:**

```http
POST /api/search/order
{
  "filter": [{ "type": "equals", "field": "orderNumber", "value": "20002" }],
  "associations": { "orderCustomer": { "associations": { "customer": {} } }, "billingAddress": {} }
}
```

`data[0].orderCustomer.company` is `null`, while `data[0].orderCustomer.customer.company` and `data[0].billingAddress.company` are "Example Company GmbH".

**Fix idea:** Set `company` from the billing address of the order, or from the customer, like the core transformer.

## 3. Variants hide the product translations

**Scenario:** Variant SW10005 shows the en-GB product name, mismatch `translated.name: expected "Varianten Produkt", got "Variant product"`.

**Source data:** Article 5 "Variant product" has six variants in `s_articles_details`. SW10005.4 is the main variant (`kind` 1), SW10005 and SW10005.1 to SW10005.5 are normal variants (`kind` 2). Shop 1 uses locale de_DE, its language sub shop 2 uses en_GB. `s_core_translations` holds `objecttype` article, `objectkey` 5, `objectlanguage` 2 with `txtArtikel` "Varianten Produkt". The fixture is inverted, the base text is English and the en_GB translation is German, which does not change the bug.

**Expected:** In en-GB every variant shows "Varianten Produkt". In Shopware 5 the article translation applies to all its variants. In Shopware 6 a variant without its own name inherits the name of its parent.

**Actual:** The translation lands on the parent, but every variant has its own name in en-GB, so the translation is never shown. The translations in the target:

| Product                        | Parent     | de-DE           | en-GB             |
| ------------------------------ | ---------- | --------------- | ----------------- |
| SW10005.4M                     | none       | Variant product | Varianten Produkt |
| SW10005.4                      | SW10005.4M | none            | Variant product   |
| SW10005, SW10005.1, .2, .3, .5 | SW10005.4M | Variant product | Variant product   |

**Cause:**

- `src/Profile/Shopware/Converter/ProductConverter.php:220` creates the parent with the number of the main variant plus `M`.
- `src/Profile/Shopware/Converter/TranslationConverter.php:120-151` looks up the mapping `PRODUCT_MAIN` and then `PRODUCT_CONTAINER` for the article. For an article with variants it finds the container and writes the translation to the parent, which is right.
- `src/Profile/Shopware/Converter/ProductConverter.php:1473` (`setGivenProductTranslation`) gives every product, variants included, its own `name` in the system language en-GB and a translation in the source locale de-DE. These own values override the inherited translation. For the main variant line 255 removes the translations, but the `name` in the system language stays.

**Impact:** In an en-GB sales channel every variant of a translated article shows the untranslated name. Not checked: the storefront itself, the finding comes from `translated.name` read with inheritance through the Admin API.

**Reproduce:** Find the en-GB language id, then read the variant with inheritance:

```http
POST /api/search/language
{ "filter": [{ "type": "equals", "field": "locale.code", "value": "en-GB" }] }
```

```http
POST /api/search/product
sw-language-id: <en-GB language id>
sw-inheritance: 1
{ "filter": [{ "type": "equals", "field": "productNumber", "value": "SW10005" }] }
```

`data[0].translated.name` is "Variant product". To see the table above, search with a `prefix` filter on `SW10005` and the association `translations.language.locale`.

**Fix idea:** Write names and other translated fields only for the parent of a variant article and leave them empty on the variants, so they inherit.

## 4. Shopware 5.4: shipping tax rate is derived from the gross amount

**Status:** Fixed in the plugin branch `fix/test-suite-findings`, not committed or released yet. Plugin unit tests cover it, the scenario on 5.4.6 has not been rerun against the fix.

**Scenario:** Order 20001, on source 5.4.6 against both targets, mismatch `shippingCosts.calculatedTaxes[0]: expected {"taxRate":19,"tax":0.62}, got [{"extensions":[],"tax":0.62,"taxRate":15.9,"price":3.9,"label":null,"apiAlias":…`. Sources 5.5.10 to 5.7.14 pass.

**Source data:** Shopware 5.4 has no column `s_order.invoice_shipping_tax_rate`, see `fixtures/shopware5/dropped.txt`. Every fixture order has `invoice_shipping` 3.9 and `invoice_shipping_net` 3.28.

**Expected:** A shipping tax rate of 19, the rate of the line items.

**Actual:** `shippingCosts.calculatedTaxes` is `[{ taxRate: 15.9, tax: 0.62, price: 3.9 }]` and `shippingCosts.taxRules` is `[{ taxRate: 15.9 }]`, that is 0.62 / 3.9 × 100.

**Cause:** `src/Profile/Shopware/Converter/OrderConverter.php:209` computes the fallback as `round(($shippingTax / $shippingGross) * 100, 2)`. A tax rate relates the tax to the net amount, so the divisor has to be `$shippingNet`. Line 210 uses the fallback only when `invoice_shipping_tax_rate` is missing, which is the case on 5.4.

**Impact:** Migrated 5.4 orders show a shipping tax of 15.9 percent. Dividing by the net amount is not enough: the rounded values give 18.90, and the scenario still fails.

**Fix idea:** Take the rate from the order lines in `s_order_details.tax_rate`, which hold 19. The shipping method does not help, its `tax_calculation` is 0 in the fixture.

**No version exception:** The column is missing on 5.4, but the order lines hold the rate, so the expected value stays 19 on every version.

**Reproduce:** Migrate the 5.4.6 fixture and read `data[0].shippingCosts.calculatedTaxes[0].taxRate` of order 20001 with the order request from bug 1.

## 5. Salutations `ms` and `not_defined` are not preselected

**Status:** A gap in the premapping, not a data error. The user can still choose the salutation by hand.

**Source data:** Shopware 5 uses the salutation keys `mr`, `ms` and `not_defined`. Shopware 6 has `mr`, `mrs` and `not_specified`.

**Expected:** The premapping preselects `ms` as `mrs` and `not_defined` as `not_specified`, like it preselects payment methods by name.

**Actual:** Only `mr` is preselected. `ms` and `not_defined` stay empty until the user chooses. The test suite fills empty premappings with the first choice, which is why every migrated salutation in the runs is `mr`.

**Cause:** `src/Profile/Shopware/Premapping/SalutationReader.php:150` builds the preselection from the Shopware 6 salutation keys, and line 164 only preselects a source key with an identical target key.

**Reproduce:** Create a connection to the source, open the premapping in the administration, and see that the salutations `ms` and `not_defined` have no preselection.

## 6. Variant line items have no options

**Status:** Found by the recalculation probe. No scenario covers it yet.

**Source data:** `s_order_details` id 6 of order 20001 is the variant SW10009.6 with the name "Product with selection-configurator Blue L". Order 20003 has the variant SW10004.1 with the name "Product with default-configurator Half".

**Expected:** `payload.options` holds the options of the variant. After a recalculation Shopware writes `Color: Blue` and `Size: L` for order 20001, and `Ausstattung: Half` for order 20003.

**Actual:** `payload.options` is `[]` on every line item. The options are only part of the label.

**Cause:** `src/Profile/Shopware/Converter/OrderConverter.php:889` always writes an empty list, for variants too.

**Impact:** The administration order page, the storefront and the core document template `documents/includes/position.html.twig:47` print the options from `payload.options`, so they show none. The label still names them. A recalculation fills the options and shortens the label to the product name.

**Reproduce:** Send the order request from bug 1. `data[0].lineItems[*].payload.options` is `[]` for SW10009.6.

**Fix idea:** Fill `payload.options` with group and option from the migrated variant.

## 7. Sales channels ship to one country only

**Status:** A gap, possibly a deliberate placeholder: the plugin also assigns only the first active payment and shipping method. The merchant can add countries by hand.

**Source data:** The shipping method "Standard shipping" is assigned to 33 countries in `s_premium_dispatch_countries`, among them Great Britain (id 11). The orders 20001 to 20003 ship to Great Britain.

**Expected:** The migrated sales channel accepts the countries the source shop ships to, at least those of its migrated orders.

**Actual:** The sales channel "German" has the country DE only. Great Britain is active and available for shipping in the target, but not assigned.

**Cause:** `src/Profile/Shopware/Converter/SalesChannelConverter.php:151-157` assigns the first active country as default and as only country.

**Impact:** Recalculating a migrated order returns the error "Shippings to shipping address Great Britain are not possible." The recalculated values are still written. Not checked: whether customers from other countries can order in the migrated sales channel.

**Reproduce:**

```http
POST /api/search/order
{
  "filter": [{ "type": "equals", "field": "orderNumber", "value": "20001" }],
  "associations": { "salesChannel": { "associations": { "countries": {} } } }
}
```

`data[0].salesChannel.countries` holds only DE.

**Fix idea:** Assign the countries of the migrated shipping methods to the sales channel.
