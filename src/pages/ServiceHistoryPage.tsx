import { EmptyState, PageHeading, SearchField } from '../components/OperationsUI';
import { displayName } from '../utils/displayName';
import React, { useState, useMemo } from 'react';
import { Download, X } from 'lucide-react';
import { ServiceRecord, Customer } from '../types';
import { formatDisplayDate } from '../utils/dateUtils';
import { exportServiceRecordsToCsv } from '../utils/csvExport';
import { DEFAULT_SERVICE_CATEGORIES } from '../lib/constants';

interface ServiceHistoryPageProps {
  serviceRecords: ServiceRecord[];
  customers: Customer[];
  onOpenCustomerDetail: (customer: Customer) => void;
}

export const ServiceHistoryPage: React.FC<ServiceHistoryPageProps> = ({
  serviceRecords,
  customers,
  onOpenCustomerDetail,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [selectedRecord, setSelectedRecord] = useState<ServiceRecord | null>(null);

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
        const matchesWork = (rec.workPerformed || '').toLowerCase().includes(q);
        const matchesParts = (rec.filtersReplaced || '').toLowerCase().includes(q);
        const matchesNotes = (rec.technicianNotes || '').toLowerCase().includes(q);
        if (!matchesName && !matchesPhone && !matchesWork && !matchesParts && !matchesNotes) return false;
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
          placeholder="Name, phone, parts, TDS notes..."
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
        <ul className="register-list" style={{ borderTop: '1px solid var(--color-rule)', borderBottom: '1px solid var(--color-rule)' }}>
          {filteredRecords.map((rec) => {
            const cust = customerMap.get(rec.customerId);
            const name = displayName(rec.customerName);
            const meta = [
              formatDisplayDate(rec.serviceDate),
              rec.serviceCategory,
              cust?.locality,
            ].filter(Boolean).join(' · ');
            return (
              <li key={rec.id} className="register-row">
                <span className="register-row-id">{cust?.customerId || '—'}</span>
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
                    {cust?.customerId && (
                      <span className="register-row-inline-id">{cust.customerId} · </span>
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
                  <strong className="text-[15px] font-bold text-[var(--color-ink)] tabular-nums">
                    ₹{rec.totalAmount}
                  </strong>
                  {rec.paymentStatus !== 'Paid' ? (
                    <span className="stamp-overdue">{rec.paymentStatus}</span>
                  ) : (
                    <span className="field-hint">Paid</span>
                  )}
                  <button
                    type="button"
                    className="action action-subtle"
                    onClick={() => setSelectedRecord(rec)}
                  >
                    Slip
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Certified Inspection Slip Modal */}
      {selectedRecord && (
        <div className="sheet-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="audit-slip-title"
            onKeyDown={event => { if (event.key === 'Escape') setSelectedRecord(null); }}
            className="sheet"
          >
            <div className="sheet-header">
              <div className="sheet-header-text">
                <h3 id="audit-slip-title">Service audit record</h3>
                <p className="tabular-nums">{formatDisplayDate(selectedRecord.serviceDate)} · {selectedRecord.serviceCategory}</p>
              </div>
              <button
                type="button"
                aria-label="Close service audit record"
                onClick={() => setSelectedRecord(null)}
                className="sheet-close"
              >
                <X size={20} strokeWidth={1.5} />
              </button>
            </div>

            <div className="sheet-body">
              <div className="sheet-kv">
                <div className="sheet-kv-row">
                  <span>Customer</span>
                  <strong>{displayName(selectedRecord.customerName)}</strong>
                </div>
                {selectedRecord.customerPhone && (
                  <div className="sheet-kv-row">
                    <span>Phone</span>
                    <strong>{selectedRecord.customerPhone}</strong>
                  </div>
                )}
                {selectedRecord.customerAddress && (
                  <div className="sheet-kv-row">
                    <span>Address</span>
                    <strong>{selectedRecord.customerAddress}</strong>
                  </div>
                )}
                {selectedRecord.problemReported && (
                  <div className="sheet-kv-row">
                    <span>Problem reported</span>
                    <strong>{selectedRecord.problemReported}</strong>
                  </div>
                )}
                <div className="sheet-kv-row">
                  <span>Work performed</span>
                  <strong>{selectedRecord.workPerformed}</strong>
                </div>
                {selectedRecord.filtersReplaced && (
                  <div className="sheet-kv-row">
                    <span>Parts replaced</span>
                    <strong>{selectedRecord.filtersReplaced}</strong>
                  </div>
                )}
                {selectedRecord.technicianNotes && (
                  <div className="sheet-kv-row">
                    <span>Readings</span>
                    <strong>{selectedRecord.technicianNotes}</strong>
                  </div>
                )}
                <div className="sheet-kv-row">
                  <span>Charges</span>
                  <strong>Labour ₹{selectedRecord.serviceCharge} + Parts ₹{selectedRecord.partsCharge} = ₹{selectedRecord.totalAmount} ({selectedRecord.paymentStatus})</strong>
                </div>
                <div className="sheet-kv-row">
                  <span>Next reminder</span>
                  <strong>
                    {formatDisplayDate(selectedRecord.nextReminderDate)}
                    {selectedRecord.recommendedIntervalDays ? ` (${selectedRecord.recommendedIntervalDays}d)` : ''}
                    {selectedRecord.isDateOverridden ? ' · Overridden' : ''}
                  </strong>
                </div>
              </div>
            </div>

            <div className="sheet-footer">
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="action"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const receiptText = [
                    `*Aqua Plus RO Tech • Service Receipt*`,
                    `Customer: ${selectedRecord.customerName}`,
                    `Date: ${formatDisplayDate(selectedRecord.serviceDate)}`,
                    `Category: ${selectedRecord.serviceCategory}`,
                    `Work: ${selectedRecord.workPerformed}`,
                    selectedRecord.filtersReplaced ? `Parts: ${selectedRecord.filtersReplaced}` : '',
                    selectedRecord.technicianNotes ? `Readings: ${selectedRecord.technicianNotes}` : '',
                    `Total: ₹${selectedRecord.totalAmount} (${selectedRecord.paymentStatus})`,
                    `Next Due: ${formatDisplayDate(selectedRecord.nextReminderDate)}`,
                  ]
                    .filter(Boolean)
                    .join('\n');
                  navigator.clipboard?.writeText(receiptText);
                }}
                className="action action-primary"
              >
                Copy receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
