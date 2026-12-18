// Builds the Excel files the reports download. Loaded only when someone presses the button.
export type XCell = string | number | null | { value: string | number | null; bold?: boolean; span?: number; fill?: string; align?: 'left' | 'center' | 'right' };

/** A sheet: a title line, a header row, the rows; widths in characters. */
export async function saveExcel(fileName: string, title: string, header: string[], rows: XCell[][], widths: number[]) {
  const { default: writeXlsxFile } = await import('write-excel-file');
  const border = { borderStyle: 'thin' as const, borderColor: '#9aa3b5' };
  const cell = (c: XCell) => {
    if (c === null || typeof c !== 'object') {
      return { value: c ?? null, type: typeof c === 'number' ? Number : String, ...border, ...(typeof c === 'number' ? { format: '#,##0.##' } : {}) };
    }
    return {
      value: c.value, type: typeof c.value === 'number' ? Number : String, ...border,
      ...(c.bold ? { fontWeight: 'bold' as const } : {}), ...(c.span ? { span: c.span } : {}),
      ...(c.fill ? { backgroundColor: c.fill } : {}), ...(c.align ? { align: c.align } : {}),
      ...(typeof c.value === 'number' ? { format: '#,##0.##' } : {}),
    };
  };
  const data = [
    [{ value: title, fontWeight: 'bold' as const, span: header.length }],
    header.map((h) => ({ value: h, fontWeight: 'bold' as const, backgroundColor: '#ffe2c4', wrap: true, align: 'center' as const, ...border })),
    ...rows.map((r) => r.map(cell)),
  ];
  await writeXlsxFile(data as any, { columns: widths.map((width) => ({ width })), fileName, fontFamily: 'Arial', fontSize: 10, stickyRowsCount: 2 });
}
