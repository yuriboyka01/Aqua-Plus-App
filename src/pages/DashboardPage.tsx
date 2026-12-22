import { useState } from 'react';
import { Check } from 'lucide-react';
import { type Customer, type ServiceRecord, type Reminder, type MessageAttempt, type InventoryItem, getStockStatus } from '../types';
import { calculateNextReminderDate, formatDisplayDateTime, getDaysUntilDate, getTodayKolkata, normalizeDateKey } from '../utils/dateUtils';
import { buildLatestWhatsAppAttemptsMap, classifyReminderForQueue } from '../utils/businessLogic';
import { displayName } from '../utils/displayName';
import type { ActiveTab } from '../components/Sidebar';
import { Count, EmptyState, PageHeading } from '../components/OperationsUI';

interface DashboardPageProps {
  customers: Customer[];
  serviceRecords: ServiceRecord[];
  reminders: Reminder[];
  messageAttempts: MessageAttempt[];
  inventory?: InventoryItem[];
  setActiveTab: (tab: ActiveTab) => void;
  onOpenAddCustomer: () => void;
  onOpenRecordService: (customer?: Customer) => void;
  onOpenCustomerDetail: (customer: Customer) => void;
  onTriggerDailyBatch: () => Promise<void>;
  batchRunning: boolean;
  onOpenQueue: (view: 'overdue' | 'due_today' | 'upcoming') => void;
  onOpenCustomerBills?: () => void;
}

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' });
const registerDateFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const shortDateFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const workViews = ['Due today', 'Overdue', 'Completed'] as const;

function formatRegisterDate(dateStr?: string | null, includeYear = false): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('T')[0].split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0));
  if (Number.isNaN(d.getTime())) return dateStr;
  return (includeYear ? registerDateFmt : shortDateFmt).format(d);
}

