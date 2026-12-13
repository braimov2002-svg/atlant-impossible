-- Who the concrete went to: a subcontractor or a contractor (or nobody).
ALTER TABLE concrete_deliveries ADD COLUMN firm_kind TEXT;
ALTER TABLE concrete_deliveries ADD COLUMN firm_id INTEGER;
CREATE INDEX concrete_deliveries_firm ON concrete_deliveries(firm_kind, firm_id);
