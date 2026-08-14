import type {
  Balance,
  Expense,
  Person,
  SettlementTransaction,
} from "./types";

export function calculateBalances(
  people: Person[],
  expenses: Expense[],
): Balance[] {
  const amounts = new Map(people.map((person) => [person.id, 0]));

  for (const expense of expenses) {
    if (!amounts.has(expense.paidById)) continue;

    amounts.set(
      expense.paidById,
      (amounts.get(expense.paidById) ?? 0) + expense.amountCents,
    );

    for (const share of expense.shares) {
      if (!amounts.has(share.personId)) continue;
      amounts.set(
        share.personId,
        (amounts.get(share.personId) ?? 0) - share.amountCents,
      );
    }
  }

  return people.map((person) => ({
    personId: person.id,
    name: person.name,
    amountCents: amounts.get(person.id) ?? 0,
  }));
}

interface DpResult {
  groupCount: number;
  previousMask: bigint;
  addedIndex: number;
}

/**
 * Finds an exact minimum transaction plan.
 *
 * If n non-zero balances can be partitioned into g disjoint zero-sum groups,
 * they need exactly n - g payments. The subset DP below finds the maximum g,
 * then each group is settled directly from its debtors to its creditors.
 */
export function findMinimumSettlements(
  balances: Balance[],
): SettlementTransaction[] {
  const active = balances.filter((balance) => balance.amountCents !== 0);
  if (active.length === 0) return [];

  const total = active.reduce(
    (sum, balance) => sum + balance.amountCents,
    0,
  );
  if (total !== 0) {
    throw new Error("Balances must sum to zero before settling.");
  }

  const bits = active.map((_, index) => 1n << BigInt(index));
  const indexByBit = new Map(bits.map((bit, index) => [bit, index]));
  const sumMemo = new Map<bigint, number>([[0n, 0]]);
  const dpMemo = new Map<bigint, DpResult>();

  function maskSum(mask: bigint): number {
    const cached = sumMemo.get(mask);
    if (cached !== undefined) return cached;

    const bit = mask & -mask;
    const index = indexByBit.get(bit);
    if (index === undefined) throw new Error("Invalid settlement state.");
    const value = maskSum(mask ^ bit) + active[index].amountCents;
    sumMemo.set(mask, value);
    return value;
  }

  function bestPartition(mask: bigint): DpResult {
    if (mask === 0n) {
      return { groupCount: 0, previousMask: 0n, addedIndex: -1 };
    }

    const cached = dpMemo.get(mask);
    if (cached) return cached;

    const completesGroup = maskSum(mask) === 0 ? 1 : 0;
    let best: DpResult | null = null;

    for (let index = 0; index < active.length; index += 1) {
      const bit = bits[index];
      if ((mask & bit) === 0n) continue;

      const previousMask = mask ^ bit;
      const candidateCount =
        bestPartition(previousMask).groupCount + completesGroup;

      if (!best || candidateCount > best.groupCount) {
        best = {
          groupCount: candidateCount,
          previousMask,
          addedIndex: index,
        };
      }
    }

    if (!best) throw new Error("Could not partition balances.");
    dpMemo.set(mask, best);
    return best;
  }

  const fullMask = (1n << BigInt(active.length)) - 1n;
  bestPartition(fullMask);

  const reversedOrder: number[] = [];
  let cursor = fullMask;
  while (cursor !== 0n) {
    const result = dpMemo.get(cursor);
    if (!result) throw new Error("Could not reconstruct settlement groups.");
    reversedOrder.push(result.addedIndex);
    cursor = result.previousMask;
  }

  const order = reversedOrder.reverse();
  const groups: Balance[][] = [];
  let currentGroup: Balance[] = [];
  let runningTotal = 0;

  for (const index of order) {
    currentGroup.push(active[index]);
    runningTotal += active[index].amountCents;
    if (runningTotal === 0) {
      groups.push(currentGroup);
      currentGroup = [];
    }
  }

  if (currentGroup.length > 0) {
    throw new Error("Settlement grouping did not reconcile.");
  }

  return groups.flatMap(settleGroup);
}

function settleGroup(group: Balance[]): SettlementTransaction[] {
  const debtors = group
    .filter((balance) => balance.amountCents < 0)
    .map((balance) => ({
      id: balance.personId,
      remaining: -balance.amountCents,
    }));
  const creditors = group
    .filter((balance) => balance.amountCents > 0)
    .map((balance) => ({
      id: balance.personId,
      remaining: balance.amountCents,
    }));

  const transactions: SettlementTransaction[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amountCents = Math.min(debtor.remaining, creditor.remaining);

    transactions.push({
      fromId: debtor.id,
      toId: creditor.id,
      amountCents,
    });

    debtor.remaining -= amountCents;
    creditor.remaining -= amountCents;

    if (debtor.remaining === 0) debtorIndex += 1;
    if (creditor.remaining === 0) creditorIndex += 1;
  }

  return transactions;
}
