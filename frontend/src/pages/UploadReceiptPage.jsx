import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { newReceiptId, parseReceiptImage, saveReceipt } from '../services/receiptService.js';
import { createEntry } from '../services/entriesService.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { EXPENSE_CATEGORIES } from '../utils/categories.js';
import { compressImage } from '../utils/compressImage.js';
import { toDateInputValue } from '../utils/formatPurchaseDate.js';
import { MAX_AMOUNT, MAX_NAME_LENGTH, MAX_OCR_TEXT_LENGTH } from '../utils/limits.js';
import ReceiptDetail from '../components/receipt/ReceiptDetail.jsx';
import ReceiptItemsTable from '../components/receipt/ReceiptItemsTable.jsx';
import ReconciliationCheck from '../components/receipt/ReconciliationCheck.jsx';
import SplitCreationPanel from '../components/split/SplitCreationPanel.jsx';

const STEPS = {
  UPLOAD: 'upload',
  PROCESSING: 'processing',
  REVIEW: 'review',
  SAVED: 'saved',
};


export default function UploadReceiptPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(STEPS.UPLOAD);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');

  // Compressed photo plus the id it will be saved under.
  const [upload, setUpload] = useState(null);
  const [saving, setSaving] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const previewUrlRef = useRef(null);

  const [merchant, setMerchant] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [items, setItems] = useState([]);
  const [tax, setTax] = useState(0);
  const [tip, setTip] = useState(0);
  const [total, setTotal] = useState(0);
  const [rawOcrText, setRawOcrText] = useState('');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);

  const [savedReceipt, setSavedReceipt] = useState(null);

  // Belt-and-suspenders cleanup: revoke the preview URL on unmount too,
  // in case the user navigates away mid-review without clicking Save/Reset.
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  function setPreview(url) {
    previewUrlRef.current = url;
    setPreviewUrl(url);
  }

  function releasePreview() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  }

  async function handleFileSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setError('');
    setStep(STEPS.PROCESSING);

    let image;
    try {
      image = await compressImage(file);
    } catch (err) {
      setError(err.message);
      setStep(STEPS.UPLOAD);
      return;
    }
    setUpload({ image, receiptId: newReceiptId() });
    setPreview(URL.createObjectURL(image));

    try {
      const parsed = await parseReceiptImage(image);
      setMerchant((parsed.merchant ?? '').slice(0, MAX_NAME_LENGTH));
      setPurchaseDate(parsed.purchaseDate ?? toDateInputValue());
      setItems(parsed.items ?? []);
      setTax(parsed.tax ?? 0);
      setTip(parsed.tip ?? 0);
      setTotal(parsed.total ?? 0);
      setRawOcrText((parsed.rawOcrText ?? '').slice(0, MAX_OCR_TEXT_LENGTH));
      setStep(STEPS.REVIEW);
    } catch (err) {
      if (err.code === 'functions/resource-exhausted') {
        setError('You have reached today\'s receipt upload limit. You can scan 2 receipts per day, but you can still enter this one manually.');
      } else {
        setError(`Couldn't process that receipt: ${err.message}. You can still enter it manually.`);
      }
      setPurchaseDate(toDateInputValue());
      setStep(STEPS.REVIEW);
    }
  }

  async function handleSaveReceipt() {
    if (!purchaseDate) {
      setSaveError('Enter the date on the receipt.');
      return;
    }
    if (total < 0 || total > MAX_AMOUNT) {
      setSaveError('The total must be between 0 and 1 billion.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const receipt = await saveReceipt(
        user.uid,
        upload.receiptId,
        { merchant, purchaseDate, items, tax, tip, total, rawOcrText },
        upload.image
      );

      await createEntry(user.uid, {
        type: 'expense',
        amount: total,
        category,
        name: merchant || 'Receipt',
        date: purchaseDate,
        source: 'receipt',
        receiptId: receipt.id,
      });
      queryClient.invalidateQueries({ queryKey: ['entries'] });

      setSavedReceipt(receipt);
      releasePreview();
      setStep(STEPS.SAVED);
    } catch (err) {
      setSaveError(`Couldn't save the receipt: ${err.message}`);
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    releasePreview();
    setStep(STEPS.UPLOAD);
    setMerchant('');
    setPurchaseDate('');
    setItems([]);
    setTax(0);
    setTip(0);
    setTotal(0);
    setRawOcrText('');
    setUpload(null);
    setSavedReceipt(null);
    setError('');
    setSaveError('');
  }

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-gray-800">Upload Receipt</h2>

      {step === STEPS.UPLOAD && (
        <div className="rounded-lg border-2 border-dashed border-gray-300 bg-white p-10 text-center">
          <input
            type="file"
            accept="image/jpeg,image/png,image/heic"
            onChange={handleFileSelected}
            className="mx-auto text-sm text-gray-600"
          />
          <p className="mt-2 text-xs text-gray-400">JPG or PNG. HEIC works in Safari.</p>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
          <p className="mt-1 text-xs text-gray-400">
            A compressed copy of the photo is saved privately to your account.
          </p>
        </div>
      )}

      {step === STEPS.PROCESSING && (
        <div className="rounded-lg border bg-white p-10 text-center text-gray-500">
          Reading your receipt...
        </div>
      )}

      {step === STEPS.REVIEW && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            {previewUrl && (
              <img
                src={previewUrl}
                alt="Uploaded receipt"
                className="max-h-[70vh] w-full rounded-lg border object-contain"
              />
            )}
            {error && <p className="text-sm text-amber-600">{error}</p>}
          </div>

          <div className="space-y-4 rounded-lg border bg-white p-4 shadow-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-500">Merchant</label>
                <input
                  type="text"
                  maxLength={MAX_NAME_LENGTH}
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500">Date</label>
                <input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                />
              </div>
            </div>

            <ReceiptItemsTable items={items} onChange={setItems} />

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-500">Tax</label>
                <input
                  type="number"
                  step="0.01"
                  value={tax}
                  onChange={(e) => setTax(parseFloat(e.target.value) || 0)}
                  className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500">Tip</label>
                <input
                  type="number"
                  step="0.01"
                  value={tip}
                  onChange={(e) => setTip(parseFloat(e.target.value) || 0)}
                  className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500">Total</label>
                <input
                  type="number"
                  step="0.01"
                  value={total}
                  onChange={(e) => setTotal(parseFloat(e.target.value) || 0)}
                  className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                />
              </div>
            </div>

            <ReconciliationCheck items={items} tax={tax} tip={tip} total={total} />

            <div>
              <label className="block text-xs font-medium text-gray-500">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={handleSaveReceipt}
              disabled={saving}
              className="w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save as Expense'}
            </button>
            {saveError && <p className="text-sm text-red-600">{saveError}</p>}
          </div>
        </div>
      )}

      {step === STEPS.SAVED && (
        <div className="space-y-6">
          <div className="rounded-md bg-green-50 px-4 py-3 text-sm text-green-700">
            Receipt saved to your Expense History.
          </div>

          <ReceiptDetail receipt={savedReceipt} />

          <SplitCreationPanel receiptId={savedReceipt.id} />

          <button onClick={handleReset} className="text-sm text-blue-600 hover:underline">
            Upload another receipt
          </button>
        </div>
      )}
    </div>
  );
}
