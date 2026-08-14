export function parseMoney(value: string): number | null {
  const normalized = value.trim().replaceAll(",", "");
  if (!/^\d+(?:\.\d{0,2})?$/.test(normalized)) return null;

  const [rupees, fraction = ""] = normalized.split(".");
  const cents = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatMoney(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const rupees = Math.floor(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, "0");
  return `${sign}Rs. ${rupees.toLocaleString("en-LK")}.${fraction}`;
}

export function formatMoneyInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function createEqualShares(totalCents: number, personIds: string[]) {
  if (totalCents <= 0 || personIds.length === 0) return [];

  const baseShare = Math.floor(totalCents / personIds.length);
  const remainder = totalCents % personIds.length;

  return personIds.map((personId, index) => ({
    personId,
    amountCents: baseShare + (index < remainder ? 1 : 0),
  }));
}
