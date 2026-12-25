/**
 * Purchase dates are stored as midnight UTC, so format them in UTC. Local
 * time would show the previous day anywhere west of Greenwich.
 */
export function formatPurchaseDate(purchaseDate) {
  if (!purchaseDate) return '';
  const date = purchaseDate.toDate ? purchaseDate.toDate() : new Date(purchaseDate);
  return date.toLocaleDateString(undefined, { timeZone: 'UTC' });
}

/** Month heading such as "December 2026", in UTC for the same reason. */
export function formatMonth(date) {
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** The user's own calendar day as YYYY-MM-DD, for date inputs. Defaults to today. */
export function toDateInputValue(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}
