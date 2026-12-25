import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchReceiptsForUser } from '../../services/receiptService.js';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { formatPurchaseDate } from '../../utils/formatPurchaseDate.js';
import ReceiptImage from './ReceiptImage.jsx';
import ReceiptModal from './ReceiptModal.jsx';

/** Grid of stored receipt photos. Clicking one opens it with its parsed details. */
export default function ReceiptGallery() {
  const { user } = useAuth();
  const [openReceipt, setOpenReceipt] = useState(null);

  const { data: receipts = [], isLoading, isError, error } = useQuery({
    queryKey: ['receipts', user.uid],
    queryFn: () => fetchReceiptsForUser(user.uid),
  });

  if (isLoading) {
    return <p className="text-center text-gray-400">Loading receipts...</p>;
  }

  if (isError) {
    return <p className="text-center text-red-600">{error?.message ?? 'Could not load receipts.'}</p>;
  }

  if (receipts.length === 0) {
    return (
      <p className="text-center text-gray-400">
        No receipts yet — upload one from the Upload Receipt tab to see it here.
      </p>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {receipts.map((receipt) => (
          <button
            key={receipt.id}
            onClick={() => setOpenReceipt(receipt)}
            className="overflow-hidden rounded-lg border bg-white text-left shadow-sm transition-shadow hover:shadow-md"
          >
            <ReceiptImage receipt={receipt} className="h-64 w-full object-cover object-top" />
            <div className="flex items-start justify-between gap-3 border-t px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium text-gray-800">{receipt.merchant || 'Unknown Merchant'}</p>
                <p className="text-gray-500">{formatPurchaseDate(receipt.purchaseDate)}</p>
              </div>
              <p className="font-medium text-gray-800">${(receipt.total ?? 0).toFixed(2)}</p>
            </div>
          </button>
        ))}
      </div>

      {openReceipt && <ReceiptModal receipt={openReceipt} onClose={() => setOpenReceipt(null)} />}
    </>
  );
}
