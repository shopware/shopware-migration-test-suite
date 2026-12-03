# shopware-migration-test-suite

End to end migration runs for SwagMigrationAssistant. The suite boots a disposable source shop and a Shopware 6 target in Docker, installs the plugin, runs a full migration through the Admin API and fails when the migration logs contain errors.

## Requirements

- [Bun](https://bun.sh/)
- Docker with `docker compose`

## Usage

```bash
bun install
bun run proof \
    --source shopware5:5.7.14 \
    --target 6.7-latest \
    --plugin SwagMigrationAssistant:19.0.0 \
    --output ./output
```

| Flag             | Value                                                                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `source`         | `<type>:<version>`, see source systems below                                                                                                  |
| `target`         | tag of [`dockware/shopware`](https://hub.docker.com/r/dockware/shopware/tags), for example `6.7.2.2` or `6.7-latest`                          |
| `plugin`         | `<name>:<release tag>` or `<name>:latest`, downloaded from the GitHub release of `shopware/<name>`. Only `<name>` together with `plugin-path` |
| `plugin-path`    | local plugin zip, installed instead of a release                                                                                              |
| `output`         | artifact directory, default `./output`                                                                                                        |
| `allow-log-code` | error log code that does not fail the run, repeatable                                                                                         |

The exit code is `1` when the run is aborted, does not finish within 30 minutes, the migration logs contain errors that are not allowed, or the migrated entity counts differ from the expected ones.

## GitHub Action

The repository is a composite action. The caller owns the matrix and builds the plugin zip.

```yaml
jobs:
    zip:
        runs-on: ubuntu-latest
        steps:
            - uses: shopware/github-actions/build-zip@main
              with:
                  extensionName: SwagMigrationAssistant

    migration:
        needs: zip
        runs-on: ubuntu-latest
        strategy:
            fail-fast: false
            matrix:
                target: ['6.7.2.2', '6.7-latest']
        steps:
            - uses: actions/download-artifact@v8
              with:
                  name: SwagMigrationAssistant.zip
                  skip-decompress: true

            - uses: shopware/shopware-migration-test-suite@main
              with:
                  source: shopware5:5.7.14
                  target: ${{ matrix.target }}
                  plugin-zip: SwagMigrationAssistant.zip
```

| Input            | Value                                                          |
| ---------------- | -------------------------------------------------------------- |
| `source`         | `<type>:<version>`, required                                   |
| `target`         | dockware tag, required                                         |
| `plugin-zip`     | plugin zip relative to the workspace. Empty installs a release |
| `plugin-version` | release tag when `plugin-zip` is empty, default `latest`       |
| `plugin-name`    | default `SwagMigrationAssistant`                               |
| `output`         | artifact directory, default `migration-output`                 |

The action sets up Bun, runs the migration and uploads the output as artifact `migration-<source>-to-<target>`, also when the run fails.

## What a run does

1. Builds the source image and starts it next to `dockware/shopware:<target>`. Container names carry a run id and ports are assigned dynamically, so runs can happen in parallel.
2. Installs the plugin in the target and starts a messenger consumer.
3. Creates and checks the migration connection, selects all data selections and resolves the premapping with the first available choice.
4. Counts the expected entities in the target, starts the migration, resumes after error resolution, approves the finished migration and waits until the run is `finished`. An `aborted` run fails at once. Then it counts the entities again and compares the difference with the expected counts of the source system.
5. Writes the artifacts and tears everything down, including the built source image, also on failure and on `SIGINT` or `SIGTERM`.

## Source systems

| Type        | Versions                           | Gateway |
| ----------- | ---------------------------------- | ------- |
| `shopware5` | `5.4.x`, `5.5.x`, `5.6.x`, `5.7.x` | `api`   |

The Shopware 5 source is `dockware/dev:<version>` with `SwagMigrationConnector` and the fixture `fixtures/shopware5/shopware5x.sql`. `src/sources/shopware5/version-map.ts` maps each minor version to its PHP and Node.js version. The connector is the latest `SwagMigrationConnector` tag.

Expected migrated counts for the Shopware 5 fixture: 42 products, 9 categories, 25 media, 3 customers, 3 orders, 1 order document, 1 promotion, 2 product reviews, 1 wishlist, 1 newsletter recipient. The orders cover a variant with a percentage voucher, a company customer with a separate shipping address paid by invoice, and a guest checkout. The shop has an English language shop with translated products and categories. The invoice PDF lives in `fixtures/shopware5/files/`.

The fixture schema is from 5.7 and is used for every version. `init.sh` restores the 5.4 name of `s_order_documents.ID`.

A new source system is a module under `src/sources/<type>/` with a `Dockerfile`, implementing `SourceSystem` from `src/sources/index.ts` including its `expectedEntityCounts`, and an entry in `sourceTypesSchema` in `src/types.ts`.

## Output

```text
output
|-- infrastructure
|   |-- source.log
|   |-- target.log
|-- migration
    |-- grouped-logs.json
    |-- entity-counts.json
    |-- raw-logs.txt
    |-- state-history.json
```

`raw-logs.txt` has one line per log entry with level, code, entity and exception message.

## Library

```ts
import { createEnvironment } from 'shopware-migration-test-suite';

const environment = await createEnvironment({
    source: { type: 'shopware5', version: '5.7.14' },
    target: {
        version: '6.7-latest',
        plugin: { name: 'SwagMigrationAssistant', version: '19.0.0' },
    },
});

try {
    console.log(environment.connection.targetUrl);
} finally {
    await environment.teardown();
}
```

## Limitations

Known gaps and possible improvements.

- **One schema for all Shopware 5 versions.** The fixture drops and recreates every table with the 5.7 schema, so 5.4 to 5.6 do not run on their native tables. `init.sh` patches the one known difference. A probe showed that loading only the data fails on older versions because of 5.7 only columns, for example `regulation_price` and `invoice_shipping_tax_rate`. Fix if needed: import the fixture into a temporary database and copy only the columns that exist in the native table.
- **Only errors fail a run.** Warnings pass, for example the 44 `SWAG_MIGRATION_CONVERT_CHILD_ENTITY_FAILED` warnings for `product_media` on every version.
- **Counts, not content.** The run compares entity totals. Prices, translations, addresses and other field values are not checked.
- **Ten counted entities.** Sales channels, properties, manufacturers, SEO URLs, cross selling and product downloads are only covered by the error check.
- **Fixture gaps.** No customer streams, no second currency, no second main shop.
- **Premapping.** Every premapping takes the first available choice, so mapping choices are not tested.
- **Rate limits.** dockware does not enforce rate limits, so the plugin's handling of a `429` is not tested.
- **One source system.** Only Shopware 5. Shopware 6 and Magento sources are not built.
- **Small data set.** No volume or duration checks.
- **Unpinned connector.** The latest `SwagMigrationConnector` tag is used, so a connector release can turn runs red without a plugin change.

## Development

```bash
bun run fmt
bun run lint
bun run lint:types
bun run test
```
