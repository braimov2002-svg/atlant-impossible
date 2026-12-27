// Handing in a paper that was kept without its form: with what is known of it already, by the way every paper goes.
import type { Held } from './device';
import { upload, type OnProgress } from '../files';

export const handIn = (file: File, { type, part, lang, about, title }: Pick<Held, 'type' | 'part' | 'lang' | 'about' | 'title'>, onProgress?: OnProgress, signal?: AbortSignal) =>
  upload<{ id: number }>('/documents', { file, type, part, lang: lang || undefined, about: about || undefined, title: title || undefined }, onProgress, signal);
