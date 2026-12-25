/** Formats 5 as "$5.00" and a discount of -5 as "-$5.00". */
export function formatMoney(amount) {
  return `${amount < 0 ? '-' : ''}$${Math.abs(amount).toFixed(2)}`;
}
