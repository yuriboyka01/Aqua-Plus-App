import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ChevronDown, FileText, Minus, Plus, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type {
  AppSettings,
  Customer,
  InventoryItem,
  PaymentStatus,
  ServiceCategory,
  ServicePartLineItem,
  ServiceRecord,
} from '../types';
import { DEFAULT_SERVICE_CATEGORIES } from '../lib/constants';
import { calculateNextReminderDate, formatDisplayDate, getDaysUntilDate, getTodayKolkata } from '../utils/dateUtils';
import { hasSpunFilterChanged } from '../utils/businessLogic';
import { displayName } from '../utils/displayName';
import { type PrintableBillData, normalizeServiceVisitBill } from '../utils/billGenerator';
import { EmptyState, Reveal, SearchField } from './OperationsUI';
import { BillPreviewModal } from './BillPreviewModal';
import { useDialog } from './useDialog';

type PartsUsed = { itemId: string; quantity: number }[];

interface RecordServiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  customers: Customer[];
  preselectedCustomer?: Customer | null;
  inventory?: InventoryItem[];
  settings?: AppSettings;
  onSave: (
    recordData: Omit<ServiceRecord, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
    customer: Customer,
    usedParts?: PartsUsed
  ) => Promise<void | { stockWarnings: string[]; serviceRecord?: ServiceRecord }>;
}

const stages = [
  { label: 'Customer', title: 'Choose a customer' },
  { label: 'Service', title: 'Record the work' },
  { label: 'Review', title: 'Payment & reminder' },
];
const commonParts = ['5″ Spun Filter', 'Carbon Block', 'TFC RO Membrane', 'Post-Carbon / Mineral', 'Flow Restrictor 450', 'Booster Pump SMPS'];
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

function isCustomerDueOrOverdue(customer: Customer): boolean {
  return !customer.remindersPaused && Boolean(customer.nextReminderDate) && getDaysUntilDate(customer.nextReminderDate) <= 0;
}

export function RecordServiceModal({ isOpen, ...props }: RecordServiceModalProps) {
  return isOpen ? <VisitForm {...props} /> : null;
}