export function DashboardPage({
  customers,
  serviceRecords,
  reminders,
  messageAttempts,
  inventory = [],
  setActiveTab,
  onOpenAddCustomer,
  onOpenRecordService,
  onOpenCustomerDetail,
  onTriggerDailyBatch,
  batchRunning,
  onOpenQueue,
  onOpenCustomerBills,
}: DashboardPageProps) {
  const [workView, setWorkView] = useState<(typeof workViews)[number] | null>(null);
  const today = getTodayKolkata();
  const customerMap = new Map(customers.map(customer => [customer.id, customer]));
  const latestAttempts = buildLatestWhatsAppAttemptsMap(messageAttempts);
  const due: Reminder[] = [];
  const overdue: Reminder[] = [];
  const upcomingAll: Reminder[] = [];
  for (const reminder of reminders) {
    const classification = classifyReminderForQueue(
      reminder,
      customerMap.get(reminder.customerId),
      today,
      latestAttempts.get(reminder.id)
    );
    if (classification.bucket === 'due_today') due.push(reminder);
    else if (classification.bucket === 'overdue') overdue.push(reminder);
    else if (classification.bucket === 'upcoming') upcomingAll.push(reminder);
  }
  const sortByDate = (a: Reminder, b: Reminder) =>
    (normalizeDateKey(a.reminderDate) || a.reminderDate).localeCompare(
      normalizeDateKey(b.reminderDate) || b.reminderDate
    );
  overdue.sort(sortByDate);
  upcomingAll.sort(sortByDate);
  const nextUpcoming = upcomingAll[0];

  const completed = serviceRecords.filter(record => record.serviceDate === today);
  const doneCount = completed.length;
  const workload = due.length + overdue.length + doneCount;
  const hasDueOrOverdue = due.length + overdue.length > 0;
  const hasTodayActivity = hasDueOrOverdue || completed.length > 0;

  const monthRecords = serviceRecords.filter(record => record.serviceDate.startsWith(today.slice(0, 7)));
  const stockAlerts = inventory
    .filter(item => getStockStatus(item) !== 'in_stock')
    .sort((a, b) => a.quantity - b.quantity);
  const currentView =
    workView ??
    (overdue.length ? 'Overdue' : due.length ? 'Due today' : completed.length ? 'Completed' : 'Due today');
  const queueTarget: 'overdue' | 'due_today' | 'upcoming' =
    currentView === 'Overdue' && overdue.length > 0
      ? 'overdue'
      : due.length > 0
        ? 'due_today'
        : overdue.length > 0
          ? 'overdue'
          : upcomingAll.length > 0
            ? 'upcoming'
            : 'due_today';
  const work = currentView === 'Overdue' ? overdue : due;
  const recent = [...serviceRecords]
    .sort((a, b) => b.serviceDate.localeCompare(a.serviceDate) || (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 4);
  const lastLogged = recent[0];
  const recentMessages = [...messageAttempts]
    .sort((a, b) => b.attemptedAt.localeCompare(a.attemptedAt))
    .slice(0, 3);

  return (
    <div className="today-page">
      <PageHeading
        title="Today"
        detail={`${formatRegisterDate(today, true)} · Madurai`}
        actions={
          <button
            type="button"
            className="action hidden lg:inline-flex"
            onClick={onTriggerDailyBatch}
            disabled={batchRunning}
          >
            {batchRunning ? 'Running batch…' : 'Run morning batch'}
          </button>
        }
      />

      {hasTodayActivity && (
        <div className="today-status" aria-label="Operational overview">
          <div className="today-status-counts">
            <button
              type="button"
              data-kind="due"
              data-active={due.length > 0 ? 'true' : undefined}
              aria-pressed={currentView === 'Due today'}
              onClick={() => setWorkView('Due today')}
            >
              <span><Count value={due.length} /></span>
              <span>due</span>
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              data-kind="overdue"
              data-active={overdue.length > 0 ? 'true' : undefined}
              aria-pressed={currentView === 'Overdue'}
              onClick={() => setWorkView('Overdue')}
            >
              <span><Count value={overdue.length} /></span>
              <span>overdue</span>
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              data-kind="logged"
              data-active={completed.length > 0 ? 'true' : undefined}
              aria-pressed={currentView === 'Completed'}
              onClick={() => setWorkView('Completed')}
            >
              <span><Count value={completed.length} /></span>
              <span>logged</span>
            </button>
          </div>
          {workload > 0 && (
            <span className="today-status-done">
              {doneCount} of {workload} done
            </span>
          )}
        </div>
      )}

      <div className="register-actions" role="group" aria-label="Quick actions">
        <button type="button" onClick={onOpenAddCustomer}>
          <span>New customer</span>
          <span className="register-actions-trail" aria-hidden="true">›</span>
        </button>
        <button type="button" onClick={() => onOpenQueue('upcoming')}>
          <span>Upcoming</span>
          <span className="register-actions-trail">
            <span>{upcomingAll.length}</span>
            <span aria-hidden="true">›</span>
          </span>
        </button>
        <button type="button" onClick={() => (onOpenCustomerBills ? onOpenCustomerBills() : setActiveTab('customer_bills'))}>
          <span>Customer bill</span>
          <span className="register-actions-trail" aria-hidden="true">›</span>
        </button>
        <button type="button" onClick={() => setActiveTab('wholesale_sales')}>
          <span>Wholesale</span>
          <span className="register-actions-trail" aria-hidden="true">›</span>
        </button>
        <button
          type="button"
          onClick={onTriggerDailyBatch}
          disabled={batchRunning}
          className="lg:hidden"
        >
          <span>{batchRunning ? 'Running…' : 'Morning batch'}</span>
          <span className="register-actions-trail" aria-hidden="true">›</span>
        </button>
      </div>

      <div className="dispatch-grid">
        <div className="dispatch-column">
          <section aria-labelledby="dispatch-work-title">
            <div className="section-title">
              <h2 id="dispatch-work-title">Service schedule</h2>
              <button
                type="button"
                className="action action-subtle"
                onClick={() => onOpenQueue(queueTarget)}
              >
                Queue →
              </button>
            </div>

            {!hasTodayActivity ? (
              <div>
                <p className="today-nothing">Nothing due today.</p>
                {(nextUpcoming || lastLogged) && (
                  <ul className="register-list">
                    {nextUpcoming && (() => {
                      const nextCust = customerMap.get(nextUpcoming.customerId);
                      const nextName = displayName(nextUpcoming.customerName);
                      const nextPurifier = nextCust?.purifierModel || nextCust?.purifierBrand;
                      const nextMeta = ['Next upcoming', nextUpcoming.customerLocality, nextPurifier]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <li className="register-row" key={`next-${nextUpcoming.id}`}>
                          <span className="register-row-id">{nextCust?.customerId || 'Next'}</span>
                          <div className="register-row-main">
                            {nextCust ? (
                              <button
                                type="button"
                                className="register-row-title"
                                onClick={() => onOpenCustomerDetail(nextCust)}
                              >
                                {nextName}
                              </button>
                            ) : (
                              <strong className="register-row-title">{nextName}</strong>
                            )}
                            <p className="register-row-meta">
                              {nextCust?.customerId && (
                                <span className="register-row-inline-id">{nextCust.customerId} · </span>
                              )}
                              {nextMeta}
                            </p>
                          </div>
                          <div className="register-row-aside">
                            <span className="register-row-date">
                              {formatRegisterDate(nextUpcoming.reminderDate, true)}
                            </span>
                          </div>
                        </li>
                      );
                    })()}
                    {lastLogged && (() => {
                      const lastCust = customerMap.get(lastLogged.customerId);
                      const lastName = displayName(lastLogged.customerName);
                      const lastMeta = ['Last logged', lastLogged.serviceCategory].filter(Boolean).join(' · ');
                      return (
                        <li className="register-row" key={`last-${lastLogged.id}`}>
                          <span className="register-row-id">{lastCust?.customerId || 'Last'}</span>
                          <div className="register-row-main">
                            {lastCust ? (
                              <button
                                type="button"
                                className="register-row-title"
                                onClick={() => onOpenCustomerDetail(lastCust)}
                              >
                                {lastName}
                              </button>
                            ) : (
                              <strong className="register-row-title">{lastName}</strong>
                            )}
                            <p className="register-row-meta">
                              {lastCust?.customerId && (
                                <span className="register-row-inline-id">{lastCust.customerId} · </span>
                              )}
                              {lastMeta}
                            </p>
                          </div>
                          <div className="register-row-aside">
                            <span className="register-row-date">
                              {formatRegisterDate(lastLogged.serviceDate)}
                            </span>
                          </div>
                        </li>
                      );
                    })()}
                  </ul>
                )}
              </div>
            ) : (
              <>
                <div className="register-tabs" role="tablist" aria-label="Schedule filter">
                  {workViews.map(view => {
                    const count = view === 'Overdue' ? overdue.length : view === 'Completed' ? completed.length : due.length;
                    const active = currentView === view;
                    return (
                      <button
                        type="button"
                        key={view}
                        role="tab"
                        aria-selected={active}
                        onClick={() => setWorkView(view)}
                      >
                        <span>{view}</span>
                        <small>{count}</small>
                      </button>
                    );
                  })}
                </div>

                {currentView === 'Completed' ? (
                  completed.length ? (
                    <ul className="register-list">
                      {completed.map(record => {
                        const customer = customerMap.get(record.customerId);
                        const name = displayName(record.customerName);
                        return (
                          <li className="register-row" key={record.id}>
                            <span className="register-row-id">{customer?.customerId || '—'}</span>
                            <div className="register-row-main">
                              {customer ? (
                                <button
                                  type="button"
                                  className="register-row-title"
                                  onClick={() => onOpenCustomerDetail(customer)}
                                >
                                  {name}
                                </button>
                              ) : (
                                <strong className="register-row-title">{name}</strong>
                              )}
                              <p className="register-row-meta">
                                {customer?.customerId && (
                                  <span className="register-row-inline-id">
                                    {customer.customerId}{record.workPerformed ? ' · ' : ''}
                                  </span>
                                )}
                                {record.workPerformed}
                              </p>
                            </div>
                            <div className="register-row-aside">
                              <span className="register-row-date">{money.format(record.totalAmount)}</span>
                              <span className="register-row-meta inline-flex items-center gap-1">
                                <Check size={14} strokeWidth={1.5} aria-hidden="true" />
                                <span>{record.paymentStatus}</span>
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <EmptyState
                      title="No visits logged today"
                      action={
                        <button type="button" className="action" onClick={() => onOpenRecordService()}>
                          Log visit
                        </button>
                      }
                    >
                      Completed visits for today will appear here.
                    </EmptyState>
                  )
                ) : work.length ? (
                  <ul className="register-list">
                    {work.map(reminder => {
                      const customer = customerMap.get(reminder.customerId);
                      const phone = reminder.customerPhone.replace(/\D/g, '');
                      const name = displayName(reminder.customerName);
                      const purifier = customer?.purifierModel || customer?.purifierBrand;
                      const meta = [reminder.customerLocality, purifier, reminder.serviceCategory]
                        .filter(Boolean)
                        .join(' · ');
                      const isOverdue = currentView === 'Overdue';
                      return (
                        <li className="register-row register-row-today" key={reminder.id}>
                          <span className="register-row-id">{customer?.customerId || '—'}</span>
                          <div className="register-row-main">
                            {customer ? (
                              <button
                                className="register-row-title"
                                type="button"
                                onClick={() => onOpenCustomerDetail(customer)}
                              >
                                {name}
                              </button>
                            ) : (
                              <strong className="register-row-title">{name}</strong>
                            )}
                            {(customer?.customerId || meta) && (
                              <p className="register-row-meta">
                                {customer?.customerId && (
                                  <span className="register-row-inline-id">
                                    {customer.customerId}{meta ? ' · ' : ''}
                                  </span>
                                )}
                                {meta}
                              </p>
                            )}
                          </div>
                          <div className="register-row-aside">
                            <span className="register-row-date">
                              {formatRegisterDate(reminder.reminderDate)}
                            </span>
                            <div className="register-row-footer">
                              {isOverdue && (
                                <span
                                  className="stamp-overdue"
                                  aria-label={`${Math.abs(getDaysUntilDate(reminder.reminderDate))} days overdue`}
                                >
                                  OVERDUE
                                </span>
                              )}
                              <div className="register-row-text-actions">
                                <a
                                  href={`tel:${reminder.customerPhone}`}
                                  aria-label={`Call ${name}`}
                                >
                                  Call
                                </a>
                                {isOverdue && phone && (
                                  <a
                                    href={`https://wa.me/${phone.length === 10 ? '91' + phone : phone}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    aria-label={`Open WhatsApp chat with ${name}`}
                                  >
                                    WhatsApp
                                  </a>
                                )}
                                {customer && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenRecordService(customer)}
                                  >
                                    Log
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="today-nothing">
                    {currentView === 'Overdue' ? 'No overdue follow-ups.' : 'Nothing due today.'}
                  </p>
                )}
              </>
            )}
          </section>

          {recent.length > 0 ? (
            <section aria-labelledby="dispatch-recent-title">
              <div className="section-title">
                <h2 id="dispatch-recent-title">Recent visits</h2>
                <button
                  className="action action-subtle"
                  type="button"
                  onClick={() => setActiveTab('service_history')}
                >
                  History →
                </button>
              </div>
              <ul className="register-list">
                {recent.map(record => {
                  const customer = customerMap.get(record.customerId);
                  const name = displayName(record.customerName);
                  return (
                    <li className="register-row" key={record.id}>
                      <span className="register-row-id">{customer?.customerId || '—'}</span>
                      <div className="register-row-main">
                        {customer ? (
                          <button
                            type="button"
                            className="register-row-title"
                            onClick={() => onOpenCustomerDetail(customer)}
                          >
                            {name}
                          </button>
                        ) : (
                          <strong className="register-row-title">{name}</strong>
                        )}
                        <p className="register-row-meta">
                          {customer?.customerId && (
                            <span className="register-row-inline-id">{customer.customerId} · </span>
                          )}
                          {record.serviceCategory} · {record.workPerformed}
                        </p>
                        {record.technicianNotes && (
                          <p className="register-row-meta">{record.technicianNotes}</p>
                        )}
                      </div>
                      <div className="register-row-aside">
                        <span className="register-row-date">
                          {formatRegisterDate(record.serviceDate)}
                        </span>
                        <span className="register-row-meta">{money.format(record.totalAmount)}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : (
            <p className="today-collapsed-empty">No recent visits logged yet.</p>
          )}
        </div>

        <aside className="dispatch-column dispatch-rail" aria-label="Activity and stock alerts">
          <VisitChart today={today} records={serviceRecords} />

          <div className="month-strip tabular-nums">
            <div>
              <span>Visits this month</span>
              <strong><Count value={monthRecords.length} /></strong>
            </div>
            <div>
              <span>Visit value</span>
              <strong>
                {money.format(monthRecords.reduce((sum, record) => sum + (Number(record.totalAmount) || 0), 0))}
              </strong>
            </div>
            <div>
              <span>Active customers</span>
              <strong><Count value={customers.filter(customer => customer.status === 'active').length} /></strong>
            </div>
          </div>

          {stockAlerts.length > 0 ? (
            <section aria-labelledby="stock-alert-title">
              <div className="section-title">
                <h2 id="stock-alert-title">Stock alerts</h2>
                <button
                  type="button"
                  className="action action-subtle"
                  onClick={() => setActiveTab('inventory')}
                >
                  Stock →
                </button>
              </div>
              <ul className="rail-list">
                {stockAlerts.slice(0, 4).map(item => (
                  <li key={item.id}>
                    <span>{item.name}</span>
                    <span className="rail-status" data-tone={item.quantity > 0 ? 'warn' : 'danger'}>
                      {item.quantity > 0 ? `${item.quantity} left` : 'Out of stock'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <p className="today-collapsed-empty">
              {inventory.length ? 'All spare parts in stock.' : 'No stock items yet.'}
            </p>
          )}

          {recentMessages.length > 0 && (
            <section aria-labelledby="message-activity-title">
              <div className="section-title">
                <h2 id="message-activity-title">Message activity</h2>
              </div>
              <ul className="rail-list">
                {recentMessages.map(attempt => (
                  <li key={attempt.id}>
                    <div>
                      <strong>{displayName(attempt.customerName)}</strong>
                      <p>{formatDisplayDateTime(attempt.attemptedAt)}</p>
                    </div>
                    <span
                      className="rail-status"
                      data-tone={
                        attempt.status === 'failed' || attempt.providerDeliveryStatus === 'failed'
                          ? 'danger'
                          : attempt.status === 'success'
                            ? 'ok'
                            : 'warn'
                      }
                    >
                      {attempt.providerDeliveryStatus || attempt.status.replaceAll('_', ' ')}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function VisitChart({ today, records }: { today: string; records: ServiceRecord[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const dates = Array.from({ length: 7 }, (_, index) => (index === 6 ? today : calculateNextReminderDate(today, index - 6)));
  const counts = new Map(dates.map(date => [date, 0]));
  records.forEach(record => {
    if (counts.has(record.serviceDate)) counts.set(record.serviceDate, counts.get(record.serviceDate)! + 1);
  });
  const current = selected && counts.has(selected) ? selected : today;
  const maximum = Math.max(1, ...counts.values());

  return (
    <section className="visit-chart" aria-labelledby="visit-chart-title">
      <div className="section-title">
        <div>
          <h2 id="visit-chart-title">Visit activity</h2>
          <p>Last 7 days</p>
        </div>
        <span aria-live="polite">
          <strong>{counts.get(current) ?? 0}</strong> on {formatRegisterDate(current, true)}
        </span>
      </div>
      <div className="chart-bars" aria-label="Select a day to view its visit count">
        {dates.map(date => {
          const count = counts.get(date) ?? 0;
          return (
            <button
              key={date}
              type="button"
              aria-pressed={current === date}
              onClick={() => setSelected(date)}
              aria-label={`${formatRegisterDate(date, true)}, ${count} visits`}
            >
              <span className="chart-track">
                <span style={{ height: `max(4px, ${(count / maximum) * 100}%)` }} />
              </span>
              <span>{weekday.format(new Date(`${date}T12:00:00+05:30`))}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
