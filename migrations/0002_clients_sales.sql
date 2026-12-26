-- Team roles: partners share profit and can pay expenses; sales people earn commission.
ALTER TABLE people ADD COLUMN role TEXT NOT NULL DEFAULT 'partner' CHECK (role IN ('partner', 'sales'));
-- Default commission percent for a sales person, e.g. 5.
ALTER TABLE people ADD COLUMN commission_rate REAL;

-- Companies the agency works for.
CREATE TABLE clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  owner_name TEXT,
  phone TEXT,
  email TEXT,
  sold_by TEXT,             -- people.id of the sales person who brought them in
  commission_rate REAL,     -- percent, e.g. 5
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Entries gain a client, a category, and the "commission" type.
CREATE TABLE entries_new (
  id TEXT PRIMARY KEY,
  month TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  type TEXT NOT NULL CHECK (type IN ('expense','earning','repayment','pending','commission')),
  details TEXT NOT NULL CHECK (length(details) BETWEEN 1 AND 200),
  amount INTEGER NOT NULL CHECK (amount > 0),
  party TEXT,
  client_id TEXT,
  category TEXT,
  link_id TEXT,             -- a commission entry points at the earning it was worked out from
  rate REAL,                -- commission percent used for that commission
  note TEXT CHECK (note IS NULL OR length(note) <= 1000),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  deleted_at TEXT,
  deleted_by TEXT
);
INSERT INTO entries_new (id, month, type, details, amount, party, note, created_at, created_by, updated_at, updated_by, deleted_at, deleted_by)
  SELECT id, month, type, details, amount, party, note, created_at, created_by, updated_at, updated_by, deleted_at, deleted_by FROM entries;
DROP TABLE entries;
ALTER TABLE entries_new RENAME TO entries;
CREATE INDEX entries_month ON entries(month);
CREATE INDEX entries_party ON entries(party);
CREATE INDEX entries_client ON entries(client_id);
CREATE INDEX entries_link ON entries(link_id);
