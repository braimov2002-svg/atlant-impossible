import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerSrc from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { LoadedItem, LoadedRequest } from './requestfile';

GlobalWorkerOptions.workerSrc = workerSrc;

/** A text fragment of the page with its position. */
interface Fragment { page: number; x: number; y: number; str: string }

/**
 * The columns of the company form («Наъмуна заява»), by the header words that
 * stand over them. A column starts at the leftmost of its header words.
 */
const COLUMNS: RegExp[] = [
  /^(№|No)$/i,
  /^Описание и|^Description And|^Номи ва/i,
  /^Единицы$|^измерения$|^Бирлик$/i,
  /^Количество$|^Quantity$|^Миқдор$/i,
  /^Место$|^использования$|^Place$|^Of Use$|^Place Of Use$|^Ишлатиладиган$|^жой$/i,
  /^Описание$|^работы$|^Description Of$|^Work$|^Иш$/i,
  /^Кто заказал|^\(прораб|^Ким буюртма/i,
  /^Характеристика$/i,
  /^Исполнитель|^\(Снабженец\)|^Ижрочи|^\(снабженец\)/i,
];

const str = (v: string | undefined) => (v ?? '').replace(/\s+/g, ' ').trim();

async function fragments(file: File): Promise<Fragment[]> {
  const doc = await getDocument({ data: new Uint8Array(await file.arrayBuffer()), useSystemFonts: true }).promise;
  const out: Fragment[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      out.push({ page: p, x: it.transform[4], y: it.transform[5], str: it.str });
    }
  }
  return out;
}

/** Fragments grouped into lines, top to bottom, each line's fragments left to right. */
function lines(frags: Fragment[]): Fragment[][] {
  const sorted = [...frags].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  const out: Fragment[][] = [];
  for (const f of sorted) {
    const last = out[out.length - 1];
    if (last && last[0].page === f.page && Math.abs(last[0].y - f.y) <= 3) last.push(f);
    else out.push([f]);
  }
  return out;
}

/**
 * Reads a request PDF (a text PDF such as the company form or one exported
 * from it). Fragments are put into the form's columns by their position; a
 * numbered line starts an item and the lines under it continue its cells.
 */
export async function readRequestPdf(file: File): Promise<LoadedRequest> {
  const frags = await fragments(file);
  const all = lines(frags);

  // The table header gives the column positions.
  const headIdx = all.findIndex((l) => l.some((f) => /^Описание и|^Номи ва/i.test(f.str)));
  if (headIdx < 0) return { date: null, items: [] };
  const headY = all[headIdx][0].y;
  const band = frags.filter((f) => f.page === all[headIdx][0].page && Math.abs(f.y - headY) <= 12);
  const starts: (number | null)[] = COLUMNS.map((re) => {
    const xs = band.filter((f) => re.test(f.str)).map((f) => f.x);
    return xs.length ? Math.min(...xs) : null;
  });
  const colOf = (x: number) => {
    let col = -1;
    starts.forEach((s, i) => { if (s !== null && s <= x + 12) col = i; });
    return col;
  };

  // The date sits above the table.
  let date: string | null = null;
  for (const l of all.slice(0, headIdx)) {
    const m = l.map((f) => f.str).join(' ').match(/(\d{2})\.(\d{2})\.(\d{4})/);
    if (m) { date = `${m[3]}-${m[2]}-${m[1]}`; break; }
  }

  // Each item is a numbered line and the lines under it.
  const items: { cells: string[] }[] = [];
  for (const l of all.slice(headIdx + 1)) {
    const text = l.map((f) => f.str).join(' ');
    if (/зав склад|руководитель проекта|заявка берувчи|\(имзо\)|изоҳ:/i.test(text)) break;
    const cells = COLUMNS.map(() => '');
    for (const f of l) {
      const c = colOf(f.x);
      if (c >= 0) cells[c] = str(`${cells[c]} ${f.str}`);
    }
    if (/^\d+$/.test(cells[0])) {
      items.push({ cells });
    } else if (items.length > 0) {
      const cur = items[items.length - 1].cells;
      cells.forEach((v, i) => { if (v) cur[i] = str(`${cur[i]} ${v}`); });
    }
  }

  const out: LoadedItem[] = [];
  for (const { cells } of items) {
    const name = cells[1];
    const qty = Number(cells[3].replace(/\s/g, '').replace(',', '.'));
    if (!name || !Number.isFinite(qty) || qty <= 0) continue;
    out.push({
      name,
      unit: cells[2],
      qty,
      place: cells[4],
      work: cells[5],
      ordered_by: cells[6],
      spec: cells[7],
      executor: cells[8],
    });
    if (out.length >= 200) break;
  }
  return { date, items: out };
}