function VisitForm({ onClose, customers, preselectedCustomer, inventory = [], settings, onSave }: Omit<RecordServiceModalProps, 'isOpen'>) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const workRef = useRef<HTMLTextAreaElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const intervalRef = useRef<HTMLInputElement>(null);
  const reminderDateRef = useRef<HTMLInputElement>(null);
  const paymentRef = useRef<HTMLElement>(null);
  const submitLock = useRef(false);
  const [step, setStep] = useState(preselectedCustomer ? 1 : 0);
  const initialStep = useRef(step);
  const [selectedCustomerId, setSelectedCustomerId] = useState(preselectedCustomer?.id || '');
  const [customerSearch, setCustomerSearch] = useState('');
  const [serviceDate, setServiceDate] = useState(getTodayKolkata);
  const [serviceCategory, setServiceCategory] = useState<ServiceCategory>('Routine Filter Change');
  const [problemReported, setProblemReported] = useState('');
  const [workPerformed, setWorkPerformed] = useState('');
  const [filtersReplaced, setFiltersReplaced] = useState('');
  const [serviceCharge, setServiceCharge] = useState(350);
  const [partsCharge, setPartsCharge] = useState(0);
  const [manualTotal, setManualTotal] = useState<number | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [inletTds, setInletTds] = useState('');
  const [outputTds, setOutputTds] = useState('');
  const [pumpPressure, setPumpPressure] = useState('');
  const [intervalDays, setIntervalDays] = useState(preselectedCustomer?.defaultIntervalDays || 90);
  const [isDateOverridden, setIsDateOverridden] = useState(false);
  const [manualOverrideDate, setManualOverrideDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [usedParts, setUsedParts] = useState<PartsUsed>([]);
  const [partSearch, setPartSearch] = useState('');
  const [error, setError] = useState('');
  const [savedRecord, setSavedRecord] = useState<{
    customerName: string;
    customerCode?: string;
    serviceCategory: ServiceCategory;
    reminderDate?: string;
    stockWarnings: string[];
    serviceRecord: ServiceRecord;
  } | null>(null);
  const [previewBill, setPreviewBill] = useState<PrintableBillData | null>(null);
  const reduceMotion = useReducedMotion();

  const activeCustomer = customers.find(customer => customer.id === selectedCustomerId) ||
    (preselectedCustomer?.id === selectedCustomerId ? preselectedCustomer : undefined);
  const customerIntervalDays = activeCustomer?.defaultIntervalDays;
  const totalAmount = manualTotal ?? (serviceCharge + partsCharge);
  const spunChanged = hasSpunFilterChanged(usedParts, inventory, filtersReplaced);
  const calculatedNextDate = calculateNextReminderDate(serviceDate, intervalDays);
  const finalNextReminderDate = isDateOverridden && manualOverrideDate ? manualOverrideDate : calculatedNextDate;
  const searchText = customerSearch.trim().toLowerCase();
  const matchingCustomers = customers.filter(customer =>
    [customer.fullName, customer.primaryPhone, customer.customerId, customer.locality].some(value => value?.toLowerCase().includes(searchText))
  );
  const dueOrOverdueCustomers = matchingCustomers.filter(isCustomerDueOrOverdue);
  const remainingCustomers = matchingCustomers.filter(customer => !isCustomerDueOrOverdue(customer));
  const partQuery = partSearch.trim().toLowerCase();
  const matchingParts = inventory.filter(item =>
    [item.name, item.storageLocation].some(value => value?.toLowerCase().includes(partQuery))
  );
  const partMap = new Map(inventory.map(item => [item.id, item]));
  const quantityMap = new Map(usedParts.map(part => [part.itemId, part.quantity]));
  const unitsSelected = usedParts.reduce((total, part) => total + part.quantity, 0);
  const inlet = parseFloat(inletTds);
  const outlet = parseFloat(outputTds);
  const tdsReductionPercent = inlet > 0 && outlet >= 0 && outlet <= inlet ? Math.round((inlet - outlet) / inlet * 100) : null;

  useDialog(dialogRef, true);
  useEffect(() => {
    const category = DEFAULT_SERVICE_CATEGORIES.find(config => config.category === serviceCategory);
    setIntervalDays(customerIntervalDays || category?.defaultDays || 90);
  }, [serviceCategory, customerIntervalDays, selectedCustomerId]);

  useEffect(() => {
    if (step !== 0 || savedRecord) return;
    if (typeof window === 'undefined' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const frame = requestAnimationFrame(() => {
      scrollRef.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [step, savedRecord]);

  useEffect(() => {
    if (step === initialStep.current && !savedRecord) return;
    scrollRef.current?.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [step, savedRecord]);

  const appendPartName = (name: string) => setFiltersReplaced(previous =>
    previous.split(',').some(part => part.trim() === name) ? previous : previous ? `${previous}, ${name}` : name
  );

  const changePartQuantity = (item: InventoryItem, delta: number) => {
    const current = quantityMap.get(item.id) ?? 0;
    const quantity = current + delta;
    if (quantity < 0 || (delta > 0 && quantity > item.quantity)) return;
    setUsedParts(previous => {
      const otherParts = previous.filter(part => part.itemId !== item.id);
      return quantity ? [...otherParts, { itemId: item.id, quantity }] : otherParts;
    });
    if (item.sellingPrice > 0) {
      setPartsCharge(previous => Math.max(0, previous + item.sellingPrice * delta));
      setManualTotal(null);
    }
  };

  const changeStep = (next: number) => {
    setError('');
    setStep(next);
    if (next === initialStep.current) requestAnimationFrame(() => {
      scrollRef.current?.scrollTo(0, 0);
      headingRef.current?.focus({ preventScroll: true });
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLock.current) return;
    setError('');
    if (!activeCustomer) {
      setStep(0);
      setError('Choose a customer to continue.');
      return;
    }
    if (step === 1 && !serviceDate) {
      setError('Enter the service date.');
      dateRef.current?.focus();
      return;
    }
    if (step === 1 && !workPerformed.trim()) {
      setError('Describe the work done to continue.');
      workRef.current?.focus();
      return;
    }
    if (step >= 1 && usedParts.some(part => part.quantity > (partMap.get(part.itemId)?.quantity ?? 0))) {
      setStep(1);
      setError('Stock has changed. Check the selected quantities before continuing.');
      return;
    }
    if (step < stages.length - 1) {
      changeStep(step + 1);
      return;
    }
    const paymentInput = [...(paymentRef.current?.querySelectorAll<HTMLInputElement>('input') ?? [])].find(input => !input.validity.valid);
    if (paymentInput) {
      const details = paymentInput.closest('details');
      if (details) details.open = true;
      setError('Enter a valid non-negative amount.');
      paymentInput.focus();
      return;
    }
    if (spunChanged && (!Number.isInteger(intervalDays) || intervalDays < 15 || intervalDays > 730)) {
      setError('Set a reminder interval between 15 and 730 days.');
      const details = intervalRef.current?.closest('details');
      if (details) details.open = true;
      intervalRef.current?.focus();
      return;
    }
    if (spunChanged && isDateOverridden && !manualOverrideDate) {
      setError('Choose the custom reminder date.');
      const details = reminderDateRef.current?.closest('details');
      if (details) details.open = true;
      reminderDateRef.current?.focus();
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    try {
      const readings = [
        inletTds.trim() && `Inlet TDS: ${inletTds.trim()} ppm`,
        outputTds.trim() && `Output TDS: ${outputTds.trim()} ppm`,
      ].filter(Boolean);
      const findings = [readings.join(', '), pumpPressure.trim() && `Pump Pressure: ${pumpPressure.trim()} PSI`].filter(Boolean);
      const partNames = new Set(filtersReplaced.split(',').map(part => part.trim()).filter(Boolean));
      for (const part of usedParts) {
        const stockItem = partMap.get(part.itemId);
        if (stockItem) partNames.add(stockItem.name);
      }
      const partsUsed: ServicePartLineItem[] = usedParts
        .map(part => {
          const stockItem = partMap.get(part.itemId);
          if (!stockItem) return null;
          const unitPrice = Math.max(0, Number(stockItem.sellingPrice) || 0);
          return {
            itemId: stockItem.id,
            itemName: stockItem.name,
            quantity: part.quantity,
            unitPrice,
            lineTotal: unitPrice * part.quantity,
          };
        })
        .filter((part): part is ServicePartLineItem => part !== null);
      const reminderFields = spunChanged
        ? {
            recommendedIntervalDays: intervalDays,
            calculatedNextReminderDate: calculatedNextDate,
            nextReminderDate: finalNextReminderDate,
            isDateOverridden,
          }
        : {};
      const recordPayload: Omit<ServiceRecord, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'> = {
        customerId: activeCustomer.id, customerName: activeCustomer.fullName, customerPhone: activeCustomer.primaryPhone,
        customerAddress: activeCustomer.address, serviceDate, serviceCategory,
        problemReported: problemReported.trim() || undefined, workPerformed: workPerformed.trim(),
        filtersReplaced: [...partNames].join(', ') || undefined,
        partsUsed: partsUsed.length > 0 ? partsUsed : undefined,
        serviceCharge, partsCharge, totalAmount, paymentStatus,
        technicianNotes: findings.length ? findings.join(' · ') : undefined,
        ...reminderFields,
      };
      const result = await onSave(recordPayload, activeCustomer, usedParts);
      const nowIso = new Date().toISOString();
      const fallbackRecord: ServiceRecord = {
        ...recordPayload,
        id: 'preview',
        ownerId: activeCustomer.ownerId || '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setSavedRecord({
        customerName: activeCustomer.fullName,
        customerCode: activeCustomer.customerId,
        serviceCategory,
        reminderDate: spunChanged ? finalNextReminderDate : undefined,
        stockWarnings: result?.stockWarnings.map(id => partMap.get(id)?.name || id) ?? [],
        serviceRecord: result?.serviceRecord ?? fallbackRecord,
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the visit. Check the details and try again.');
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const resetForAnother = () => {
    initialStep.current = 0;
    setStep(0);
    setSelectedCustomerId('');
    setCustomerSearch('');
    setServiceDate(getTodayKolkata());
    setServiceCategory('Routine Filter Change');
    setProblemReported('');
    setWorkPerformed('');
    setFiltersReplaced('');
    setServiceCharge(350);
    setPartsCharge(0);
    setManualTotal(null);
    setPaymentStatus('Paid');
    setInletTds('');
    setOutputTds('');
    setPumpPressure('');
    setIntervalDays(90);
    setIsDateOverridden(false);
    setManualOverrideDate('');
    setUsedParts([]);
    setPartSearch('');
    setError('');
    setSavedRecord(null);
    setPreviewBill(null);
  };

  const renderCustomerRow = (customer: Customer) => {
    const isSelected = selectedCustomerId === customer.id;
    const name = displayName(customer.fullName);
    const phoneDisplay = customer.primaryPhone && !/^not\s*provided$/i.test(customer.primaryPhone.trim())
      ? customer.primaryPhone
      : '';
    const meta = [customer.customerId, customer.locality, phoneDisplay].filter(Boolean).join(' · ');
    return <li key={customer.id}>
      <button type="button" role="radio" aria-checked={isSelected}
        onClick={() => { setSelectedCustomerId(customer.id); setError(''); }}>
        <span className="visit-pick-main">
          <strong>{name}</strong>
          {meta && <small>{meta}</small>}
        </span>
        {isSelected && <span className="visit-pick-check" aria-hidden="true">✓</span>}
      </button>
    </li>;
  };

  return <div className="visit-overlay">
    <motion.div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="log-visit-title" className="visit-dialog"
      initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .2 }}
      onKeyDown={event => { if (event.key === 'Escape' && !submitting && !previewBill) onClose(); }}>
      <header className="visit-header">
        <div className="visit-heading">
          <div>
            <h2 id="log-visit-title" tabIndex={-1} data-dialog-focus>Log visit</h2>
            <p>{activeCustomer ? displayName(activeCustomer.fullName) : 'Completed service visit'}</p>
          </div>
          <button className="header-button" type="button" aria-label="Close log visit" onClick={onClose} disabled={submitting}><X size={20} strokeWidth={1.5} /></button>
        </div>
        {!savedRecord && <ol className="visit-steps" aria-label="Visit progress">
          {stages.map(({ label }, index) => {
            const isDone = index < step;
            const isCurrent = step === index;
            return <li key={label} data-state={isCurrent ? 'current' : isDone ? 'done' : 'upcoming'}>
              {index > 0 && <span className="visit-step-sep" aria-hidden="true">·</span>}
              {isDone ? (
                <button type="button" disabled={submitting} onClick={() => changeStep(index)}>
                  <span aria-hidden="true">✓ </span>{label}
                </button>
              ) : (
                <span aria-current={isCurrent ? 'step' : undefined}>{label}</span>
              )}
            </li>;
          })}
        </ol>}
      </header>
      {savedRecord ? <Reveal className="visit-success">
        <h3 ref={headingRef} tabIndex={-1}>Visit saved.</h3>
        <p className="visit-success-summary">Recorded {savedRecord.serviceCategory} for {displayName(savedRecord.customerName)}.</p>
        {savedRecord.reminderDate ? (
          <div className="visit-success-row">
            <span>Next maintenance reminder</span>
            <strong>{formatDisplayDate(savedRecord.reminderDate)}</strong>
          </div>
        ) : (
          <p className="visit-no-reminder">No reminder set (spun filter not changed)</p>
        )}
        {savedRecord.stockWarnings.length > 0 && <p className="visit-stock-warning" role="alert">
          Stock could not be adjusted for {savedRecord.stockWarnings.join(', ')}. Check the parts in Stock.
        </p>}
        <div className="visit-success-actions">
          <button
            type="button"
            className="action action-primary col-span-2"
            onClick={() => setPreviewBill(normalizeServiceVisitBill(savedRecord.serviceRecord))}
          >
            <FileText size={16} strokeWidth={1.5} />
            <span>View / Download Bill (PDF)</span>
          </button>
          <button type="button" className="action" onClick={resetForAnother}>Log another</button>
          <button type="button" className="action" onClick={onClose}>Done</button>
        </div>
      </Reveal> : <form onSubmit={handleSubmit} noValidate className="visit-form">
        <div className="visit-scroll" ref={scrollRef}>
          <h3 className="visit-stage-title" tabIndex={-1} ref={headingRef}>{stages[step].title}</h3>
          {error && <p className="visit-error" role="alert">{error}</p>}
          <Reveal key={step} className="visit-stage">
            {step === 0 && <>
              <SearchField value={customerSearch} onChange={setCustomerSearch} label="Search customers" placeholder="Name, phone, locality or customer ID" />
              {matchingCustomers.length ? (
                <div className="visit-pick-groups" role="radiogroup" aria-label="Matching customers">
                  {dueOrOverdueCustomers.length > 0 && (
                    <section className="visit-pick-group" aria-label="Due today or overdue">
                      <h4 className="visit-group-heading">Due today / overdue</h4>
                      <ul className="visit-pick-list">
                        {dueOrOverdueCustomers.map(renderCustomerRow)}
                      </ul>
                    </section>
                  )}
                  {remainingCustomers.length > 0 && (
                    <section className="visit-pick-group" aria-label="All customers">
                      <h4 className="visit-group-heading">All customers</h4>
                      <ul className="visit-pick-list">
                        {remainingCustomers.map(renderCustomerRow)}
                      </ul>
                    </section>
                  )}
                </div>
              ) : <EmptyState title={customerSearch ? 'No customers match' : 'No active customers'}>
                {customerSearch ? 'Try another name, phone number or locality.' : 'Add a customer from the Customers screen before logging a visit.'}
              </EmptyState>}
            </>}
            {step === 1 && <>
              <div className="visit-fields">
                <label>Visit date<input ref={dateRef} type="date" required value={serviceDate} onChange={event => {
                  setServiceDate(event.target.value);
                  if (error === 'Enter the service date.' && event.target.value) setError('');
                }} /></label>
                <label>Service category<select value={serviceCategory} onChange={event => setServiceCategory(event.target.value as ServiceCategory)}>
                  {DEFAULT_SERVICE_CATEGORIES.map(({ category }) => <option key={category}>{category}</option>)}
                </select></label>
              </div>
              <label>Work done<textarea rows={3} ref={workRef} required value={workPerformed} onChange={event => {
                setWorkPerformed(event.target.value);
                if (error === 'Describe the work done to continue.' && event.target.value.trim()) setError('');
              }} placeholder="Describe what you repaired, cleaned or replaced" /></label>
              <label>Problem reported <span className="optional">Optional</span><input value={problemReported} onChange={event => setProblemReported(event.target.value)} /></label>
              <details className="visit-details">
                <summary><span>Water quality readings</span><ChevronDown size={16} strokeWidth={1.5} /></summary>
                <div className="visit-readings">
                  <label>Inlet (ppm)<input inputMode="decimal" value={inletTds} onChange={event => setInletTds(event.target.value)} /></label>
                  <label>Outlet (ppm)<input inputMode="decimal" value={outputTds} onChange={event => setOutputTds(event.target.value)} /></label>
                  <label>Pump (PSI)<input inputMode="decimal" value={pumpPressure} onChange={event => setPumpPressure(event.target.value)} /></label>
                </div>
                {tdsReductionPercent !== null && <p className="visit-reading-note" data-tone={tdsReductionPercent >= 85 ? 'ok' : 'warn'}>{tdsReductionPercent}% TDS rejection</p>}
              </details>
              <details className="visit-details visit-parts-details">
                <summary>
                  <span>Parts changed</span>
                  <span className="visit-details-summary">
                    {usedParts.length === 0 && !filtersReplaced.trim()
                      ? 'None'
                      : [unitsSelected > 0 ? `${unitsSelected} from stock` : '', filtersReplaced.trim()].filter(Boolean).join(' · ')}
                  </span>
                  <ChevronDown size={16} strokeWidth={1.5} />
                </summary>
                <div className="visit-parts-body">
                  <label>Parts replaced <span className="optional">Optional</span><input value={filtersReplaced} onChange={event => setFiltersReplaced(event.target.value)} placeholder="Record parts used outside stock" /></label>
                  <div className="visit-quick-parts">{commonParts.map(part => <button className="action" type="button" key={part} onClick={() => appendPartName(part)}>{part}</button>)}</div>
                  {inventory.length > 0 || usedParts.length > 0 ? <section className="visit-inventory">
                    <h4>Add from stock</h4>
                    <SearchField value={partSearch} onChange={setPartSearch} label="Search stock parts" placeholder="Part name or storage bin" />
                    {usedParts.length > 0 && <p className="visit-selected-line"><strong>{unitsSelected}</strong> {unitsSelected === 1 ? 'unit' : 'units'} selected from stock</p>}
                    {matchingParts.length ? <ul className="visit-part-list">
                      {matchingParts.map(item => {
                        const quantity = quantityMap.get(item.id) ?? 0;
                        return <li key={item.id}><div><strong>{item.name}</strong><small>{money.format(item.sellingPrice)} · {item.quantity} in stock</small></div>
                          <div className="quantity-stepper"><button type="button" disabled={!quantity} aria-label={`Remove one ${item.name}`} onClick={() => changePartQuantity(item, -1)}><Minus size={15} strokeWidth={1.5} /></button>
                            <output aria-label={`${item.name} selected quantity`}>{quantity}</output>
                            <button type="button" disabled={quantity >= item.quantity} aria-label={`Add one ${item.name}`} onClick={() => changePartQuantity(item, 1)}><Plus size={15} strokeWidth={1.5} /></button></div>
                        </li>;
                      })}
                    </ul> : <p className="quiet-line">No parts match this search.</p>}
                    {usedParts.filter(part => !partMap.has(part.itemId)).map(part => <div key={part.itemId} className="visit-selected-warning">
                      <span>A selected part is no longer in stock.</span>
                      <button type="button" className="action" onClick={() => setUsedParts(previous => previous.filter(item => item.itemId !== part.itemId))}>Remove</button>
                    </div>)}
                  </section> : <p className="quiet-line">The stock catalog is empty. You can still enter part names above.</p>}
                </div>
              </details>
            </>}
            {step === 2 && <>
              <div className="visit-review-summary">
                <div className="visit-review-line">
                  <span>{activeCustomer ? displayName(activeCustomer.fullName) : ''}</span>
                  <span>{formatDisplayDate(serviceDate)} · {serviceCategory}</span>
                </div>
                {(usedParts.length > 0 || filtersReplaced.trim() || partsCharge > 0) && <div className="visit-review-line">
                  <span>Parts used</span>
                  <span>{[filtersReplaced.trim(), ...usedParts.map(part => `${part.quantity} × ${partMap.get(part.itemId)?.name || 'Unavailable part'}`)].filter(Boolean).join(' · ') || `${money.format(partsCharge)} (unspecified)`}</span>
                </div>}
              </div>
              <section ref={paymentRef} className="visit-payment" aria-label="Payment">
                <div className="visit-fields">
                  <label>Total collected (₹)<input type="number" min="0" step="any" inputMode="decimal" value={totalAmount} onChange={event => setManualTotal(Number(event.target.value))} /></label>
                  <label>Payment status<select value={paymentStatus} onChange={event => setPaymentStatus(event.target.value as PaymentStatus)}><option>Paid</option><option>Pending</option><option>Partial</option></select></label>
                </div>
                <details className="visit-details">
                  <summary><span>Charges <small>{money.format(serviceCharge)} labour + {money.format(partsCharge)} parts</small></span><ChevronDown size={16} strokeWidth={1.5} /></summary>
                  <div className="visit-fields">
                    <label>Labour (₹)<input type="number" min="0" step="any" inputMode="decimal" value={serviceCharge} onChange={event => { setServiceCharge(Number(event.target.value)); setManualTotal(null); }} /></label>
                    <label>Parts (₹)<input type="number" min="0" step="any" inputMode="decimal" value={partsCharge} onChange={event => { setPartsCharge(Number(event.target.value)); setManualTotal(null); }} /></label>
                  </div>
                </details>
              </section>
              {spunChanged ? (
                <details className="visit-details visit-reminder">
                  <summary><span>Next maintenance reminder<strong>{formatDisplayDate(finalNextReminderDate)}</strong>
                    <small>{isDateOverridden ? 'Custom date' : `${intervalDays} days after the visit`}</small></span><ChevronDown size={16} strokeWidth={1.5} /></summary>
                  <label>Reminder interval (days)<input ref={intervalRef} type="number" min="15" max="730" value={intervalDays} onChange={event => setIntervalDays(Number(event.target.value))} /></label>
                  <div className="visit-quick-parts">{[60, 90, 120, 180, 365].map(days => <button type="button" className="action" aria-pressed={intervalDays === days} key={days} onClick={() => setIntervalDays(days)}>{days}d</button>)}</div>
                  <label className="visit-checkbox"><input type="checkbox" checked={isDateOverridden} onChange={event => {
                    setIsDateOverridden(event.target.checked);
                    if (event.target.checked && !manualOverrideDate) setManualOverrideDate(calculatedNextDate);
                  }} /> Set a custom date</label>
                  {isDateOverridden && <label>Custom reminder date<input ref={reminderDateRef} type="date" value={manualOverrideDate} onChange={event => setManualOverrideDate(event.target.value)} /></label>}
                </details>
              ) : (
                <p className="visit-no-reminder">No reminder set (spun filter not changed)</p>
              )}
            </>}
          </Reveal>
        </div>
        <footer className="visit-footer">
          <button type="button" className="action" disabled={submitting} onClick={() => step ? changeStep(step - 1) : onClose()}>
            {step ? 'Back' : 'Cancel'}
          </button>
          <button type="submit" className="action action-primary" disabled={submitting || (step === 0 && !selectedCustomerId)}>
            {submitting ? 'Saving visit…' : step === stages.length - 1 ? 'Save visit' : 'Continue'}
          </button>
        </footer>
      </form>}
    </motion.div>
    <BillPreviewModal
      isOpen={Boolean(previewBill)}
      onClose={() => setPreviewBill(null)}
      billData={previewBill}
      settings={settings}
      customerCode={savedRecord?.customerCode}
    />
  </div>;
}
