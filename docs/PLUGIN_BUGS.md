# Plugin bugs

Bugs in SwagMigrationAssistant found by the scenario checks. Each entry names the source data, what a native Shopware 6 shop would hold, what the migration writes, the plugin code behind it and how to reproduce it.

## Setup used

- Source: Shopware 5.7.14 with the fixture `fixtures/shopware5/5.7.sql`.
- Target: `dockware/shopware:6.7-latest`, which was Shopware 6.7.16.2.
- Plugin: SwagMigrationAssistant 20.0.0, the latest release. The cited files are identical in trunk `0be7732b`, so the line numbers hold for both.
- Core references point to the Shopware trunk checkout `df36229ec1a`.

Run the migration and keep the target running for the API requests below:

```bash
bun run proof --source shopware5:5.7.14 --target 6.7-latest --plugin SwagMigrationAssistant:latest
```

The run tears the target down at the end. To inspect it, run the steps of `createEnvironment` and `runMigration` from a script without the teardown, or migrate the fixture by hand in a local shop. Every request below needs an admin token from `POST /api/oauth/token` with `grant_type: password`, `client_id: administration`, user `admin`, password `shopware`.

## 1. Migrated orders have no tax breakdown

**Scenario:** Order 20001, mismatch `price.calculatedTaxes.length: expected 1, got 0`.

**Source data:** `s_order` id 4, order number 20001. `invoice_amount` 26.4, `invoice_amount_net` 22.19, `invoice_shipping` 3.9, `invoice_shipping_net` 3.28, `invoice_shipping_tax_rate` 19. Two lines in `s_order_details`, both with `tax_rate` 19: the variant SW10009.6 at 25 and the voucher FIXTURE10 at -2.5.

**Expected:** `order.price.calculatedTaxes` holds one entry for 19 percent with a tax of 4.21, the sum of the line taxes 3.99 and -0.40 and the shipping tax 0.62. A native checkout always writes the tax per rate there.

**Actual:** `order.price.calculatedTaxes` is `[]`. The line items and the shipping costs have their taxes, only the order total has none.

**Cause:** `src/Profile/Shopware/Converter/OrderConverter.php:231-238` builds the order `CartPrice` with `new CalculatedTaxCollection([])`. The line items get taxes from `TaxCalculator` in `getLineItems` (line 844 onwards) and the shipping costs from line 212, but nobody sums them for the order. The empty collection exists since the file was created and no test pins it as intended.

**Impact:** The core invoice template `src/Core/Framework/Resources/views/documents/includes/summary.html.twig:30` prints one tax line per entry of `order.price.calculatedTaxes`. An invoice created in Shopware 6 for a migrated order shows net and total but no tax line. Not checked: generating such an invoice by hand.

**Reproduce:**

```http
POST /api/search/order
{
  "filter": [{ "type": "equals", "field": "orderNumber", "value": "20001" }],
  "associations": { "lineItems": {} }
}
```

`data[0].price.calculatedTaxes` is `[]`, while `data[0].lineItems[*].price.calculatedTaxes` and `data[0].shippingCosts.calculatedTaxes` are filled.

**Fix idea:** Merge the calculated taxes of all line items and the shipping costs into the order price, for example with `CalculatedTaxCollection::merge`.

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

**Status:** Found in the code, not yet seen in a run. It gets confirmed with the 5.4.6 run of step 3.

**Source data:** Shopware 5.4 has no column `s_order.invoice_shipping_tax_rate`, see `fixtures/shopware5/dropped.txt`. Every fixture order has `invoice_shipping` 3.9 and `invoice_shipping_net` 3.28.

**Expected:** A shipping tax rate of 19, or at least the rate derived from tax and net: 0.62 / 3.28 × 100 = 18.90.

**Actual, from the code:** 0.62 / 3.9 × 100 = 15.9.

**Cause:** `src/Profile/Shopware/Converter/OrderConverter.php:209` computes the fallback as `round(($shippingTax / $shippingGross) * 100, 2)`. A tax rate relates the tax to the net amount, so the divisor has to be `$shippingNet`. Line 210 uses the fallback only when `invoice_shipping_tax_rate` is missing, which is the case on 5.4.

**Impact:** Migrated 5.4 orders show a shipping tax of 15.9 percent. Even with the net amount the rounded values give 18.90, so the rate of the shipping method or the line items would be the better source.

**Reproduce:** Migrate the 5.4.6 fixture and read `data[0].shippingCosts.calculatedTaxes[0].taxRate` of order 20001 with the order request from bug 1.

## 5. Salutations `ms` and `not_defined` are not preselected

**Status:** A gap in the premapping, not a data error. The user can still choose the salutation by hand.

**Source data:** Shopware 5 uses the salutation keys `mr`, `ms` and `not_defined`. Shopware 6 has `mr`, `mrs` and `not_specified`.

**Expected:** The premapping preselects `ms` as `mrs` and `not_defined` as `not_specified`, like it preselects payment methods by name.

**Actual:** Only `mr` is preselected. `ms` and `not_defined` stay empty until the user chooses. The test suite fills empty premappings with the first choice, which is why every migrated salutation in the runs is `mr`.

**Cause:** `src/Profile/Shopware/Premapping/SalutationReader.php:150` builds the preselection from the Shopware 6 salutation keys, and line 164 only preselects a source key with an identical target key.

**Reproduce:** Create a connection to the source, open the premapping in the administration, and see that the salutations `ms` and `not_defined` have no preselection.
