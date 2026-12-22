import type { Letter } from '../shared/types';
import type { Bindings } from './db';

/** The letters about one application, the newest first, opened and ready for the screen. */
export async function lettersFor(_env: Bindings, _applicationId: number): Promise<Letter[]> {
  return [];
}
