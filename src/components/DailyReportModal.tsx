import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useDialog } from './useDialog';
import { OwnerReport } from '../types';
import { formatDisplayDate } from '../utils/dateUtils';
import { testEmailIntegration } from '../services/apiService';

interface DailyReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: OwnerReport | null;
}

export const DailyReportModal: React.FC<DailyReportModalProps> = ({ isOpen, onClose, report }) => {
  const [copied, setCopied] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialog(dialogRef, isOpen && !!report);
  if (!isOpen || !report) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(report.summaryText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSendEmailTest = async () => {
    setSendingEmail(true);
    setEmailStatusMsg(null);
    try {
      const res = await testEmailIntegration(report.recipientEmail);
      if (res.success) {
        setEmailStatusMsg('Report email successfully dispatched to owner address.');
      } else {
        setEmailStatusMsg(res.error || 'Email SMTP credentials not configured on the server.');
      }
    } catch (err: any) {
      setEmailStatusMsg(err?.message || 'Failed to dispatch email');
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="sheet-overlay">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="daily-report-title"
        onKeyDown={event => { if (event.key === 'Escape' && !sendingEmail) onClose(); }}
        className="sheet"
      >
        <div className="sheet-header">
          <div className="sheet-header-text">
            <h2 id="daily-report-title" data-dialog-focus tabIndex={-1}>Daily digest report</h2>
            <p className="tabular-nums">{formatDisplayDate(report.reportDate)} · {report.recipientEmail}</p>
          </div>
          <button
            type="button"
            aria-label="Close daily report"
            onClick={onClose}
            className="sheet-close"
          >
            <X size={20} strokeWidth={1.5} />
          </button>
        </div>

        <div className="sheet-body">
          <div className="sheet-kv">
            <div className="sheet-kv-row">
              <span>Registered fleet</span>
              <strong>{report.totalCustomers}</strong>
            </div>
            <div className="sheet-kv-row">
              <span>Due today</span>
              <strong>{report.dueToday}</strong>
            </div>
            <div className="sheet-kv-row">
              <span>Overdue</span>
              <strong className={report.overdueCount > 0 ? 'text-[var(--color-stamp-red)]' : ''}>{report.overdueCount}</strong>
            </div>
            <div className="sheet-kv-row">
              <span>Done today</span>
              <strong>{report.completedToday}</strong>
            </div>
            <div className="sheet-kv-row">
              <span>Delivery status</span>
              <strong>{report.status === 'sent' ? 'Dispatched via email' : 'Compiled'}</strong>
            </div>
          </div>

          <section className="sheet-section" style={{ borderTop: 0, paddingTop: 0 }}>
            <div className="section-title">
              <span className="field-label">Report summary</span>
              <button type="button" onClick={handleCopy} className="action action-subtle">
                {copied ? 'Copied' : 'Copy text'}
              </button>
            </div>
            <pre className="sheet-preview" style={{ maxHeight: 300, overflow: 'auto', fontFamily: 'inherit' }}>
              {report.summaryText}
            </pre>
          </section>

          {emailStatusMsg && (
            <p className="field-hint" role="status">{emailStatusMsg}</p>
          )}
        </div>

        <div className="sheet-footer">
          <button type="button" onClick={onClose} className="action">Close</button>
          <button
            type="button"
            onClick={handleSendEmailTest}
            disabled={sendingEmail}
            className="action action-primary"
          >
            {sendingEmail ? 'Sending...' : 'Send test email'}
          </button>
        </div>
      </div>
    </div>
  );
};
