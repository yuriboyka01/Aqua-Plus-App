import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, MessageSquare, Printer, Share2, X } from 'lucide-react';
import type { AppSettings } from '../types';
import { BUSINESS_CONFIG } from '../lib/constants';
import { isNativeShell } from '../utils/apiUtils';
import { formatDisplayDate } from '../utils/dateUtils';
import {
  type PrintableBillData,
  downloadOrShareBillPdf,
  formatBillText,
} from '../utils/billGenerator';
import { useDialog } from './useDialog';

export interface BillPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  billData: PrintableBillData | null;
  settings?: AppSettings;
  customerCode?: string;
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${inrFormatter.format(safe)}`;
}

export const BillPreviewModal: React.FC<BillPreviewModalProps> = ({
  isOpen,
  onClose,
  billData,
  settings,
  customerCode,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const open = isOpen && Boolean(billData);
  useDialog(dialogRef, open);

  useEffect(() => {
    setStatusMessage(null);
    setCopied(false);
    setPdfLoading(false);
  }, [billData?.billNumber, open]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!open || !billData) return null;

  const native = isNativeShell();
  const businessName = settings?.businessName || BUSINESS_CONFIG.businessName;
  const businessAddress = settings?.businessAddress || BUSINESS_CONFIG.businessAddress;
  const primaryPhone = settings?.primaryPhone || BUSINESS_CONFIG.primaryPhone;
  const secondaryPhone = settings?.secondaryPhone || BUSINESS_CONFIG.secondaryPhone;
  const businessEmail = settings?.businessEmail || BUSINESS_CONFIG.businessEmail;

  const docTitle = billData.billKind === 'service_visit' ? 'Service Bill' : 'Customer Bill';
  const showAdjustment =
    billData.isCustomTotal && Math.abs(billData.subtotal - billData.totalAmount) > 0.01;
  const adjustment = billData.totalAmount - billData.subtotal;

  const digits = (billData.customerPhone || '').replace(/\D/g, '');
  const waDigits = digits.length === 10 ? `91${digits}` : digits;
  const billText = formatBillText(billData, settings);
  const whatsappUrl = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(billText)}`
    : `https://wa.me/?text=${encodeURIComponent(billText)}`;

  const handleDownloadOrSharePdf = async () => {
    if (pdfLoading) return;
    setPdfLoading(true);
    setStatusMessage(null);
    try {
      const res = await downloadOrShareBillPdf(billData, settings);
      setStatusMessage({
        tone: 'ok',
        text: res.mode === 'native_share' ? `Ready to share ${res.filename}` : `Downloaded ${res.filename}`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not generate PDF bill.',
      });
    } finally {
      setPdfLoading(false);
    }
  };

  const handleCopyText = async () => {
    setStatusMessage(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard access is unavailable in this browser.');
      }
      await navigator.clipboard.writeText(billText);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2200);
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not copy bill text.',
      });
    }
  };

  const handlePrint = () => {
    setStatusMessage(null);
    window.print();
  };

  return (
    <div className="sheet-overlay">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bill-preview-title"
        className="sheet sm:max-w-[640px]"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !pdfLoading) onClose();
        }}
      >
        <div className="sheet-header no-print">
          <div className="sheet-header-text">
            <h2 id="bill-preview-title" data-dialog-focus tabIndex={-1}>
              {docTitle} · {billData.billNumber}
            </h2>
            <p className="tabular-nums">
              {formatDisplayDate(billData.billDate)} · {billData.customerName}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close bill preview"
            onClick={onClose}
            disabled={pdfLoading}
            className="sheet-close no-print"
          >
            <X size={20} strokeWidth={1.5} />
          </button>
        </div>

        <div className="sheet-body">
          {statusMessage && (
            <p
              role={statusMessage.tone === 'error' ? 'alert' : 'status'}
              className={`no-print ${statusMessage.tone === 'error' ? 'visit-error mb-0' : 'field-hint font-semibold text-[var(--color-ink)]'}`}
            >
              {statusMessage.text}
            </p>
          )}

          <article className="bill-print-surface bg-[var(--color-sheet)] border border-[var(--color-rule-strong)] rounded-[3px] p-4 sm:p-5 grid gap-4 text-[var(--color-ink)]">
            {/* Business Header */}
            <header className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--color-rule)]">
              <div className="min-w-0 grid gap-1">
                <h3 className="text-[18px] font-bold leading-tight text-[var(--color-ink)]">
                  {businessName}
                </h3>
                {businessAddress && (
                  <p className="text-[12px] text-[var(--color-ink-muted)] leading-snug">
                    {businessAddress}
                  </p>
                )}
                <p className="text-[12px] text-[var(--color-ink-muted)] tabular-nums">
                  Ph: {primaryPhone}
                  {secondaryPhone ? ` / ${secondaryPhone}` : ''}
                  {businessEmail ? ` · ${businessEmail}` : ''}
                </p>
              </div>

              <div className="grid justify-items-end gap-1 text-right">
                <span className="text-[12px] font-bold tracking-[0.04em] uppercase text-[var(--color-ink-muted)]">
                  {docTitle}
                </span>
                <strong className="text-[15px] font-bold text-[var(--color-ink)] tabular-nums">
                  {billData.billNumber}
                </strong>
                <span className="text-[12px] text-[var(--color-ink-muted)] tabular-nums">
                  {formatDisplayDate(billData.billDate)}
                </span>
                {billData.paymentStatus === 'Paid' ? (
                  <span className="inline-block text-[11px] font-bold uppercase tracking-[0.04em] px-1.5 py-0.5 border border-[var(--color-ink)] rounded-[3px] text-[var(--color-ink)]">
                    PAID
                  </span>
                ) : (
                  <span className="stamp-overdue">{billData.paymentStatus}</span>
                )}
              </div>
            </header>

            {/* Customer & Visit Info */}
            <div className="grid gap-3 sm:grid-cols-2 pb-3 border-b border-[var(--color-rule)] text-[13px]">
              <div className="grid gap-0.5 align-content-start">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--color-ink-muted)]">
                  Bill to
                </span>
                <strong className="text-[15px] font-semibold text-[var(--color-ink)]">
                  {billData.customerName}
                  {customerCode ? (
                    <span className="ml-1.5 text-[12px] font-medium text-[var(--color-ink-muted)] tabular-nums">
                      ({customerCode})
                    </span>
                  ) : null}
                </strong>
                {billData.customerPhone && (
                  <span className="text-[var(--color-ink-muted)] tabular-nums">
                    Ph: {billData.customerPhone}
                  </span>
                )}
                {billData.customerAddress && (
                  <span className="text-[var(--color-ink-muted)] leading-snug">
                    {billData.customerAddress}
                  </span>
                )}
              </div>

              {billData.billKind === 'service_visit' && (
                <div className="grid gap-0.5 align-content-start">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--color-ink-muted)]">
                    Service details
                  </span>
                  {billData.serviceCategory && (
                    <strong className="text-[14px] font-semibold text-[var(--color-ink)]">
                      {billData.serviceCategory}
                    </strong>
                  )}
                  {billData.workPerformed && (
                    <span className="text-[var(--color-ink-muted)] leading-snug">
                      {billData.workPerformed}
                    </span>
                  )}
                  {billData.technicianNotes && (
                    <span className="text-[12px] text-[var(--color-ink-muted)] tabular-nums">
                      Readings: {billData.technicianNotes}
                    </span>
                  )}
                  {billData.nextReminderDate && (
                    <span className="text-[12px] font-semibold text-[var(--color-ink)] tabular-nums">
                      Next reminder: {formatDisplayDate(billData.nextReminderDate)}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Itemized Lines Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[13px] tabular-nums">
                <thead>
                  <tr className="bg-[var(--color-paper-alt)] border-y border-[var(--color-rule)] text-[12px] font-semibold text-[var(--color-ink-muted)]">
                    <th className="py-2 px-2 text-left">Item</th>
                    <th className="py-2 px-2 text-right w-14">Qty</th>
                    <th className="py-2 px-2 text-right w-24">Rate</th>
                    <th className="py-2 px-2 text-right w-24">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {billData.lines.map((line, idx) => (
                    <tr
                      key={`${line.description}-${idx}`}
                      className="border-b border-[var(--color-rule)] align-top"
                    >
                      <td className="py-2 px-2 text-left">
                        <span className="font-semibold text-[var(--color-ink)]">
                          {line.description}
                        </span>
                        {line.typeLabel && (
                          <span className="ml-1.5 text-[11px] font-medium text-[var(--color-ink-muted)]">
                            ({line.typeLabel})
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right text-[var(--color-ink)]">
                        {line.quantity}
                      </td>
                      <td className="py-2 px-2 text-right text-[var(--color-ink-muted)]">
                        {formatInr(line.unitPrice)}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold text-[var(--color-ink)]">
                        {formatInr(line.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals & Notes */}
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px] items-start pt-1">
              <div className="grid gap-1 text-[12px] text-[var(--color-ink-muted)]">
                {billData.notes && (
                  <p>
                    <strong className="text-[var(--color-ink)] font-semibold">Notes: </strong>
                    {billData.notes}
                  </p>
                )}
                <p>Thank you for choosing {businessName}.</p>
              </div>

              <div className="sheet-kv">
                {showAdjustment && (
                  <>
                    <div className="sheet-kv-row">
                      <span>Subtotal</span>
                      <strong>{formatInr(billData.subtotal)}</strong>
                    </div>
                    <div className="sheet-kv-row">
                      <span>{adjustment < 0 ? 'Discount' : 'Adjustment'}</span>
                      <strong>
                        {adjustment < 0
                          ? `-${formatInr(Math.abs(adjustment))}`
                          : `+${formatInr(adjustment)}`}
                      </strong>
                    </div>
                  </>
                )}
                <div className="sheet-kv-row">
                  <span className="font-semibold text-[var(--color-ink)]">Final Total</span>
                  <strong className="text-[16px] font-bold">{formatInr(billData.totalAmount)}</strong>
                </div>
              </div>
            </div>
          </article>
        </div>

        <div className="sheet-footer no-print flex-wrap">
          <button
            type="button"
            className="action action-primary min-w-[132px]"
            onClick={handleDownloadOrSharePdf}
            disabled={pdfLoading}
          >
            {native ? <Share2 size={16} strokeWidth={1.5} /> : <Download size={16} strokeWidth={1.5} />}
            <span>
              {pdfLoading
                ? native
                  ? 'Preparing...'
                  : 'Generating...'
                : native
                  ? 'Share PDF'
                  : 'Download PDF'}
            </span>
          </button>

          {!native && (
            <button
              type="button"
              className="action min-w-[96px]"
              onClick={handlePrint}
            >
              <Printer size={16} strokeWidth={1.5} />
              <span>Print</span>
            </button>
          )}

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="action min-w-[116px]"
          >
            <MessageSquare size={16} strokeWidth={1.5} />
            <span>WhatsApp</span>
          </a>

          <button
            type="button"
            className="action min-w-[116px]"
            onClick={handleCopyText}
          >
            {copied ? <Check size={16} strokeWidth={1.5} /> : <Copy size={16} strokeWidth={1.5} />}
            <span>{copied ? 'Copied' : 'Copy text'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default BillPreviewModal;
