import { ArrowUpRight, CalendarDays, CheckCircle2, ChevronRight, Clock, MessageSquare, Phone, Wrench } from 'lucide-react';
import type { Customer, Reminder, ServiceRecord } from '../types';
import { formatDisplayDate, getDaysUntilDate } from '../utils/dateUtils';

interface MobileTodayProps {
  today: string;
  overdue: Reminder[];
  due: Reminder[];
  completed: ServiceRecord[];
  customers: ReadonlyMap<string, Customer>;
  onOpenCustomer: (customer: Customer) => void;
  onLogVisit: (customer: Customer) => void;
  onOpenQueue: () => void;
}

export function MobileToday({ today, overdue, due, completed, customers, onOpenCustomer, onLogVisit, onOpenQueue }: MobileTodayProps) {
  const groups = [
    { title: 'Overdue', icon: Clock, reminders: overdue, tone: 'text-[#8B1E1E] bg-[#FBEAE6]' },
    { title: 'Due today', icon: CalendarDays, reminders: due, tone: 'text-[#814000] bg-[#FFF0D7]' },
  ];
  const contactClass = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[#163830] hover:bg-[#F4F0E6]';

  return (
    <div className="space-y-6 md:hidden">
      <header className="rounded-2xl bg-[#0C231F] p-5 text-[#FAF8F3] shadow-sm">
        <time dateTime={today} className="text-sm text-[#B4CBC3]">{formatDisplayDate(today)}</time>
        <h1 className="mt-1 font-editorial text-4xl font-bold tracking-tight">Today</h1>
        <dl className="mt-5 grid grid-cols-3 gap-2 border-t border-[#2B5247] pt-4">
          {[
            { label: 'Overdue', count: overdue.length, tone: 'text-[#FFAE9C]' },
            { label: 'Due today', count: due.length, tone: 'text-[#F6D285]' },
            { label: 'Completed', count: completed.length, tone: 'text-[#AFE2CB]' },
          ].map(({ label, count, tone }) => (
            <div key={label}>
              <dt className="text-xs text-[#C6DAD3]">{label}</dt>
              <dd className={`font-mono-data text-2xl font-bold ${tone}`}>{count}</dd>
            </div>
          ))}
        </dl>
      </header>

      {groups.map(({ title, icon: Icon, reminders, tone }) => (
        <section key={title} aria-label={title} className="space-y-2">
          <h2 className="flex items-center gap-2 font-editorial text-xl font-bold text-[#163830]">
            <Icon aria-hidden="true" className={`size-7 rounded-lg p-1.5 ${tone}`} />{title}
          </h2>
          {reminders.length === 0 ? (
            <p className="rounded-xl border border-[#E5DEC9] px-4 py-3 text-sm text-[#5C6E67]">
              {title === 'Overdue' ? 'No overdue follow-ups.' : 'No maintenance reminders due today.'}
            </p>
          ) : (
            <ul className="divide-y divide-[#E5DEC9] overflow-hidden rounded-xl border border-[#E5DEC9] bg-white">
              {reminders.map((reminder) => {
                const customer = customers.get(reminder.customerId);
                const phone = customer?.primaryPhone || reminder.customerPhone;
                const digits = phone.replace(/\D/g, '');
                const daysLate = -getDaysUntilDate(reminder.reminderDate);
                return (
                  <li key={reminder.id} className="px-3 pt-2 pb-1">
                    {customer ? (
                      <button type="button" onClick={() => onOpenCustomer(customer)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-1 text-left">
                        <span className="break-words font-bold text-[#163830]">{customer.fullName}</span>
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[#5C6E67]" />
                      </button>
                    ) : <p className="px-1 py-2 font-bold">{reminder.customerName}</p>}
                    <p className="flex flex-wrap gap-x-2 px-1 text-sm text-[#5C6E67]">
                      {reminder.customerLocality && <span>{reminder.customerLocality}</span>}
                      <span>{reminder.serviceCategory || 'Maintenance follow-up'}</span>
                      {daysLate > 0 && <span className="font-semibold text-[#8B1E1E]">{daysLate}d overdue</span>}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-1">
                      {digits && <a href={`tel:${phone}`} className={contactClass}><Phone className="size-3.5" />Call</a>}
                      {digits && (
                        <a href={`https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`} target="_blank" rel="noopener noreferrer" className={contactClass}>
                          <MessageSquare className="size-3.5" />WhatsApp
                        </a>
                      )}
                      {customer && (
                        <button type="button" onClick={() => onLogVisit(customer)} className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold text-[#903E00] hover:bg-[#FFF0D7]">
                          <Wrench className="size-3.5" />Log visit
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}

      <section aria-label="Completed today" className="space-y-2">
        <h2 className="flex items-center gap-2 font-editorial text-xl font-bold text-[#163830]">
          <CheckCircle2 aria-hidden="true" className="size-7 rounded-lg bg-[#E0F0E8] p-1.5 text-[#165B50]" />Completed today
        </h2>
        {completed.length === 0 ? (
          <p className="rounded-xl border border-[#E5DEC9] px-4 py-3 text-sm text-[#5C6E67]">No visits logged today.</p>
        ) : (
          <ul className="divide-y divide-[#D4E5DA] rounded-xl border border-[#D4E5DA] bg-[#F1F8F3]">
            {completed.map((visit) => {
              const customer = customers.get(visit.customerId);
              return (
                <li key={visit.id} className="flex items-start justify-between gap-3 px-4 py-2">
                  <div className="min-w-0">
                    {customer ? (
                      <button type="button" onClick={() => onOpenCustomer(customer)} className="min-h-11 break-words text-left font-bold text-[#163830]">{customer.fullName}</button>
                    ) : <p className="py-2 font-bold">{visit.customerName}</p>}
                    <p className="break-words pb-1 text-sm text-[#5C6E67]">{visit.workPerformed}</p>
                  </div>
                  <p className="shrink-0 pt-2 text-right text-xs text-[#165B50]">
                    <strong className="block font-mono-data text-sm">₹{visit.totalAmount.toLocaleString('en-IN')}</strong>{visit.paymentStatus}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <button type="button" onClick={onOpenQueue} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-[#163830] hover:bg-[#F4F0E6]">
        Open reminder queue <ArrowUpRight aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
