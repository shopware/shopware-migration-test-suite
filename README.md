# shopware-migration-test-suite

End to end migration runs for SwagMigrationAssistant.

The suite boots a disposable source shop and a Shopware 6 target in Docker, installs the plugin and runs a full migration through the Admin API. The run fails on migration errors or warnings and on migrated entity counts that differ from the expected ones.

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

### Flags

| Flag               | Value                                                                                     | Default    |
| ------------------ | ----------------------------------------------------------------------------------------- | ---------- |
| `--source`         | `<type>:<version>`, see [source systems](#source-systems)                                 |            |
| `--target`         | [`dockware/shopware`](https://hub.docker.com/r/dockware/shopware/tags) tag                |            |
| `--plugin`         | `<name>:<release tag>` or `<name>:latest`, or only `<name>` together with `--plugin-path` |            |
| `--plugin-path`    | local plugin zip, installed instead of a release                                          |            |
| `--output`         | artifact directory                                                                        | `./output` |
| `--allow-log-code` | log code that does not fail the run, repeatable                                           |            |
| `--scenarios`      | also checks the scenarios, off by default                                                 |            |
| `--keep`           | keeps the containers of a finished run until you press Enter, for local use               |            |

Releases are downloaded from GitHub `shopware/<name>`.

The exit code is `1` when setup fails, the run is aborted or exceeds 30 minutes, the logs contain errors or warnings that are not allowed, the entity counts differ, or, with `--scenarios`, a scenario has a mismatch. It is also `1` when the Admin API returns a run, log or count response that lacks a field the verdict depends on.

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

### Inputs

| Input            | Value                                                          | Default                  |
| ---------------- | -------------------------------------------------------------- | ------------------------ |
| `source`         | `<type>:<version>`, required                                   |                          |
| `target`         | dockware tag, required                                         |                          |
| `plugin-zip`     | plugin zip relative to the workspace, empty installs a release |                          |
| `plugin-version` | release tag, used when `plugin-zip` is empty                   | `latest`                 |
| `plugin-name`    | plugin name                                                    | `SwagMigrationAssistant` |
| `output`         | artifact directory                                             | `migration-output`       |
| `allow-log-code` | log codes that do not fail the run, one per line               |                          |
| `scenarios`      | `true` also checks the scenarios                               | `false`                  |

The output is uploaded as artifact `migration-<source>-to-<target>`, also when the run fails.

## What a run does

1. Builds the source image and starts it next to `dockware/shopware:<target>`. Container names and ports are unique per run, so runs can happen in parallel.
2. Installs the plugin in the target and starts a messenger consumer.
3. Creates the migration connection, selects all data selections and resolves the premapping with the first available choice.
4. Runs the migration until it is `finished`, resuming after error resolution. An `aborted` run fails at once.
5. Compares the migrated entity counts with the expected counts of the source system, and with `--scenarios` checks each scenario of the source system. Scenarios are off by default until the plugin bugs in [docs/PLUGIN_BUGS.md](docs/PLUGIN_BUGS.md) are fixed, because they fail every run today. A scenario looks up one record in the target by business key and compares only the listed fields with hand written expected values. A scenario with a language reads the record in that language with inheritance, as a customer sees it. Arrays match in any order, numbers to 2 decimals. A failed lookup is a mismatch of its scenario, the other scenarios still run. Scenarios live in `src/sources/<type>/scenarios/`.
6. Writes the artifacts and tears everything down, also on failure and on `SIGINT` or `SIGTERM`.

## Source systems

| Type        | Versions                           | Gateway |
| ----------- | ---------------------------------- | ------- |
| `shopware5` | `5.4.x`, `5.5.x`, `5.6.x`, `5.7.x` | `api`   |

### Shopware 5

The source is `dockware/dev:<version>` with the latest `SwagMigrationConnector` tag and the fixture dump of its major version, for example `fixtures/shopware5/5.4.sql`. Each dump has the native schema of its major version. Data an older version has no place for is listed in `fixtures/shopware5/dropped.txt`. Expected counts are in `src/sources/shopware5/index.ts`.

The fixture migrates without warnings and covers:

- an English language shop with translated products and categories
- an order of a variant with a percentage voucher
- an order of a company customer with a separate shipping address, paid by invoice
- a guest checkout

### Adding a source system

1. Create a module under `src/sources/<type>/` with a `Dockerfile`.
2. Implement `SourceSystem` from `src/sources/index.ts`, including `expectedEntityCounts`.
3. Add the type to `sourceTypesSchema` in `src/types.ts`.

## Output

The CLI prints each environment and migration step with its time, the entity counts, the scenarios with their mismatches, the failing logs grouped by level, code and entity, and the result last:

```text
[ Entity counts ]
  ✓ product               42  / 42
  ✗ product_media         40  / 41
  ✓ newsletter_recipient   1  / 1

[ Scenarios ]
  ✗ Order 20001 with a variant and a percentage voucher
      price.calculatedTaxes: expected [{"taxRate":19,"tax":4.21}], got []

[ Failing logs ]
  ✗ warning  SWAG_MIGRATION_CONVERT_CHILD_ENTITY_FAILED  product_media  1

[ Result ]
  FAILURE  1 failing log, 1 count mismatch, 1 scenario mismatch
  Migration 35s, total 3m 12s
  Plugin run 01a289adcd827322a2151625ada765ca
  Output /path/to/output
```

When `GITHUB_STEP_SUMMARY` is set, as in GitHub Actions, the result, entity counts, scenarios and failing logs are also written to the job summary. A run that stops with an error writes the error message there instead.

The output directory holds:

| File                              | Content                                                      |
| --------------------------------- | ------------------------------------------------------------ |
| `infrastructure/source.log`       | source container log                                         |
| `infrastructure/target.log`       | target container log with the messenger consumer output      |
| `migration/grouped-logs.json`     | logs grouped by code, entity and level                       |
| `migration/failing-logs.json`     | error and warning logs that fail the run, grouped            |
| `migration/raw-logs.txt`          | one line per log entry with its field and source data        |
| `migration/entity-counts.json`    | migrated and expected count per entity                       |
| `migration/scenario-results.json` | mismatches per scenario with path, expected and actual value |
| `migration/state-history.json`    | one snapshot per run step                                    |

The logs are also written when the run is aborted, times out or stops in error resolution.

## Library

`createEnvironment` boots the same source and target as the CLI without running the migration.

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

## Development

```bash
bun run fmt
bun run lint
bun run lint:types
bun run test
```

`fixtures/shopware5/5.7.sql` is the Shopware 5 fixture, a dump of a 5.7.14 shop. After changing it, run `bun run fixture:generate`. The Fixtures workflow fails when the committed dumps are not up to date. It loads the fixture into `dockware/dev` of each older major version, keeps the columns that version has, and writes `5.4.sql`, `5.5.sql`, `5.6.sql` and `dropped.txt`, the data an older version has no column or table for. The releases come from `src/sources/shopware5/version-map.ts`.

## Roadmap

Known gaps and planned work are in [docs/ROADMAP.md](docs/ROADMAP.md). Plugin bugs the scenarios found are in [docs/PLUGIN_BUGS.md](docs/PLUGIN_BUGS.md).
