import { EmptyState, PageHeading, SearchField } from '../components/OperationsUI';
import { useDialog } from '../components/useDialog';
import { displayName } from '../utils/displayName';
import React, { useState, useMemo, useRef } from 'react';
import { Download, Minus, Plus, Trash2 } from 'lucide-react';
import {
  InventoryItem,
  WholesaleSale,
  WholesaleSaleInput,
  WholesaleSaleLineItem,
  PaymentStatus,
  INVENTORY_CATEGORY_LABELS,
} from '../types';
import { WholesaleSaleResult, DeleteBillResult } from '../services/dbService';
import { getTodayKolkata, formatDisplayDate } from '../utils/dateUtils';
import { exportWholesaleSalesToCsv } from '../utils/csvExport';

interface WholesaleSalesPageProps {
  inventory: InventoryItem[];
  wholesaleSales: WholesaleSale[];
  onRecordSale: (sale: WholesaleSaleInput) => Promise<WholesaleSaleResult>;
  onUpdatePaymentStatus: (saleId: string, status: PaymentStatus) => Promise<void>;
  onDeleteSale: (saleId: string, options: { restoreStock: boolean }) => Promise<DeleteBillResult>;
  initialSearch?: string;
}

function formatSaleError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err || fallback);
  if (raw.startsWith('{') && raw.includes('"error"')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.error) {
        return parsed.path
          ? `${parsed.error} (${parsed.operationType || 'write'} on ${parsed.path})`
          : String(parsed.error);
      }
    } catch {
      // Keep raw message if JSON parse fails
    }
  }
  return raw || fallback;
}

interface DraftLine {
  itemId: string;
  quantity: number;
  unitPrice: number;
}

