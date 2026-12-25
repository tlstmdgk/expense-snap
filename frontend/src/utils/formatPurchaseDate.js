/**
 * Purchase dates are stored as midnight UTC, so format them in UTC. Local
 * time would show the previous day anywhere west of Greenwich.
 */
export function formatPurchaseDate(purchaseDate) {
  if (!purchaseDate) return '';
  const date = purchaseDate.toDate ? purchaseDate.toDate() : new Date(purchaseDate);
  return date.toLocaleDateString(undefined, { timeZone: 'UTC' });
}
