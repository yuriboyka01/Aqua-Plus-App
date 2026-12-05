import { useEffect, useMemo, useState } from 'react';
import { Archive, ChevronDown, Download, Ellipsis, MapPin, Pencil, Plus, Receipt, RotateCcw, SlidersHorizontal, Wrench } from 'lucide-react';
import type { Customer } from '../types';
import { formatDisplayDate, getDaysUntilDate } from '../utils/dateUtils';
import { displayName } from '../utils/displayName';
import { exportCustomersToCsv } from '../utils/csvExport';
import { MADURAI_LOCALITIES } from '../lib/constants';
import { EmptyState, PageHeading, SearchField } from '../components/OperationsUI';

type CustomerView = 'active' | 'archived' | 'all';
type Maintenance = 'all' | 'overdue' | 'due' | 'paused' | 'unscheduled';
type SortOrder = 'reminder' | 'service' | 'name';
interface Props {
  customers: Customer[];
  onOpenAddCustomer: () => void;
  onEditCustomer: (customer: Customer) => void;
  onOpenCustomerDetail: (customer: Customer) => void;
  onRecordServiceForCustomer: (customer: Customer) => void;
  onOpenNewBill?: (customer?: Customer) => void;
  onArchiveToggle: (customer: Customer) => Promise<void>;
  initialSearch?: string;
}

const views = [['active', 'Active'], ['archived', 'Archived'], ['all', 'All']] as const;

function getMaintenance(customer: Customer): [string, string, Maintenance] {
  if (customer.remindersPaused) return ['Paused', 'neutral', 'paused'];
  if (!customer.nextReminderDate) return ['Unscheduled', 'neutral', 'unscheduled'];
  const days = getDaysUntilDate(customer.nextReminderDate);
  if (days < 0) return [`${Math.abs(days)}d overdue`, 'danger', 'overdue'];
  if (days === 0) return ['Due today', 'warn', 'due'];
  return ['Upcoming', 'ok', 'all'];
}

