import { useDialog } from './useDialog';
import React, { useRef, useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { Customer } from '../types';
import { MADURAI_LOCALITIES, POPULAR_RO_BRANDS } from '../lib/constants';
import { findDuplicatePhoneCustomer } from '../utils/businessLogic';
import { getTodayKolkata } from '../utils/dateUtils';
import { displayName } from '../utils/displayName';

interface CustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (customerData: Omit<Customer, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>) => Promise<void>;
  existingCustomers: Customer[];
  customerToEdit?: Customer | null;
}

export const CustomerModal: React.FC<CustomerModalProps> = ({
  isOpen,
  onClose,
  onSave,
  existingCustomers,
  customerToEdit,
}) => {
  const isEditing = !!customerToEdit;
  const today = getTodayKolkata();

  const [customerId, setCustomerId] = useState('');
  const [fullName, setFullName] = useState('');
  const [primaryPhone, setPrimaryPhone] = useState('');
  const [alternatePhone, setAlternatePhone] = useState('');
  const [address, setAddress] = useState('');
  const [locality, setLocality] = useState('Thirunagar');
  const [customLocality, setCustomLocality] = useState('');
  const [purifierBrand, setPurifierBrand] = useState('Aqua Plus RO (Custom)');
  const [purifierModel, setPurifierModel] = useState('');
  const [installationDate, setInstallationDate] = useState('');
  const [registrationDate, setRegistrationDate] = useState(today);
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [consentSource, setConsentSource] = useState('In-person service visit agreement');
  const [defaultIntervalDays, setDefaultIntervalDays] = useState(90);
  const [customerNotes, setCustomerNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [duplicateWarningDismissed, setDuplicateWarningDismissed] = useState(false);

  useEffect(() => {
    if (customerToEdit) {
      setCustomerId(customerToEdit.customerId || '');
      setFullName(customerToEdit.fullName || '');
      setPrimaryPhone(customerToEdit.primaryPhone || '');
      setAlternatePhone(customerToEdit.alternatePhone || '');
      setAddress(customerToEdit.address || '');
      if (MADURAI_LOCALITIES.includes(customerToEdit.locality)) {
        setLocality(customerToEdit.locality);
        setCustomLocality('');
      } else {
        setLocality('Other');
        setCustomLocality(customerToEdit.locality || '');
      }
      setPurifierBrand(customerToEdit.purifierBrand || 'Aqua Plus RO (Custom)');
      setPurifierModel(customerToEdit.purifierModel || '');
      setInstallationDate(customerToEdit.installationDate || '');
      setRegistrationDate(customerToEdit.registrationDate || today);
      setWhatsappConsent(customerToEdit.whatsappConsent ?? false);
      setConsentSource(customerToEdit.consentSource || 'In-person service visit agreement');
      setDefaultIntervalDays(customerToEdit.defaultIntervalDays || 90);
      setCustomerNotes(customerToEdit.customerNotes || '');
    } else {
      const nextNum = existingCustomers.length + 1001;
      setCustomerId(`AP-${nextNum}`);
      setFullName('');
      setPrimaryPhone('');
      setAlternatePhone('');
      setAddress('');
      setLocality('Thirunagar');
      setCustomLocality('');
      setPurifierBrand('Aqua Plus RO (Custom)');
      setPurifierModel('');
      setInstallationDate('');
      setRegistrationDate(today);
      setWhatsappConsent(false);
      setConsentSource('In-person service visit agreement');
      setDefaultIntervalDays(90);
      setCustomerNotes('');
    }
    setDuplicateWarningDismissed(false);
    setSaveError(null);
  }, [customerToEdit, isOpen, existingCustomers.length]);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialog(dialogRef, isOpen);
  if (!isOpen) return null;


  // Duplicate phone detection
  const duplicateMatch = !duplicateWarningDismissed
    ? findDuplicatePhoneCustomer(primaryPhone, existingCustomers, customerToEdit?.id)
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    if (!fullName.trim() || !primaryPhone.trim()) {
      setSaveError('Please provide customer full name and primary phone number.');
      return;
    }

    if (duplicateMatch && !duplicateWarningDismissed) {
      return;
    }

    setSubmitting(true);
    try {
      const finalLocality = locality === 'Other' ? (customLocality.trim() || 'Madurai') : locality;
      const consentTimestamp = !whatsappConsent
        ? undefined
        : customerToEdit?.whatsappConsent
          ? customerToEdit.consentTimestamp
          : new Date().toISOString();
      const recordedConsentSource = !whatsappConsent
        ? undefined
        : customerToEdit?.whatsappConsent
          ? customerToEdit.consentSource
          : consentSource;

      await onSave({
        customerId: customerId.trim() || `AP-${Date.now().toString().slice(-4)}`,
        fullName: fullName.trim(),
        primaryPhone: primaryPhone.trim(),
        alternatePhone: alternatePhone.trim() || undefined,
        address: address.trim(),
        locality: finalLocality,
        customerNotes: customerNotes.trim() || undefined,
        purifierBrand: purifierBrand.trim(),
        purifierModel: purifierModel.trim() || undefined,
        installationDate: installationDate || undefined,
        registrationDate: registrationDate || today,
        whatsappConsent,
        consentTimestamp,
        consentSource: recordedConsentSource,
        status: customerToEdit?.status || 'active',
        defaultIntervalDays: Number(defaultIntervalDays) || 90,
        lastServiceDate: customerToEdit?.lastServiceDate,
        nextReminderDate: customerToEdit?.nextReminderDate,
        remindersPaused: customerToEdit?.remindersPaused || false,
      });
      onClose();
    } catch (err: any) {
      console.error(err);
      const msg = err?.message || 'Failed to save customer record. Please check details and retry.';
      setSaveError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sheet-overlay">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-form-title"
        onKeyDown={event => { if (event.key === 'Escape' && !submitting) onClose(); }}
        className="sheet"
      >
        <div className="sheet-header">
          <div className="sheet-header-text">
            <h2 id="customer-form-title" data-dialog-focus tabIndex={-1}>
              {isEditing ? `Edit ${displayName(customerToEdit.fullName)}` : 'New customer'}
            </h2>
            <p>{isEditing ? `${customerToEdit.customerId} · Update customer details` : 'Register customer & purifier details'}</p>
          </div>
          <button
            type="button"
            aria-label="Close customer form"
            disabled={submitting}
            onClick={onClose}
            className="sheet-close"
          >
            <X size={20} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="sheet-body">
            {saveError && (
              <p className="field-error" role="alert">{saveError}</p>
            )}

            {duplicateMatch && (
              <div className="sheet-section">
                <p className="field-error">
                  Possible duplicate phone: {primaryPhone} already belongs to {displayName(duplicateMatch.fullName)} ({duplicateMatch.customerId}, {duplicateMatch.locality}).
                </p>
                <div>
                  <button
                    type="button"
                    onClick={() => setDuplicateWarningDismissed(true)}
                    className="action"
                  >
                    Acknowledge &amp; save anyway
                  </button>
                </div>
              </div>
            )}

            <section className="sheet-section">
              <h3 className="sheet-section-title">Identity &amp; contact</h3>
              <div className="field-row">
                <label className="field">
                  <span className="field-label">Customer ID</span>
                  <input
                    type="text"
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    placeholder="e.g. AP-1005"
                    required
                  />
                </label>

                <label className="field">
                  <span className="field-label">Full name *</span>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. R. Murugesan"
                    required
                  />
                </label>

                <label className="field">
                  <span className="field-label">Primary phone (WhatsApp) *</span>
                  <input
                    type="tel"
                    value={primaryPhone}
                    onChange={(e) => {
                      setPrimaryPhone(e.target.value);
                      setDuplicateWarningDismissed(false);
                    }}
                    placeholder="e.g. 98421 45670"
                    required
                  />
                </label>

                <label className="field">
                  <span className="field-label">Alternate phone <span className="field-optional">Optional</span></span>
                  <input
                    type="tel"
                    value={alternatePhone}
                    onChange={(e) => setAlternatePhone(e.target.value)}
                    placeholder="e.g. 0452 2480000"
                  />
                </label>
              </div>

              <div className="field-row">
                <div className="field">
                  <label className="field">
                    <span className="field-label">Madurai locality *</span>
                    <select
                      value={locality}
                      onChange={(e) => setLocality(e.target.value)}
                    >
                      {MADURAI_LOCALITIES.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                      <option value="Other">Other Madurai locality...</option>
                    </select>
                  </label>
                  {locality === 'Other' && (
                    <input
                      type="text"
                      aria-label="Custom locality"
                      value={customLocality}
                      onChange={(e) => setCustomLocality(e.target.value)}
                      placeholder="Enter locality / neighborhood"
                    />
                  )}
                </div>

                <label className="field">
                  <span className="field-label">Street address &amp; landmark <span className="field-optional">Optional</span></span>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="House number, Street, Near landmark"
                  />
                </label>
              </div>
            </section>

            <section className="sheet-section">
              <h3 className="sheet-section-title">Purifier system</h3>
              <div className="field-row field-row-3">
                <label className="field">
                  <span className="field-label">Brand</span>
                  <select
                    value={purifierBrand}
                    onChange={(e) => setPurifierBrand(e.target.value)}
                  >
                    {POPULAR_RO_BRANDS.map((brand) => (
                      <option key={brand} value={brand}>
                        {brand}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">Model / specs <span className="field-optional">Optional</span></span>
                  <input
                    type="text"
                    value={purifierModel}
                    onChange={(e) => setPurifierModel(e.target.value)}
                    placeholder="e.g. Grand Plus 12L"
                  />
                </label>

                <label className="field">
                  <span className="field-label">Interval (days)</span>
                  <input
                    type="number"
                    min="30"
                    max="365"
                    step="15"
                    value={defaultIntervalDays}
                    onChange={(e) => setDefaultIntervalDays(Number(e.target.value))}
                  />
                </label>
              </div>
            </section>

            <section className="sheet-section">
              <h3 className="sheet-section-title">Reminder consent</h3>
              <label className="field-check">
                <input
                  type="checkbox"
                  checked={whatsappConsent}
                  onChange={(e) => setWhatsappConsent(e.target.checked)}
                />
                <span>Customer consents to WhatsApp maintenance reminders</span>
              </label>

              <label className="field">
                <span className="field-label">Consent recorded via</span>
                <select
                  value={consentSource}
                  onChange={(e) => setConsentSource(e.target.value)}
                >
                  <option value="In-person service visit agreement">In-person service visit agreement</option>
                  <option value="Phone call agreement">Agreed over phone call</option>
                  <option value="Installation order sheet">Installation work order signed</option>
                  <option value="WhatsApp chat confirmation">WhatsApp chat confirmation</option>
                </select>
              </label>
            </section>

            <section className="sheet-section">
              <label className="field">
                <span className="field-label">Field &amp; directions notes <span className="field-optional">Optional</span></span>
                <textarea
                  rows={2}
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                  placeholder="e.g. High borewell TDS (1100 ppm), preferred timing after 5 PM."
                />
              </label>
            </section>
          </div>

          <div className="sheet-footer">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="action"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="action action-primary"
            >
              {submitting ? 'Saving...' : isEditing ? 'Update customer' : 'Save customer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
