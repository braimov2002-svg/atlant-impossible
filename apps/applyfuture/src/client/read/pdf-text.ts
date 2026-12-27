import type { TextContent } from 'pdfjs-dist/types/src/display/api';
import { linesOf, type Piece } from './lines';

/** The lines of a page as somebody sees them: `view` is the way from the PDF's own measures to the page held upright. */
export const textOf = (content: TextContent, view: number[], transform: (a: number[], b: number[]) => number[]): string =>
  linesOf(
    content.items.flatMap((item): Piece[] => {
      if (!('str' in item)) return [];
      const [a, b, , , x, y] = transform(view, item.transform);
      // Across the page stand only watermarks («COPY») and the edge of a form.
      if (Math.abs(b) > Math.abs(a) * 0.3 || a < 0) return [];
      return [{ text: item.str, x, y, width: item.width, height: item.height || Math.hypot(a, b) }];
    }),
  );
