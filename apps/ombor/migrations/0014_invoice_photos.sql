-- The photo of a confirmed счёт-фактура, kept with it (a JPEG, shrunk in the browser).
CREATE TABLE invoice_photos (
  invoice_id INTEGER PRIMARY KEY REFERENCES invoices(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  data BLOB NOT NULL
);