export function CustomersPage({ customers, onOpenAddCustomer, onEditCustomer, onOpenCustomerDetail,
  onRecordServiceForCustomer, onOpenNewBill, onArchiveToggle, initialSearch = '' }: Props) {
  const [search, setSearch] = useState(initialSearch);
  const [view, setView] = useState<CustomerView>('active');
  const [locality, setLocality] = useState('all');
  const [brand, setBrand] = useState('all');
  const [maintenance, setMaintenance] = useState<Maintenance>('all');
  const [sort, setSort] = useState<SortOrder>('reminder');
  const [error, setError] = useState('');
  const [changingId, setChangingId] = useState<string | null>(null);
  useEffect(() => { setSearch(initialSearch); }, [initialSearch]);

  const active = customers.filter(customer => customer.status === 'active').length;
  const localities = [...new Set([...MADURAI_LOCALITIES, ...customers.map(customer => customer.locality).filter(Boolean)])].sort();
  const brands = [...new Set(customers.map(customer => customer.purifierBrand).filter(Boolean))].sort();
  const filters = Number(locality !== 'all') + Number(brand !== 'all') + Number(maintenance !== 'all') + Number(sort !== 'reminder');
  const results = useMemo(() => {
    const query = search.trim().toLowerCase();
    return customers.filter(customer =>
      (view === 'all' || customer.status === view) &&
      (locality === 'all' || customer.locality === locality) &&
      (brand === 'all' || customer.purifierBrand === brand) &&
      (maintenance === 'all' || getMaintenance(customer)[2] === maintenance) &&
      (!query || [customer.fullName, customer.primaryPhone, customer.alternatePhone, customer.customerId, customer.locality, customer.purifierBrand, customer.purifierModel]
        .some(value => value?.toLowerCase().includes(query)))
    ).sort((a, b) => {
      if (sort === 'reminder') return (a.nextReminderDate || '9999').localeCompare(b.nextReminderDate || '9999');
      if (sort === 'service') return (b.lastServiceDate || '').localeCompare(a.lastServiceDate || '');
      return a.fullName.localeCompare(b.fullName);
    });
  }, [customers, search, view, locality, brand, maintenance, sort]);

  function resetFilters() {
    setSearch(''); setLocality('all'); setBrand('all'); setMaintenance('all'); setSort('reminder'); setView('active');
  }

  async function changeArchive(customer: Customer) {
    setError('');
    setChangingId(customer.id);
    try { await onArchiveToggle(customer); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not update this customer.'); }
    finally { setChangingId(null); }
  }

  return <div className="directory-page">
    <PageHeading
      title="Customers"
      detail={<>{active} active · {customers.length} total · <span aria-live="polite">{results.length} shown</span></>}
      actions={
        <>
          <button type="button" className="action action-primary" onClick={onOpenAddCustomer}><Plus size={16} strokeWidth={1.5} /><span>New customer</span></button>
          {onOpenNewBill && (
            <button type="button" className="action" onClick={() => onOpenNewBill()}><Receipt size={16} strokeWidth={1.5} /><span>New bill</span></button>
          )}
          <details className="directory-menu" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }} onKeyDown={event => {
            if (event.key === 'Escape') {
              event.currentTarget.open = false;
              event.currentTarget.querySelector('summary')?.focus();
            }
          }}>
            <summary className="action min-w-11 min-h-11 px-0" aria-label="More customer actions"><Ellipsis size={18} strokeWidth={1.5} /></summary>
            <div>
              <button type="button" disabled={!results.length} onClick={event => { event.currentTarget.closest('details')!.open = false; exportCustomersToCsv(results); }}>
                <Download size={16} strokeWidth={1.5} /> Export CSV
              </button>
            </div>
          </details>
        </>
      }
    />
    <div className="directory-tools relative">
      <SearchField label="Search customers" placeholder="Name, phone, locality or purifier" value={search} onChange={setSearch} />
      <details className="directory-filters" onKeyDown={event => {
        if (event.key === 'Escape') {
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }
      }}>
        <summary className="action min-w-11 min-h-11" aria-label="Filters and sort">
          <SlidersHorizontal size={16} strokeWidth={1.5} />
          <span className="hidden sm:inline">Filters &amp; sort{filters ? ` (${filters})` : ''}</span>
          {filters > 0 && <span className="directory-filter-count sm:hidden">{filters}</span>}
          <ChevronDown size={14} strokeWidth={1.5} className="hidden sm:inline" />
        </summary>
        <div className="directory-filter-fields">
          <label>Locality<select value={locality} onChange={event => setLocality(event.target.value)}>
            <option value="all">All localities</option>{localities.map(name => <option key={name}>{name}</option>)}
          </select></label>
          <label>Purifier brand<select value={brand} onChange={event => setBrand(event.target.value)}>
            <option value="all">All brands</option>{brands.map(name => <option key={name}>{name}</option>)}
          </select></label>
          <label>Maintenance<select value={maintenance} onChange={event => setMaintenance(event.target.value as Maintenance)}>
            <option value="all">Any status</option><option value="overdue">Overdue</option><option value="due">Due today</option><option value="paused">Paused</option><option value="unscheduled">Unscheduled</option>
          </select></label>
          <label>Sort by<select value={sort} onChange={event => setSort(event.target.value as SortOrder)}>
            <option value="reminder">Next service</option><option value="service">Last visited</option><option value="name">Customer name</option>
          </select></label>
          <button type="button" className="action" onClick={resetFilters}>Reset filters</button>
        </div>
      </details>
    </div>
    <div className="register-tabs" role="tablist" aria-label="Customer account status">
      {views.map(([id, label]) => {
        const count = id === 'all' ? customers.length : id === 'active' ? active : customers.length - active;
        const activeTab = view === id;
        return <button type="button" key={id} role="tab" aria-selected={activeTab} onClick={() => setView(id)}>
          <span>{label}</span>
          <small>{count}</small>
        </button>;
      })}
    </div>
    {error && <p role="alert" className="visit-error">{error}</p>}
    {results.length ? <div className="directory-list">
      <div className="directory-columns" aria-hidden="true"><span>Customer</span><span>Purifier</span><span>Next maintenance</span><span>Actions</span></div>
      <ul className="register-list">{results.map(customer => {
        const [state, , maintenanceKind] = getMaintenance(customer);
        const name = displayName(customer.fullName);
        const idAndLocality = [customer.customerId, customer.locality].filter(Boolean).join(' · ');
        const purifier = [customer.purifierBrand, customer.purifierModel].filter(Boolean).join(' · ') || 'Purifier unspecified';
        const isArchived = customer.status === 'archived';
        const isPaused = !isArchived && customer.remindersPaused;
        const isOverdue = !isArchived && !isPaused && maintenanceKind === 'overdue';
        const isDueToday = !isArchived && !isPaused && maintenanceKind === 'due';
        const hasScheduledDue = !isArchived && !isPaused && Boolean(customer.nextReminderDate);
        const showService = isArchived || isPaused || hasScheduledDue;
        return <li className="register-row directory-row" key={customer.id}>
          <div className="directory-left">
            <div className="directory-identity">
              <button type="button" className="register-row-title" onClick={() => onOpenCustomerDetail(customer)} aria-label={`Open ${name} profile`}>
                {name}
              </button>
              {idAndLocality && <p className="register-row-meta">{idAndLocality}</p>}
            </div>
            <p className="register-row-meta directory-purifier">{purifier}</p>
          </div>
          <div className="directory-right">
            <div className="directory-actions">
              <a className="action action-subtle directory-call" href={`tel:${customer.primaryPhone}`} aria-label={`Call ${name}`} title={customer.primaryPhone}>
                Call
              </a>
              <details className="directory-menu" name="customer-actions" onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }} onKeyDown={event => {
                if (event.key === 'Escape') {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector('summary')?.focus();
                }
              }}>
                <summary className="action min-w-11 min-h-11 px-0" aria-label={`Actions for ${name}`}><Ellipsis size={16} strokeWidth={1.5} /></summary>
                <div>
                  <button type="button" onClick={event => { event.currentTarget.closest('details')!.open = false; onOpenCustomerDetail(customer); }}><MapPin size={16} strokeWidth={1.5} /> View profile</button>
                  <button type="button" onClick={event => { event.currentTarget.closest('details')!.open = false; onRecordServiceForCustomer(customer); }}><Wrench size={16} strokeWidth={1.5} /> Log visit</button>
                  {onOpenNewBill && (
                    <button type="button" onClick={event => { event.currentTarget.closest('details')!.open = false; onOpenNewBill(customer); }}><Receipt size={16} strokeWidth={1.5} /> Generate bill</button>
                  )}
                  <button type="button" onClick={event => { event.currentTarget.closest('details')!.open = false; onEditCustomer(customer); }}><Pencil size={16} strokeWidth={1.5} /> Edit customer</button>
                  <button type="button" disabled={changingId === customer.id} onClick={() => void changeArchive(customer)}>
                    {customer.status === 'archived' ? <><RotateCcw size={16} strokeWidth={1.5} /> Restore customer</> : <><Archive size={16} strokeWidth={1.5} /> Archive customer</>}
                  </button>
                </div>
              </details>
            </div>
            {showService && (
              <div className="directory-service">
                {isArchived && <span className="directory-status-muted">Archived</span>}
                {isPaused && <span className="directory-status-muted">Paused</span>}
                {isOverdue && <span className="stamp-overdue">{state}</span>}
                {isDueToday && <span className="directory-status-due">{state}</span>}
                {hasScheduledDue && customer.nextReminderDate && (
                  <time dateTime={customer.nextReminderDate}>{formatDisplayDate(customer.nextReminderDate)}</time>
                )}
              </div>
            )}
          </div>
        </li>;
      })}</ul>
    </div> : <EmptyState title={!customers.length ? 'Your directory is empty' : 'No matching customers'}
      action={!customers.length ? <button type="button" className="action action-primary" onClick={onOpenAddCustomer}><Plus size={16} strokeWidth={1.5} /> Add customer</button>
        : <button type="button" className="action" onClick={resetFilters}>Clear filters</button>}>
      {!customers.length ? 'Register a customer to track their purifier, visits and maintenance dates.' : 'Try a different search or change the account and maintenance filters.'}
    </EmptyState>}
  </div>;
}