export const WholesaleSalesPage: React.FC<WholesaleSalesPageProps> = ({
  inventory,
  wholesaleSales,
  onRecordSale,
  onUpdatePaymentStatus,
  onDeleteSale,
  initialSearch = '',
}) => {
  const today = getTodayKolkata();

  // Quick Sale Form State
  const [technicianName, setTechnicianName] = useState('');
  const [technicianPhone, setTechnicianPhone] = useState('');
  const [saleDate, setSaleDate] = useState(today);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [notes, setNotes] = useState('');

  const [partSearch, setPartSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);

  // Custom bill total per bill
  const [useCustomTotal, setUseCustomTotal] = useState(false);
  const [customTotalInput, setCustomTotalInput] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const formErrorRef = React.useRef<HTMLDivElement>(null);
  const technicianInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (formError) {
      formErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [formError]);
  const [lastResult, setLastResult] = useState<{
    billNumber: string;
    technicianName: string;
    totalAmount: number;
    stockChanges: WholesaleSaleResult['stockChanges'];
  } | null>(null);

  // Ledger Filter State
  const [ledgerSearch, setLedgerSearch] = useState(initialSearch);
  const [ledgerPaymentFilter, setLedgerPaymentFilter] = useState<string>('all');
  const [updatingSaleId, setUpdatingSaleId] = useState<string | null>(null);

  // Delete Bill Confirmation State
  const [saleToDelete, setSaleToDelete] = useState<WholesaleSale | null>(null);
  const [restoreStockOnDelete, setRestoreStockOnDelete] = useState(true);
  const [deletingSale, setDeletingSale] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  useDialog(deleteDialogRef, !!saleToDelete);

  React.useEffect(() => {
    setLedgerSearch(initialSearch);
  }, [initialSearch]);

  const inventoryMap = useMemo(() => {
    const map = new Map<string, InventoryItem>();
    for (const item of inventory) {
      map.set(item.id, item);
    }
    return map;
  }, [inventory]);

  // Recent technician quick-fill chips derived from past bills
  const recentTechnicians = useMemo(() => {
    const seen = new Map<string, { name: string; phone?: string }>();
    for (const sale of wholesaleSales) {
      const key = sale.technicianName.trim().toLowerCase();
      if (key && !seen.has(key)) {
        seen.set(key, { name: sale.technicianName.trim(), phone: sale.technicianPhone });
      }
      if (seen.size >= 6) break;
    }
    return Array.from(seen.values());
  }, [wholesaleSales]);

  // Available spare parts in picker
  const filteredParts = useMemo(() => {
    return inventory.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (partSearch.trim()) {
        const q = partSearch.toLowerCase().trim();
        const catLabel = (INVENTORY_CATEGORY_LABELS[item.category] || '').toLowerCase();
        if (
          !item.name.toLowerCase().includes(q) &&
          !catLabel.includes(q) &&
          !(item.storageLocation || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [inventory, partSearch, selectedCategory]);

  // Categories present in inventory for quick filter chips
  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    inventory.forEach((i) => cats.add(i.category));
    return Array.from(cats);
  }, [inventory]);

  // Resolved draft line items with live inventory info
  const resolvedDraftItems = useMemo(() => {
    return draftLines
      .map((line) => {
        const inv = inventoryMap.get(line.itemId);
        if (!inv) return null;
        const lineTotal = Math.max(0, line.quantity * (Number(line.unitPrice) || 0));
        return {
          ...line,
          inv,
          lineTotal,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [draftLines, inventoryMap]);

  const calculatedSubtotal = useMemo(
    () => resolvedDraftItems.reduce((sum, item) => sum + item.lineTotal, 0),
    [resolvedDraftItems]
  );

  const totalUnitsInBill = useMemo(
    () => resolvedDraftItems.reduce((sum, item) => sum + item.quantity, 0),
    [resolvedDraftItems]
  );

  const finalBillAmount = useMemo(() => {
    if (!useCustomTotal) return calculatedSubtotal;
    const parsed = parseFloat(customTotalInput);
    return Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
  }, [useCustomTotal, customTotalInput, calculatedSubtotal]);

  // KPI metrics
  const metrics = useMemo(() => {
    let todayBills = 0;
    let totalUnitsSold = 0;
    let collectedAmount = 0;
    let pendingAmount = 0;

    for (const sale of wholesaleSales) {
      if (sale.saleDate === today) todayBills++;
      totalUnitsSold += Number(sale.totalUnits) || 0;
      const amt = Number(sale.totalAmount) || 0;
      if (sale.paymentStatus === 'Paid') {
        collectedAmount += amt;
      } else {
        pendingAmount += amt;
      }
    }

    return {
      totalBills: wholesaleSales.length,
      todayBills,
      totalUnitsSold,
      collectedAmount,
      pendingAmount,
    };
  }, [wholesaleSales, today]);

  // Filtered ledger
  const filteredSales = useMemo(() => {
    return wholesaleSales.filter((sale) => {
      if (ledgerPaymentFilter !== 'all' && sale.paymentStatus !== ledgerPaymentFilter) {
        return false;
      }
      if (ledgerSearch.trim()) {
        const q = ledgerSearch.toLowerCase().trim();
        const matchesTech = sale.technicianName.toLowerCase().includes(q);
        const matchesPhone = (sale.technicianPhone || '').toLowerCase().includes(q);
        const matchesBill = sale.billNumber.toLowerCase().includes(q);
        const matchesPart = sale.items.some((it) => it.itemName.toLowerCase().includes(q));
        if (!matchesTech && !matchesPhone && !matchesBill && !matchesPart) return false;
      }
      return true;
    });
  }, [wholesaleSales, ledgerPaymentFilter, ledgerSearch]);

  // Handlers
  const handleAddPart = (item: InventoryItem) => {
    setFormError(null);
    setLastResult(null);
    if (item.quantity <= 0) {
      setFormError(`"${item.name}" is out of stock (0 left). Restock it in Inventory first.`);
      return;
    }

    setDraftLines((prev) => {
      const existing = prev.find((l) => l.itemId === item.id);
      if (existing) {
        if (existing.quantity >= item.quantity) {
          setFormError(`Only ${item.quantity} unit(s) of "${item.name}" available in stock.`);
          return prev;
        }
        return prev.map((l) =>
          l.itemId === item.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        {
          itemId: item.id,
          quantity: 1,
          unitPrice: Math.max(0, Number(item.sellingPrice) || 0),
        },
      ];
    });
  };

  const handleStepQuantity = (itemId: string, delta: number) => {
    setFormError(null);
    const inv = inventoryMap.get(itemId);
    if (!inv) return;

    setDraftLines((prev) => {
      const existing = prev.find((l) => l.itemId === itemId);
      if (!existing) return prev;
      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((l) => l.itemId !== itemId);
      }
      if (nextQty > inv.quantity) {
        setFormError(`Only ${inv.quantity} unit(s) of "${inv.name}" available in stock.`);
        return prev;
      }
      return prev.map((l) => (l.itemId === itemId ? { ...l, quantity: nextQty } : l));
    });
  };

  const handleSetLinePrice = (itemId: string, rawValue: string) => {
    const val = rawValue === '' ? 0 : Math.max(0, parseFloat(rawValue) || 0);
    setDraftLines((prev) =>
      prev.map((l) => (l.itemId === itemId ? { ...l, unitPrice: val } : l))
    );
  };

  const handleRemoveLine = (itemId: string) => {
    setDraftLines((prev) => prev.filter((l) => l.itemId !== itemId));
  };

  const handleToggleCustomTotal = (enabled: boolean) => {
    setUseCustomTotal(enabled);
    if (enabled && !customTotalInput) {
      setCustomTotalInput(String(calculatedSubtotal));
    }
  };

  const handleSubmitSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLastResult(null);

    if (!technicianName.trim()) {
      setFormError('Enter the technician or buyer name.');
      technicianInputRef.current?.focus();
      return;
    }
    if (resolvedDraftItems.length === 0) {
      setFormError('Tap at least one spare part from the catalog to add to this bill.');
      return;
    }

    const lineItems: WholesaleSaleLineItem[] = resolvedDraftItems.map((entry) => ({
      itemId: entry.inv.id,
      itemName: entry.inv.name,
      category: entry.inv.category,
      quantity: entry.quantity,
      unitPrice: Math.max(0, Number(entry.unitPrice) || 0),
      lineTotal: entry.lineTotal,
    }));

    const payload: WholesaleSaleInput = {
      saleDate,
      technicianName: technicianName.trim(),
      technicianPhone: technicianPhone.trim() || undefined,
      items: lineItems,
      totalUnits: totalUnitsInBill,
      subtotal: calculatedSubtotal,
      isCustomTotal: useCustomTotal,
      totalAmount: finalBillAmount,
      paymentStatus,
      notes: notes.trim() || undefined,
    };

    setSubmitting(true);
    try {
      const result = await onRecordSale(payload);
      setLastResult({
        billNumber: result.billNumber,
        technicianName: payload.technicianName,
        totalAmount: payload.totalAmount,
        stockChanges: result.stockChanges,
      });
      // Reset quick-sale cart for the next technician while keeping workflow snappy
      setTechnicianName('');
      setTechnicianPhone('');
      setDraftLines([]);
      setUseCustomTotal(false);
      setCustomTotalInput('');
      setNotes('');
      setPaymentStatus('Paid');
      setSaleDate(getTodayKolkata());
    } catch (err: any) {
      setFormError(formatSaleError(err, 'Could not complete wholesale sale. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkPaid = async (sale: WholesaleSale) => {
    setUpdatingSaleId(sale.id);
    try {
      await onUpdatePaymentStatus(sale.id, 'Paid');
    } finally {
      setUpdatingSaleId(null);
    }
  };

  const openDeleteModal = (sale: WholesaleSale) => {
    setSaleToDelete(sale);
    setRestoreStockOnDelete(true);
    setDeleteError(null);
  };

  const closeDeleteModal = () => {
    if (deletingSale) return;
    setSaleToDelete(null);
    setDeleteError(null);
  };

  const handleConfirmDeleteSale = async () => {
    if (!saleToDelete) return;
    const targetSale = saleToDelete;
    setDeletingSale(true);
    setDeleteError(null);
    try {
      await onDeleteSale(targetSale.id, { restoreStock: restoreStockOnDelete });
      setLastResult((prev) =>
        prev && prev.billNumber === targetSale.billNumber ? null : prev
      );
      setSaleToDelete(null);
    } catch (err: unknown) {
      setDeleteError(
        formatSaleError(err, 'Could not delete wholesale bill. Please check your connection and try again.')
      );
    } finally {
      setDeletingSale(false);
    }
  };

  return (
    <div className="directory-page">
      <PageHeading
        title="Wholesale sales"
        detail={
          <span className="tabular-nums">
            {metrics.todayBills} today · {metrics.totalBills} bills · ₹{metrics.collectedAmount.toLocaleString('en-IN')} collected · ₹{metrics.pendingAmount.toLocaleString('en-IN')} pending
          </span>
        }
        actions={
          <button
            type="button"
            onClick={() => exportWholesaleSalesToCsv(filteredSales)}
            disabled={filteredSales.length === 0}
            className="action"
          >
            <Download size={16} strokeWidth={1.5} />
            <span>Export CSV</span>
          </button>
        }
      />

      {lastResult && (
        <section role="status" className="sheet-section">
          <div className="section-title">
            <h2 className="sheet-section-title">
              Bill {lastResult.billNumber} saved · ₹{lastResult.totalAmount.toLocaleString('en-IN')}
            </h2>
            <button type="button" onClick={() => setLastResult(null)} className="action action-subtle">
              Dismiss
            </button>
          </div>
          <p className="field-hint">
            {displayName(lastResult.technicianName)} · {lastResult.stockChanges.map(sc => `${sc.itemName}: -${sc.deducted} (${sc.newQuantity} left)`).join(' · ')}
          </p>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 sheet-section" style={{ borderTop: 0, paddingTop: 0 }}>
          <div className="section-title">
            <h2 className="sheet-section-title">1. Tap parts to add</h2>
            <p className="tabular-nums">{filteredParts.length} shown</p>
          </div>

          <SearchField
            label="Search spare parts"
            placeholder="Search membrane, spun filter, pump, bin..."
            value={partSearch}
            onChange={setPartSearch}
          />

          {availableCategories.length > 1 && (
            <div className="register-tabs" role="tablist" aria-label="Filter parts by category">
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'all'}
                onClick={() => setSelectedCategory('all')}
              >
                All parts
              </button>
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === cat}
                  onClick={() => setSelectedCategory(cat)}
                >
                  {INVENTORY_CATEGORY_LABELS[cat as keyof typeof INVENTORY_CATEGORY_LABELS] || cat}
                </button>
              ))}
            </div>
          )}

          {filteredParts.length === 0 ? (
            <EmptyState title="No matching spare parts">
              Try another search term or category filter.
            </EmptyState>
          ) : (
            <ul
              className="register-list max-h-[420px] overflow-y-auto"
              style={{ borderTop: '1px solid var(--color-rule)', borderBottom: '1px solid var(--color-rule)' }}
            >
              {filteredParts.map((item) => {
                const draftEntry = draftLines.find((l) => l.itemId === item.id);
                const selectedQty = draftEntry?.quantity || 0;
                const isOut = item.quantity <= 0;
                const meta = [
                  INVENTORY_CATEGORY_LABELS[item.category] || item.category,
                  item.storageLocation,
                  `List ₹${(item.sellingPrice || 0).toLocaleString('en-IN')}`,
                ].filter(Boolean).join(' · ');

                return (
                  <li key={item.id} className="register-row">
                    <div className="register-row-main">
                      <button
                        type="button"
                        disabled={isOut}
                        onClick={() => handleAddPart(item)}
                        className="register-row-title disabled:opacity-45"
                      >
                        {item.name}
                      </button>
                      <p className="register-row-meta tabular-nums">{meta}</p>
                    </div>
                    <div className="register-row-aside">
                      {isOut ? (
                        <span className="stamp-overdue">OUT</span>
                      ) : (
                        <span className="register-row-date">{item.quantity} left</span>
                      )}
                      {selectedQty > 0 && (
                        <strong className="text-[13px] font-bold text-[var(--color-accent)] tabular-nums">
                          ×{selectedQty} added
                        </strong>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <form onSubmit={handleSubmitSale} noValidate className="lg:col-span-5 sheet-section lg:border-t-0 lg:pt-0">
          <div className="section-title">
            <h2 className="sheet-section-title">2. Quick sale bill</h2>
            {draftLines.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDraftLines([]);
                  setUseCustomTotal(false);
                  setCustomTotalInput('');
                }}
                className="action action-subtle text-[var(--color-stamp-red)]"
              >
                Clear bill
              </button>
            )}
          </div>

          {formError && (
            <p ref={formErrorRef} role="alert" className="field-error">
              {formError}
            </p>
          )}

          <div className="grid gap-3">
            <div className="field">
              <label className="field">
                <span className="field-label">Technician / buyer name *</span>
                <input
                  ref={technicianInputRef}
                  type="text"
                  value={technicianName}
                  onChange={(e) => {
                    setTechnicianName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. Karthik, Mani RO Tech..."
                />
              </label>

              {recentTechnicians.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {recentTechnicians.map((tech) => (
                    <button
                      key={tech.name}
                      type="button"
                      onClick={() => {
                        setTechnicianName(tech.name);
                        if (tech.phone) setTechnicianPhone(tech.phone);
                      }}
                      className="action min-h-[44px] lg:min-h-[36px] text-[12px] px-2.5"
                    >
                      {displayName(tech.name)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_180px]">
              <label className="field">
                <span className="field-label">Phone <span className="field-optional">Optional</span></span>
                <input
                  type="tel"
                  value={technicianPhone}
                  onChange={(e) => setTechnicianPhone(e.target.value)}
                  placeholder="98421..."
                />
              </label>

              <label className="field">
                <span className="field-label">Sale date</span>
                <input
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                />
              </label>
            </div>
          </div>

          <section className="sheet-section">
            <div className="section-title">
              <span className="field-label">Selected parts ({totalUnitsInBill} units)</span>
              <span className="field-hint">Edit unit price or total</span>
            </div>

            {resolvedDraftItems.length === 0 ? (
              <p className="field-hint">Tap parts in the catalog to add them to this bill.</p>
            ) : (
              <ul
                className="register-list max-h-60 overflow-y-auto"
                style={{ borderTop: '1px solid var(--color-rule)', borderBottom: '1px solid var(--color-rule)' }}
              >
                {resolvedDraftItems.map(({ inv, quantity, unitPrice, lineTotal }) => (
                  <li key={inv.id} className="py-2.5 grid gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="register-row-title">{inv.name}</strong>
                        <p className="register-row-meta tabular-nums">
                          Stock: {inv.quantity} → {inv.quantity - quantity} left
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(inv.id)}
                        className="action action-subtle"
                        aria-label={`Remove ${inv.name}`}
                      >
                        <Trash2 size={15} strokeWidth={1.5} />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="quantity-stepper">
                        <button
                          type="button"
                          onClick={() => handleStepQuantity(inv.id, -1)}
                          aria-label={`Decrease ${inv.name}`}
                        >
                          <Minus size={14} strokeWidth={1.5} />
                        </button>
                        <output>{quantity}</output>
                        <button
                          type="button"
                          onClick={() => handleStepQuantity(inv.id, 1)}
                          disabled={quantity >= inv.quantity}
                          aria-label={`Increase ${inv.name}`}
                        >
                          <Plus size={14} strokeWidth={1.5} />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="field w-24">
                          <input
                            type="number"
                            aria-label={`Unit price for ${inv.name}`}
                            min={0}
                            step="1"
                            value={unitPrice}
                            onChange={(e) => handleSetLinePrice(inv.id, e.target.value)}
                          />
                        </label>
                        <strong className="text-[14px] font-bold text-[var(--color-ink)] tabular-nums min-w-[56px] text-right">
                          ₹{lineTotal.toLocaleString('en-IN')}
                        </strong>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="sheet-section">
            <div className="sheet-kv">
              <div className="sheet-kv-row">
                <span>Items subtotal</span>
                <strong>₹{calculatedSubtotal.toLocaleString('en-IN')}</strong>
              </div>
              <div className="sheet-kv-row">
                <span>Final bill total</span>
                <strong className="text-[17px]">₹{finalBillAmount.toLocaleString('en-IN')}</strong>
              </div>
            </div>

            <label className="field-check">
              <input
                type="checkbox"
                checked={useCustomTotal}
                onChange={(e) => handleToggleCustomTotal(e.target.checked)}
              />
              <span>Use custom price for this bill</span>
            </label>

            {useCustomTotal && (
              <label className="field">
                <span className="field-label">Custom bill total (₹)</span>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={customTotalInput}
                  onChange={(e) => setCustomTotalInput(e.target.value)}
                  placeholder="0"
                />
              </label>
            )}

            <div className="register-tabs" role="radiogroup" aria-label="Payment status">
              {(['Paid', 'Pending', 'Partial'] as PaymentStatus[]).map((status) => (
                <button
                  key={status}
                  type="button"
                  role="radio"
                  aria-checked={paymentStatus === status}
                  aria-selected={paymentStatus === status}
                  onClick={() => setPaymentStatus(status)}
                >
                  {status}
                </button>
              ))}
            </div>

            <label className="field">
              <span className="field-label">Note <span className="field-optional">Optional</span></span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. GPay / cash / site reference..."
                maxLength={500}
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="action action-primary w-full"
            >
              {submitting
                ? 'Saving bill...'
                : `Complete sale · ₹${finalBillAmount.toLocaleString('en-IN')}`}
            </button>
          </section>
        </form>
      </div>

      <section className="sheet-section">
        <div className="section-title">
          <h2 className="sheet-section-title">Recent wholesale bills</h2>
          <p className="tabular-nums">{filteredSales.length} shown</p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_180px]">
          <SearchField
            label="Search wholesale bills"
            placeholder="Technician, bill #, part..."
            value={ledgerSearch}
            onChange={setLedgerSearch}
          />
          <label className="field">
            <select
              aria-label="Filter bills by payment status"
              value={ledgerPaymentFilter}
              onChange={(e) => setLedgerPaymentFilter(e.target.value)}
            >
              <option value="all">All payments</option>
              <option value="Paid">Paid</option>
              <option value="Pending">Pending</option>
              <option value="Partial">Partial</option>
            </select>
          </label>
        </div>

        {filteredSales.length === 0 ? (
          <EmptyState title="No wholesale bills recorded">
            Use the quick sale form above to log your first technician dispatch.
          </EmptyState>
        ) : (
          <ul
            className="register-list bills-register"
            style={{ borderTop: '1px solid var(--color-rule)', borderBottom: '1px solid var(--color-rule)' }}
          >
            {filteredSales.map((sale) => (
              <li key={sale.id} className="register-row">
                <span className="register-row-id">{sale.billNumber}</span>
                <div className="register-row-main">
                  <strong className="register-row-title">{displayName(sale.technicianName)}</strong>
                  <p className="register-row-meta tabular-nums">
                    <span className="register-row-inline-id">{sale.billNumber} · </span>
                    {formatDisplayDate(sale.saleDate)}
                    {sale.technicianPhone ? ` · ${sale.technicianPhone}` : ''}
                  </p>
                  <p className="register-row-meta">
                    {sale.items.map((item) => `${item.quantity}× ${item.itemName}`).join(' · ')}
                    {sale.notes ? ` · ${sale.notes}` : ''}
                  </p>
                </div>
                <div className="register-row-aside">
                  <div className="grid justify-items-end gap-0.5">
                    <strong className="text-[15px] font-bold text-[var(--color-ink)] tabular-nums">
                      ₹{Number(sale.totalAmount).toLocaleString('en-IN')}
                    </strong>
                    {sale.isCustomTotal && (
                      <span className="field-hint tabular-nums">
                        List ₹{Number(sale.subtotal).toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                  <div className="register-row-footer">
                    {sale.paymentStatus !== 'Paid' ? (
                      <span className="stamp-overdue">{sale.paymentStatus}</span>
                    ) : (
                      <span className="field-hint">Paid</span>
                    )}
                    <div className="register-row-text-actions">
                      {sale.paymentStatus !== 'Paid' && (
                        <button
                          type="button"
                          disabled={updatingSaleId === sale.id}
                          onClick={() => handleMarkPaid(sale)}
                        >
                          {updatingSaleId === sale.id ? '...' : 'Mark paid'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openDeleteModal(sale)}
                        className="register-row-action-danger"
                        aria-label={`Delete bill ${sale.billNumber}`}
                      >
                        <Trash2 size={14} strokeWidth={1.5} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {saleToDelete && (
        <div
          className="sheet-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDeleteModal();
          }}
        >
          <div
            ref={deleteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-wholesale-bill-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape') closeDeleteModal();
            }}
            className="sheet sheet-compact"
          >
            <div className="sheet-header">
              <div className="sheet-header-text">
                <h3 id="delete-wholesale-bill-title">Delete wholesale bill</h3>
                <p>This action cannot be undone.</p>
              </div>
            </div>

            <div className="sheet-body">
              <p className="text-[14px] text-[var(--color-ink)] leading-relaxed">
                Delete bill <strong className="tabular-nums">{saleToDelete.billNumber}</strong> for{' '}
                <strong>{displayName(saleToDelete.technicianName)}</strong> (
                <span className="tabular-nums">{formatDisplayDate(saleToDelete.saleDate)}</span> ·{' '}
                <strong className="tabular-nums">
                  ₹{Number(saleToDelete.totalAmount).toLocaleString('en-IN')}
                </strong>
                )?
              </p>

              <label className="field-check">
                <input
                  type="checkbox"
                  checked={restoreStockOnDelete}
                  disabled={deletingSale}
                  onChange={(e) => setRestoreStockOnDelete(e.target.checked)}
                />
                <span>Restore billed parts back to inventory stock</span>
              </label>

              {deleteError && (
                <p role="alert" className="field-error">
                  {deleteError}
                </p>
              )}
            </div>

            <div className="sheet-footer">
              <button
                type="button"
                data-dialog-focus
                onClick={closeDeleteModal}
                disabled={deletingSale}
                className="action"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSale}
                disabled={deletingSale}
                className="action action-danger-solid"
              >
                {deletingSale ? 'Deleting...' : 'Delete bill'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
