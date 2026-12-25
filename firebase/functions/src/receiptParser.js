const { nanoid } = require('nanoid');

/**
 * Heuristic parser turning Google Cloud Vision's raw OCR text into the
 * structured shape the frontend review UI expects. See spec section 6.1
 * for the rationale — Vision API gives text + bounding boxes, not
 * structured fields, so this layer is inherently approximate and the
 * frontend always shows an editable review step before saving (spec 5.1).
 *
 * Exported separately from index.js so it can be unit tested without
 * spinning up a Cloud Function / calling the real Vision API.
 */

const PRICE_REGEX = /\$?\s?(\d+\.\d{2})\s*$/;
// Discount amounts, printed as "5.14", "($5.14)", "-$5.14", "$-5.14" or "5.14-"
const DISCOUNT_AMOUNT_REGEX = /[-($\s]*(\d+\.\d{2})[-)\s]*$/;
const QUANTITY_PREFIX_REGEX = /^(\d+)\s*(?:x|@)\s*/i;
const DATE_REGEXES = [
  /\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/, // MM/DD/YYYY or DD-MM-YY etc.
  /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/, // YYYY-MM-DD
];

function extractDate(lines) {
  for (const line of lines) {
    for (const regex of DATE_REGEXES) {
      const match = line.match(regex);
      if (match) {
        const parsed = new Date(match[0]);
        if (!isNaN(parsed.getTime())) {
          return parsed.toISOString().slice(0, 10);
        }
      }
    }
  }
  return new Date().toISOString().slice(0, 10); // fall back to today; user corrects in review UI
}

function extractMerchant(lines) {
  // Heuristic: first non-empty line is commonly the store name.
  // Flagged in spec 6.1 as the least reliable heuristic — expect frequent correction.
  const firstLine = lines.find((line) => line.trim().length > 0);
  return firstLine ? firstLine.trim() : 'Unknown Merchant';
}

function matchesLabel(line, keywords) {
  const lower = line.toLowerCase();
  return keywords.some((kw) => lower.includes(kw));
}

function isTotalLine(line) {
  // "Subtotal" and "Total discount" also contain "total", so exclude them explicitly.
  return matchesLabel(line, ['total', 'amount due', 'balance due']) && !matchesLabel(line, ['subtotal', 'discount']);
}

const TIP_GUIDE_REGEX = /\b(?:tip|gratuity)\s+(?:guide|suggestions?|calculator)\b|\bsuggested\s+(?:tips?|gratuity)\b/i;

/**
 * Drops the suggested tips many restaurants print, such as "TIP GUIDE:
 * 18% GRATUITY = $17.57", because nobody has paid them. They follow a heading
 * or the total. A gratuity already on the bill is printed before the total,
 * so "18% Gratuity 17.57" there is kept.
 */
function removeSuggestedTips(lines) {
  let suggestionsMayFollow = false;

  return lines.filter((line) => {
    if (TIP_GUIDE_REGEX.test(line)) {
      suggestionsMayFollow = true;
      return false;
    }
    if (suggestionsMayFollow && /\d\s*%/.test(line) && !matchesLabel(line, ['tax'])) return false;
    if (isTotalLine(line)) suggestionsMayFollow = true;
    return true;
  });
}

function extractTrailingPrice(line) {
  const match = line.match(PRICE_REGEX);
  return match ? parseFloat(match[1]) : null;
}

/** Reads a discount or coupon line as an item with a negative price. */
function extractDiscount(line) {
  if (!matchesLabel(line, ['discount', 'coupon'])) return null;

  const match = line.match(DISCOUNT_AMOUNT_REGEX);
  if (!match) return null;

  const label = line.slice(0, match.index).trim();
  return { itemId: nanoid(8), label: label || 'Discount', price: -parseFloat(match[1]), quantity: 1 };
}

function extractSummaryFields(lines) {
  let tax = 0;
  let tip = 0;
  let total = 0;

  for (const line of lines) {
    const price = extractTrailingPrice(line);
    if (price === null) continue;

    if (matchesLabel(line, ['tax'])) {
      tax = price;
    } else if (matchesLabel(line, ['tip', 'gratuity'])) {
      tip = price;
    } else if (isTotalLine(line)) {
      total = price;
    }
  }

  return { tax, tip, total };
}

const SUMMARY_LINE_KEYWORDS = ['tax', 'tip', 'gratuity', 'total', 'subtotal', 'amount due', 'balance due', 'change', 'cash', 'card'];

function extractLineItems(lines, total) {
  const items = [];

  // What follows the total is payment details, such as "PAID $200.00".
  const totalIndex = lines.findIndex((line) => isTotalLine(line) && extractTrailingPrice(line) === total);
  const itemLines = totalIndex === -1 ? lines : lines.slice(0, totalIndex);

  for (const line of itemLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Skip lines that are clearly summary rows (tax/tip/total/etc.) rather
    // than purchased items, so they don't get double-counted as items.
    if (matchesLabel(trimmed, SUMMARY_LINE_KEYWORDS)) continue;

    const discount = extractDiscount(trimmed);
    if (discount) {
      items.push(discount);
      continue;
    }

    const price = extractTrailingPrice(trimmed);
    if (price === null) continue; // no trailing price -> not an item line

    let quantity = 1;
    let label = trimmed.replace(PRICE_REGEX, '').trim();

    const qtyMatch = label.match(QUANTITY_PREFIX_REGEX);
    if (qtyMatch) {
      quantity = parseInt(qtyMatch[1], 10);
      label = label.replace(QUANTITY_PREFIX_REGEX, '').trim();
    }

    // Skip stray punctuation, such as "= $17.57" split off from its label.
    if (!/[\p{L}\p{N}]/u.test(label)) continue;

    items.push({
      itemId: nanoid(8),
      label,
      price,
      quantity,
    });
  }

  return items;
}

/**
 * @param {string} rawOcrText - receipt text, one printed row per line (see
 *   ocrRows.js).
 * @param {string} [originalText] - Vision's own text. Rows of a curled receipt
 *   can mix and break up the date, which stays whole here.
 * @returns {{merchant: string, purchaseDate: string, items: Array, tax: number, tip: number, total: number, rawOcrText: string}}
 */
function parseReceiptText(rawOcrText, originalText = '') {
  const lines = removeSuggestedTips(rawOcrText.split('\n').map((l) => l.trim()).filter(Boolean));

  const merchant = extractMerchant(lines);
  const purchaseDate = extractDate([...lines, ...originalText.split('\n')]);
  const { tax, tip, total } = extractSummaryFields(lines);
  const items = extractLineItems(lines, total);

  // If no explicit "total" line was found, fall back to sum(items) + tax + tip
  // so the review UI always has a starting number to reconcile against.
  const itemsSum = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const finalTotal = total > 0 ? total : Math.round((itemsSum + tax + tip) * 100) / 100;

  return {
    merchant,
    purchaseDate,
    items,
    tax,
    tip,
    total: finalTotal,
    rawOcrText,
  };
}

module.exports = { parseReceiptText };
