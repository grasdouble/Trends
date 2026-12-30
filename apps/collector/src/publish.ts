import { parseArgs } from 'node:util';

import { notice } from './log.ts';
import { publishData } from './publish-data.ts';
import { PUBLISHED_DAYS } from './settings.ts';

const { values } = parseArgs({ options: { out: { type: 'string' }, pool: { type: 'boolean' } } });
if (!values.out) throw new Error('Usage: publish.ts --out <directory> [--pool]');

const days = await publishData({ out: values.out, days: PUBLISHED_DAYS, cwd: process.cwd(), pool: values.pool });
if (days) process.stdout.write(`Published ${days.length} day(s), from ${days.at(-1)} to ${days[0]}\n`);
else notice('No data branch yet: nothing to publish. Run the Collect workflow to create it.');
