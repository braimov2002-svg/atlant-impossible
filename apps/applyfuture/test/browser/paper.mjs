// Papers for the walks, without anybody's name.
/** A PDF of one page with these lines: what an exam office gives out, without anybody's name. */
export const pdf = (...lines) => {
  const text = `BT /F1 12 Tf 60 760 Td 18 TL ${lines.map((l) => `(${l.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET`;
  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n';
  const at = parts.map((x, i) => { const n = out.length; out += `${i + 1} 0 obj\n${x}\nendobj\n`; return n; });
  const xref = out.length;
  return Buffer.from(`${out}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
};

/** An IELTS report as the exam office gives it out, of an exam taken a hundred days ago. */
export const ielts = (score, name = 'ielts.pdf') => {
  const day = new Date(Date.now() - 100 * 864e5);
  const taken = `${String(day.getUTCDate()).padStart(2, '0')}/${day.toLocaleString('en', { month: 'short', timeZone: 'UTC' }).toUpperCase()}/${day.getUTCFullYear()}`;
  return { name, mimeType: 'application/pdf', buffer: pdf('International English Language Testing System', 'Test Report Form', `Date ${taken}`, `Listening ${score} Reading ${score} Writing ${score} Speaking ${score}`, `Overall Band Score ${score}`) };
};
