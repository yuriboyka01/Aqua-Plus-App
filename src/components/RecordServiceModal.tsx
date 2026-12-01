import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Check,
  CheckCircle2,
  AlertCircle,
  Search,
  ChevronDown,
} from 'lucide-react';
import { Customer, ServiceCategory, PaymentStatus, ServiceRecord, InventoryItem } from '../types';
import { DEFAULT_SERVICE_CATEGORIES } from '../lib/constants';
import { calculateNextReminderDate, formatDisplayDate, getTodayKolkata } from '../utils/dateUtils';

interface RecordServiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  customers: Customer[];
  preselectedCustomer?: Customer | null;
  inventory?: InventoryItem[];
  onSave: (
    recordData: Omit<ServiceRecord, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
    customer: Customer,
    usedParts?: { itemId: string; quantity: number }[]
  ) => Promise<void>;
}

export const RecordServiceModal: React.FC<RecordServiceModalProps> = ({
  isOpen,
  onClose,
  customers,
  preselectedCustomer,
  inventory = [],
  onSave,
}) => {
  const today = getTodayKolkata();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const workRef = useRef<HTMLTextAreaElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const [savedRecord, setSavedRecord] = useState<{ customerName: string; reminderDate: string } | null>(null);

  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [serviceDate, setServiceDate] = useState(today);
  const [serviceCategory, setServiceCategory] = useState<ServiceCategory>('Routine Filter Change');
  const [problemReported, setProblemReported] = useState('');
  const [workPerformed, setWorkPerformed] = useState('');
  const [filtersReplaced, setFiltersReplaced] = useState('');
  const [serviceCharge, setServiceCharge] = useState<number>(350);
  const [partsCharge, setPartsCharge] = useState<number>(600);
  const [totalAmount, setTotalAmount] = useState<number>(950);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [inletTds, setInletTds] = useState<string>('');
  const [outputTds, setOutputTds] = useState<string>('');
  const [pumpPressure, setPumpPressure] = useState<string>('');
  const [intervalDays, setIntervalDays] = useState<number>(90);
  const [isDateOverridden, setIsDateOverridden] = useState<boolean>(false);
  const [manualOverrideDate, setManualOverrideDate] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [usedParts, setUsedParts] = useState<{ itemId: string; quantity: number }[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const filteredCustomers = useMemo(() => {
    if (!customerSearch.trim()) return customers;
    const q = customerSearch.toLowerCase().trim();
    return customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.primaryPhone.includes(q) ||
        c.customerId.toLowerCase().includes(q) ||
        (c.locality || '').toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const tdsReductionPercent = useMemo(() => {
    const inVal = parseFloat(inletTds);
    const outVal = parseFloat(outputTds);
    if (!isNaN(inVal) && !isNaN(outVal) && inVal > 0 && inVal >= outVal) {
      return Math.round(((inVal - outVal) / inVal) * 100);
    }
    return null;
  }, [inletTds, outputTds]);

  useEffect(() => {
    if (!isOpen) return;
    setSavedRecord(null);
    setServiceDate(getTodayKolkata());
    setServiceCategory('Routine Filter Change');
    setProblemReported('');
    setWorkPerformed('');
    setFiltersReplaced('');
    setServiceCharge(350);
    setPartsCharge(600);
    setPaymentStatus('Paid');
    setInletTds('');
    setOutputTds('');
    setPumpPressure('');
    setIsDateOverridden(false);
    setManualOverrideDate('');
    setUsedParts([]);
    setCustomerSearch('');
    setSelectedCustomerId('');
    setValidationError(null);
    titleRef.current?.focus();
  }, [isOpen]);

  const activeCustomer = preselectedCustomer || customers.find((customer) => customer.id === selectedCustomerId);
  const customerIntervalDays = activeCustomer?.defaultIntervalDays;

  useEffect(() => {
    if (validationError) errorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [validationError]);

  // Adjust interval when category changes
  useEffect(() => {
    const catConfig = DEFAULT_SERVICE_CATEGORIES.find((c) => c.category === serviceCategory);
    if (catConfig) {
      if (customerIntervalDays) {
        setIntervalDays(customerIntervalDays);
      } else {
        setIntervalDays(catConfig.defaultDays);
      }
    }
  }, [serviceCategory, customerIntervalDays, selectedCustomerId, preselectedCustomer?.id]);

  // Auto calculate total collected
  useEffect(() => {
    setTotalAmount(Number(serviceCharge || 0) + Number(partsCharge || 0));
  }, [serviceCharge, partsCharge]);

  if (!isOpen) return null;

  const calculatedNextDate = calculateNextReminderDate(serviceDate, intervalDays);
  const finalNextReminderDate = isDateOverridden && manualOverrideDate ? manualOverrideDate : calculatedNextDate;

  const appendPartName = (name: string) => {
    setFiltersReplaced((previous) => {
      if (previous.split(',').some((part) => part.trim() === name)) return previous;
      return previous ? `${previous}, ${name}` : name;
    });
  };

  const handleSelectInventoryPart = (invItem: InventoryItem) => {
    const existing = usedParts.find((p) => p.itemId === invItem.id);
    if (existing && existing.quantity >= invItem.quantity) return;
    appendPartName(invItem.name);
    setUsedParts((prev) => {
      const current = prev.find((p) => p.itemId === invItem.id);
      if (current) {
        return prev.map((p) => (p.itemId === invItem.id ? { ...p, quantity: p.quantity + 1 } : p));
      }
      return [...prev, { itemId: invItem.id, quantity: 1 }];
    });
    if (invItem.sellingPrice > 0) {
      setPartsCharge((prev) => Math.max(0, (Number(prev) || 0) + invItem.sellingPrice));
    }
  };

  const handleDecrementInventoryPart = (invItem: InventoryItem) => {
    const existing = usedParts.find((p) => p.itemId === invItem.id);
    if (!existing) return;
    setUsedParts((prev) =>
      existing.quantity <= 1
        ? prev.filter((p) => p.itemId !== invItem.id)
        : prev.map((p) => (p.itemId === invItem.id ? { ...p, quantity: p.quantity - 1 } : p))
    );
    if (invItem.sellingPrice > 0) {
      setPartsCharge((prev) => Math.max(0, (Number(prev) || 0) - invItem.sellingPrice));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setValidationError(null);
    if (!activeCustomer) {
      setValidationError('Please select a customer for this service visit.');
      return;
    }
    if (!workPerformed.trim()) {
      setValidationError('Describe the work done before saving.');
      workRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      // Assemble technician findings
      const findingsList: string[] = [];
      const readings = [
        inletTds.trim() && `Inlet TDS: ${inletTds.trim()} ppm`,
        outputTds.trim() && `Output TDS: ${outputTds.trim()} ppm`,
      ].filter(Boolean);
      if (readings.length) findingsList.push(readings.join(', '));
      if (pumpPressure.trim()) findingsList.push(`Pump Pressure: ${pumpPressure.trim()} PSI`);

      await onSave(
        {
          customerId: activeCustomer.id,
          customerName: activeCustomer.fullName,
          customerPhone: activeCustomer.primaryPhone,
          customerAddress: activeCustomer.address,
          serviceDate,
          serviceCategory,
          problemReported: problemReported.trim() || undefined,
          workPerformed: workPerformed.trim(),
          filtersReplaced: filtersReplaced.trim() || undefined,
          serviceCharge: Number(serviceCharge) || 0,
          partsCharge: Number(partsCharge) || 0,
          totalAmount: Number(totalAmount) || 0,
          paymentStatus,
          technicianNotes: findingsList.length > 0 ? findingsList.join(' · ') : undefined,
          recommendedIntervalDays: Number(intervalDays) || 90,
          calculatedNextReminderDate: calculatedNextDate,
          nextReminderDate: finalNextReminderDate,
          isDateOverridden,
        },
        activeCustomer,
        usedParts
      );
      setSavedRecord({ customerName: activeCustomer.fullName, reminderDate: finalNextReminderDate });
    } catch (err: any) {
      console.error(err);
      setValidationError(err?.message || 'Failed to save service record. Please check details and retry.');
    } finally {
      setSubmitting(false);
    }
  };

  
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C231F]/65 backdrop-blur-xs sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="log-visit-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !submitting) onClose();
        }}
        className="relative flex h-dvh w-full max-w-2xl flex-col overflow-hidden bg-[#FAF8F3] shadow-2xl sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl sm:border sm:border-[#DDD6C5]"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#1C3E37] bg-[#0C231F] px-4 py-3 text-[#FAF8F3] sm:px-6">
          <div className="min-w-0">
            <h2 id="log-visit-title" ref={titleRef} tabIndex={-1} className="font-editorial text-2xl font-bold tracking-tight">Log visit</h2>
            {preselectedCustomer && <p className="break-words text-sm text-[#B4CBC3]">{preselectedCustomer.fullName} · {preselectedCustomer.customerId}</p>}
          </div>
          <button
            type="button"
            aria-label="Close log visit"
            onClick={onClose}
            disabled={submitting}
            className="grid size-11 shrink-0 place-items-center rounded-lg text-[#B4CBC3] hover:bg-[#174238] hover:text-[#FAF8F3] disabled:opacity-50"
          >
            <X className="size-5" />
          </button>
        </header>

        {savedRecord ? (
          <div role="status" aria-live="polite" className="flex-1 overflow-y-auto p-6 sm:p-10 flex items-center justify-center">
            <div className="max-w-md w-full text-center space-y-5">
              <div className="mx-auto w-16 h-16 rounded-full bg-[#EBF7F2] border border-[#C6EAD8] flex items-center justify-center text-[#165B50]">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-2">
                <h3 className="font-editorial text-2xl font-bold text-[#163830]">Service visit recorded</h3>
                <p className="text-sm text-[#5C6E67]">
                  The visit for <strong className="text-[#1B2421]">{savedRecord.customerName}</strong> has been saved.
                </p>
              </div>
              <div className="bg-[#EBF7F2] border border-[#C6EAD8] rounded-xl p-4">
                <span className="block text-xs text-[#165B50]">Next maintenance reminder</span>
                <strong className="block mt-1 font-mono-data text-lg text-[#163830]">
                  {formatDisplayDate(savedRecord.reminderDate)}
                </strong>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-11 px-7 py-3 bg-[#163830] hover:bg-[#0E2822] text-[#FAF8F3] font-bold text-sm rounded-lg shadow-sm transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
        <form
          onSubmit={handleSubmit}
          onInvalidCapture={(event) => {
            const details = event.target instanceof HTMLElement ? event.target.closest('details') : null;
            if (details) details.open = true;
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 text-sm text-[#1B2421] sm:p-6">
            {validationError && (
              <div role="alert" ref={errorRef} className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span className="font-semibold">{validationError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setValidationError(null)}
                  className="text-[11px] font-bold text-rose-800 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {!preselectedCustomer && (
              <section className="space-y-2 rounded-xl border border-[#E5DEC9] bg-white p-4">
                <label htmlFor="visit-customer" className="block font-bold">Customer</label>
                <div className="relative">
                  <Search aria-hidden="true" className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#5C6E67]" />
                  <input
                    type="search"
                    aria-label="Search customers"
                    value={customerSearch}
                    onChange={(event) => {
                      setCustomerSearch(event.target.value);
                      setSelectedCustomerId('');
                    }}
                    placeholder="Search by name, phone, or locality"
                    className="min-h-11 w-full rounded-lg border border-[#DDD6C5] bg-[#FAF8F3] pr-3 pl-9"
                  />
                </div>
                <select
                  id="visit-customer"
                  value={selectedCustomerId}
                  onChange={(event) => setSelectedCustomerId(event.target.value)}
                  className="min-h-11 w-full rounded-lg border border-[#DDD6C5] bg-[#FAF8F3] px-3"
                  required
                >
                  <option value="">{filteredCustomers.length ? 'Choose a customer' : 'No matching customers'}</option>
                  {filteredCustomers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.fullName} ({customer.customerId}){customer.locality ? ` · ${customer.locality}` : ''}
                    </option>
                  ))}
                </select>
              </section>
            )}

            <section className="space-y-2.5 rounded-xl border border-[#E5DEC9] bg-white p-3.5 sm:p-4">
              <div>
                <h3 className="font-editorial text-lg font-bold text-[#163830]">Work & parts</h3>
                <p className="text-xs text-[#5C6E67]">{serviceCategory} · {formatDisplayDate(serviceDate)}</p>
              </div>
              <div>
                <label htmlFor="visit-work" className="mb-1 block font-semibold">
                  Work done
                </label>
                <textarea
                  id="visit-work"
                  ref={workRef}
                  rows={2}
                  value={workPerformed}
                  onChange={(e) => setWorkPerformed(e.target.value)}
                  placeholder="e.g. Replaced spun filter and cleaned housing"
                  className="w-full px-3 py-2 bg-[#FAF8F3] border border-[#DDD6C5] rounded-md focus:border-[#163830] text-[#1B2421]"
                  required
                />
              </div>

              <div>
                <label htmlFor="visit-parts" className="mb-1 block font-semibold">
                  Parts replaced
                </label>
                <input
                  id="visit-parts"
                  type="text"
                  value={filtersReplaced}
                  onChange={(e) => setFiltersReplaced(e.target.value)}
                  placeholder="e.g. 5-Micron Spun PP, Pre-Carbon 10 inch, FR 450"
                  className="w-full px-3 py-2 bg-[#FAF8F3] border border-[#DDD6C5] rounded-md text-[#1B2421]"
                />

                {/* Store Inventory Spare Parts Picker */}
                {inventory.length > 0 && (
                  <div className="pt-2 border-t border-[#DDD6C5]/60 mt-2 space-y-1.5">
                    <span className="text-[10px] font-semibold text-[#0C231F] block">
                      Add from stock
                    </span>
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1 bg-[#FAF8F3] rounded border border-[#DDD6C5]">
                      {inventory.map((inv) => {
                        const isUsed = usedParts.some((p) => p.itemId === inv.id);
                        const usedQty = usedParts.find((p) => p.itemId === inv.id)?.quantity || 0;
                        const atStockCap = usedQty >= inv.quantity;
                        return (
                          <div key={inv.id} className="inline-flex items-center">
                            <button
                              type="button"
                              onClick={() => handleSelectInventoryPart(inv)}
                              disabled={inv.quantity <= 0 || atStockCap}
                              className={`min-h-11 px-2.5 py-1 text-xs border transition-colors flex items-center gap-1 ${
                                isUsed ? 'rounded-l bg-[#163830] text-[#FAF8F3] border-[#163830]' : 'rounded'
                              } ${
                                !isUsed && inv.quantity <= 0
                                  ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                                  : !isUsed
                                    ? 'bg-white hover:bg-[#FAF8F3] text-[#1F2421] border-[#DDD6C5]'
                                    : ''
                              } ${atStockCap && isUsed ? 'opacity-90' : ''}`}
                              title={`Available: ${inv.quantity} in stock`}
                            >
                              <span>{inv.name}</span>
                              <span className="font-mono text-[10px] text-[#C25E00] font-bold">₹{inv.sellingPrice}</span>
                              {isUsed && (
                                <span className="ml-1 px-1 py-0.2 bg-[#7EE787] text-[#0C231F] rounded-full text-[9px] font-bold">
                                  ×{usedQty}
                                </span>
                              )}
                            </button>
                            {isUsed && (
                              <button
                                type="button"
                                onClick={() => handleDecrementInventoryPart(inv)}
                                aria-label={`Remove one ${inv.name}`}
                                title="Remove one unit"
                                className="min-h-11 min-w-9 px-1.5 py-1 text-xs font-bold bg-[#0E2822] hover:bg-rose-700 text-[#FAF8F3] border border-l-0 border-[#163830] rounded-r transition-colors"
                              >
                                −
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <details className="mt-1">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-xs font-semibold text-[#163830] [&::-webkit-details-marker]:hidden">
                    Insert a common part name <ChevronDown aria-hidden="true" className="size-4" />
                  </summary>
                  <div className="flex flex-wrap gap-1.5">
                    {['5µ Spun Filter', 'Carbon Block', 'TFC RO Membrane', 'Post-Carbon / Mineral', 'Flow Restrictor 450', 'Booster Pump SMPS'].map((part) => (
                      <button type="button" key={part} onClick={() => appendPartName(part)}
                        className="min-h-11 rounded-lg border border-[#DDD6C5] bg-[#FAF8F3] px-2 text-xs hover:bg-[#EDE7DA]">
                        {part}
                      </button>
                    ))}
                  </div>
                </details>
              </div>
            </section>

            <section className="space-y-2.5 rounded-xl border border-[#E5DEC9] bg-white p-3.5 sm:p-4">
              <h3 className="font-editorial text-lg font-bold text-[#163830]">Payment</h3>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 font-semibold">
                  <span>Total collected (₹)</span>
                  <input type="number" min="0" step="any" inputMode="decimal" value={totalAmount}
                    onChange={(event) => setTotalAmount(Number(event.target.value))}
                    className="min-h-11 w-full rounded-lg border border-[#DDD6C5] bg-[#FAF8F3] px-3 font-mono-data" />
                </label>
                <label className="space-y-1 font-semibold">
                  <span>Payment status</span>
                  <select value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value as PaymentStatus)}
                    className="min-h-11 w-full rounded-lg border border-[#DDD6C5] bg-[#FAF8F3] px-3">
                    <option value="Paid">Paid</option>
                    <option value="Pending">Pending</option>
                    <option value="Partial">Partial</option>
                  </select>
                </label>
              </div>
              <details>
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-2 text-sm text-[#163830] hover:bg-[#F4F0E6] [&::-webkit-details-marker]:hidden">
                  <span>Charges <span className="text-[#5C6E67]">· ₹{serviceCharge} labour + ₹{partsCharge} parts</span></span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
                </summary>
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <label className="space-y-1 font-semibold">
                    <span>Labour (₹)</span>
                    <input type="number" min="0" step="any" inputMode="decimal" value={serviceCharge}
                      onChange={(event) => setServiceCharge(Number(event.target.value))}
                      className="min-h-11 w-full rounded-lg border border-[#DDD6C5] bg-[#FAF8F3] px-3 font-mono-data" />
                  </label>
                  <label className="space-y-1 font-semibold">
                    <span>Parts (₹)</span>
                    <input type="number" min="0" step="any" inputMode="decimal" value={partsCharge}
                      onChange={(event) => setPartsCharge(Number(event.target.value))}
                      className="min-h-11 w-full rounded-lg border border-[#DDD6C5] bg-[#FAF8F3] px-3 font-mono-data" />
                  </label>
                </div>
              </details>
            </section>

            <section className="rounded-xl border border-[#C6EAD8] bg-[#EBF7F2] px-4 pt-3 pb-1 text-[#163830]">
              <h3 className="font-editorial text-lg font-bold">Next reminder</h3>
              <details>
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg font-semibold [&::-webkit-details-marker]:hidden">
                  <span>{formatDisplayDate(finalNextReminderDate)} <span className="text-sm font-normal text-[#405B52]">· {isDateOverridden ? 'Custom date' : `${intervalDays} days after visit`}</span></span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
                </summary>
                <div className="space-y-3 border-t border-[#C6EAD8] py-3">
                  <label className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                    <span>Reminder interval (days)</span>
                    <input type="number" min="15" max="730" value={intervalDays}
                      onChange={(event) => setIntervalDays(Number(event.target.value))}
                      className="min-h-11 w-24 rounded-lg border border-[#B5DAC9] bg-[#FAF8F3] px-2 font-mono-data" />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[60, 90, 120, 180, 365].map((days) => (
                      <button key={days} type="button" aria-pressed={intervalDays === days} onClick={() => setIntervalDays(days)}
                        className="min-h-11 min-w-11 rounded-lg bg-[#FAF8F3] px-2 text-xs font-semibold aria-pressed:bg-[#163830] aria-pressed:text-[#FAF8F3]">
                        {days}d
                      </button>
                    ))}
                  </div>
                  <label className="flex min-h-11 items-center gap-2 font-semibold">
                    <input type="checkbox" checked={isDateOverridden} onChange={(event) => {
                      setIsDateOverridden(event.target.checked);
                      if (event.target.checked && !manualOverrideDate) setManualOverrideDate(calculatedNextDate);
                    }} />
                    Set a custom date
                  </label>
                  {isDateOverridden && (
                    <input type="date" aria-label="Custom reminder date" value={manualOverrideDate || calculatedNextDate}
                      onChange={(event) => setManualOverrideDate(event.target.value)}
                      className="min-h-11 w-full rounded-lg border border-[#B5DAC9] bg-[#FAF8F3] px-3" />
                  )}
                </div>
              </details>
            </section>

            <details className="rounded-xl border border-[#E5DEC9] bg-white px-4">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-lg font-bold text-[#163830] [&::-webkit-details-marker]:hidden">
                More visit details <ChevronDown aria-hidden="true" className="size-4" />
              </summary>
              <div className="space-y-4 border-t border-[#E5DEC9] pt-3 pb-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1 font-semibold">
                    <span>Visit date</span>
                    <input type="date" value={serviceDate} onChange={(event) => setServiceDate(event.target.value)} required
                      className="min-h-11 w-full rounded-lg border border-[#DDD6C5] bg-[#FAF8F3] px-3" />
                  </label>
                  <label className="space-y-1 font-semibold">
                    <span>Service category</span>
                    <select value={serviceCategory} onChange={(event) => setServiceCategory(event.target.value as ServiceCategory)}
                      className="min-h-11 w-full rounded-lg border border-[#DDD6C5] bg-[#FAF8F3] px-3">
                      {DEFAULT_SERVICE_CATEGORIES.map(({ category }) => <option key={category}>{category}</option>)}
                    </select>
                  </label>
                </div>
                <label className="block space-y-1 font-semibold">
                  <span>Problem reported</span>
                  <input value={problemReported} onChange={(event) => setProblemReported(event.target.value)}
                    className="min-h-11 w-full rounded-lg border border-[#DDD6C5] bg-[#FAF8F3] px-3" />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold">Water quality readings</h3>
                    {tdsReductionPercent !== null && (
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-mono-data font-bold ${
                          tdsReductionPercent >= 85
                            ? 'bg-[#EBF7F2] text-[#165B50] border border-[#C6EAD8]'
                            : 'bg-amber-50 text-[#B45309] border border-amber-200'
                        }`}
                      >
                        {tdsReductionPercent}% TDS Rejection
                      </span>
                    )}
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="visit-inlet-tds" className="block text-[11px] text-[#5C6E67] mb-1">Inlet TDS (ppm)</label>
                    <input
                      id="visit-inlet-tds"
                      inputMode="decimal"
                      type="text"
                      value={inletTds}
                      onChange={(e) => setInletTds(e.target.value)}
                      placeholder="e.g. 850"
                      className="w-full px-2.5 py-1.5 bg-[#FAF8F3] border border-[#DDD6C5] rounded font-mono-data"
                    />
                  </div>

                  <div>
                    <label htmlFor="visit-output-tds" className="block text-[11px] text-[#5C6E67] mb-1">Output TDS (ppm)</label>
                    <input
                      id="visit-output-tds"
                      inputMode="decimal"
                      type="text"
                      value={outputTds}
                      onChange={(e) => setOutputTds(e.target.value)}
                      placeholder="e.g. 45"
                      className="w-full px-2.5 py-1.5 bg-[#FAF8F3] border border-[#DDD6C5] rounded font-mono-data font-semibold text-[#165B50]"
                    />
                  </div>

                  <div>
                    <label htmlFor="visit-pressure" className="block text-[11px] text-[#5C6E67] mb-1">Pump Pressure (PSI)</label>
                    <input
                      id="visit-pressure"
                      inputMode="decimal"
                      type="text"
                      value={pumpPressure}
                      onChange={(e) => setPumpPressure(e.target.value)}
                      placeholder="e.g. 80"
                      className="w-full px-2.5 py-1.5 bg-[#FAF8F3] border border-[#DDD6C5] rounded font-mono-data"
                    />
                  </div>
                </div>
              </div>
            </details>
          </div>

          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-[#DDD6C5] bg-[#FAF8F3] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
            <button type="button" onClick={onClose} disabled={submitting} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-[#5C6E67] hover:bg-[#F4F0E6]">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#163830] px-5 text-sm font-bold text-[#FAF8F3] hover:bg-[#0E2822] disabled:opacity-50">
              <Check aria-hidden="true" className="size-4 text-[#7EE787]" />
              {submitting ? 'Saving visit…' : 'Save visit'}
            </button>
          </footer>
        </form>
        )}
      </div>
    </div>
  );
};
