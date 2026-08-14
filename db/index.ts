import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

const databasePath =
  process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD
    ? ":memory:"
    : (process.env.DATABASE_PATH ??
      join(process.cwd(), ".data", "expense-splitter.db"));

if (databasePath !== ":memory:") {
  mkdirSync(dirname(databasePath), { recursive: true });
}

const globalDatabase = globalThis as typeof globalThis & {
  expenseSplitterDatabase?: Database.Database;
};

export const db =
  globalDatabase.expenseSplitterDatabase ?? new Database(databasePath);

if (process.env.NODE_ENV !== "production") {
  globalDatabase.expenseSplitterDatabase = db;
}

db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");
if (databasePath !== ":memory:") {
  db.pragma("journal_mode = WAL");
}

db.exec(`
  CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    paid_by_person_id TEXT NOT NULL,
    split_type TEXT NOT NULL CHECK (split_type IN ('equal', 'exact')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (paid_by_person_id) REFERENCES people(id) ON DELETE RESTRICT
  );

  CREATE TABLE IF NOT EXISTS expense_shares (
    expense_id TEXT NOT NULL,
    person_id TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position >= 0),
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
    PRIMARY KEY (expense_id, person_id),
    FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
    FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE RESTRICT
  );

  CREATE INDEX IF NOT EXISTS idx_expenses_paid_by_person_id
    ON expenses(paid_by_person_id);

  CREATE INDEX IF NOT EXISTS idx_expense_shares_person_id
    ON expense_shares(person_id);
`);

db.pragma("optimize");
