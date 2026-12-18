import { join } from 'node:path';
import { log } from 'src/output/log.ts';
import { generateNativeDump } from 'src/sources/shopware5/native-dump.ts';
import {
    SOURCE_DUMP_MAJOR,
    versionMap,
} from 'src/sources/shopware5/version-map.ts';

const FIXTURE_DIR = join(import.meta.dir, '../../fixtures/shopware5');
const SOURCE_DUMP = join(FIXTURE_DIR, `${SOURCE_DUMP_MAJOR}.sql`);

const generatedMajors = Object.entries(versionMap).filter(
    ([major]) => major !== SOURCE_DUMP_MAJOR
);

const reportLines: string[] = [];

for (const [major, { dumpRelease }] of generatedMajors) {
    log(`Generating ${major}.sql from ${dumpRelease}...`);

    const droppedData = await generateNativeDump(
        dumpRelease,
        SOURCE_DUMP,
        join(FIXTURE_DIR, `${major}.sql`)
    );

    reportLines.push(...droppedData.map((line) => `${major} ${line}`));
}

const report = reportLines.join('\n');

await Bun.write(join(FIXTURE_DIR, 'dropped.txt'), `${report}\n`);

log(report);
