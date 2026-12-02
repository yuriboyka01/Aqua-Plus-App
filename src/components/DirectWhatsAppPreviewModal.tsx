import { useDialog } from './useDialog';
import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Customer, Reminder, AppSettings } from '../types';
import { renderWhatsAppMessage, generateIdempotencyKey } from '../utils/businessLogic';
import { formatDisplayDate } from '../utils/dateUtils';
import { displayName } from '../utils/displayName';
import { sendWhatsAppReminder } from '../services/apiService';

interface DirectWhatsAppPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  reminder: Reminder | null;
  customer: Customer | null;
  settings: AppSettings;
}

export const DirectWhatsAppPreviewModal: React.FC<DirectWhatsAppPreviewModalProps> = ({
  isOpen,
  onClose,
  reminder,
  customer,
  settings,
}) => {

  const [language, setLanguage] = useState<'en' | 'ta'>('en');
  const [copied, setCopied] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [apiResult, setApiResult] = useState<{ success: boolean; message: string } | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialog(dialogRef, isOpen && !!reminder && !!customer);
  if (!isOpen || !reminder || !customer) return null;

  const cleanPhone = customer.primaryPhone.replace(/\D/g, '');
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

  // Render message using active template
  const rawTemplate = language === 'en' ? settings.whatsappTemplateEn : settings.whatsappTemplateTa;
  const renderedMessage = renderWhatsAppMessage(rawTemplate, {
    customerName: customer.fullName,
    lastServiceDate: formatDisplayDate(reminder.lastServiceDate || customer.lastServiceDate),
    businessPhone: settings.primaryPhone,
    businessName: settings.businessName,
    purifierBrand: customer.purifierBrand,
  });

  const idempotencyKey = generateIdempotencyKey(
    customer.id,
    reminder.serviceRecordId || reminder.id,
    reminder.reminderDate
  );

  const directWhatsAppUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(renderedMessage)}`;

  const handleCopyMessage = () => {
    navigator.clipboard.writeText(renderedMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTriggerApiSend = async () => {
    setDispatching(true);
    setApiResult(null);
    try {
      const res = await sendWhatsAppReminder(customer.id, reminder.id, language);
      if (res.success) {
        setApiResult({
          success: true,
          message: `Accepted by Meta. Delivery confirmation will appear when Meta reports it. Message ID: ${res.providerMessageId || 'Not provided'}`,
        });
      } else {
        setApiResult({
          success: false,
          message: res.error || 'Meta WhatsApp Cloud API reported a failure or credentials are not configured.',
        });
      }
    } catch (err: any) {
      setApiResult({
        success: false,
        message: err?.message || 'Failed to dispatch via Meta API',
      });
    } finally {
      setDispatching(false);
    }
  };

  const name = displayName(customer.fullName);

  return (
    <div className="sheet-overlay">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="whatsapp-preview-title"
        onKeyDown={event => { if (event.key === 'Escape' && !dispatching) onClose(); }}
        className="sheet sheet-compact"
      >
        <div className="sheet-header">
          <div className="sheet-header-text">
            <h2 id="whatsapp-preview-title" data-dialog-focus tabIndex={-1}>WhatsApp reminder</h2>
            <p className="tabular-nums">{name} · +{waPhone}</p>
          </div>
          <button
            type="button"
            aria-label="Close WhatsApp preview"
            disabled={dispatching}
            onClick={onClose}
            className="sheet-close"
          >
            <X size={20} strokeWidth={1.5} />
          </button>
        </div>

        <div className="sheet-body">
          <div className="sheet-kv">
            <div className="sheet-kv-row">
              <span>Recipient</span>
              <strong>{name}{customer.locality ? ` · ${customer.locality}` : ''}</strong>
            </div>
            <div className="sheet-kv-row">
              <span>Due date</span>
              <strong>{formatDisplayDate(reminder.reminderDate)}</strong>
            </div>
          </div>

          {!customer.whatsappConsent && (
            <p className="field-error">
              No recorded WhatsApp consent for this customer. A manual phone call is recommended.
            </p>
          )}

          <div className="register-tabs" role="tablist" aria-label="Message language">
            <button
              type="button"
              role="tab"
              aria-selected={language === 'en'}
              onClick={() => setLanguage('en')}
            >
              English
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={language === 'ta'}
              onClick={() => setLanguage('ta')}
            >
              தமிழ் (Tamil)
            </button>
          </div>

          <section className="sheet-section" style={{ borderTop: 0, paddingTop: 0 }}>
            <div className="section-title">
              <span className="field-label">Message preview</span>
              <button type="button" onClick={handleCopyMessage} className="action action-subtle">
                {copied ? 'Copied' : 'Copy text'}
              </button>
            </div>
            <p className="sheet-preview">{renderedMessage}</p>
            <p className="field-hint tabular-nums">
              Template: service_maintenance_reminder · Key: {idempotencyKey.slice(0, 24)}…
            </p>
          </section>

          {apiResult && (
            <p className={apiResult.success ? 'field-hint' : 'field-error'} role="status">
              <strong>{apiResult.success ? 'Provider accepted: ' : 'Provider notice: '}</strong>
              {apiResult.message}
            </p>
          )}
        </div>

        <div className="sheet-footer">
          <a
            href={customer.whatsappConsent ? directWhatsAppUrl : undefined}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!customer.whatsappConsent}
            className={`action ${customer.whatsappConsent ? '' : 'opacity-50 pointer-events-none'}`}
          >
            {customer.whatsappConsent ? 'Open WhatsApp' : 'Consent required'}
          </a>
          <button
            type="button"
            onClick={handleTriggerApiSend}
            disabled={dispatching || !customer.whatsappConsent}
            className="action action-primary"
          >
            {dispatching ? 'Sending...' : 'Send via Meta'}
          </button>
        </div>
      </div>
    </div>
  );
};
