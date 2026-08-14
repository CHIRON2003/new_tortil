export type SplitType = "equal" | "exact";

export interface Person {
  id: string;
  name: string;
}

export interface ExpenseShare {
  personId: string;
  amountCents: number;
}

export interface Expense {
  id: string;
  description: string;
  amountCents: number;
  paidById: string;
  splitType: SplitType;
  shares: ExpenseShare[];
  createdAt: string;
}

export interface Balance {
  personId: string;
  name: string;
  amountCents: number;
}

export interface SettlementTransaction {
  fromId: string;
  toId: string;
  amountCents: number;
}

export interface BackendSnapshot {
  people: Person[];
  expenses: Expense[];
  balances: Balance[];
  settlements: SettlementTransaction[];
}
