import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createEntry, fetchEntries, deleteEntry } from '../services/entriesService.js';
import { fetchReceipt } from '../services/receiptService.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { ALL_CATEGORIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../utils/categories.js';
import { formatMonth, formatPurchaseDate, toDateInputValue } from '../utils/formatPurchaseDate.js';
import { MAX_AMOUNT, MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH } from '../utils/limits.js';
import ReceiptModal from '../components/receipt/ReceiptModal.jsx';

const PAGE_SIZE = 25;

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
});

function sumByType(entries) {
  const totals = { expense: 0, income: 0 };
  for (const entry of entries) {
    if (entry.type in totals) totals[entry.type] += entry.amount ?? 0;
  }
  return totals;
}

/** Groups entries by calendar month, keeping their order. */
function groupByMonth(entries) {
  const months = new Map();
  for (const entry of entries) {
    const date = entry.date.toDate();
    const key = date.toISOString().slice(0, 7); // UTC, like the dates shown
    if (!months.has(key)) months.set(key, { key, label: formatMonth(date), entries: [] });
    months.get(key).entries.push(entry);
  }
  return [...months.values()];
}

/**
 * Spec section 5.3 — filterable history in month blocks, search, pagination,
 * color-coded amounts, edit/delete actions. "View receipt" opens the stored
 * photo alongside its parsed details.
 *
 * NOTE: edit-in-place is still a stubbed TODO — wire up to updateEntry()
 * from entriesService and a modal/drawer component as a follow-up; the
 * data layer already supports it.
 */
