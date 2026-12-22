export interface Mismatch {
    path: string;
    expected: unknown;
    actual: unknown;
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
        return [{ path, expected, actual }];
    }

    if (expected.length === 1) {
        return matchPartial(expected[0], actual[0], `${path}[0]`);
    }

    // shortcut: takes the first fitting element, list the most specific expected element first
    const unused = [...actual];

    return expected.flatMap((element, index) => {
        const match = unused.findIndex(
            (candidate) => matchPartial(element, candidate).length === 0
        );

        if (match === -1) {
            return [{ path: `${path}[${index}]`, expected: element, actual }];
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
