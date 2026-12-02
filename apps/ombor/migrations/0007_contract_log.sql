-- Who changed which contract, and when. Read by the head of the warehouse.
-- No foreign key on contract_id: the log must outlive a deleted contract.
CREATE TABLE contract_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contract_id INTEGER,
  number TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('create', 'edit', 'delete')),
  changes TEXT NOT NULL DEFAULT '{}',
  user_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX contract_log_contract ON contract_log(contract_id);
