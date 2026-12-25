import ReceiptImage from './ReceiptImage.jsx';
import { formatMoney } from '../../utils/formatMoney.js';
import { formatPurchaseDate } from '../../utils/formatPurchaseDate.js';

/** The stored receipt photo next to the details read from it. */
export default function ReceiptDetail({ receipt }) {
  const { merchant, purchaseDate, items = [], tax = 0, tip = 0, total = 0, rawOcrText } = receipt;

  return (
    <div className="grid gap-6 rounded-lg border bg-white p-4 shadow-sm md:grid-cols-2">
      <ReceiptImage receipt={receipt} className="max-h-[70vh] w-full rounded-md object-contain" />

      <div className="space-y-4 text-sm">
        <div>
          <h3 className="text-lg font-semibold text-gray-800">{merchant || 'Unknown Merchant'}</h3>
          <p className="text-gray-500">{formatPurchaseDate(purchaseDate)}</p>
        </div>

        <table className="w-full">
          <thead className="text-left text-gray-500">
            <tr>
              <th className="py-1">Item</th>
              <th className="w-12 py-1 text-right">Qty</th>
              <th className="w-24 py-1 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="text-gray-800">
            {items.length === 0 && (
              <tr className="border-t border-gray-200">
                <td colSpan={3} className="py-2 text-gray-400">
                  No items recorded
                </td>
              </tr>
            )}
            {items.map((item) => (
              <tr key={item.itemId} className="border-t border-gray-200">
                <td className="py-1.5 pr-2">{item.label}</td>
                <td className="py-1.5 text-right">{item.quantity}</td>
                <td className="py-1.5 text-right">{formatMoney(item.price * item.quantity)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="text-gray-600">
            <tr className="border-t border-gray-400">
              <td colSpan={2} className="pt-2">Tax</td>
              <td className="pt-2 text-right">${tax.toFixed(2)}</td>
            </tr>
            {tip > 0 && (
              <tr>
                <td colSpan={2} className="pt-1">Tip</td>
                <td className="pt-1 text-right">${tip.toFixed(2)}</td>
              </tr>
            )}
            <tr className="font-semibold text-gray-900">
              <td colSpan={2} className="pt-1">Total</td>
              <td className="pt-1 text-right">${total.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>

        {rawOcrText && (
          <details className="text-gray-500">
            <summary className="cursor-pointer">Scanned text</summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-gray-50 p-3 text-xs">
              {rawOcrText}
            </pre>
          </details>
        )}
      </div>
    </div>
  );
}
