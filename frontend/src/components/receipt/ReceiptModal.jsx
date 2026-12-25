import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { deleteReceipt } from '../../services/receiptService.js';
import ReceiptDetail from './ReceiptDetail.jsx';

export default function ReceiptModal({ receipt, onClose }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  async function handleDelete() {
    if (!confirm("Delete this receipt, its photo and its expense? This can't be undone.")) return;

    setDeleting(true);
    setError('');
    try {
      await deleteReceipt(user.uid, receipt);
      queryClient.invalidateQueries({ queryKey: ['receipts'] });
      queryClient.invalidateQueries({ queryKey: ['entries'] });
      onClose();
    } catch (err) {
      setError(`Couldn't delete the receipt: ${err.message}`);
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Receipt"
        className="max-h-full w-full max-w-4xl overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <ReceiptDetail receipt={receipt} />
        {error && <p className="mt-3 rounded-md bg-white px-3 py-1.5 text-sm text-red-600 shadow">{error}</p>}
        <div className="mt-3 flex gap-3">
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="rounded-md bg-white px-3 py-1.5 text-sm text-red-600 shadow hover:bg-red-50 disabled:opacity-50"
          >
            {deleting ? 'Deleting...' : 'Delete receipt'}
          </button>
          <button
            onClick={onClose}
            className="flex-1 rounded-md bg-white px-3 py-1.5 text-sm text-gray-600 shadow"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
