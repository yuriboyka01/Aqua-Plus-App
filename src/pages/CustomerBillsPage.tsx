import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Minus, Plus, Trash2, UserCheck, X } from 'lucide-react';
import {
  AppSettings,
  Customer,
  CustomerBill,
  CustomerBillInput,
  CustomerBillLineItem,
  INVENTORY_CATEGORY_LABELS,
  InventoryItem,
  PaymentStatus,
  ServiceRecord,
} from '../types';
import type { CustomerBillResult, DeleteBillResult } from '../services/dbService';
import { getTodayKolkata, formatDisplayDate } from '../utils/dateUtils';
import { displayName } from '../utils/displayName';
import { exportCustomerBillsToCsv } from '../utils/csvExport';
import {
  type PrintableBillData,
  normalizeCustomerBill,
  normalizeServiceVisitBill,
} from '../utils/billGenerator';
import { EmptyState, PageHeading, SearchField } from '../components/OperationsUI';
import { useDialog } from '../components/useDialog';
import { BillPreviewModal } from '../components/BillPreviewModal';

export interface CustomerBillsPageProps {
  customers: Customer[];
  inventory: InventoryItem[];
  customerBills: CustomerBill[];
  serviceRecords: ServiceRecord[];
  settings: AppSettings;
  initialSearch?: string;
  preselectedCustomer?: Customer | null;
  onClearPreselectedCustomer?: () => void;
  onRecordBill: (bill: CustomerBillInput) => Promise<CustomerBillResult>;
  onUpdateBillPaymentStatus: (billId: string, status: PaymentStatus) => Promise<void>;
  onDeleteBill: (billId: string, options: { restoreStock: boolean }) => Promise<DeleteBillResult>;
  onUpdateServicePaymentStatus: (serviceRecordId: string, status: PaymentStatus) => Promise<void>;
  onOpenCustomerDetail?: (customer: Customer) => void;
}

interface DraftLine {
  key: string;
  itemType: 'part' | 'service' | 'custom';
  itemId?: string;
  itemName: string;
  category?: InventoryItem['category'];
  quantity: number;
  unitPrice: number;
}

type LedgerTab = 'standalone' | 'service_visits';

const QUICK_SERVICE_PRESETS = [
  { label: 'RO Service', price: 350 },
  { label: 'Installation', price: 600 },
  { label: 'TDS & Pressure Check', price: 250 },
] as const;

