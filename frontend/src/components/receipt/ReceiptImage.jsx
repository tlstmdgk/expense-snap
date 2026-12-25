import { useQuery } from '@tanstack/react-query';
import { fetchReceiptImageUrl } from '../../services/receiptService.js';

/** Shows a receipt's stored photo, or a placeholder if it has none. */
export default function ReceiptImage({ receipt, className = '' }) {
  const { imagePath, merchant } = receipt;

  const { data: url, isError } = useQuery({
    queryKey: ['receiptImage', imagePath],
    queryFn: () => fetchReceiptImageUrl(imagePath),
    enabled: Boolean(imagePath),
    staleTime: Infinity,
  });

  if (url) {
    return <img src={url} alt={`Receipt from ${merchant || 'unknown merchant'}`} loading="lazy" className={className} />;
  }

  let message = 'Loading photo...';
  if (!imagePath) message = 'No photo saved';
  else if (isError) message = 'Could not load photo';

  return (
    <div className={`flex min-h-40 items-center justify-center bg-gray-100 text-sm text-gray-400 ${className}`}>
      {message}
    </div>
  );
}
