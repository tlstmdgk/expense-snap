import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  where,
  orderBy,
  getDocs,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from './firebase.js';

const ENTRIES_COLLECTION = 'entries';

/**
 * Data access layer for entries/{entryId} — see spec section 4.2.
 * type: "expense" | "income"; source: "manual" | "receipt".
 */

/** Saves an entry and returns it with its new id, so callers can show it without a refetch. */
export async function createEntry(userId, entry) {
  const data = {
    userId,
    type: entry.type, // "expense" | "income"
    amount: entry.amount,
    currency: entry.currency ?? 'USD',
    category: entry.category,
    name: entry.name,
    description: entry.description ?? '',
    date: Timestamp.fromDate(new Date(entry.date)),
    createdAt: serverTimestamp(),
    source: entry.source ?? 'manual',
    receiptId: entry.receiptId ?? null,
    // The receipt photo's path is on the receipts/{receiptId} document.
  };
  const ref = await addDoc(collection(db, ENTRIES_COLLECTION), data);
  return { ...data, id: ref.id };
}

export async function updateEntry(entryId, updates) {
  return updateDoc(doc(db, ENTRIES_COLLECTION, entryId), updates);
}

export async function deleteEntry(entryId) {
  return deleteDoc(doc(db, ENTRIES_COLLECTION, entryId));
}

/**
 * Fetches all of a user's entries, newest first, for the tracker. The page
 * filters, searches, totals and pages them in the browser, so its totals and
 * search always cover every entry. Each call reads every entry once.
 */
export async function fetchEntries(userId) {
  const q = query(collection(db, ENTRIES_COLLECTION), where('userId', '==', userId), orderBy('date', 'desc'));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Fetches all entries within a date range for Analytics (spec 5.6).
 * At demo scale this single client-side query + aggregation is fine —
 * no backend aggregation job needed (see spec section 5.6).
 */
export async function fetchEntriesForAnalytics(userId, { startDate, endDate } = {}) {
  const constraints = [where('userId', '==', userId)];
  if (startDate) constraints.push(where('date', '>=', Timestamp.fromDate(new Date(startDate))));
  if (endDate) constraints.push(where('date', '<=', Timestamp.fromDate(new Date(endDate))));
  constraints.push(orderBy('date', 'asc'));

  const q = query(collection(db, ENTRIES_COLLECTION), ...constraints);
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}
