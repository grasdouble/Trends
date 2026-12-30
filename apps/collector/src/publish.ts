import { parseArgs } from 'node:util';

import { notice } from './log.ts';
import { publishData } from './publish-data.ts';
import { PUBLISHED_DAYS } from './settings.ts';

const { values } = parseArgs({ options: { out: { type: 'string' }, state: { type: 'boolean' } } });
if (!values.out) throw new Error('Usage: publish.ts --out <directory> [--state]');

const days = await publishData({ out: values.out, days: PUBLISHED_DAYS, cwd: process.cwd(), state: values.state });
if (days) process.stdout.write(`Published the latest data and ${days.length} complete day(s): ${days.join(', ')}\n`);
else notice('No data branch yet: nothing to publish. Run the Collect workflow to create it.');
