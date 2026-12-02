import { EmptyState, PageHeading } from '../components/OperationsUI';
import React from 'react';
import { OwnerReport, AppSettings } from '../types';
import { formatDisplayDate, formatDisplayDateTime } from '../utils/dateUtils';

interface DailyReportsPageProps {
  reports: OwnerReport[];
  settings: AppSettings;
  onRunBatch: () => Promise<void>;
  onOpenReport: (report: OwnerReport) => void;
  batchRunning: boolean;
}

export const DailyReportsPage: React.FC<DailyReportsPageProps> = ({
  reports,
  settings,
  onRunBatch,
  onOpenReport,
  batchRunning,
}) => {
  return (
    <div className="directory-page">
      <PageHeading
        title="Daily reports"
        detail={
          <span className="tabular-nums">
            {reports.length} digests · Scheduled {settings.dailyReportTime || '09:00'} IST
          </span>
        }
        actions={
          <button
            type="button"
            onClick={onRunBatch}
            disabled={batchRunning}
            className="action action-primary"
          >
            {batchRunning ? 'Running batch...' : 'Run morning batch'}
          </button>
        }
      />

      <section className="sheet-section" style={{ borderTop: 0, paddingTop: 0 }}>
        <h2 className="sheet-section-title">Batch schedule</h2>
        <div className="sheet-kv">
          <div className="sheet-kv-row">
            <span>Status</span>
            <strong>{settings.scheduledProcessingEnabled ? 'Active' : 'Standby'}</strong>
          </div>
          <div className="sheet-kv-row">
            <span>Recipient</span>
            <strong>{settings.ownerNotificationEmail || 'aquaplusrosales@gmail.com'}</strong>
          </div>
          <div className="sheet-kv-row">
            <span>Schedule</span>
            <strong>{settings.dailyReportTime || '09:00'} IST (Asia/Kolkata)</strong>
          </div>
          <div className="sheet-kv-row">
            <span>Last run</span>
            <strong>{settings.lastScheduledRun ? formatDisplayDateTime(settings.lastScheduledRun) : 'Not yet run'}</strong>
          </div>
        </div>
      </section>

      <div className="section-title">
        <h2>Digest archive</h2>
        <p className="tabular-nums">{reports.length} {reports.length === 1 ? 'report' : 'reports'}</p>
      </div>

      {reports.length === 0 ? (
        <EmptyState title="No morning reports generated yet">
          Run the morning batch above to compile your first daily digest.
        </EmptyState>
      ) : (
        <ul className="register-list" style={{ borderTop: '1px solid var(--color-rule)', borderBottom: '1px solid var(--color-rule)' }}>
          {reports.map((rpt) => (
            <li key={rpt.id} className="register-row">
              <div className="register-row-main">
                <strong className="register-row-title">
                  {formatDisplayDate(rpt.reportDate)} briefing
                </strong>
                <p className="register-row-meta tabular-nums">
                  {rpt.status === 'sent' ? 'Sent' : 'Compiled'} · {rpt.recipientEmail} · {formatDisplayDateTime(rpt.generatedAt)}
                </p>
                <p className="register-row-meta tabular-nums">
                  {rpt.dueToday} due · {rpt.overdueCount} overdue · {rpt.completedToday} done · {rpt.messagesSentCount} sent · {rpt.manualFollowUpsCount} follow-ups
                </p>
              </div>
              <div className="register-row-aside">
                <button
                  type="button"
                  onClick={() => onOpenReport(rpt)}
                  className="action"
                >
                  View
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
