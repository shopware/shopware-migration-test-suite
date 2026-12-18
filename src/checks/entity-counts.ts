import type { TargetAdminApiClient } from 'src/target/api.ts';
import type { EntityCount } from 'src/types.ts';

export async function countEntities(
    client: TargetAdminApiClient,
    entities: string[]
): Promise<Record<string, number>> {
    const counts = await Promise.all(
        entities.map(
            async (entity) =>
                [entity, await client.countEntities(entity)] as const
        )
    );

    return Object.fromEntries(counts);
}

export function countMatches(count: EntityCount): boolean {
    return count.migrated === count.expected;
}

export function compareEntityCounts(
    expected: Record<string, number>,
    before: Record<string, number>,
    after: Record<string, number>
): EntityCount[] {
    return Object.entries(expected).map(([entity, expectedCount]) => ({
        entity,
        expected: expectedCount,
        migrated: (after[entity] ?? 0) - (before[entity] ?? 0),
    }));
}
