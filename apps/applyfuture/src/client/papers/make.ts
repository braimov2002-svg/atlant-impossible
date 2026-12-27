// Makes of what somebody has chosen the file that is kept: a PDF as it is, photos as one small PDF.
import type { DocType } from '../../shared/names';
import { FILE_MAX } from '../../shared/limits';
import { ApiError } from '../api';
import { draw, openPicture, pdfOf, toJpeg, type Picture } from '../scan';

// Windows does not know what a HEIC is and tells no type: then the name decides.
export const isPdf = (x: File) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name);
/** As the server looks at it: an empty file or a web page saved as «.pdf» is none. */
export const isRealPdf = async (x: File) => new TextDecoder('latin1').decode(await x.slice(0, 1024).arrayBuffer()).includes('%PDF-');
export const isPicture = (x: File) => (x.type ? x.type.startsWith('image/') : /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp|tiff?)$/i.test(x.name));

/** Photos as one PDF; smaller and smaller until it fits. A «photo» stays a picture: universities ask for a JPG. */
export async function fileOf(pages: { blob: Blob; turns: number }[], type: DocType): Promise<File> {
  if (type === 'photo' && !pages[0].turns) return new File([pages[0].blob], 'foto.jpg', { type: 'image/jpeg' });
  for (const [long, quality] of [[2000, 0.82], [1600, 0.72], [1300, 0.6]] as const) {
    const list: Picture[] = [];
    // One after another: a phone cannot hold ten opened photos at once.
    for (const p of pages) {
      const img = await openPicture(p.blob);
      list.push(await toJpeg(draw(img, p.turns, long), quality));
      img.close();
    }
    const single = type === 'photo';
    const blob = single ? new Blob([list[0].jpeg], { type: 'image/jpeg' }) : pdfOf(list);
    if (blob.size <= FILE_MAX) return new File([blob], single ? 'foto.jpg' : `${type}.pdf`, { type: blob.type });
  }
  throw new ApiError('file_big', 413);
}

/** A picture as a page of a paper: turned as it was taken, and no larger than is read well. */
async function pageOf(file: File) {
  let img: ImageBitmap;
  try {
    img = await openPicture(file);
  } catch {
    throw new ApiError('file_type', 400);
  }
  const { jpeg } = await toJpeg(draw(img, 0, 2400), 0.92);
  img.close();
  return { blob: new Blob([jpeg], { type: 'image/jpeg' }), turns: 0 };
}
/** Several photos of one paper as its pages, in this order. */
export async function joinedFile(files: File[], type: DocType): Promise<File> {
  const pages: Parameters<typeof fileOf>[0] = [];
  for (const x of files) pages.push(await pageOf(x));
  return fileOf(pages, type);
}

/** One file as it was chosen, ready to be handed in. What cannot be is refused in the server's words. */
export async function readyFile(file: File, type: DocType): Promise<File> {
  if (await isRealPdf(file)) {
    if (file.size > FILE_MAX) throw new ApiError('file_big', 413);
    return new File([file], file.name, { type: 'application/pdf' });
  }
  if (!isPicture(file)) throw new ApiError('file_type', 400);
  const made = await fileOf([await pageOf(file)], type);
  const name = file.name.replace(/\.[a-z\d]{2,5}$/i, '') || type;
  return new File([made], `${name}.${made.type === 'application/pdf' ? 'pdf' : 'jpg'}`, { type: made.type });
}
