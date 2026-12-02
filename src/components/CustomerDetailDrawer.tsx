import React, { useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useDialog } from './useDialog';
import { X } from 'lucide-react';
import { Customer, ServiceRecord, Reminder } from '../types';
import { formatDisplayDate, getDaysSinceDate, getDaysUntilDate } from '../utils/dateUtils';
import { displayName } from '../utils/displayName';

interface CustomerDetailDrawerProps {
  customer: Customer | null;
  onClose: () => void;
  serviceHistory: ServiceRecord[];
  reminders: Reminder[];
  onEdit: (customer: Customer) => void;
  onRecordServiceForCustomer: (customer: Customer) => void;
  onArchiveToggle: (customer: Customer) => void;
  onPauseToggle: (customer: Customer) => void;
}

export const CustomerDetailDrawer: React.FC<CustomerDetailDrawerProps> = ({
  customer,
  onClose,
  serviceHistory,
  reminders,
  onEdit,
  onRecordServiceForCustomer,
  onArchiveToggle,
  onPauseToggle,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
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
        onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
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
          <div className="register-row-text-actions" style={{ marginLeft: 0, borderBottom: '1px solid var(--color-rule)', paddingBottom: 4 }}>
            <a href={`tel:${customer.primaryPhone}`}>Call</a>
            <a href={`https://wa.me/${waPhone}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <button type="button" onClick={() => onRecordServiceForCustomer(customer)}>Log visit</button>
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
                      <span className="field-hint">{rec.paymentStatus}</span>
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
    </div>
  );
};
