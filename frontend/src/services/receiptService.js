import { httpsCallable } from 'firebase/functions';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  setDoc,
  updateDoc,
  writeBatch,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { functions, db, storage } from './firebase.js';

const RECEIPTS_COLLECTION = 'receipts';

/**
 * Reads a File or Blob and resolves to its base64-encoded content (without
 * the "data:image/...;base64," prefix) plus its MIME type, ready to send
 * to the parseReceipt Cloud Function.
 */
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result; // "data:image/jpeg;base64,<...>"
      const base64 = dataUrl.split(',')[1];
      resolve({ imageBase64: base64, mimeType: file.type });
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Calls the `parseReceipt` Cloud Function (spec section 6.1), which runs
 * Google Cloud Vision DOCUMENT_TEXT_DETECTION server-side on the inline
 * base64 image content and applies the heuristic parsing in
 * receiptParser.js to return structured fields.
 *
 * IMPORTANT: the Vision API call must never happen client-side — this is
 * why it's a Cloud Function call (httpsCallable) rather than a direct
 * fetch to Google Cloud from the browser. See spec section 7 (Security Notes).
 *
 * This call only reads the image. It is stored later, by saveReceipt().
 */
export async function parseReceiptImage(file) {
  const { imageBase64, mimeType } = await fileToBase64(file);
  const parseReceipt = httpsCallable(functions, 'parseReceipt');
  const result = await parseReceipt({ imageBase64, mimeType });
  return result.data; // { merchant, purchaseDate, items, tax, tip, total, rawOcrText }
}

/** Reserves an id, so the photo and the Firestore document can share it. */
export function newReceiptId() {
  return doc(collection(db, RECEIPTS_COLLECTION)).id;
}

/**
 * Uploads the compressed photo to Storage, then saves the reviewed receipt
 * to Firestore with the photo's path. Retrying with the same receiptId
 * overwrites the earlier attempt instead of creating a duplicate.
 */
export async function saveReceipt(userId, receiptId, receiptData, imageBlob) {
  const imagePath = `receipts/${userId}/${receiptId}.jpg`;
  await uploadBytes(ref(storage, imagePath), imageBlob, { contentType: 'image/jpeg' });

  const receipt = {
    userId,
    imagePath,
    merchant: receiptData.merchant,
    purchaseDate: Timestamp.fromDate(new Date(receiptData.purchaseDate)),
    rawOcrText: receiptData.rawOcrText ?? '',
    items: receiptData.items, // [{ itemId, label, price, quantity }]
    tax: receiptData.tax ?? 0,
    tip: receiptData.tip ?? 0,
    total: receiptData.total,
    createdAt: serverTimestamp(),
    status: 'confirmed',
  };
  await setDoc(doc(db, RECEIPTS_COLLECTION, receiptId), receipt);
  return { ...receipt, id: receiptId };
}

export function fetchReceiptImageUrl(imagePath) {
  return getDownloadURL(ref(storage, imagePath));
}

/**
 * Permanently deletes a receipt, its photo and the expense created from it.
 * The photo goes first: if a later step fails, the receipt is still listed
 * and deleting it again finishes the job.
 */
export async function deleteReceipt(userId, receipt) {
  if (receipt.imagePath) {
    try {
      await deleteObject(ref(storage, receipt.imagePath));
    } catch (err) {
      if (err.code !== 'storage/object-not-found') throw err;
    }
  }

  const entries = await getDocs(
    query(collection(db, 'entries'), where('userId', '==', userId), where('receiptId', '==', receipt.id))
  );
  const batch = writeBatch(db);
  entries.forEach((entry) => batch.delete(entry.ref));
  batch.delete(doc(db, RECEIPTS_COLLECTION, receipt.id));
  await batch.commit();
}

export async function updateReceipt(receiptId, updates) {
  return updateDoc(doc(db, RECEIPTS_COLLECTION, receiptId), updates);
}

/**
 * Fetches a single receipt's full structured data (merchant, items, tax,
 * tip, total) — used to show the receipt for a given
 * receipt-derived entry, since `entries` only stores a `receiptId`
 * reference, not the full item breakdown.
 */
export async function fetchReceipt(receiptId) {
  const snap = await getDoc(doc(db, RECEIPTS_COLLECTION, receiptId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

/**
 * Fetches all receipts owned by a user, most recent first — used by the
 * Receipt Gallery.
 */
export async function fetchReceiptsForUser(userId) {
  const q = query(collection(db, RECEIPTS_COLLECTION), where('userId', '==', userId), orderBy('createdAt', 'desc'));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}
