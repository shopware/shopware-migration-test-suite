import { matchPartial, type Mismatch } from 'src/checks/match.ts';
import type { TargetAdminApiClient } from 'src/target/api.ts';

export interface Scenario {
    name: string;
    entity: string;
    key: { field: string; value: string };
    language?: string;
    associations: string[];
    expected: Record<string, unknown>;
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
        const result = await lookUpAndCheck(client, scenario);

        results.push(result);
    }

    return results;
}

async function lookUpAndCheck(
    client: TargetAdminApiClient,
    scenario: Scenario
): Promise<ScenarioResult> {
    try {
        const languageId = scenario.language
            ? await client.findLanguageId(scenario.language)
            : undefined;

        const record = await client.searchOne(
            scenario.entity,
            scenario.key.field,
            scenario.key.value,
            scenario.associations,
            languageId
        );

        return checkScenario(scenario, record);
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);

        return missingRecord(scenario, reason);
    }
}

export function checkScenario(
    scenario: Scenario,
    record: unknown
): ScenarioResult {
    if (record === null) {
        return missingRecord(scenario, 'not found');
    }

    return {
        name: scenario.name,
        mismatches: matchPartial(scenario.expected, record),
    };
}

function missingRecord(scenario: Scenario, reason: string): ScenarioResult {
    const { field, value } = scenario.key;

    return {
        name: scenario.name,
        mismatches: [{ path: field, expected: value, actual: reason }],
    };
}
