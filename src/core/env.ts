import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod';

export const env = createEnv({
    server: {
        MTS_DEBUG: z.enum(['0', '1', 'true', 'false']).optional(),
        MTS_OUTPUT_DIR: z.string().optional(),
    },
    runtimeEnv: process.env,
});

export function isDebugEnabled(): boolean {
    return ['1', 'true', 'yes'].includes(env.MTS_DEBUG ?? '');
}