export default function ExpenseHistoryPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [typeFilter, setTypeFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openReceipt, setOpenReceipt] = useState(null); // receipt doc currently shown in the modal
  const [entryType, setEntryType] = useState('expense');
  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [date, setDate] = useState(() => toDateInputValue());
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);

  const entriesKey = ['entries', user.uid];
  const { data: allEntries, isLoading, isError, error } = useQuery({
    queryKey: entriesKey,
    queryFn: () => fetchEntries(user.uid),
    // Loading reads every entry, so reuse the result between visits. Changes
    // made in this tab update it directly or invalidate it.
    staleTime: 5 * 60 * 1000,
  });

  const entries = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (allEntries ?? []).filter(
      (entry) =>
        (!typeFilter || entry.type === typeFilter) &&
        (!categoryFilter || entry.category === categoryFilter) &&
        (!term || (entry.name ?? '').toLowerCase().includes(term))
    );
  }, [allEntries, typeFilter, categoryFilter, search]);

  const totals = useMemo(() => sumByType(entries), [entries]);
  // Whole-month sums, so a month that runs over two pages shows the same ones on both.
  const monthTotals = useMemo(
    () => new Map(groupByMonth(entries).map((month) => [month.key, sumByType(month.entries)])),
    [entries]
  );

  const pageCount = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount); // deleting can empty the last page
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const pageEntries = entries.slice(pageStart, pageStart + PAGE_SIZE);
  const isFiltered = Boolean(typeFilter || categoryFilter || search.trim());

  function updateSavedEntries(update) {
    queryClient.setQueryData(entriesKey, (current) => current && update(current));
  }

  async function handleDelete(entryId) {
    if (!confirm('Delete this entry?')) return;
    await deleteEntry(entryId);
    updateSavedEntries((current) => current.filter((entry) => entry.id !== entryId));
  }

  async function handleCreateEntry(e) {
    e.preventDefault();
    setSaveError('');
    setSaved(false);
    if (!name.trim()) {
      setSaveError('Enter a name.');
      return;
    }
    setSubmitting(true);
    try {
      const entry = await createEntry(user.uid, {
        type: entryType,
        amount: parseFloat(amount),
        name: name.trim(),
        category,
        date,
        description,
        source: 'manual',
      });
      setAmount('');
      setName('');
      setDescription('');
      setSaved(true);
      updateSavedEntries((current) =>
        [entry, ...current].sort((a, b) => b.date.toMillis() - a.date.toMillis())
      );
    } catch (err) {
      setSaveError(err?.message ?? 'Could not save entry. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleTypeChange(nextType) {
    setEntryType(nextType);
    setCategory(nextType === 'expense' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]);
  }

  async function handleViewReceipt(receiptId) {
    const receipt = await fetchReceipt(receiptId);
    setOpenReceipt(receipt);
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-gray-800">Expense History</h2>
      </div>

      <form onSubmit={handleCreateEntry} className="overflow-x-auto rounded-lg border bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-500">
            <tr>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2 text-right">Amount</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-gray-200">
              <td className="px-3 py-2 align-top">
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-36 rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
                />
              </td>
              <td className="px-3 py-2 align-top">
                <input
                  type="text"
                  required
                  maxLength={MAX_NAME_LENGTH}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-40 rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
                  placeholder="Transaction name"
                />
              </td>
              <td className="px-3 py-2 align-top">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-36 rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
                >
                  {(entryType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </td>
              <td className="px-3 py-2 align-top">
                <select
                  value={entryType}
                  onChange={(e) => handleTypeChange(e.target.value)}
                  className="w-28 rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </select>
              </td>
              <td className="px-3 py-2 align-top">
                <input
                  type="text"
                  maxLength={MAX_DESCRIPTION_LENGTH}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-36 rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
                  placeholder="Optional"
                />
              </td>
              <td className="px-3 py-2 text-right align-top">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={MAX_AMOUNT}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-28 rounded-md border border-gray-300 px-2 py-1.5 text-right text-sm focus:border-indigo-400 focus:outline-none"
                  placeholder="0.00"
                />
              </td>
              <td className="px-3 py-2 text-right align-top">
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-zinc-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Add'}
                </button>
              </td>
            </tr>
            {(saveError || saved) && (
              <tr>
                <td colSpan={7} className={`px-3 pb-3 text-sm ${saveError ? 'text-red-600' : 'text-green-600'}`}>
                  {saveError || 'Saved.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </form>

          <div className="flex flex-wrap gap-3">
            <input
              type="text"
              placeholder="Search by name..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
            />
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
            >
              <option value="">All types</option>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-indigo-400 focus:outline-none"
            >
              <option value="">All categories</option>
              {ALL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {isError && (
            <p className="rounded-lg border bg-white px-4 py-6 text-center text-sm text-red-600 shadow-sm">
              {error?.message ?? 'Could not load entries.'}
            </p>
          )}
          {isLoading && (
            <p className="rounded-lg border bg-white px-4 py-6 text-center text-sm text-gray-400 shadow-sm">
              Loading...
            </p>
          )}
          {!isLoading && !isError && entries.length === 0 && (
            <p className="rounded-lg border bg-white px-4 py-6 text-center text-sm text-gray-400 shadow-sm">
              {isFiltered ? 'No entries match.' : 'No entries yet.'}
            </p>
          )}

          {groupByMonth(pageEntries).map((month) => (
            <section
              key={month.key}
              aria-label={month.label}
              className="overflow-x-auto rounded-lg border bg-white shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-gray-200 px-4 py-2 text-sm">
                <h3 className="font-semibold text-gray-800">{month.label}</h3>
                <div className="flex gap-4 font-medium">
                  {monthTotals.get(month.key).income > 0 && (
                    <span className="text-emerald-600">
                      +{currencyFormatter.format(monthTotals.get(month.key).income)}
                    </span>
                  )}
                  {monthTotals.get(month.key).expense > 0 && (
                    <span className="text-red-600">
                      -{currencyFormatter.format(monthTotals.get(month.key).expense)}
                    </span>
                  )}
                </div>
              </div>
              <table className="w-full min-w-[40rem] table-fixed text-sm">
                <thead className="bg-gray-50 text-left text-gray-500">
                  <tr>
                    <th className="w-28 px-4 py-2">Date</th>
                    <th className="px-4 py-2">Name</th>
                    <th className="w-36 px-4 py-2">Category</th>
                    <th className="w-32 px-4 py-2">Source</th>
                    <th className="w-36 px-4 py-2 text-right">Amount</th>
                    <th className="w-20 px-4 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {month.entries.map((entry) => (
                    <tr key={entry.id} className="border-t border-gray-200">
                      <td className="px-4 py-2 text-gray-600">
                        {formatPurchaseDate(entry.date)}
                      </td>
                      <td className="break-words px-4 py-2 text-gray-800">{entry.name}</td>
                      <td className="px-4 py-2 text-gray-600">{entry.category}</td>
                      <td className="px-4 py-2 text-gray-500">
                        {entry.source === 'receipt' ? (
                          <button
                            onClick={() => handleViewReceipt(entry.receiptId)}
                            className="text-blue-600 hover:underline"
                          >
                            View receipt
                          </button>
                        ) : (
                          'Manual'
                        )}
                      </td>
                      <td
                        className={`px-4 py-2 text-right font-medium ${
                          entry.type === 'expense' ? 'text-red-600' : 'text-emerald-600'
                        }`}
                      >
                        {entry.type === 'expense' ? '-' : '+'}${entry.amount?.toFixed(2)}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <button
                          onClick={() => handleDelete(entry.id)}
                          className="text-xs text-gray-400 hover:text-red-600"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}

          {pageCount > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-between text-sm text-gray-600">
              <span>
                {pageStart + 1}–{pageStart + pageEntries.length} of {entries.length}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPage(currentPage - 1)}
                  disabled={currentPage === 1}
                  className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50 disabled:opacity-50"
                >
                  Previous
                </button>
                <span>
                  Page {currentPage} of {pageCount}
                </span>
                <button
                  type="button"
                  onClick={() => setPage(currentPage + 1)}
                  disabled={currentPage === pageCount}
                  className="rounded-md border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </nav>
          )}

          <div className="flex flex-col gap-3 rounded-lg bg-zinc-600 px-4 py-1 text-sm text-white shadow-sm sm:flex-row sm:items-center sm:justify-end">
            <div className="flex items-center justify-between gap-6 sm:justify-start">
              <span className="font-medium text-slate-50">Total Income</span>
              <span className="font-medium text-emerald-300">{currencyFormatter.format(totals.income)}</span>
            </div>
            <div className="hidden h-5 w-px bg-slate-200 sm:block" />
            <div className="flex items-center justify-between gap-6 sm:justify-start">
              <span className="font-medium text-slate-50">Total Expense</span>
              <span className="font-medium text-rose-300">{currencyFormatter.format(totals.expense)}</span>
            </div>
          </div>

      {openReceipt && <ReceiptModal receipt={openReceipt} onClose={() => setOpenReceipt(null)} />}
    </div>
  );
}
