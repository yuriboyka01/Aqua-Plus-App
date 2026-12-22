import { useDialog } from './useDialog';
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Reminder } from '../types';
import { formatDisplayDate } from '../utils/dateUtils';
import { displayName } from '../utils/displayName';

interface ReminderActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  reminder: Reminder | null;
  customerPaused?: boolean;
  onReschedule: (reminderId: string, customerId: string, newDate: string, reason: string) => Promise<void>;
  onPauseToggle: (reminderId: string, customerId: string, isPaused: boolean) => Promise<void>;
  onMarkManualContact: (reminderId: string, notes: string) => Promise<void>;
  onOpenWhatsAppPreview: (reminder: Reminder) => void;
}

export const ReminderActionModal: React.FC<ReminderActionModalProps> = ({
  isOpen,
  onClose,
  reminder,
  customerPaused = false,
  onReschedule,
  onPauseToggle,
  onMarkManualContact,
  onOpenWhatsAppPreview,
}) => {

  const [activeAction, setActiveAction] = useState<'reschedule' | 'manual_contact' | null>('reschedule');
  const [newDate, setNewDate] = useState(reminder?.reminderDate || '');
  const [rescheduleReason, setRescheduleReason] = useState('Customer requested later date');
  const [callNotes, setCallNotes] = useState('Customer answered call; requested service visit next week.');
  const [actionError, setActionError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setNewDate(reminder?.reminderDate ? reminder.reminderDate.split('T')[0] : '');
    setActionError('');
  }, [reminder?.id, reminder?.reminderDate]);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialog(dialogRef, isOpen && !!reminder);
  if (!isOpen || !reminder) return null;

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDate) return;
    setActionError('');
    setSubmitting(true);
    try {
      await onReschedule(reminder.id, reminder.customerId, newDate, rescheduleReason);
      onClose();
    } catch (err) {
      console.error(err);
      setActionError('Could not reschedule the reminder. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!callNotes.trim()) return;
    setActionError('');
    setSubmitting(true);
    try {
      await onMarkManualContact(reminder.id, callNotes);
      onClose();
    } catch (err) {
      console.error(err);
      setActionError('Could not save the call notes. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const isPaused = reminder.status === 'paused' || Boolean(customerPaused);

  const handlePauseToggle = async () => {
    setActionError('');
    setSubmitting(true);
    try {
      await onPauseToggle(reminder.id, reminder.customerId, !isPaused);
      onClose();
    } catch (err) {
      console.error(err);
      setActionError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not update reminder pause status. Try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };
  const name = displayName(reminder.customerName);

  return (
    <div className="sheet-overlay">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reminder-manage-title"
        onKeyDown={event => { if (event.key === 'Escape' && !submitting) onClose(); }}
        className="sheet sheet-compact"
      >
        <div className="sheet-header">
          <div className="sheet-header-text">
            <h2 id="reminder-manage-title" data-dialog-focus tabIndex={-1}>{name}</h2>
            <p className="tabular-nums">
              Due {formatDisplayDate(reminder.reminderDate)}{reminder.customerLocality ? ` · ${reminder.customerLocality}` : ''}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close reminder actions"
            disabled={submitting}
            onClick={onClose}
            className="sheet-close"
          >
            <X size={20} strokeWidth={1.5} />
          </button>
        </div>

        <div className="sheet-body">
          {actionError && <p className="field-error" role="alert">{actionError}</p>}

          <div className="register-tabs" role="tablist" aria-label="Reminder action">
            <button
              type="button"
              role="tab"
              aria-selected={activeAction === 'reschedule'}
              onClick={() => setActiveAction('reschedule')}
            >
              Reschedule
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeAction === 'manual_contact'}
              onClick={() => setActiveAction('manual_contact')}
            >
              Log follow-up
            </button>
          </div>

          {activeAction === 'reschedule' && (
            <form id="reminder-reschedule-form" onSubmit={handleRescheduleSubmit} className="grid gap-3">
              <label className="field">
                <span className="field-label">New reminder date</span>
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">Reason</span>
                <input
                  type="text"
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                  placeholder="e.g. Customer requested call back after weekend"
                />
              </label>
            </form>
          )}

          {activeAction === 'manual_contact' && (
            <form id="reminder-contact-form" onSubmit={handleManualContactSubmit} className="grid gap-3">
              <label className="field">
                <span className="field-label">Phone call follow-up notes</span>
                <textarea
                  rows={3}
                  value={callNotes}
                  onChange={(e) => setCallNotes(e.target.value)}
                  placeholder="e.g. Called customer at 10 AM. Confirmed water flow is fine; asked to come on Saturday."
                  required
                />
              </label>
            </form>
          )}

          <section className="sheet-section">
            <div className="register-row-text-actions" style={{ marginLeft: 0 }}>
              <button
                type="button"
                disabled={submitting}
                onClick={handlePauseToggle}
              >
                {submitting ? 'Updating...' : isPaused ? 'Resume reminders' : 'Pause reminders'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenWhatsAppPreview(reminder);
                }}
              >
                Preview WhatsApp
              </button>
            </div>
          </section>
        </div>

        <div className="sheet-footer">
          <button type="button" onClick={onClose} disabled={submitting} className="action">
            Cancel
          </button>
          <button
            type="submit"
            form={activeAction === 'reschedule' ? 'reminder-reschedule-form' : 'reminder-contact-form'}
            disabled={submitting}
            className="action action-primary"
          >
            {submitting ? 'Saving...' : activeAction === 'reschedule' ? 'Save new date' : 'Mark contacted'}
          </button>
        </div>
      </div>
    </div>
  );
};
