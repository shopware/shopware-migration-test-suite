# shopware-migration-test-suite

## Overview

`shopware-migration-test-suite` is a standalone TypeScript/Bun package for Shopware migration orchestration.

This repository owns the migration proof infrastructure separately from plugin acceptance tests. It boots disposable source and target environments in Docker, drives migrations through the Shopware Admin API, and stores artifacts that make runs inspectable in CI and local development.

The package is designed to be used in three ways:

- CLI for CI and manual proof runs
- importable library for environment orchestration
- Playwright adapter for consumer acceptance test suites

## What It Does

For each proof run, the package:

1. Builds a source container for the selected source system and version.
2. Starts a target `dockware/shopware` container for the requested Shopware version.
3. Installs the requested migration plugin into the target instance.
4. Creates and validates a migration connection.
5. Fetches data selections and generates premapping.
6. Auto-resolves premapping by selecting the first available destination choice.
7. Starts the migration, waits for the approval step, approves it, and waits for completion.
8. Collects migration logs, state history, and container logs into the output directory.

## Public Interfaces

### Root package

The root export is intended for consumers that want to orchestrate environments programmatically.

Exports:

- `createEnvironment(config, onTeardownReady?)`
- public types from `src/types.ts`

Example:

```ts
import {
    createEnvironment,
    type EnvironmentConfig,
} from 'shopware-migration-test-suite';

const config: EnvironmentConfig = {
    source: { type: 'shopware5', version: '5.7.14' },
    target: {
        version: '6.7.2',
        plugin: {
            name: 'SwagMigrationAssistant',
            version: '5.3.0',
        },
    },
    outputDir: './output',
};

const environment = await createEnvironment(config);

try {
    console.log(environment.connection.targetUrl);
} finally {
    await environment.teardown();
}
```

### CLI

The CLI is a thin wrapper around the package API and is the fastest way to run a full migration proof end to end.

Entrypoints:

- `bun run proof`
- `bun run proof:ci`

### Playwright subpath

The package also exposes `shopware-migration-test-suite/playwright` for consumer Playwright suites.

The adapter:

- exports `migrationGlobalSetup` and `migrationGlobalTeardown`
- provisions the migration environment before tests
- exposes connection details through environment variables such as `MIGRATION_TARGET_URL` and `MIGRATION_SOURCE_URL`
- stays dependency-light by letting the consuming project provide `@playwright/test`

Example:

```ts
import { migrationGlobalSetup } from 'shopware-migration-test-suite/playwright';

export default {
    globalSetup: migrationGlobalSetup,
};
```

## Supported Source Systems

Source systems are implemented as modules under `src/sources`, which keeps the package flat and makes new integrations easy to add.

Available source systems:

- `shopware5`
- `shopware6`
- `magento`

Each source adapter owns its own version validation, build arguments, environment variables, credentials, and migration profile naming.

### Shopware 5 version families

- `5.4.x`
- `5.5.x`
- `5.6.x`
- `5.7.x`

The resolver maps those families to the required PHP, Node.js, and `SwagMigrationConnector` versions automatically.

## Docker Architecture

- Docker Compose configuration is generated at runtime instead of being stored as a static `compose.yaml`
- container names include a unique run id, which allows parallel matrix jobs without collisions
- ports are assigned dynamically instead of relying on hardcoded host ports
- source images are built on demand
- target environments use `dockware/shopware:<version>`

## Prerequisites

- [Bun](https://bun.sh/)
- Docker with `docker compose`

## Local Development

### Install dependencies

```bash
bun install
```

### Available commands

Run these from the repository root:

```bash
bun run proof
bun run proof:ci
bun run lint
bun run lint:fix
bun run lint:types
bun run fmt
bun run fmt:check
```

## Running a Migration

The CLI expects:

- `--source` in the form `name:version`
- `--target` as the Shopware target version
- `--plugin` in the form `name:version`
- optional `--output` for the artifact directory

Example:

```bash
bun run proof \
  --source shopware5:5.7.14 \
  --target 6.7.2 \
  --plugin SwagMigrationAssistant:5.3.0 \
  --output ./output
```

The plugin archive is fetched from:

```text
https://github.com/shopware/<plugin-name>/releases/download/<plugin-version>/<plugin-name>-<plugin-version>.zip
```

## Output

Artifacts are always collected, including failed runs.

```text
output
|-- infrastructure
|   |-- source.log
|   |-- target.log
|-- migration
|   |-- grouped-logs.json
|   |-- raw-logs.txt
|   |-- state-history.json
```

### Artifact details

- `migration/state-history.json` records major migration state transitions
- `migration/grouped-logs.json` groups migration logs by code, entity, and level
- `migration/raw-logs.txt` contains a flattened text export of migration logs
- `infrastructure/source.log` contains source container logs
- `infrastructure/target.log` contains target container logs

## About This Repository

The package is centered around a few core surfaces:

- `src/index.ts` re-exports the public package API
- `src/cli.ts` provides the proof-run command line interface
- `src/core/environment.ts` prepares and tears down Docker-based test environments
- `src/core/runner.ts` executes the migration flow and writes artifacts
- `src/target/api.ts` talks to the Shopware Admin API
- `src/target/setup.ts` handles plugin installation and target bootstrap
- `src/playwright/index.ts` integrates the package into external Playwright suites
- `src/sources/*` contains source-system adapters and version mapping

## Workspace

```text
|-- fixtures
|   |-- shopware5
|   |-- magento
|-- src
|   |-- cli.ts
|   |-- core
|   |-- lib
|   |-- playwright
|   |-- sources
|   |   |-- shopware5
|   |   |-- shopware6
|   |   |-- magento
|   |-- target
|   |-- types.ts
|-- docs
|   |-- plans
|   |   |-- claude
|-- .github
|   |-- workflows
|   |   |-- ci.yaml
|   |   |-- compatibility.yaml
|-- package.json
|-- tsconfig.json
|-- bun.lock
```
