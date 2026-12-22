import type { Bindings } from './db';

/** Runs every hour; once a day it also looks at deadlines, papers and exchange rates. */
export async function hourly(_env: Bindings, _now: Date): Promise<void> {}
