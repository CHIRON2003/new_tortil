"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  createEqualShares,
  formatMoney,
  formatMoneyInput,
  parseMoney,
} from "@/lib/money";
import type {
  BackendSnapshot,
  Balance,
  Expense,
  Person,
  SettlementTransaction,
  SplitType,
} from "@/lib/types";

type Tab = "members" | "expenses" | "balances" | "settle";

function newId() {
  return crypto.randomUUID();
}

const emptySnapshot: BackendSnapshot = {
  people: [],
  expenses: [],
  balances: [],
  settlements: [],
};

async function requestSnapshot(
  url: string,
  init?: RequestInit,
): Promise<BackendSnapshot> {
  const response = await fetch(url, {
    ...init,
    headers: init?.body
      ? { "Content-Type": "application/json", ...init.headers }
      : init?.headers,
  });
  const payload = (await response.json()) as BackendSnapshot & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error ?? "The server could not complete the request.");
  }
  return payload;
}

const tabItems: { id: Tab; label: string; step: string }[] = [
  { id: "members", label: "Members", step: "01" },
  { id: "expenses", label: "Expenses", step: "02" },
  { id: "balances", label: "Balances", step: "03" },
  { id: "settle", label: "Settle up", step: "04" },
];

export default function Home() {
  const [state, setState] = useState<BackendSnapshot>(emptySnapshot);
  const [activeTab, setActiveTab] = useState<Tab>("members");
  const [hydrated, setHydrated] = useState(false);
  const [serverError, setServerError] = useState("");
  const [memberName, setMemberName] = useState("");
  const [memberError, setMemberError] = useState("");
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false);

  useEffect(() => {
    requestSnapshot("/api/state")
      .then(setState)
      .catch((error: Error) => setServerError(error.message))
      .finally(() => setHydrated(true));
  }, []);

  const balances = state.balances;
  const settlements = state.settlements;
  const peopleById = useMemo(
    () => new Map(state.people.map((person) => [person.id, person])),
    [state.people],
  );
  const totalSpent = state.expenses.reduce(
    (sum, expense) => sum + expense.amountCents,
    0,
  );
  const totalOutstanding = balances.reduce(
    (sum, balance) => sum + Math.max(balance.amountCents, 0),
    0,
  );

  async function addMember(event: FormEvent) {
    event.preventDefault();
    const name = memberName.trim().replace(/\s+/g, " ");

    if (!name) {
      setMemberError("Enter a member name.");
      return;
    }
    if (
      state.people.some(
        (person) => person.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      setMemberError("That member is already in this trip.");
      return;
    }

    try {
      setState(
        await requestSnapshot("/api/people", {
          method: "POST",
          body: JSON.stringify({ name }),
        }),
      );
      setMemberName("");
      setMemberError("");
      setServerError("");
    } catch (error) {
      setMemberError((error as Error).message);
    }
  }

  async function removeMember(person: Person) {
    const isUsed = state.expenses.some(
      (expense) =>
        expense.paidById === person.id ||
        expense.shares.some((share) => share.personId === person.id),
    );
    if (isUsed) return;
    try {
      setState(
        await requestSnapshot(`/api/people/${person.id}`, {
          method: "DELETE",
        }),
      );
      setServerError("");
    } catch (error) {
      setServerError((error as Error).message);
    }
  }

  function openNewExpense() {
    setEditingExpense(null);
    setExpenseDialogOpen(true);
  }

  function openEditExpense(expense: Expense) {
    setEditingExpense(expense);
    setExpenseDialogOpen(true);
  }

  async function deleteExpense(expense: Expense) {
    if (window.confirm(`Delete “${expense.description}”?`)) {
      try {
        setState(
          await requestSnapshot(`/api/expenses/${expense.id}`, {
            method: "DELETE",
          }),
        );
        setServerError("");
      } catch (error) {
        setServerError((error as Error).message);
      }
    }
  }

  async function loadExample() {
    const people: Person[] = [
      { id: "00000000-0000-4000-8000-000000000001", name: "Alice" },
      { id: "00000000-0000-4000-8000-000000000002", name: "Bob" },
      { id: "00000000-0000-4000-8000-000000000003", name: "Carol" },
      { id: "00000000-0000-4000-8000-000000000004", name: "Dave" },
    ];
    const [alice, bob, carol, dave] = people.map((person) => person.id);
    const expenses: Expense[] = [
      {
        id: "10000000-0000-4000-8000-000000000001",
        description: "Trip booking",
        amountCents: 1_200_000,
        paidById: alice,
        splitType: "equal",
        shares: createEqualShares(1_200_000, people.map((person) => person.id)),
        createdAt: "2026-08-12T09:00:00.000Z",
      },
      {
        id: "10000000-0000-4000-8000-000000000002",
        description: "Hotel",
        amountCents: 1_000_000,
        paidById: carol,
        splitType: "exact",
        shares: [
          { personId: alice, amountCents: 333_333 },
          { personId: bob, amountCents: 333_333 },
          { personId: dave, amountCents: 333_334 },
        ],
        createdAt: "2026-08-12T10:00:00.000Z",
      },
      {
        id: "10000000-0000-4000-8000-000000000003",
        description: "Gas",
        amountCents: 600_000,
        paidById: dave,
        splitType: "equal",
        shares: createEqualShares(600_000, [dave, bob]),
        createdAt: "2026-08-12T11:00:00.000Z",
      },
    ];
    try {
      setState(
        await requestSnapshot("/api/state", {
          method: "PUT",
          body: JSON.stringify({ people, expenses }),
        }),
      );
      setActiveTab("balances");
      setServerError("");
    } catch (error) {
      setServerError((error as Error).message);
    }
  }

  async function resetTrip() {
    if (
      window.confirm(
        "Reset this trip? All members and expenses in the local database will be removed.",
      )
    ) {
      try {
        setState(await requestSnapshot("/api/state", { method: "DELETE" }));
        setActiveTab("members");
        setServerError("");
      } catch (error) {
        setServerError((error as Error).message);
      }
    }
  }

  async function saveExpense(expense: Expense) {
    const isEditing = state.expenses.some((item) => item.id === expense.id);
    const url = isEditing ? `/api/expenses/${expense.id}` : "/api/expenses";
    const { description, amountCents, paidById, splitType, shares } = expense;
    const snapshot = await requestSnapshot(url, {
      method: isEditing ? "PATCH" : "POST",
      body: JSON.stringify({
        description,
        amountCents,
        paidById,
        splitType,
        shares,
      }),
    });
    setState(snapshot);
    setServerError("");
    setExpenseDialogOpen(false);
  }

  if (!hydrated) {
    return (
      <main className="loading-screen">
        <div className="loading-mark">S</div>
        <p>Opening your trip…</p>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">S</div>
          <div>
            <p className="eyebrow">TRIP EXPENSES · LKR</p>
            <h1>SplitLKR</h1>
          </div>
        </div>
        {state.people.length > 0 && (
          <button className="button button-quiet" type="button" onClick={resetTrip}>
            Reset trip
          </button>
        )}
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">ONE LEDGER. FEWER PAYMENTS.</p>
          <h2>Shared costs, settled cleanly.</h2>
          <p className="hero-copy">
            Add your group, record each expense, and get a mathematically minimal
            payment plan down to the last cent.
          </p>
        </div>
        <div className="summary-strip" aria-label="Trip summary">
          <div><span>Members</span><strong>{state.people.length}</strong></div>
          <div><span>Expenses</span><strong>{state.expenses.length}</strong></div>
          <div><span>Total spent</span><strong>{formatMoney(totalSpent)}</strong></div>
        </div>
      </section>

      <nav className="tabs" aria-label="Expense splitter workflow">
        {tabItems.map((tab) => (
          <button
            key={tab.id}
            className={activeTab === tab.id ? "tab active" : "tab"}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            aria-current={activeTab === tab.id ? "page" : undefined}
          >
            <span>{tab.step}</span>{tab.label}
          </button>
        ))}
      </nav>

      <section className="workspace">
        {serverError && (
          <div className="server-error" role="alert">
            <strong>Backend error</strong>
            <span>{serverError}</span>
          </div>
        )}
        {activeTab === "members" && (
          <MembersTab
            people={state.people}
            expenses={state.expenses}
            memberName={memberName}
            memberError={memberError}
            setMemberName={(value) => { setMemberName(value); setMemberError(""); }}
            addMember={addMember}
            removeMember={removeMember}
            loadExample={loadExample}
          />
        )}
        {activeTab === "expenses" && (
          <ExpensesTab
            people={state.people}
            expenses={state.expenses}
            peopleById={peopleById}
            openNewExpense={openNewExpense}
            openEditExpense={openEditExpense}
            deleteExpense={deleteExpense}
            goToMembers={() => setActiveTab("members")}
          />
        )}
        {activeTab === "balances" && (
          <BalancesTab
            balances={balances}
            totalOutstanding={totalOutstanding}
            hasExpenses={state.expenses.length > 0}
            goToExpenses={() => setActiveTab("expenses")}
          />
        )}
        {activeTab === "settle" && (
          <SettlementTab
            settlements={settlements}
            peopleById={peopleById}
            hasExpenses={state.expenses.length > 0}
            goToExpenses={() => setActiveTab("expenses")}
          />
        )}
      </section>

      <footer>
        <span>Persisted by the local SQLite backend</span>
        <span>Balances and settlements calculated on the server</span>
      </footer>

      {expenseDialogOpen && (
        <ExpenseForm
          key={editingExpense?.id ?? "new-expense"}
          people={state.people}
          initialExpense={editingExpense}
          onClose={() => setExpenseDialogOpen(false)}
          onSave={saveExpense}
        />
      )}
    </main>
  );
}

interface MembersTabProps {
  people: Person[];
  expenses: Expense[];
  memberName: string;
  memberError: string;
  setMemberName: (value: string) => void;
  addMember: (event: FormEvent) => void;
  removeMember: (person: Person) => void;
  loadExample: () => void;
}

function MembersTab({ people, expenses, memberName, memberError, setMemberName, addMember, removeMember, loadExample }: MembersTabProps) {
  return (
    <div className="tab-layout">
      <div className="section-heading">
        <p className="eyebrow">STEP 01</p>
        <h3>Build your group</h3>
        <p>Add everyone who may pay for or share an expense.</p>
      </div>
      <div className="two-column">
        <form className="panel add-member-panel" onSubmit={addMember}>
          <div>
            <span className="panel-number">01</span>
            <h4>Add a member</h4>
            <p>Names must be unique within this trip.</p>
          </div>
          <label htmlFor="member-name">Member name</label>
          <div className="input-action">
            <input id="member-name" value={memberName} onChange={(event) => setMemberName(event.target.value)} placeholder="e.g. Nimal" autoComplete="off" maxLength={50} aria-describedby={memberError ? "member-error" : undefined} />
            <button className="button button-primary" type="submit">Add member</button>
          </div>
          {memberError && <p className="field-error" id="member-error" role="alert">{memberError}</p>}
          {people.length === 0 && <button className="text-button" type="button" onClick={loadExample}>Or load the four-person sample trip</button>}
        </form>

        <div className="panel member-panel">
          <div className="panel-title-row">
            <div>
              <span className="panel-number">GROUP</span>
              <h4>{people.length === 1 ? "1 member" : `${people.length} members`}</h4>
            </div>
            <span className="status-dot">{people.length >= 2 ? "Ready" : "Add at least 2"}</span>
          </div>
          {people.length === 0 ? (
            <EmptyState title="No members yet" copy="Your trip group will appear here as you add people." />
          ) : (
            <ul className="member-list">
              {people.map((person, index) => {
                const isUsed = expenses.some((expense) => expense.paidById === person.id || expense.shares.some((share) => share.personId === person.id));
                return (
                  <li key={person.id}>
                    <div className="avatar">{person.name.slice(0, 2).toUpperCase()}</div>
                    <div><strong>{person.name}</strong><span>Member {String(index + 1).padStart(2, "0")}</span></div>
                    <button className="icon-button" type="button" onClick={() => removeMember(person)} disabled={isUsed} aria-label={`Remove ${person.name}`} title={isUsed ? "Delete or edit this member’s expenses first" : `Remove ${person.name}`}>×</button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

interface ExpensesTabProps {
  people: Person[];
  expenses: Expense[];
  peopleById: Map<string, Person>;
  openNewExpense: () => void;
  openEditExpense: (expense: Expense) => void;
  deleteExpense: (expense: Expense) => void;
  goToMembers: () => void;
}

function ExpensesTab({ people, expenses, peopleById, openNewExpense, openEditExpense, deleteExpense, goToMembers }: ExpensesTabProps) {
  return (
    <div className="tab-layout">
      <div className="section-heading heading-with-action">
        <div><p className="eyebrow">STEP 02</p><h3>Expense ledger</h3><p>Every edit immediately updates balances and the settlement plan.</p></div>
        <button className="button button-primary" type="button" onClick={openNewExpense} disabled={people.length < 2}>+ Add expense</button>
      </div>
      {people.length < 2 ? (
        <EmptyState title="Add at least two members first" copy="Expenses need a payer and at least one participant." actionLabel="Go to members" onAction={goToMembers} />
      ) : expenses.length === 0 ? (
        <EmptyState title="No expenses recorded" copy="Add the first payment to start calculating balances." actionLabel="Add expense" onAction={openNewExpense} />
      ) : (
        <div className="expense-list">
          {expenses.map((expense) => (
            <article className="expense-row" key={expense.id}>
              <div className="expense-date" aria-hidden="true"><span>{expense.splitType === "equal" ? "=" : "#"}</span></div>
              <div className="expense-main">
                <div><h4>{expense.description}</h4><p>Paid by <strong>{peopleById.get(expense.paidById)?.name}</strong><span aria-hidden="true"> · </span>Split {expense.splitType} between {expense.shares.length}</p></div>
                <strong className="expense-amount">{formatMoney(expense.amountCents)}</strong>
              </div>
              <div className="row-actions">
                <button className="button button-small" type="button" onClick={() => openEditExpense(expense)}>Edit</button>
                <button className="button button-small button-danger" type="button" onClick={() => deleteExpense(expense)}>Delete</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function BalancesTab({ balances, totalOutstanding, hasExpenses, goToExpenses }: { balances: Balance[]; totalOutstanding: number; hasExpenses: boolean; goToExpenses: () => void }) {
  const balanceTotal = balances.reduce((sum, balance) => sum + balance.amountCents, 0);
  return (
    <div className="tab-layout">
      <div className="section-heading heading-with-action">
        <div><p className="eyebrow">STEP 03</p><h3>Running balances</h3><p>Positive receives. Negative pays. The ledger always nets to zero.</p></div>
        <div className="reconcile-badge"><span>Reconciliation</span><strong>{formatMoney(balanceTotal)}</strong></div>
      </div>
      {!hasExpenses ? (
        <EmptyState title="Balances start with your first expense" copy="Once an expense is recorded, each member’s net position appears here." actionLabel="Go to expenses" onAction={goToExpenses} />
      ) : (
        <>
          <div className="balance-grid">
            {balances.map((balance) => {
              const status = balance.amountCents > 0 ? "is-owed" : balance.amountCents < 0 ? "owes" : "settled";
              return (
                <article className={`balance-card ${status}`} key={balance.personId}>
                  <div className="balance-person"><div className="avatar">{balance.name.slice(0, 2).toUpperCase()}</div><strong>{balance.name}</strong></div>
                  <span>{balance.amountCents > 0 ? "Gets back" : balance.amountCents < 0 ? "Needs to pay" : "Settled"}</span>
                  <h4>{formatMoney(Math.abs(balance.amountCents))}</h4>
                </article>
              );
            })}
          </div>
          <div className="balance-note"><span>Total money to move</span><strong>{formatMoney(totalOutstanding)}</strong></div>
        </>
      )}
    </div>
  );
}

function SettlementTab({ settlements, peopleById, hasExpenses, goToExpenses }: { settlements: SettlementTransaction[]; peopleById: Map<string, Person>; hasExpenses: boolean; goToExpenses: () => void }) {
  return (
    <div className="tab-layout">
      <div className="section-heading heading-with-action">
        <div><p className="eyebrow">STEP 04</p><h3>Minimum settlement</h3><p>An exact zero-sum partition finds the fewest payments—not merely a pairwise debt list.</p></div>
        {hasExpenses && <div className="transaction-count"><strong>{settlements.length}</strong><span>{settlements.length === 1 ? "payment" : "payments"}</span></div>}
      </div>
      {!hasExpenses ? (
        <EmptyState title="Nothing to settle yet" copy="Record expenses first and the minimum payment plan will be generated automatically." actionLabel="Go to expenses" onAction={goToExpenses} />
      ) : settlements.length === 0 ? (
        <div className="all-settled"><span aria-hidden="true">✓</span><div><h4>Everyone is settled</h4><p>Every member’s final balance is already Rs. 0.00.</p></div></div>
      ) : (
        <div className="settlement-wrap">
          <ol className="settlement-list">
            {settlements.map((transaction, index) => {
              const from = peopleById.get(transaction.fromId)?.name ?? "Unknown";
              const to = peopleById.get(transaction.toId)?.name ?? "Unknown";
              return (
                <li key={`${transaction.fromId}-${transaction.toId}-${index}`}>
                  <span className="transaction-index">{String(index + 1).padStart(2, "0")}</span>
                  <div className="transaction-party"><span>FROM</span><strong>{from}</strong></div>
                  <span className="transaction-arrow" aria-hidden="true">→</span>
                  <div className="transaction-party"><span>TO</span><strong>{to}</strong></div>
                  <strong className="transaction-amount">{formatMoney(transaction.amountCents)}</strong>
                </li>
              );
            })}
          </ol>
          <div className="proof-note"><strong>✓ Final balance: Rs. 0.00 each</strong><p>Paying these exact amounts clears every debit and credit without introducing unnecessary transfers.</p></div>
        </div>
      )}
    </div>
  );
}

function EmptyState({ title, copy, actionLabel, onAction }: { title: string; copy: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div className="empty-state">
      <div className="empty-symbol" aria-hidden="true">+</div><h4>{title}</h4><p>{copy}</p>
      {actionLabel && onAction && <button className="button button-primary" type="button" onClick={onAction}>{actionLabel}</button>}
    </div>
  );
}

interface ExpenseFormProps { people: Person[]; initialExpense: Expense | null; onClose: () => void; onSave: (expense: Expense) => Promise<void>; }

function ExpenseForm({ people, initialExpense, onClose, onSave }: ExpenseFormProps) {
  const [description, setDescription] = useState(initialExpense?.description ?? "");
  const [amount, setAmount] = useState(initialExpense ? formatMoneyInput(initialExpense.amountCents) : "");
  const [paidById, setPaidById] = useState(initialExpense?.paidById ?? people[0]?.id ?? "");
  const [splitType, setSplitType] = useState<SplitType>(initialExpense?.splitType ?? "equal");
  const [selectedIds, setSelectedIds] = useState<string[]>(initialExpense?.shares.map((share) => share.personId) ?? people.map((person) => person.id));
  const [exactValues, setExactValues] = useState<Record<string, string>>(() => Object.fromEntries(initialExpense?.shares.map((share) => [share.personId, formatMoneyInput(share.amountCents)]) ?? people.map((person) => [person.id, ""])));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const amountCents = parseMoney(amount);
  const equalPreview = amountCents && selectedIds.length > 0 ? createEqualShares(amountCents, selectedIds) : [];
  const exactAllocated = selectedIds.reduce((sum, personId) => sum + (parseMoney(exactValues[personId] ?? "") ?? 0), 0);
  const difference = (amountCents ?? 0) - exactAllocated;

  function toggleParticipant(personId: string) {
    setError("");
    setSelectedIds((current) => current.includes(personId) ? current.filter((id) => id !== personId) : [...current, personId]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const cleanDescription = description.trim();
    const parsedAmount = parseMoney(amount);
    if (!cleanDescription) { setError("Add a short description for this expense."); return; }
    if (!parsedAmount || parsedAmount <= 0) { setError("Enter a valid amount greater than Rs. 0.00."); return; }
    if (!people.some((person) => person.id === paidById)) { setError("Choose who paid."); return; }
    if (selectedIds.length === 0) { setError("Select at least one person to share this expense."); return; }

    let shares;
    if (splitType === "equal") {
      shares = createEqualShares(parsedAmount, selectedIds);
    } else {
      shares = selectedIds.map((personId) => ({ personId, amountCents: parseMoney(exactValues[personId] ?? "") ?? -1 }));
      if (shares.some((share) => share.amountCents < 0)) { setError("Enter a valid exact amount for every selected member."); return; }
      const shareTotal = shares.reduce((sum, share) => sum + share.amountCents, 0);
      if (shareTotal !== parsedAmount) { setError(`Exact shares must total ${formatMoney(parsedAmount)}. They currently total ${formatMoney(shareTotal)}.`); return; }
    }

    setSaving(true);
    try {
      await onSave({ id: initialExpense?.id ?? newId(), description: cleanDescription, amountCents: parsedAmount, paidById, splitType, shares, createdAt: initialExpense?.createdAt ?? new Date().toISOString() });
    } catch (saveError) {
      setError((saveError as Error).message);
      setSaving(false);
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="expense-dialog" role="dialog" aria-modal="true" aria-labelledby="expense-dialog-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <div><p className="eyebrow">EXPENSE LEDGER</p><h3 id="expense-dialog-title">{initialExpense ? "Edit expense" : "Add an expense"}</h3></div>
          <button className="icon-button dialog-close" type="button" onClick={onClose} aria-label="Close expense form" disabled={saving}>×</button>
        </div>
        <form onSubmit={submit}>
          <div className="form-grid two-fields">
            <label><span>Description</span><input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="e.g. Dinner in Galle" maxLength={80} autoFocus /></label>
            <label><span>Amount (LKR)</span><div className="money-input"><span>Rs.</span><input value={amount} onChange={(event) => { setAmount(event.target.value); setError(""); }} placeholder="0.00" inputMode="decimal" /></div></label>
          </div>
          <label className="full-field"><span>Paid by</span><select value={paidById} onChange={(event) => setPaidById(event.target.value)}>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
          <fieldset>
            <legend>How should it be split?</legend>
            <div className="segmented-control">
              <label><input type="radio" name="split-type" value="equal" checked={splitType === "equal"} onChange={() => { setSplitType("equal"); setError(""); }} /><span>Equal split</span></label>
              <label><input type="radio" name="split-type" value="exact" checked={splitType === "exact"} onChange={() => { setSplitType("exact"); setError(""); }} /><span>Exact amounts</span></label>
            </div>
          </fieldset>
          <fieldset>
            <div className="fieldset-heading"><legend>Split between</legend><button className="text-button" type="button" onClick={() => setSelectedIds(selectedIds.length === people.length ? [] : people.map((person) => person.id))}>{selectedIds.length === people.length ? "Clear all" : "Select all"}</button></div>
            <div className="participant-list">
              {people.map((person) => {
                const selected = selectedIds.includes(person.id);
                const equalShare = equalPreview.find((share) => share.personId === person.id);
                return (
                  <div className={selected ? "participant selected" : "participant"} key={person.id}>
                    <label className="participant-check"><input type="checkbox" checked={selected} onChange={() => toggleParticipant(person.id)} /><span className="avatar">{person.name.slice(0, 2).toUpperCase()}</span><strong>{person.name}</strong></label>
                    {selected && splitType === "equal" && <span className="share-preview">{equalShare ? formatMoney(equalShare.amountCents) : "—"}</span>}
                    {selected && splitType === "exact" && <div className="exact-input"><span>Rs.</span><input value={exactValues[person.id] ?? ""} onChange={(event) => { setExactValues((values) => ({ ...values, [person.id]: event.target.value })); setError(""); }} inputMode="decimal" placeholder="0.00" aria-label={`${person.name} exact share`} /></div>}
                  </div>
                );
              })}
            </div>
          </fieldset>
          {splitType === "equal" && amountCents && selectedIds.length > 0 ? <p className="rounding-note">Remainder cents are assigned in the displayed member order, so shares always total exactly {formatMoney(amountCents)}.</p> : null}
          {splitType === "exact" && amountCents ? <div className={difference === 0 ? "allocation valid" : "allocation"}><span>Allocated {formatMoney(exactAllocated)}</span><strong>{difference === 0 ? "Matches total" : difference > 0 ? `${formatMoney(difference)} remaining` : `${formatMoney(Math.abs(difference))} over`}</strong></div> : null}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="dialog-actions"><button className="button" type="button" onClick={onClose} disabled={saving}>Cancel</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : initialExpense ? "Save changes" : "Add expense"}</button></div>
        </form>
      </section>
    </div>
  );
}
