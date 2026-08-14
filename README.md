# SplitLKR

A single-session expense splitter for groups travelling in Sri Lanka. Add members, record expenses, inspect running balances, and generate a mathematically minimum settlement plan in LKR.

## Run locally

Prerequisite: Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

Production check:

```bash
npm run build
npm start
```

No environment variables, database, or API keys are required.

## Features

- Add and remove group members
- Add, edit, and delete expenses
- Equal splits across selected members
- Exact-amount splits with total validation
- Running net balances
- Exact minimum-transaction settlement plan
- Deterministic cent-level rounding
- Browser-local persistence
- Responsive desktop and mobile interface

## Persistence decision

The application uses `localStorage` as its source of truth. This was chosen because the brief describes a single-session tool with no accounts and explicitly prioritizes split and settlement correctness over infrastructure.

The people and expense ledger are stored under a versioned browser key and restored after a refresh or browser restart. Data remains on the current browser and device. The **Reset trip** action clears the saved trip.

Consequences of this choice:

- No backend, database, login, `.env` file, or API keys are needed.
- The application can be deployed as a simple Next.js site.
- Trips are not synchronized or shared across devices.
- Clearing site data removes the saved trip.

For the requested scope, these trade-offs keep attention on financial correctness rather than infrastructure.

## Money and rounding

All amounts are converted to integer cents before calculation. For example, `Rs. 3,333.34` is stored as `333334` cents. Floating-point rupee values are never used for accounting.

For an equal split, the base share is calculated with integer division. Any remainder cents are distributed one at a time in participant order:

```text
Rs. 100.00 / 3
= 10,000 cents / 3
= 3,333 cents each, with 1 cent remaining

Shares: Rs. 33.34, Rs. 33.33, Rs. 33.33
Total:  Rs. 100.00
```

Exact splits are saved only when their shares add up to the expense total exactly.

## Balance calculation

Every person starts at zero. For each expense:

```text
payer balance += expense amount
each participant balance -= their share
```

A positive balance means the member should receive money. A negative balance means the member owes money. Because every expense's shares equal its amount, all member balances always sum to zero.

Balances are derived from the complete expense ledger whenever a person or expense changes. They are not stored separately, preventing stale values after edits or deletions.

## Minimum settlement algorithm

The optimizer removes zero balances and uses subset dynamic programming to find the maximum number of disjoint zero-sum groups. If `n` people with non-zero balances can be partitioned into `g` zero-sum groups, the exact minimum number of payments is:

```text
n - g
```

Each group is settled by matching its remaining debtors and creditors. One member may send or receive multiple payments. The algorithm minimizes the total number of payments, not the number of payments per person.

The exact optimizer uses `O(n × 2ⁿ)` time and `O(2ⁿ)` memory. This is appropriate for ordinary trip groups but, like all exact solutions to this combinatorial problem, becomes expensive for unusually large groups.

## Assumptions

- The only currency is LKR.
- Names are unique within a trip, case-insensitively.
- The payer may be included in or excluded from a split.
- A member referenced by an expense cannot be removed until that expense is edited or deleted.
- Settlement output represents payments to make; the app does not track whether an external bank transfer was completed.
- More than one different settlement plan may have the same minimum transaction count.

## Required scenario

The built-in sample loads Alice, Bob, Carol, and Dave with the three expenses from the brief. The expected balances are:

```text
Alice: +Rs. 5,666.67
Bob:   -Rs. 9,333.33
Carol: +Rs. 7,000.00
Dave:  -Rs. 3,333.34
Total:  Rs. 0.00
```

The minimum settlement contains three payments.

## With more time

- Move the exact optimizer into a Web Worker for unusually large groups
- Add import/export of a trip as JSON
- Add optional percentage splits
- Add stronger accessibility and end-to-end coverage
- Add an optional shareable backend mode without changing the local-first default

## Incomplete

The core requested functionality is implemented. Cross-device synchronization and collaborative editing are intentionally excluded because they require identity and backend infrastructure outside the stated single-session scope.
