import { useEffect, useMemo, useState } from 'react';
import type { Customer, MessageAttempt, Reminder } from '../types';
import { formatDisplayDate, getDaysUntilDate, getTodayKolkata, normalizeDateKey } from '../utils/dateUtils';
import { displayName } from '../utils/displayName';
import { buildLatestWhatsAppAttemptsMap, classifyReminderForQueue, isCurrentReminderCycle } from '../utils/businessLogic';
import { EmptyState, PageHeading, Reveal, SearchField } from '../components/OperationsUI';

const views = [
  ['due_today', 'Due today', 'No reminders due today', 'Check Upcoming for the next maintenance dates.'],
  ['overdue', 'Overdue', 'No overdue reminders', 'Past-due reminders awaiting action will appear here.'],
  ['upcoming', 'Upcoming', 'No upcoming reminders', 'Future maintenance dates will appear after visits are logged.'],
  ['sent', 'Sent / Delivered', 'No sent reminders', 'WhatsApp reminders accepted by Meta or confirmed delivered will appear here.'],
  ['failed', 'Failed', 'No failed reminders', 'Reminders with a send or delivery failure will appear here.'],
  ['paused', 'Paused', 'No paused reminders', 'Reminders paused from Manage or the customer profile will appear here.'],
  ['all', 'All', 'No reminders yet', 'A maintenance reminder is created when you log a visit.'],
] as const;

export type QueueView = (typeof views)[number][0];

interface Props {
  reminders: Reminder[];
  customers: Customer[];
  messageAttempts: MessageAttempt[];
  initialView?: QueueView;
  onOpenCustomerDetail: (customer: Customer) => void;
  onOpenReminderAction: (reminder: Reminder) => void;
  onOpenWhatsAppPreview: (reminder: Reminder, customer: Customer) => void;
  onOpenRecordService?: (customer: Customer) => void;
}

function delivered(attempt?: MessageAttempt) {
  return attempt?.providerDeliveryStatus === 'read' || attempt?.providerDeliveryStatus === 'delivered';
}

function failed(reminder: Reminder, attempt?: MessageAttempt) {
  return attempt?.providerDeliveryStatus === 'failed' || attempt?.status === 'failed' ||
    reminder.status === 'failed' || reminder.messageStatus === 'failed';
}

function displayState(reminder: Reminder, customer?: Customer, attempt?: MessageAttempt): [string, string] {
  if (reminder.status === 'superseded') return ['Superseded', 'neutral'];
  if (delivered(attempt)) return [attempt?.providerDeliveryStatus === 'read' ? 'Read' : 'Delivered', 'ok'];
  if (failed(reminder, attempt)) return ['Send or delivery failed', 'danger'];
  if (reminder.status === 'sent' || reminder.messageStatus === 'sent') return ['Accepted by Meta', 'ok'];
  if (reminder.status === 'contacted_manually') return ['Contact logged', 'ok'];
  if (reminder.status === 'paused' || customer?.remindersPaused) return ['Paused', 'neutral'];
  const days = getDaysUntilDate(reminder.reminderDate);
  if (!Number.isFinite(days)) return ['Invalid date', 'neutral'];
  if (days < 0) return [`${Math.abs(days)}d overdue`, 'danger'];
  return days === 0 ? ['Due today', 'warn'] : [`In ${days}d`, 'neutral'];
}

