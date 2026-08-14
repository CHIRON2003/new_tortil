import { randomUUID } from "node:crypto";
import { db } from "./index";
import { calculateBalances, findMinimumSettlements } from "@/lib/calculations";
import type { BackendSnapshot, Expense, Person } from "@/lib/types";
import { ApiError } from "@/lib/server/http";
import {
  normalizeName,
  type ExpenseInput,
  type SavedStateInput,
} from "@/lib/server/validation";

interface PersonRow {
  id: string;
  name: string;
  created_at: string;
}

interface ExpenseRow {
  id: string;
  description: string;
  amount_cents: number;
  paid_by_person_id: string;
  split_type: "equal" | "exact";
  created_at: string;
}

interface ShareRow {
  expense_id: string;
  person_id: string;
  amount_cents: number;
}

export function getSnapshot(): BackendSnapshot {
  const personRows = db
    .prepare(
      `SELECT id, name, created_at
       FROM people
       ORDER BY created_at ASC, id ASC`,
    )
    .all() as PersonRow[];
  const expenseRows = db
    .prepare(
      `SELECT id, description, amount_cents, paid_by_person_id,
              split_type, created_at
       FROM expenses
       ORDER BY created_at DESC, id DESC`,
    )
    .all() as ExpenseRow[];
  const shareRows = db
    .prepare(
      `SELECT expense_id, person_id, amount_cents
       FROM expense_shares
       ORDER BY expense_id ASC, position ASC`,
    )
    .all() as ShareRow[];

  const people: Person[] = personRows.map((person) => ({
    id: person.id,
    name: person.name,
  }));
  const expenses: Expense[] = expenseRows.map((expense) => ({
    id: expense.id,
    description: expense.description,
    amountCents: expense.amount_cents,
    paidById: expense.paid_by_person_id,
    splitType: expense.split_type,
    createdAt: expense.created_at,
    shares: shareRows
      .filter((share) => share.expense_id === expense.id)
      .map((share) => ({
        personId: share.person_id,
        amountCents: share.amount_cents,
      })),
  }));
  const balances = calculateBalances(people, expenses);

  return {
    people,
    expenses,
    balances,
    settlements: findMinimumSettlements(balances),
  };
}

export function createPerson(inputName: string) {
  const person = {
    id: randomUUID(),
    ...normalizeName(inputName),
    createdAt: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO people (id, name, normalized_name, created_at)
     VALUES (?, ?, ?, ?)`,
  ).run(person.id, person.name, person.normalizedName, person.createdAt);

  return getSnapshot();
}

export function deletePerson(personId: string) {
  const person = db
    .prepare("SELECT id FROM people WHERE id = ?")
    .get(personId) as { id: string } | undefined;
  if (!person) throw new ApiError(404, "Member not found.");

  const reference = db
    .prepare(
      `SELECT 1 AS found FROM expenses WHERE paid_by_person_id = ?
       UNION ALL
       SELECT 1 AS found FROM expense_shares WHERE person_id = ?
       LIMIT 1`,
    )
    .get(personId, personId);
  if (reference) {
    throw new ApiError(
      409,
      "Delete or edit this member's expenses before removing them.",
    );
  }

  db.prepare("DELETE FROM people WHERE id = ?").run(personId);
  return getSnapshot();
}

function assertExpensePeopleExist(input: ExpenseInput) {
  const allowedIds = new Set(
    (
      db.prepare("SELECT id FROM people").all() as Array<{ id: string }>
    ).map((person) => person.id),
  );
  const requestedIds = [
    input.paidById,
    ...input.shares.map((share) => share.personId),
  ];
  if (requestedIds.some((id) => !allowedIds.has(id))) {
    throw new ApiError(400, "Every payer and participant must be a member.");
  }
}

const insertExpense = db.prepare(
  `INSERT INTO expenses (
     id, description, amount_cents, paid_by_person_id,
     split_type, created_at, updated_at
   ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
);
const insertShare = db.prepare(
  `INSERT INTO expense_shares (
     expense_id, person_id, position, amount_cents
   ) VALUES (?, ?, ?, ?)`,
);

export function createExpense(input: ExpenseInput) {
  assertExpensePeopleExist(input);
  const expenseId = randomUUID();
  const now = new Date().toISOString();

  db.transaction(() => {
    insertExpense.run(
      expenseId,
      input.description,
      input.amountCents,
      input.paidById,
      input.splitType,
      now,
      now,
    );
    input.shares.forEach((share, position) => {
      insertShare.run(expenseId, share.personId, position, share.amountCents);
    });
  })();

  return getSnapshot();
}

export function updateExpense(expenseId: string, input: ExpenseInput) {
  assertExpensePeopleExist(input);
  const existing = db
    .prepare("SELECT id FROM expenses WHERE id = ?")
    .get(expenseId);
  if (!existing) throw new ApiError(404, "Expense not found.");

  db.transaction(() => {
    db.prepare(
      `UPDATE expenses
       SET description = ?, amount_cents = ?, paid_by_person_id = ?,
           split_type = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      input.description,
      input.amountCents,
      input.paidById,
      input.splitType,
      new Date().toISOString(),
      expenseId,
    );
    db.prepare("DELETE FROM expense_shares WHERE expense_id = ?").run(
      expenseId,
    );
    input.shares.forEach((share, position) => {
      insertShare.run(expenseId, share.personId, position, share.amountCents);
    });
  })();

  return getSnapshot();
}

export function deleteExpense(expenseId: string) {
  const result = db.prepare("DELETE FROM expenses WHERE id = ?").run(expenseId);
  if (result.changes === 0) throw new ApiError(404, "Expense not found.");
  return getSnapshot();
}

export function resetState() {
  db.transaction(() => {
    db.prepare("DELETE FROM expenses").run();
    db.prepare("DELETE FROM people").run();
  })();
  return getSnapshot();
}

export function replaceState(input: SavedStateInput) {
  const personIds = new Set(input.people.map((person) => person.id));
  if (personIds.size !== input.people.length) {
    throw new ApiError(400, "Member IDs must be unique.");
  }
  const normalizedNames = input.people.map(
    (person) => normalizeName(person.name).normalizedName,
  );
  if (new Set(normalizedNames).size !== normalizedNames.length) {
    throw new ApiError(400, "Member names must be unique.");
  }
  if (
    input.expenses.some(
      (expense) =>
        !personIds.has(expense.paidById) ||
        expense.shares.some((share) => !personIds.has(share.personId)),
    )
  ) {
    throw new ApiError(400, "Every payer and participant must be a member.");
  }
  if (new Set(input.expenses.map((expense) => expense.id)).size !== input.expenses.length) {
    throw new ApiError(400, "Expense IDs must be unique.");
  }

  db.transaction(() => {
    db.prepare("DELETE FROM expenses").run();
    db.prepare("DELETE FROM people").run();

    const insertPerson = db.prepare(
      `INSERT INTO people (id, name, normalized_name, created_at)
       VALUES (?, ?, ?, ?)`,
    );
    input.people.forEach((person, index) => {
      const normalized = normalizeName(person.name);
      insertPerson.run(
        person.id,
        normalized.name,
        normalized.normalizedName,
        new Date(Date.now() + index).toISOString(),
      );
    });

    input.expenses.forEach((expense) => {
      insertExpense.run(
        expense.id,
        expense.description,
        expense.amountCents,
        expense.paidById,
        expense.splitType,
        expense.createdAt,
        expense.createdAt,
      );
      expense.shares.forEach((share, position) => {
        insertShare.run(expense.id, share.personId, position, share.amountCents);
      });
    });
  })();

  return getSnapshot();
}
