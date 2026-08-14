# SplitLKR

SplitLKR is a single-group expense splitter for trips in Sri Lanka. It records shared expenses in LKR, maintains running balances, and produces a mathematically minimum settlement plan.

## Technology

- Next.js App Router and TypeScript
- React frontend
- Next.js Route Handlers for the backend API
- SQLite through `better-sqlite3`
- Vitest-ready test configuration

There is no login because the brief describes a single-session tool rather than a multi-user service.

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

The database is created automatically at `.data/expense-splitter.db`. No `.env` file, database server, or API key is required.

## Architecture

```text
React frontend
    ↓ HTTP/JSON
Next.js Route Handlers
    ↓ validation and transactions
SQLite expense ledger
    ↓
Server-side balance and settlement engine
```

The frontend does not calculate authoritative balances and does not write directly to storage. Every successful API mutation returns a new canonical snapshot containing people, expenses, balances, and settlements.

## API

```text
GET     /api/state
PUT     /api/state
DELETE  /api/state
POST    /api/people
DELETE  /api/people/:personId
POST    /api/expenses
PATCH   /api/expenses/:expenseId
DELETE  /api/expenses/:expenseId
```

`PUT /api/state` supports the built-in required scenario and future import functionality. All other changes use individual CRUD routes.

## Persistence decision

The application uses a local SQLite database. This provides a proper server-owned backend while keeping infrastructure small enough that most effort remains focused on split and settlement correctness.

Advantages:

- Durable data across browser refreshes and restarts
- Server-side validation and database constraints
- Atomic expense/share writes
- No external service or credentials
- Easy setup for reviewers

Trade-offs:

- The database belongs to the machine running the Next.js server.
- It is intended for one group rather than multiple accounts.
- A serverless deployment with an ephemeral filesystem would require replacing SQLite with hosted PostgreSQL or another durable provider.

## Data model

```text
people
├── id
├── name
├── normalized_name
└── created_at

expenses
├── id
├── description
├── amount_cents
├── paid_by_person_id
├── split_type
├── created_at
└── updated_at

expense_shares
├── expense_id
├── person_id
├── position
└── amount_cents
```

Foreign keys prevent dangling payers or participants. Expense shares are removed automatically when their expense is deleted. A referenced member cannot be removed until their expenses are edited or deleted.

## Money and rounding

All values are converted to integer cents before calculation:

```text
Rs. 3,333.34 → 333334 cents
```

For equal splits, integer division creates the base share and remainder cents are distributed one at a time in participant order:

```text
Rs. 100.00 / 3
= 10,000 cents / 3
= 3,333 cents each, with 1 cent remaining

Shares: Rs. 33.34, Rs. 33.33, Rs. 33.33
Total:  Rs. 100.00
```

The backend validates that exact shares total the expense and that equal shares match the canonical rounded allocation.

## Running balances

For every expense:

```text
payer balance += expense amount
each participant balance -= their share
```

Positive balances receive money and negative balances pay. Since every expense's shares equal its amount, all balances reconcile to zero.

Balances are recalculated from the complete database ledger after every mutation. They are never persisted separately, which prevents stale derived values after edits or deletions.

## Minimum settlement algorithm

The backend removes zero balances and uses subset dynamic programming to maximize the number of disjoint zero-sum groups. If `n` non-zero members can be partitioned into `g` zero-sum groups, the exact minimum payment count is:

```text
n - g
```

Each group is then settled by matching remaining debtors with creditors. One person may participate in several payments; the algorithm minimizes the total number of payments.

Complexity is `O(n × 2ⁿ)` time and `O(2ⁿ)` memory. This is appropriate for ordinary trip groups but becomes expensive for unusually large groups, as expected for exact transaction minimization.

## Required scenario

The built-in sample produces:

```text
Alice: +Rs. 5,666.67
Bob:   -Rs. 9,333.33
Carol: +Rs. 7,000.00
Dave:  -Rs. 3,333.34
Total:  Rs. 0.00
```

The backend returns exactly three settlement payments.

## Assumptions

- LKR is the only currency.
- The application manages one group.
- Member names are unique, case-insensitively.
- The payer may be included in or excluded from a split.
- Settlement output is a recommendation; external transfers are not tracked.
- Different payment plans may have the same minimum transaction count.

## With more time

- Move the exact optimizer into a worker thread for unusually large groups
- Add JSON import/export
- Add percentage splits
- Add optional accounts and multiple trips
- Replace local SQLite with hosted PostgreSQL for distributed deployment

## Incomplete

The requested single-group workflow is complete. Authentication, cross-device collaboration, and tracking completed bank transfers are intentionally outside the stated scope.