export function RemindersQueuePage({ reminders, customers, messageAttempts, initialView = 'due_today',
  onOpenCustomerDetail, onOpenReminderAction, onOpenWhatsAppPreview, onOpenRecordService }: Props) {
  const [view, setView] = useState<QueueView>(initialView);
  const [search, setSearch] = useState('');
  useEffect(() => {
    setView(initialView);
  }, [initialView]);
  const today = getTodayKolkata();
  const customerMap = useMemo(() => new Map(customers.map(customer => [customer.id, customer])), [customers]);
  const latestAttempts = useMemo(() => buildLatestWhatsAppAttemptsMap(messageAttempts), [messageAttempts]);

  const groups = useMemo(() => {
    const result: Record<QueueView, Reminder[]> = { overdue: [], due_today: [], upcoming: [], sent: [], failed: [], paused: [], all: [] };
    for (const reminder of reminders) {
      const attempt = latestAttempts.get(reminder.id);
      const classification = classifyReminderForQueue(
        reminder,
        customerMap.get(reminder.customerId),
        today,
        attempt
      );
      if (!classification.isVisibleInAll) continue;
      result.all.push(reminder);
      if (
        classification.bucket === 'overdue' ||
        classification.bucket === 'due_today' ||
        classification.bucket === 'upcoming' ||
        classification.bucket === 'paused' ||
        classification.bucket === 'sent' ||
        classification.bucket === 'failed'
      ) {
        result[classification.bucket].push(reminder);
      }
    }
    return result;
  }, [latestAttempts, reminders, today, customerMap]);

  const query = search.trim().toLowerCase();
  const displayed = groups[view].filter(reminder => [reminder.customerName, reminder.customerPhone, reminder.customerLocality]
    .some(value => value?.toLowerCase().includes(query)));
  const dayGroups = new Map<string, Reminder[]>();
  [...displayed]
    .sort((a, b) => (normalizeDateKey(a.reminderDate) || a.reminderDate).localeCompare(normalizeDateKey(b.reminderDate) || b.reminderDate))
    .forEach(reminder => {
      const key = normalizeDateKey(reminder.reminderDate) || reminder.reminderDate;
      const existing = dayGroups.get(key);
      if (existing) existing.push(reminder);
      else dayGroups.set(key, [reminder]);
    });
  const [, label, emptyTitle, emptyDetail] = views.find(([id]) => id === view)!;

  const formatRelativeDay = (date: string) => {
    if (normalizeDateKey(date) === today) return 'Today';
    const days = getDaysUntilDate(date);
    if (!Number.isFinite(days)) return 'Invalid date';
    if (days === -1) return 'Yesterday';
    if (days < -1) return `${Math.abs(days)}d ago`;
    if (days === 1) return 'Tomorrow';
    return `In ${days}d`;
  };

  return <div className="queue-page">
    <PageHeading title="Reminder queue" detail={<span className="tabular-nums">{groups.overdue.length} overdue · {groups.due_today.length} due today</span>} />
    <div className="queue-controls">
      <div className="register-tabs" role="tablist" aria-label="Reminder status filter">
        {views.map(([id, title]) => {
          const active = view === id;
          const count = groups[id].length;
          return <button type="button" key={id} role="tab" aria-selected={active} onClick={() => setView(id)}>
            <span>{title}</span>
            <small>{count}</small>
          </button>;
        })}
      </div>
      <SearchField label="Search reminders" placeholder="Name, phone or locality" value={search} onChange={setSearch} />
    </div>
    <div className="section-title queue-results"><h2>{label}</h2><p className="tabular-nums" aria-live="polite">{displayed.length} {displayed.length === 1 ? 'reminder' : 'reminders'}</p></div>
    <Reveal key={view}>
      {dayGroups.size ? <div className="queue-days">
        {[...dayGroups].map(([date, entries]) => <section className="queue-day" key={date} aria-label={formatDisplayDate(date)}>
          <h3 className="queue-date-heading">
            <span>{formatDisplayDate(date)}</span>
            <span className="queue-date-relative">{formatRelativeDay(date)}</span>
          </h3>
          <ul className="register-list">{entries.map(reminder => {
            const customer = customerMap.get(reminder.customerId);
            const name = displayName(reminder.customerName);
            const [state, tone] = displayState(reminder, customer, latestAttempts.get(reminder.id));
            const purifier = [customer?.purifierBrand, customer?.purifierModel].filter(Boolean).join(' ');
            const meta = [reminder.customerLocality, purifier, reminder.serviceCategory || 'Routine Filter Change']
              .filter(Boolean)
              .join(' · ');
            const isStamp = tone === 'danger';
            return <li className="register-row register-row-today" key={reminder.id}>
              <span className="register-row-id">{customer?.customerId || '—'}</span>
              <div className="register-row-main">
                {customer ? (
                  <button className="register-row-title" type="button" onClick={() => onOpenCustomerDetail(customer)}>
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
                {tone === 'danger' && reminder.errorMessage && (
                  <p className="register-row-meta queue-error-note">{reminder.errorMessage}</p>
                )}
              </div>
              <div className="register-row-aside">
                <div className="register-row-footer">
                  {isStamp ? (
                    <span className="stamp-overdue">{state}</span>
                  ) : (
                    <span className="queue-row-status">{state}</span>
                  )}
                  {reminder.status !== 'superseded' && <div className="register-row-text-actions">
                    <a href={`tel:${reminder.customerPhone}`} aria-label={`Call ${name}`}>Call</a>
                    {customer && isCurrentReminderCycle(reminder, customer) && (
                      <button type="button" onClick={() => onOpenWhatsAppPreview(reminder, customer)}>
                        WhatsApp
                      </button>
                    )}
                    {customer && onOpenRecordService && !['sent', 'contacted_manually'].includes(reminder.status) && (
                      <button type="button" onClick={() => onOpenRecordService(customer)}>
                        Log
                      </button>
                    )}
                    <button type="button" onClick={() => onOpenReminderAction(reminder)}>
                      Manage
                    </button>
                  </div>}
                </div>
              </div>
            </li>;
          })}</ul>
        </section>)}
      </div> : <EmptyState title={query ? 'No matching reminders' : emptyTitle}
        action={query ? <button type="button" className="action" onClick={() => setSearch('')}>Clear search</button>
          : view === 'due_today' ? <button type="button" className="action" onClick={() => setView('upcoming')}>View upcoming</button> : undefined}>
        {query ? 'Try another name, phone number or locality.' : emptyDetail}
      </EmptyState>}
    </Reveal>
  </div>;
}
