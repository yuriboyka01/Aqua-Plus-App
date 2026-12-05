import React, { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useDialog } from './useDialog';
import { X } from 'lucide-react';
import type {
  AppSettings,
  Customer,
  CustomerBill,
  PaymentStatus,
  Reminder,
  ServiceRecord,
} from '../types';
import type { DeleteBillResult } from '../services/dbService';
import { formatDisplayDate, getDaysSinceDate, getDaysUntilDate } from '../utils/dateUtils';
import { displayName } from '../utils/displayName';
import {
  type PrintableBillData,
  normalizeCustomerBill,
  normalizeServiceVisitBill,
} from '../utils/billGenerator';
import { BillPreviewModal } from './BillPreviewModal';

interface CustomerDetailDrawerProps {
  customer: Customer | null;
  onClose: () => void;
  serviceHistory: ServiceRecord[];
  reminders: Reminder[];
  customerBills?: CustomerBill[];
  settings?: AppSettings;
  onEdit: (customer: Customer) => void;
  onRecordServiceForCustomer: (customer: Customer) => void;
  onOpenNewBill?: (customer: Customer) => void;
  onArchiveToggle: (customer: Customer) => void;
  onPauseToggle: (customer: Customer) => void;
  onUpdateBillPaymentStatus?: (billId: string, status: PaymentStatus) => Promise<void>;
  onDeleteBill?: (billId: string, options: { restoreStock: boolean }) => Promise<DeleteBillResult>;
  onUpdateServicePaymentStatus?: (serviceRecordId: string, status: PaymentStatus) => Promise<void>;
}

