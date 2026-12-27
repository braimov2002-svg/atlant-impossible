# Shapes of letters for reading photos

`eng.traineddata`, `rus.traineddata`: from [tesseract-ocr/tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast), version 4.1.0,
Apache License 2.0, changed: the list of words is taken out. `node scripts/read-data.mjs` makes them again and checks what it fetches.

The programs that use them: tesseract.js-core (Apache-2.0) for photos, pdfjs-dist (Apache-2.0) for PDFs, with OpenJPEG (BSD-2-Clause).
