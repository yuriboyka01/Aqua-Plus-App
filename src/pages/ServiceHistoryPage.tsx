import { EmptyState, PageHeading, SearchField } from '../components/OperationsUI';
import { displayName } from '../utils/displayName';
import React, { useState, useMemo } from 'react';
import { Download } from 'lucide-react';
import { AppSettings, Customer, PaymentStatus, ServiceRecord } from '../types';
import { formatDisplayDate } from '../utils/dateUtils';
import { exportServiceRecordsToCsv } from '../utils/csvExport';
import { DEFAULT_SERVICE_CATEGORIES } from '../lib/constants';
import { normalizeServiceVisitBill } from '../utils/billGenerator';
import { BillPreviewModal } from '../components/BillPreviewModal';

interface ServiceHistoryPageProps {
  serviceRecords: ServiceRecord[];
  customers: Customer[];
  settings?: AppSettings;
  onOpenCustomerDetail: (customer: Customer) => void;
  onUpdatePaymentStatus?: (serviceRecordId: string, status: PaymentStatus) => Promise<void>;
}

export const ServiceHistoryPage: React.FC<ServiceHistoryPageProps> = ({
  serviceRecords,
  customers,
  settings,
  onOpenCustomerDetail,
  onUpdatePaymentStatus,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [selectedRecord, setSelectedRecord] = useState<ServiceRecord | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>();
    customers.forEach((c) => map.set(c.id, c));
    return map;
  }, [customers]);

  const filteredRecords = useMemo(() => {
    return serviceRecords.filter((rec) => {
      if (categoryFilter !== 'all' && rec.serviceCategory !== categoryFilter) return false;
      if (paymentFilter !== 'all' && rec.paymentStatus !== paymentFilter) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesName = rec.customerName.toLowerCase().includes(q);
        const matchesPhone = rec.customerPhone.includes(q);
        const matchesBill = (rec.billNumber || '').toLowerCase().includes(q);
        const matchesWork = (rec.workPerformed || '').toLowerCase().includes(q);
        const matchesParts = (rec.filtersReplaced || '').toLowerCase().includes(q);
        const matchesNotes = (rec.technicianNotes || '').toLowerCase().includes(q);
        if (!matchesName && !matchesPhone && !matchesBill && !matchesWork && !matchesParts && !matchesNotes) return false;
      }
      return true;
    });
  }, [serviceRecords, categoryFilter, paymentFilter, search]);

  // Aggregate metrics
  const totalRevenue = useMemo(() => {
    return serviceRecords.reduce((acc, curr) => acc + (Number(curr.totalAmount) || 0), 0);
  }, [serviceRecords]);

  const paidRevenue = useMemo(() => {
    return serviceRecords
      .filter((s) => s.paymentStatus === 'Paid')
      .reduce((acc, curr) => acc + (Number(curr.totalAmount) || 0), 0);
  }, [serviceRecords]);

  const pendingRevenue = totalRevenue - paidRevenue;

  const handleMarkPaid = async (rec: ServiceRecord) => {
    if (!onUpdatePaymentStatus) return;
    setUpdatingId(rec.id);
    try {
      await onUpdatePaymentStatus(rec.id, 'Paid');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="directory-page">
      <PageHeading
        title="Service history"
        detail={
          <span className="tabular-nums">
            {serviceRecords.length} visits · ₹{paidRevenue.toLocaleString('en-IN')} paid · ₹{pendingRevenue.toLocaleString('en-IN')} pending
          </span>
        }
        actions={
          <button
            type="button"
            onClick={() => exportServiceRecordsToCsv(filteredRecords)}
            disabled={filteredRecords.length === 0}
            className="action"
          >
            <Download size={16} strokeWidth={1.5} />
            <span>Export CSV</span>
          </button>
        }
      />

      <div className="grid gap-2.5">
        <SearchField
          label="Search service history"
          placeholder="Name, phone, bill #, parts, TDS notes..."
          value={search}
          onChange={setSearch}
        />
        <div className="field-row">
          <label className="field">
            <select
              aria-label="Service category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All service categories</option>
              {DEFAULT_SERVICE_CATEGORIES.map((cat) => (
                <option key={cat.category} value={cat.category}>
                  {cat.category}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <select
              aria-label="Payment status"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
            >
              <option value="all">All payments</option>
              <option value="Paid">Paid</option>
              <option value="Pending">Pending</option>
              <option value="Partial">Partial</option>
            </select>
          </label>
        </div>
      </div>

      <div className="section-title">
        <h2>Visit log</h2>
        <p className="tabular-nums" aria-live="polite">{filteredRecords.length} shown</p>
      </div>

      {filteredRecords.length === 0 ? (
        <EmptyState
          title="No matching service records"
          action={
            (search || categoryFilter !== 'all' || paymentFilter !== 'all') ? (
              <button
                type="button"
                className="action"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                  setPaymentFilter('all');
                }}
              >
                Clear filters
              </button>
            ) : undefined
          }
        >
          Adjust your search filters or log a completed visit to populate history.
        </EmptyState>
      ) : (
        <ul className="register-list bills-register" style={{ borderTop: '1px solid var(--color-rule)', borderBottom: '1px solid var(--color-rule)' }}>
          {filteredRecords.map((rec) => {
            const cust = customerMap.get(rec.customerId);
            const name = displayName(rec.customerName);
            const displayId = cust?.customerId || rec.billNumber || '—';
            const meta = [
              formatDisplayDate(rec.serviceDate),
              rec.serviceCategory,
              cust?.locality,
            ].filter(Boolean).join(' · ');
            return (
              <li key={rec.id} className="register-row">
                <span className="register-row-id">{displayId}</span>
                <div className="register-row-main">
                  {cust ? (
                    <button
                      type="button"
                      className="register-row-title"
                      onClick={() => onOpenCustomerDetail(cust)}
                    >
                      {name}
                    </button>
                  ) : (
                    <strong className="register-row-title">{name}</strong>
                  )}
                  <p className="register-row-meta tabular-nums">
                    {displayId !== '—' && (
                      <span className="register-row-inline-id">{displayId} · </span>
                    )}
                    {meta}
                  </p>
                  {(rec.workPerformed || rec.filtersReplaced) && (
                    <p className="register-row-meta">
                      {[rec.workPerformed, rec.filtersReplaced ? `Parts: ${rec.filtersReplaced}` : ''].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="register-row-aside">
                  <div className="grid justify-items-end gap-0.5">
                    <strong className="text-[15px] font-bold text-[var(--color-ink)] tabular-nums">
                      ₹{rec.totalAmount}
                    </strong>
                  </div>
                  <div className="register-row-footer">
                    {rec.paymentStatus !== 'Paid' ? (
                      <span className="stamp-overdue">{rec.paymentStatus}</span>
                    ) : (
                      <span className="field-hint">Paid</span>
                    )}
                    <div className="register-row-text-actions">
                      <button
                        type="button"
                        onClick={() => setSelectedRecord(rec)}
                      >
                        Bill / PDF
                      </button>
                      {rec.paymentStatus !== 'Paid' && onUpdatePaymentStatus && (
                        <button
                          type="button"
                          disabled={updatingId === rec.id}
                          onClick={() => void handleMarkPaid(rec)}
                        >
                          {updatingId === rec.id ? '...' : 'Mark paid'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <BillPreviewModal
        isOpen={Boolean(selectedRecord)}
        onClose={() => setSelectedRecord(null)}
        billData={selectedRecord ? normalizeServiceVisitBill(selectedRecord) : null}
        settings={settings}
        customerCode={selectedRecord ? customerMap.get(selectedRecord.customerId)?.customerId : undefined}
      />
    </div>
  );
};