export const CustomerBillsPage: React.FC<CustomerBillsPageProps> = ({
  customers,
  inventory,
  customerBills,
  serviceRecords,
  settings,
  initialSearch = '',
  preselectedCustomer = null,
  onClearPreselectedCustomer,
  onRecordBill,
  onUpdateBillPaymentStatus,
  onDeleteBill,
  onUpdateServicePaymentStatus,
  onOpenCustomerDetail,
}) => {
  const today = getTodayKolkata();

  // Customer selection & walk-in form fields
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerPickerQuery, setCustomerPickerQuery] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [billDate, setBillDate] = useState(today);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [notes, setNotes] = useState('');

  // Catalog & custom service line builder
  const [partSearch, setPartSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showCustomLineBuilder, setShowCustomLineBuilder] = useState(false);
  const [customLineType, setCustomLineType] = useState<'service' | 'custom'>('service');
  const [customLineName, setCustomLineName] = useState('');
  const [customLineQty, setCustomLineQty] = useState('1');
  const [customLineRate, setCustomLineRate] = useState('');

  // Draft bill lines & custom total
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [useCustomTotal, setUseCustomTotal] = useState(false);
  const [customTotalInput, setCustomTotalInput] = useState('');

  // Submission & status
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    bill: CustomerBill;
    stockChanges: CustomerBillResult['stockChanges'];
  } | null>(null);

  const formErrorRef = useRef<HTMLParagraphElement>(null);
  const customerNameInputRef = useRef<HTMLInputElement>(null);
  const customLineSeqRef = useRef(0);

  // Ledger state
  const [ledgerTab, setLedgerTab] = useState<LedgerTab>('standalone');
  const [ledgerSearch, setLedgerSearch] = useState(initialSearch);
  const [ledgerPaymentFilter, setLedgerPaymentFilter] = useState<string>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Bill preview & delete confirmation modals
  const [previewBill, setPreviewBill] = useState<{
    data: PrintableBillData;
    customerCode?: string;
  } | null>(null);
  const [billToDelete, setBillToDelete] = useState<CustomerBill | null>(null);
  const [restoreStockOnDelete, setRestoreStockOnDelete] = useState(true);
  const [deletingBill, setDeletingBill] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  useDialog(deleteDialogRef, !!billToDelete);

  useEffect(() => {
    setLedgerSearch(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    if (formError) {
      formErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [formError]);

  useEffect(() => {
    if (!preselectedCustomer) return;
    setSelectedCustomer(preselectedCustomer);
    setCustomerName(preselectedCustomer.fullName);
    setCustomerPhone(preselectedCustomer.primaryPhone || '');
    setCustomerAddress(preselectedCustomer.address || '');
    setCustomerPickerQuery('');
    setFormError(null);
    onClearPreselectedCustomer?.();
  }, [preselectedCustomer, onClearPreselectedCustomer]);

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of customers) map.set(c.id, c);
    return map;
  }, [customers]);

  const inventoryMap = useMemo(() => {
    const map = new Map<string, InventoryItem>();
    for (const item of inventory) map.set(item.id, item);
    return map;
  }, [inventory]);

  const activeCustomers = useMemo(
    () => customers.filter((c) => c.status === 'active'),
    [customers]
  );

  const matchingCustomers = useMemo(() => {
    const q = customerPickerQuery.trim().toLowerCase();
    const list = q
      ? activeCustomers.filter((c) =>
          [c.fullName, c.primaryPhone, c.customerId, c.locality].some((v) =>
            v?.toLowerCase().includes(q)
          )
        )
      : activeCustomers;
    return list.slice(0, 6);
  }, [activeCustomers, customerPickerQuery]);

  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    inventory.forEach((i) => cats.add(i.category));
    return Array.from(cats);
  }, [inventory]);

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

  const resolvedDraftItems = useMemo(() => {
    return draftLines.map((line) => {
      const inv = line.itemType === 'part' && line.itemId ? inventoryMap.get(line.itemId) : undefined;
      const lineTotal = Math.max(0, line.quantity * (Number(line.unitPrice) || 0));
      return {
        ...line,
        inv,
        lineTotal,
      };
    });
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

  // KPI metrics across standalone customer bills
  const metrics = useMemo(() => {
    let todayBills = 0;
    let collectedAmount = 0;
    let pendingAmount = 0;

    for (const bill of customerBills) {
      if (bill.billDate === today) todayBills++;
      const amt = Number(bill.totalAmount) || 0;
      if (bill.paymentStatus === 'Paid') {
        collectedAmount += amt;
      } else {
        pendingAmount += amt;
      }
    }

    return {
      todayBills,
      totalBills: customerBills.length,
      collectedAmount,
      pendingAmount,
    };
  }, [customerBills, today]);

  const filteredBills = useMemo(() => {
    return customerBills.filter((bill) => {
      if (ledgerPaymentFilter !== 'all' && bill.paymentStatus !== ledgerPaymentFilter) {
        return false;
      }
      if (ledgerSearch.trim()) {
        const q = ledgerSearch.toLowerCase().trim();
        const matchesCustomer = bill.customerName.toLowerCase().includes(q);
        const matchesPhone = (bill.customerPhone || '').toLowerCase().includes(q);
        const matchesBill = bill.billNumber.toLowerCase().includes(q);
        const matchesItem = bill.items.some((it) => it.itemName.toLowerCase().includes(q));
        if (!matchesCustomer && !matchesPhone && !matchesBill && !matchesItem) return false;
      }
      return true;
    });
  }, [customerBills, ledgerPaymentFilter, ledgerSearch]);

  const filteredServiceRecords = useMemo(() => {
    return serviceRecords.filter((rec) => {
      if (ledgerPaymentFilter !== 'all' && rec.paymentStatus !== ledgerPaymentFilter) {
        return false;
      }
      if (ledgerSearch.trim()) {
        const q = ledgerSearch.toLowerCase().trim();
        const matchesCustomer = rec.customerName.toLowerCase().includes(q);
        const matchesPhone = (rec.customerPhone || '').toLowerCase().includes(q);
        const matchesBill = (rec.billNumber || '').toLowerCase().includes(q);
        const matchesCategory = rec.serviceCategory.toLowerCase().includes(q);
        const matchesWork = (rec.workPerformed || '').toLowerCase().includes(q);
        const matchesParts = (rec.filtersReplaced || '').toLowerCase().includes(q);
        if (
          !matchesCustomer &&
          !matchesPhone &&
          !matchesBill &&
          !matchesCategory &&
          !matchesWork &&
          !matchesParts
        ) {
          return false;
        }
      }
      return true;
    });
  }, [serviceRecords, ledgerPaymentFilter, ledgerSearch]);

  const handleSelectCustomer = (customer: Customer) => {
    setSelectedCustomer(customer);
    setCustomerName(customer.fullName);
    setCustomerPhone(customer.primaryPhone || '');
    setCustomerAddress(customer.address || '');
    setCustomerPickerQuery('');
    setFormError(null);
  };

  const handleClearCustomer = () => {
    setSelectedCustomer(null);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setCustomerPickerQuery('');
  };

  const handleAddPart = (item: InventoryItem) => {
    setFormError(null);
    setLastResult(null);
    if (item.quantity <= 0) {
      setFormError(`"${item.name}" is out of stock (0 left). Restock it in Inventory first.`);
      return;
    }

    const key = `part:${item.id}`;
    setDraftLines((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        if (existing.quantity >= item.quantity) {
          setFormError(`Only ${item.quantity} unit(s) of "${item.name}" available in stock.`);
          return prev;
        }
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key,
          itemType: 'part',
          itemId: item.id,
          itemName: item.name,
          category: item.category,
          quantity: 1,
          unitPrice: Math.max(0, Number(item.sellingPrice) || 0),
        },
      ];
    });
  };

  const handleAddCustomLine = (
    overrideName?: string,
    overrideRate?: number,
    overrideType?: 'service' | 'custom'
  ) => {
    setFormError(null);
    setLastResult(null);
    const name = (overrideName ?? customLineName).trim();
    const qty = overrideName ? 1 : parseInt(customLineQty, 10);
    const rate = overrideRate !== undefined ? overrideRate : parseFloat(customLineRate || '0');
    const type = overrideType ?? customLineType;

    if (!name) {
      setFormError('Enter a service or custom line description.');
      return;
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      setFormError(`Quantity for "${name}" must be at least 1.`);
      return;
    }
    if (Number.isNaN(rate) || rate < 0) {
      setFormError(`Enter a valid non-negative rate for "${name}".`);
      return;
    }

    customLineSeqRef.current += 1;
    const key = `${type}:${customLineSeqRef.current}`;
    setDraftLines((prev) => [
      ...prev,
      {
        key,
        itemType: type,
        itemName: name,
        quantity: qty,
        unitPrice: Math.max(0, rate),
      },
    ]);

    if (!overrideName) {
      setCustomLineName('');
      setCustomLineQty('1');
      setCustomLineRate('');
    }
  };

  const handleStepQuantity = (lineKey: string, delta: number) => {
    setFormError(null);
    setDraftLines((prev) => {
      const existing = prev.find((l) => l.key === lineKey);
      if (!existing) return prev;
      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((l) => l.key !== lineKey);
      }
      if (existing.itemType === 'part' && existing.itemId) {
        const inv = inventoryMap.get(existing.itemId);
        if (inv && nextQty > inv.quantity) {
          setFormError(`Only ${inv.quantity} unit(s) of "${inv.name}" available in stock.`);
          return prev;
        }
      }
      return prev.map((l) => (l.key === lineKey ? { ...l, quantity: nextQty } : l));
    });
  };

  const handleSetLinePrice = (lineKey: string, rawValue: string) => {
    const val = rawValue === '' ? 0 : Math.max(0, parseFloat(rawValue) || 0);
    setDraftLines((prev) =>
      prev.map((l) => (l.key === lineKey ? { ...l, unitPrice: val } : l))
    );
  };

  const handleRemoveLine = (lineKey: string) => {
    setDraftLines((prev) => prev.filter((l) => l.key !== lineKey));
  };

  const handleToggleCustomTotal = (enabled: boolean) => {
    setUseCustomTotal(enabled);
    if (enabled && !customTotalInput) {
      setCustomTotalInput(String(calculatedSubtotal));
    }
  };

  const handleSubmitBill = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLastResult(null);

    if (!customerName.trim()) {
      setFormError('Select a customer or enter a walk-in customer name.');
      customerNameInputRef.current?.focus();
      return;
    }
    if (!billDate) {
      setFormError('Select a valid bill date.');
      return;
    }
    if (resolvedDraftItems.length === 0) {
      setFormError('Add at least one spare part or service line to generate this bill.');
      return;
    }

    const lineItems: CustomerBillLineItem[] = resolvedDraftItems.map((entry) => {
      const line: CustomerBillLineItem = {
        itemType: entry.itemType,
        itemName: entry.itemName,
        quantity: entry.quantity,
        unitPrice: Math.max(0, Number(entry.unitPrice) || 0),
        lineTotal: entry.lineTotal,
      };
      if (entry.itemType === 'part' && entry.itemId) {
        line.itemId = entry.itemId;
      }
      if (entry.category) {
        line.category = entry.category;
      }
      return line;
    });

    const payload: CustomerBillInput = {
      billDate,
      customerId: selectedCustomer?.id,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || undefined,
      customerAddress: customerAddress.trim() || undefined,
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
      const res = await onRecordBill(payload);
      setLastResult({
        bill: res.bill,
        stockChanges: res.stockChanges,
      });
      setSelectedCustomer(null);
      setCustomerPickerQuery('');
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setDraftLines([]);
      setUseCustomTotal(false);
      setCustomTotalInput('');
      setNotes('');
      setPaymentStatus('Paid');
      setBillDate(getTodayKolkata());
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not save customer bill. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkBillPaid = async (bill: CustomerBill) => {
    setUpdatingId(bill.id);
    try {
      await onUpdateBillPaymentStatus(bill.id, 'Paid');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleMarkServicePaid = async (rec: ServiceRecord) => {
    setUpdatingId(rec.id);
    try {
      await onUpdateServicePaymentStatus(rec.id, 'Paid');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmDeleteBill = async () => {
    if (!billToDelete || deletingBill) return;
    setDeletingBill(true);
    setDeleteError(null);
    try {
      await onDeleteBill(billToDelete.id, { restoreStock: restoreStockOnDelete });
      if (lastResult?.bill.id === billToDelete.id) {
        setLastResult(null);
      }
      setBillToDelete(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Could not delete bill. Please try again.'
      );
    } finally {
      setDeletingBill(false);
    }
  };

  return (
    <div className="directory-page">
      <PageHeading
        title="Customer bills"
        detail={
          <span className="tabular-nums">
            {metrics.todayBills} today · {metrics.totalBills} bills · ₹{metrics.collectedAmount.toLocaleString('en-IN')} collected · ₹{metrics.pendingAmount.toLocaleString('en-IN')} pending
          </span>
        }
        actions={
          <button
            type="button"
            onClick={() => exportCustomerBillsToCsv(filteredBills)}
            disabled={filteredBills.length === 0}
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
              Bill {lastResult.bill.billNumber} saved · ₹{Number(lastResult.bill.totalAmount).toLocaleString('en-IN')}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="action action-primary"
                onClick={() =>
                  setPreviewBill({
                    data: normalizeCustomerBill(lastResult.bill),
                    customerCode: lastResult.bill.customerId
                      ? customerMap.get(lastResult.bill.customerId)?.customerId
                      : undefined,
                  })
                }
              >
                <FileText size={16} strokeWidth={1.5} />
                <span>View / Share PDF Bill</span>
              </button>
              <button
                type="button"
                onClick={() => setLastResult(null)}
                className="action action-subtle"
              >
                Dismiss
              </button>
            </div>
          </div>
          <p className="field-hint">
            {displayName(lastResult.bill.customerName)}
            {lastResult.stockChanges.length > 0
              ? ` · ${lastResult.stockChanges
                  .map((sc) => `${sc.itemName}: -${sc.deducted} (${sc.newQuantity} left)`)
                  .join(' · ')}`
              : ' · No stock deducted'}
          </p>
        </section>
      )}

      {/* 1. Build Customer Bill */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 sheet-section" style={{ borderTop: 0, paddingTop: 0 }}>
          <div className="section-title">
            <h2 className="sheet-section-title">1. Build customer bill</h2>
            <button
              type="button"
              className="action"
              onClick={() => setShowCustomLineBuilder((prev) => !prev)}
            >
              <Plus size={16} strokeWidth={1.5} />
              <span>+ Add service / custom line</span>
            </button>
          </div>

          {showCustomLineBuilder && (
            <div className="p-3 bg-[var(--color-sheet)] border border-[var(--color-rule-strong)] rounded-[3px] grid gap-3">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-[13px] font-bold text-[var(--color-ink)]">
                  Add service or custom charge (no stock change)
                </strong>
                <button
                  type="button"
                  className="action action-subtle"
                  onClick={() => setShowCustomLineBuilder(false)}
                >
                  Close
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_SERVICE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="action min-h-[44px] lg:min-h-[36px] text-[12px] px-2.5"
                    onClick={() => handleAddCustomLine(preset.label, preset.price, 'service')}
                  >
                    + {preset.label} (₹{preset.price})
                  </button>
                ))}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-[110px_minmax(0,1fr)]">
                <label className="field">
                  <span className="field-label">Type</span>
                  <select
                    value={customLineType}
                    onChange={(e) => setCustomLineType(e.target.value as 'service' | 'custom')}
                  >
                    <option value="service">Service</option>
                    <option value="custom">Custom</option>
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Item / service name</span>
                  <input
                    type="text"
                    value={customLineName}
                    onChange={(e) => setCustomLineName(e.target.value)}
                    placeholder="e.g. RO Service / Installation"
                    maxLength={120}
                  />
                </label>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-[100px_130px_auto] items-end">
                <label className="field">
                  <span className="field-label">Qty</span>
                  <input
                    type="number"
                    min={1}
                    step="1"
                    value={customLineQty}
                    onChange={(e) => setCustomLineQty(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Unit rate (₹)</span>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={customLineRate}
                    onChange={(e) => setCustomLineRate(e.target.value)}
                    placeholder="350"
                  />
                </label>
                <button
                  type="button"
                  className="action action-primary"
                  onClick={() => handleAddCustomLine()}
                >
                  <Plus size={16} strokeWidth={1.5} />
                  <span>Add line</span>
                </button>
              </div>
            </div>
          )}

          <div className="section-title">
            <h3 className="text-[14px] font-bold text-[var(--color-ink)]">Stock parts</h3>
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
              Try another search term, category filter, or add a service / custom line above.
            </EmptyState>
          ) : (
            <ul
              className="register-list max-h-[400px] overflow-y-auto"
              style={{
                borderTop: '1px solid var(--color-rule)',
                borderBottom: '1px solid var(--color-rule)',
              }}
            >
              {filteredParts.map((item) => {
                const draftEntry = draftLines.find(
                  (l) => l.itemType === 'part' && l.itemId === item.id
                );
                const selectedQty = draftEntry?.quantity || 0;
                const isOut = item.quantity <= 0;
                const meta = [
                  INVENTORY_CATEGORY_LABELS[item.category] || item.category,
                  item.storageLocation,
                  `List ₹${(item.sellingPrice || 0).toLocaleString('en-IN')}`,
                ]
                  .filter(Boolean)
                  .join(' · ');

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

        <form
          onSubmit={handleSubmitBill}
          noValidate
          className="lg:col-span-5 sheet-section lg:border-t-0 lg:pt-0"
        >
          <div className="section-title">
            <h2 className="sheet-section-title">Customer &amp; bill details</h2>
            {(draftLines.length > 0 || selectedCustomer || customerName) && (
              <button
                type="button"
                onClick={() => {
                  handleClearCustomer();
                  setDraftLines([]);
                  setUseCustomTotal(false);
                  setCustomTotalInput('');
                  setNotes('');
                  setFormError(null);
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

          {/* Customer Selector or Walk-in */}
          <div className="grid gap-3">
            {selectedCustomer ? (
              <div className="flex items-center justify-between gap-2 p-2.5 bg-[var(--color-accent-tint)] border border-[var(--color-accent)] rounded-[3px]">
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-[var(--color-ink)] flex items-center gap-1.5">
                    <UserCheck size={15} strokeWidth={1.5} className="text-[var(--color-accent)] shrink-0" />
                    <span className="truncate">{displayName(selectedCustomer.fullName)}</span>
                    <span className="text-[12px] font-normal text-[var(--color-ink-muted)] tabular-nums">
                      ({selectedCustomer.customerId})
                    </span>
                  </p>
                  <p className="text-[12px] text-[var(--color-ink-muted)] truncate tabular-nums">
                    {[selectedCustomer.locality, selectedCustomer.primaryPhone]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClearCustomer}
                  className="action min-h-[44px] lg:min-h-[36px] text-[12px] px-2.5 shrink-0"
                >
                  <X size={14} strokeWidth={1.5} />
                  <span>Clear / Walk-in</span>
                </button>
              </div>
            ) : (
              activeCustomers.length > 0 && (
                <div className="grid gap-1.5">
                  <SearchField
                    label="Quick-pick existing customer"
                    placeholder="Pick customer by name, phone, ID..."
                    value={customerPickerQuery}
                    onChange={setCustomerPickerQuery}
                  />
                  {matchingCustomers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {matchingCustomers.map((cust) => (
                        <button
                          key={cust.id}
                          type="button"
                          onClick={() => handleSelectCustomer(cust)}
                          className="action min-h-[44px] lg:min-h-[36px] text-[12px] px-2.5"
                        >
                          {displayName(cust.fullName)} · {cust.customerId}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            )}

            <label className="field">
              <span className="field-label">Customer name *</span>
              <input
                ref={customerNameInputRef}
                type="text"
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  if (selectedCustomer && e.target.value !== selectedCustomer.fullName) {
                    setSelectedCustomer(null);
                  }
                  if (formError) setFormError(null);
                }}
                placeholder="Select above or enter walk-in name..."
                maxLength={120}
              />
            </label>

            <div className="field-row">
              <label className="field">
                <span className="field-label">
                  Phone <span className="field-optional">Optional</span>
                </span>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="98421..."
                  maxLength={20}
                />
              </label>

              <label className="field">
                <span className="field-label">Bill date</span>
                <input
                  type="date"
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                />
              </label>
            </div>

            <label className="field">
              <span className="field-label">
                Address <span className="field-optional">Optional</span>
              </span>
              <input
                type="text"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder="Street, area, Madurai..."
                maxLength={300}
              />
            </label>
          </div>

          {/* Draft Lines */}
          <section className="sheet-section">
            <div className="section-title">
              <span className="field-label">Draft lines ({totalUnitsInBill} units)</span>
              <span className="field-hint">Edit qty or unit rate</span>
            </div>

            {resolvedDraftItems.length === 0 ? (
              <p className="field-hint">
                Tap stock parts or use &ldquo;+ Add service / custom line&rdquo; to build this bill.
              </p>
            ) : (
              <ul
                className="register-list max-h-64 overflow-y-auto"
                style={{
                  borderTop: '1px solid var(--color-rule)',
                  borderBottom: '1px solid var(--color-rule)',
                }}
              >
                {resolvedDraftItems.map((entry) => (
                  <li key={entry.key} className="py-2.5 grid gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="register-row-title">{entry.itemName}</strong>
                        <p className="register-row-meta tabular-nums">
                          {entry.itemType === 'part' && entry.inv
                            ? `Part · Stock: ${entry.inv.quantity} → ${entry.inv.quantity - entry.quantity} left`
                            : `${entry.itemType === 'service' ? 'Service' : 'Custom'} · No stock deduction`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(entry.key)}
                        className="action action-subtle"
                        aria-label={`Remove ${entry.itemName}`}
                      >
                        <Trash2 size={15} strokeWidth={1.5} />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="quantity-stepper">
                        <button
                          type="button"
                          onClick={() => handleStepQuantity(entry.key, -1)}
                          aria-label={`Decrease ${entry.itemName}`}
                        >
                          <Minus size={14} strokeWidth={1.5} />
                        </button>
                        <output>{entry.quantity}</output>
                        <button
                          type="button"
                          onClick={() => handleStepQuantity(entry.key, 1)}
                          disabled={
                            entry.itemType === 'part' &&
                            Boolean(entry.inv) &&
                            entry.quantity >= (entry.inv?.quantity ?? 0)
                          }
                          aria-label={`Increase ${entry.itemName}`}
                        >
                          <Plus size={14} strokeWidth={1.5} />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="field w-24">
                          <input
                            type="number"
                            aria-label={`Unit price for ${entry.itemName}`}
                            min={0}
                            step="1"
                            value={entry.unitPrice}
                            onChange={(e) => handleSetLinePrice(entry.key, e.target.value)}
                          />
                        </label>
                        <strong className="text-[14px] font-bold text-[var(--color-ink)] tabular-nums min-w-[56px] text-right">
                          ₹{entry.lineTotal.toLocaleString('en-IN')}
                        </strong>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Totals, Payment & Submit */}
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
                  onClick={() => setPaymentStatus(status)}
                >
                  {status}
                </button>
              ))}
            </div>

            <label className="field">
              <span className="field-label">
                Notes <span className="field-optional">Optional</span>
              </span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. GPay / cash / warranty note..."
                maxLength={500}
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="action action-primary w-full"
            >
              {submitting
                ? 'Generating bill...'
                : `Generate bill · ₹${finalBillAmount.toLocaleString('en-IN')}`}
            </button>
          </section>
        </form>
      </div>

      {/* 2. Bills Ledger */}
      <section className="sheet-section">
        <div className="section-title">
          <h2 className="sheet-section-title">2. Bills ledger</h2>
          <p className="tabular-nums">
            {ledgerTab === 'standalone'
              ? `${filteredBills.length} shown`
              : `${filteredServiceRecords.length} shown`}
          </p>
        </div>

        <div className="register-tabs" role="tablist" aria-label="Bill ledger type">
          <button
            type="button"
            role="tab"
            aria-selected={ledgerTab === 'standalone'}
            onClick={() => setLedgerTab('standalone')}
          >
            <span>Standalone bills</span>
            <small>{customerBills.length}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={ledgerTab === 'service_visits'}
            onClick={() => setLedgerTab('service_visits')}
          >
            <span>Service visit bills</span>
            <small>{serviceRecords.length}</small>
          </button>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_180px]">
          <SearchField
            label="Search bills"
            placeholder={
              ledgerTab === 'standalone'
                ? 'Customer, phone, bill #, item...'
                : 'Customer, phone, bill #, work, parts...'
            }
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

        {ledgerTab === 'standalone' ? (
          filteredBills.length === 0 ? (
            <EmptyState title="No customer bills found">
              {customerBills.length === 0
                ? 'Use the builder above to generate your first customer counter bill.'
                : 'Try adjusting your search or payment filter.'}
            </EmptyState>
          ) : (
            <ul
              className="register-list bills-register"
              style={{
                borderTop: '1px solid var(--color-rule)',
                borderBottom: '1px solid var(--color-rule)',
              }}
            >
              {filteredBills.map((bill) => {
                const linkedCustomer = bill.customerId
                  ? customerMap.get(bill.customerId)
                  : undefined;
                const name = displayName(bill.customerName);
                return (
                  <li key={bill.id} className="register-row">
                    <span className="register-row-id">{bill.billNumber}</span>
                    <div className="register-row-main">
                      {linkedCustomer && onOpenCustomerDetail ? (
                        <button
                          type="button"
                          className="register-row-title"
                          onClick={() => onOpenCustomerDetail(linkedCustomer)}
                        >
                          {name}
                        </button>
                      ) : (
                        <strong className="register-row-title">{name}</strong>
                      )}
                      <p className="register-row-meta tabular-nums">
                        <span className="register-row-inline-id">{bill.billNumber} · </span>
                        {formatDisplayDate(bill.billDate)}
                        {bill.customerPhone ? ` · ${bill.customerPhone}` : ''}
                      </p>
                      <p className="register-row-meta">
                        {bill.items
                          .map((item) => `${item.quantity}× ${item.itemName}`)
                          .join(' · ')}
                        {bill.notes ? ` · ${bill.notes}` : ''}
                      </p>
                    </div>
                    <div className="register-row-aside">
                      <div className="grid justify-items-end gap-0.5">
                        <strong className="text-[15px] font-bold text-[var(--color-ink)] tabular-nums">
                          ₹{Number(bill.totalAmount).toLocaleString('en-IN')}
                        </strong>
                        {bill.isCustomTotal && (
                          <span className="field-hint tabular-nums">
                            List ₹{Number(bill.subtotal).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                      <div className="register-row-footer">
                        {bill.paymentStatus !== 'Paid' ? (
                          <span className="stamp-overdue">{bill.paymentStatus}</span>
                        ) : (
                          <span className="field-hint">Paid</span>
                        )}
                        <div className="register-row-text-actions">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewBill({
                                data: normalizeCustomerBill(bill),
                                customerCode: linkedCustomer?.customerId,
                              })
                            }
                          >
                            Bill / PDF
                          </button>
                          {bill.paymentStatus !== 'Paid' && (
                            <button
                              type="button"
                              disabled={updatingId === bill.id}
                              onClick={() => void handleMarkBillPaid(bill)}
                            >
                              {updatingId === bill.id ? '...' : 'Mark paid'}
                            </button>
                          )}
                          <button
                            type="button"
                            className="register-row-action-danger"
                            onClick={() => {
                              setDeleteError(null);
                              setRestoreStockOnDelete(true);
                              setBillToDelete(bill);
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : filteredServiceRecords.length === 0 ? (
          <EmptyState title="No service visit bills found">
            {serviceRecords.length === 0
              ? 'Logged service visits will automatically appear here as printable bills.'
              : 'Try adjusting your search or payment filter.'}
          </EmptyState>
        ) : (
          <ul
            className="register-list bills-register"
            style={{
              borderTop: '1px solid var(--color-rule)',
              borderBottom: '1px solid var(--color-rule)',
            }}
          >
            {filteredServiceRecords.map((rec) => {
              const linkedCustomer = customerMap.get(rec.customerId);
              const normalized = normalizeServiceVisitBill(rec);
              const name = displayName(rec.customerName);
              return (
                <li key={rec.id} className="register-row">
                  <span className="register-row-id">{normalized.billNumber}</span>
                  <div className="register-row-main">
                    {linkedCustomer && onOpenCustomerDetail ? (
                      <button
                        type="button"
                        className="register-row-title"
                        onClick={() => onOpenCustomerDetail(linkedCustomer)}
                      >
                        {name}
                      </button>
                    ) : (
                      <strong className="register-row-title">{name}</strong>
                    )}
                    <p className="register-row-meta tabular-nums">
                      <span className="register-row-inline-id">{normalized.billNumber} · </span>
                      {formatDisplayDate(rec.serviceDate)} · {rec.serviceCategory}
                    </p>
                    {(rec.workPerformed || rec.filtersReplaced) && (
                      <p className="register-row-meta">
                        {[rec.workPerformed, rec.filtersReplaced ? `Parts: ${rec.filtersReplaced}` : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="register-row-aside">
                    <div className="grid justify-items-end gap-0.5">
                      <strong className="text-[15px] font-bold text-[var(--color-ink)] tabular-nums">
                        ₹{Number(rec.totalAmount).toLocaleString('en-IN')}
                      </strong>
                    </div>
                    <div className="register-row-footer">
                      {rec.paymentStatus !== 'Paid' ? (
                        <span className="stamp-overdue">{rec.paymentStatus}</span>
                      ) : (
                        <span className="field-hint">Paid</span>
                      )}
                      <div className="register-row-text-actions">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewBill({
                              data: normalized,
                              customerCode: linkedCustomer?.customerId,
                            })
                          }
                        >
                          Bill / PDF
                        </button>
                        {rec.paymentStatus !== 'Paid' && (
                          <button
                            type="button"
                            disabled={updatingId === rec.id}
                            onClick={() => void handleMarkServicePaid(rec)}
                          >
                            {updatingId === rec.id ? '...' : 'Mark paid'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Delete Customer Bill Confirmation Modal */}
      {billToDelete && (
        <div
          className="sheet-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingBill) setBillToDelete(null);
          }}
        >
          <div
            ref={deleteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-customer-bill-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !deletingBill) setBillToDelete(null);
            }}
            className="sheet sheet-compact"
          >
            <div className="sheet-header">
              <div className="sheet-header-text">
                <h3 id="delete-customer-bill-title">Delete customer bill</h3>
                <p className="tabular-nums">
                  {billToDelete.billNumber} · {formatDisplayDate(billToDelete.billDate)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close delete dialog"
                onClick={() => setBillToDelete(null)}
                disabled={deletingBill}
                className="sheet-close"
              >
                <X size={20} strokeWidth={1.5} />
              </button>
            </div>

            <div className="sheet-body">
              <p className="text-[14px] text-[var(--color-ink)] leading-relaxed">
                Delete bill <strong>{billToDelete.billNumber}</strong> for{' '}
                <strong>{displayName(billToDelete.customerName)}</strong> (₹
                {Number(billToDelete.totalAmount).toLocaleString('en-IN')})? This cannot be undone.
              </p>

              <label className="field-check">
                <input
                  type="checkbox"
                  checked={restoreStockOnDelete}
                  onChange={(e) => setRestoreStockOnDelete(e.target.checked)}
                  disabled={deletingBill}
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
                onClick={() => setBillToDelete(null)}
                disabled={deletingBill}
                className="action"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteBill}
                disabled={deletingBill}
                className="action action-danger-solid"
              >
                {deletingBill ? 'Deleting...' : 'Delete bill'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable / PDF / WhatsApp Bill Preview */}
      <BillPreviewModal
        isOpen={Boolean(previewBill)}
        onClose={() => setPreviewBill(null)}
        billData={previewBill?.data ?? null}
        settings={settings}
        customerCode={previewBill?.customerCode}
      />
    </div>
  );
};

export default CustomerBillsPage;