export const CustomerDetailDrawer: React.FC<CustomerDetailDrawerProps> = ({
  customer,
  onClose,
  serviceHistory,
  reminders: _reminders,
  customerBills = [],
  settings,
  onEdit,
  onRecordServiceForCustomer,
  onOpenNewBill,
  onArchiveToggle,
  onPauseToggle,
  onUpdateBillPaymentStatus,
  onDeleteBill,
  onUpdateServicePaymentStatus,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const [previewBill, setPreviewBill] = useState<PrintableBillData | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [billToDelete, setBillToDelete] = useState<CustomerBill | null>(null);
  const [restoreStockOnDelete, setRestoreStockOnDelete] = useState(true);
  const [deletingBill, setDeletingBill] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useDialog(dialogRef, !!customer);
  if (!customer) return null;

  const daysSinceService = customer.lastServiceDate ? getDaysSinceDate(customer.lastServiceDate) : null;
  const daysUntilNext = customer.nextReminderDate ? getDaysUntilDate(customer.nextReminderDate) : null;

  const cleanPhone = customer.primaryPhone.replace(/\D/g, '');
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

  const name = displayName(customer.fullName);
  const nextReminderLabel = !customer.nextReminderDate
    ? 'Unscheduled'
    : daysUntilNext === null
      ? formatDisplayDate(customer.nextReminderDate)
      : daysUntilNext < 0
        ? `${formatDisplayDate(customer.nextReminderDate)} (${Math.abs(daysUntilNext)}d overdue)`
        : daysUntilNext === 0
          ? `${formatDisplayDate(customer.nextReminderDate)} (Due today)`
          : `${formatDisplayDate(customer.nextReminderDate)} (in ${daysUntilNext}d)`;

  const headerMeta = [
    customer.customerId,
    customer.locality || 'Madurai',
    customer.status === 'archived' ? 'Archived' : '',
    customer.remindersPaused ? 'Reminders paused' : '',
  ].filter(Boolean).join(' · ');

  const handleMarkBillPaid = async (bill: CustomerBill) => {
    if (!onUpdateBillPaymentStatus) return;
    setUpdatingId(bill.id);
    try {
      await onUpdateBillPaymentStatus(bill.id, 'Paid');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleMarkServicePaid = async (rec: ServiceRecord) => {
    if (!onUpdateServicePaymentStatus) return;
    setUpdatingId(rec.id);
    try {
      await onUpdateServicePaymentStatus(rec.id, 'Paid');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmDeleteBill = async () => {
    if (!billToDelete || !onDeleteBill || deletingBill) return;
    setDeletingBill(true);
    setDeleteError(null);
    try {
      await onDeleteBill(billToDelete.id, { restoreStock: restoreStockOnDelete });
      setBillToDelete(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Could not delete bill.');
    } finally {
      setDeletingBill(false);
    }
  };

  return (
    <div className="sheet-overlay">
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-detail-title"
        className="sheet"
        initial={reduceMotion ? false : { x: 24, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.18 }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !previewBill && !billToDelete) onClose();
        }}
      >
        <div className="sheet-header">
          <div className="sheet-header-text">
            <h2 id="customer-detail-title" data-dialog-focus tabIndex={-1}>{name}</h2>
            <p className="tabular-nums">{headerMeta}</p>
          </div>
          <button
            type="button"
            aria-label="Close customer details"
            onClick={onClose}
            className="sheet-close"
          >
            <X size={20} strokeWidth={1.5} />
          </button>
        </div>

        <div className="sheet-body">
          <div className="register-row-text-actions flex-wrap" style={{ marginLeft: 0, borderBottom: '1px solid var(--color-rule)', paddingBottom: 4 }}>
            <a href={`tel:${customer.primaryPhone}`}>Call</a>
            <a href={`https://wa.me/${waPhone}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <button type="button" onClick={() => onRecordServiceForCustomer(customer)}>Log visit</button>
            {onOpenNewBill && (
              <button type="button" onClick={() => onOpenNewBill(customer)}>New bill</button>
            )}
            <button type="button" onClick={() => onEdit(customer)}>Edit</button>
          </div>

          <section className="sheet-section">
            <h3 className="sheet-section-title">Contact</h3>
            <div className="sheet-kv">
              <div className="sheet-kv-row">
                <span>Primary phone</span>
                <strong>{customer.primaryPhone}</strong>
              </div>
              {customer.alternatePhone && (
                <div className="sheet-kv-row">
                  <span>Alternate phone</span>
                  <strong>{customer.alternatePhone}</strong>
                </div>
              )}
              <div className="sheet-kv-row">
                <span>Locality</span>
                <strong>{customer.locality || 'Madurai'}</strong>
              </div>
              {customer.address && (
                <div className="sheet-kv-row">
                  <span>Address</span>
                  <strong>{customer.address}</strong>
                </div>
              )}
            </div>
          </section>

          <section className="sheet-section">
            <h3 className="sheet-section-title">Purifier</h3>
            <div className="sheet-kv">
              <div className="sheet-kv-row">
                <span>Brand</span>
                <strong>{customer.purifierBrand || '—'}</strong>
              </div>
              <div className="sheet-kv-row">
                <span>Model</span>
                <strong>{customer.purifierModel || '—'}</strong>
              </div>
              <div className="sheet-kv-row">
                <span>Default interval</span>
                <strong>{customer.defaultIntervalDays || 90} days</strong>
              </div>
              <div className="sheet-kv-row">
                <span>Registered</span>
                <strong>{formatDisplayDate(customer.registrationDate)}</strong>
              </div>
            </div>
          </section>

          <section className="sheet-section">
            <h3 className="sheet-section-title">Schedule &amp; consent</h3>
            <div className="sheet-kv">
              <div className="sheet-kv-row">
                <span>Last visit</span>
                <strong>
                  {formatDisplayDate(customer.lastServiceDate)}
                  {daysSinceService !== null ? ` (${daysSinceService}d ago)` : ''}
                </strong>
              </div>
              <div className="sheet-kv-row">
                <span>Next reminder</span>
                <strong className={daysUntilNext !== null && daysUntilNext < 0 ? 'text-[var(--color-stamp-red)]' : ''}>
                  {nextReminderLabel}
                </strong>
              </div>
              <div className="sheet-kv-row">
                <span>WhatsApp consent</span>
                <strong>
                  {customer.whatsappConsent ? 'Granted' : 'Not granted'}
                  {customer.consentSource ? ` · ${customer.consentSource}` : ''}
                </strong>
              </div>
              {customer.remindersPaused && (
                <div className="sheet-kv-row">
                  <span>Reminder status</span>
                  <strong>Paused</strong>
                </div>
              )}
              {customer.customerNotes && (
                <div className="sheet-kv-row">
                  <span>Field notes</span>
                  <strong>{customer.customerNotes}</strong>
                </div>
              )}
            </div>
            <div className="register-row-text-actions" style={{ marginLeft: 0 }}>
              <button type="button" onClick={() => onPauseToggle(customer)}>
                {customer.remindersPaused ? 'Resume reminders' : 'Pause reminders'}
              </button>
              <button type="button" onClick={() => onArchiveToggle(customer)}>
                {customer.status === 'archived' ? 'Restore customer' : 'Archive customer'}
              </button>
            </div>
          </section>

          <section className="sheet-section">
            <div className="section-title">
              <h3 className="sheet-section-title">Bills ({customerBills.length})</h3>
              {onOpenNewBill && (
                <button
                  type="button"
                  className="action action-subtle"
                  onClick={() => onOpenNewBill(customer)}
                >
                  New bill
                </button>
              )}
            </div>

            {customerBills.length === 0 ? (
              <p className="field-hint">No standalone customer bills recorded yet.</p>
            ) : (
              <ul className="register-list">
                {customerBills.map((bill) => (
                  <li key={bill.id} className="register-row">
                    <div className="register-row-main">
                      <strong className="register-row-title tabular-nums">{bill.billNumber}</strong>
                      <p className="register-row-meta tabular-nums">
                        {formatDisplayDate(bill.billDate)}
                        {bill.items.length > 0
                          ? ` · ${bill.items.map((it) => `${it.quantity}× ${it.itemName}`).join(', ')}`
                          : ''}
                      </p>
                      {bill.notes && <p className="register-row-meta">{bill.notes}</p>}
                    </div>
                    <div className="register-row-aside">
                      <span className="register-row-date">
                        ₹{Number(bill.totalAmount).toLocaleString('en-IN')}
                      </span>
                      {bill.paymentStatus !== 'Paid' ? (
                        <span className="stamp-overdue">{bill.paymentStatus}</span>
                      ) : (
                        <span className="field-hint">Paid</span>
                      )}
                      <div className="register-row-text-actions">
                        <button
                          type="button"
                          onClick={() => setPreviewBill(normalizeCustomerBill(bill))}
                        >
                          Bill / PDF
                        </button>
                        {bill.paymentStatus !== 'Paid' && onUpdateBillPaymentStatus && (
                          <button
                            type="button"
                            disabled={updatingId === bill.id}
                            onClick={() => void handleMarkBillPaid(bill)}
                          >
                            {updatingId === bill.id ? '...' : 'Mark paid'}
                          </button>
                        )}
                        {onDeleteBill && (
                          <button
                            type="button"
                            style={{ color: 'var(--color-stamp-red)' }}
                            onClick={() => {
                              setDeleteError(null);
                              setRestoreStockOnDelete(true);
                              setBillToDelete(bill);
                            }}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="sheet-section">
            <div className="section-title">
              <h3 className="sheet-section-title">History ({serviceHistory.length})</h3>
              <button
                type="button"
                className="action action-subtle"
                onClick={() => onRecordServiceForCustomer(customer)}
              >
                Log visit
              </button>
            </div>

            {serviceHistory.length === 0 ? (
              <p className="field-hint">No service visits logged yet.</p>
            ) : (
              <ul className="register-list">
                {serviceHistory.map((rec) => (
                  <li key={rec.id} className="register-row">
                    <div className="register-row-main">
                      <strong className="register-row-title">{rec.serviceCategory}</strong>
                      <p className="register-row-meta tabular-nums">
                        {formatDisplayDate(rec.serviceDate)} · Labour ₹{rec.serviceCharge} + Parts ₹{rec.partsCharge}
                        {rec.nextReminderDate ? ` · Next due ${formatDisplayDate(rec.nextReminderDate)}` : ''}
                      </p>
                      {rec.workPerformed && <p className="register-row-meta">Work: {rec.workPerformed}</p>}
                      {rec.filtersReplaced && <p className="register-row-meta">Replaced: {rec.filtersReplaced}</p>}
                      {rec.technicianNotes && <p className="register-row-meta">{rec.technicianNotes}</p>}
                    </div>
                    <div className="register-row-aside">
                      <span className="register-row-date">₹{rec.totalAmount}</span>
                      {rec.paymentStatus !== 'Paid' ? (
                        <span className="stamp-overdue">{rec.paymentStatus}</span>
                      ) : (
                        <span className="field-hint">Paid</span>
                      )}
                      <div className="register-row-text-actions">
                        <button
                          type="button"
                          onClick={() => setPreviewBill(normalizeServiceVisitBill(rec))}
                        >
                          Bill / PDF
                        </button>
                        {rec.paymentStatus !== 'Paid' && onUpdateServicePaymentStatus && (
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
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="sheet-footer">
          <button type="button" className="action" onClick={onClose}>Close</button>
          <button type="button" className="action action-primary" onClick={() => onRecordServiceForCustomer(customer)}>
            Log visit
          </button>
        </div>
      </motion.div>

      {billToDelete && (
        <div className="sheet-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="drawer-delete-bill-title"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !deletingBill) setBillToDelete(null);
            }}
            className="sheet sheet-compact"
          >
            <div className="sheet-header">
              <div className="sheet-header-text">
                <h3 id="drawer-delete-bill-title">Delete customer bill</h3>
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
                Delete bill <strong>{billToDelete.billNumber}</strong> (₹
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

      <BillPreviewModal
        isOpen={Boolean(previewBill)}
        onClose={() => setPreviewBill(null)}
        billData={previewBill}
        settings={settings}
        customerCode={customer.customerId}
      />
    </div>
  );
};
