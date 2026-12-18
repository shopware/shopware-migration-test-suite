import { z } from 'zod';
import type { TargetAdminApiClient } from 'src/target/api.ts';

export interface Scenario {
    name: string;
    entity: string;
    key: { field: string; value: string };
    language?: string;
    associations: string[];
    expected: Record<string, unknown>;
}

export interface Mismatch {
    path: string;
    expected: unknown;
    actual: unknown;
}

export interface ScenarioResult {
    name: string;
    mismatches: Mismatch[];
}

export async function checkScenarios(
    client: TargetAdminApiClient,
    scenarios: Scenario[]
): Promise<ScenarioResult[]> {
    const results: ScenarioResult[] = [];

    for (const scenario of scenarios) {
        const languageId = scenario.language
            ? await findLanguageId(client, scenario.language)
            : undefined;

        const record = await client.searchOne(
            scenario.entity,
            scenario.key.field,
            scenario.key.value,
            scenario.associations,
            languageId
        );

        results.push(checkScenario(scenario, record));
    }

    return results;
}

async function findLanguageId(
    client: TargetAdminApiClient,
    localeCode: string
): Promise<string> {
    const language = await client.searchOne(
        'language',
        'locale.code',
        localeCode,
        []
    );

    if (language === null) {
        throw new Error(`Language ${localeCode} not found in the target`);
    }

    return z.object({ id: z.string() }).parse(language).id;
}

export function checkScenario(
    scenario: Scenario,
    record: unknown
): ScenarioResult {
    if (record === null) {
        return {
            name: scenario.name,
            mismatches: [
                {
                    path: scenario.key.field,
                    expected: scenario.key.value,
                    actual: 'not found',
                },
            ],
        };
    }

    return {
        name: scenario.name,
        mismatches: matchPartial(scenario.expected, record),
    };
}

export function matchPartial(
    expected: unknown,
    actual: unknown,
    path = ''
): Mismatch[] {
    if (Array.isArray(expected)) {
        return matchArray(expected, actual, path);
    }

    if (isObject(expected)) {
        return matchObject(expected, actual, path);
    }

    if (sameValue(expected, actual)) {
        return [];
    }

    return [{ path, expected, actual }];
}

function matchObject(
    expected: Record<string, unknown>,
    actual: unknown,
    path: string
): Mismatch[] {
    if (!isObject(actual)) {
        return [{ path, expected: 'an object', actual }];
    }

    return Object.entries(expected).flatMap(([key, value]) =>
        matchPartial(value, actual[key], join(path, key))
    );
}

function matchArray(
    expected: unknown[],
    actual: unknown,
    path: string
): Mismatch[] {
    if (!Array.isArray(actual)) {
        return [{ path, expected: 'an array', actual }];
    }

    if (expected.length !== actual.length) {
        return [
            {
                path: `${path}.length`,
                expected: expected.length,
                actual: actual.length,
            },
        ];
    }

    const unused = [...actual];

    return expected.flatMap((element, index) => {
        const match = unused.findIndex(
            (candidate) => matchPartial(element, candidate).length === 0
        );

        if (match === -1) {
            return [
                {
                    path: `${path}[${index}]`,
                    expected: element,
                    actual: 'no matching element',
                },
            ];
        }

        unused.splice(match, 1);

        return [];
    });
}

function sameValue(expected: unknown, actual: unknown): boolean {
    if (typeof expected === 'number' && typeof actual === 'number') {
        return roundToCents(expected) === roundToCents(actual);
    }

    return expected === actual;
}

function roundToCents(value: number): number {
    return Math.round(value * 100);
}

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function join(path: string, key: string): string {
    return path === '' ? key : `${path}.${key}`;
}
