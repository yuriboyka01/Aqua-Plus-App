import { CalendarDays, Wrench, BellRing, Users, Package } from 'lucide-react';
import type { ActiveTab } from './Sidebar';

const destinations = [
  { id: 'dashboard', label: 'Today', icon: CalendarDays },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'record_service', label: 'Log Visit', icon: Wrench },
  { id: 'inventory', label: 'Stock', icon: Package },
  { id: 'reminders', label: 'Queue', icon: BellRing },
] as const;

export function MobileNav({ activeTab, setActiveTab, onOpenRecordService, pendingCount, lowStockCount = 0 }: {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  onOpenRecordService: () => void;
  pendingCount: number;
  lowStockCount?: number;
}) {
  return <nav className="app-dock" aria-label="Main navigation">
    {destinations.map(({ id, label, icon: Icon }) => {
      const count = id === 'reminders' ? pendingCount : id === 'inventory' ? lowStockCount : 0;
      const active = activeTab === id || (id === 'inventory' && activeTab === 'wholesale_sales');
      return <button type="button" key={id} className={id === 'record_service' ? 'dock-primary' : undefined}
        aria-current={active ? 'page' : undefined} onClick={id === 'record_service' ? onOpenRecordService : () => setActiveTab(id)}
        aria-label={count ? `${label}, ${count} alerts` : undefined}>
        <Icon aria-hidden="true" size={18} strokeWidth={1.5} />
        <span>{label}</span>
        {count > 0 && <span aria-hidden="true" className="dock-badge">{count > 9 ? '9+' : count}</span>}
      </button>;
    })}
  </nav>;
}
