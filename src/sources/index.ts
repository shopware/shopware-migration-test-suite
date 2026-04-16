import { shopware5 } from 'src/sources/shopware5/index.ts';
import { registerSourceSystem } from 'src/sources/registry.ts';

export const allSources = [shopware5];

allSources.forEach((source) => registerSourceSystem(source));
