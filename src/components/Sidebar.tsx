import { LayoutDashboard, Users, Wrench, History, BellRing, FileText, Settings, ShieldCheck, ChevronLeft, ChevronRight, LogOut, MapPin, Package, ShoppingBag, Receipt, type LucideIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AquaMark } from './AquaMark';

export type ActiveTab =
  | 'dashboard' | 'customers' | 'inventory' | 'wholesale_sales' | 'customer_bills' | 'record_service'
  | 'service_history' | 'reminders' | 'daily_reports' | 'settings' | 'automated_tests';

const workspace = [
  ['dashboard', 'Today', LayoutDashboard],
  ['customers', 'Customers', Users],
  ['inventory', 'Stock', Package],
  ['reminders', 'Reminder queue', BellRing],
] as const satisfies ReadonlyArray<readonly [ActiveTab, string, LucideIcon]>;

export const businessNav = [
  ['service_history', 'Service history', History],
  ['customer_bills', 'Customer bills', Receipt],
  ['wholesale_sales', 'Wholesale sales', ShoppingBag],
  ['daily_reports', 'Daily reports', FileText],
  ['settings', 'Settings', Settings],
  ['automated_tests', 'System checks', ShieldCheck],
] as const satisfies ReadonlyArray<readonly [ActiveTab, string, LucideIcon]>;

export const pageTitles: Record<ActiveTab, string> = {
  dashboard: 'Today', customers: 'Customers', inventory: 'Stock', wholesale_sales: 'Wholesale sales',
  customer_bills: 'Customer bills', record_service: 'Log Visit', service_history: 'Service history',
  reminders: 'Reminder queue', daily_reports: 'Daily reports', settings: 'Settings', automated_tests: 'System checks',
};

export function Sidebar({ activeTab, setActiveTab, collapsed, setCollapsed, dueTodayCount,
  overdueCount, inventoryLowStockCount = 0, onOpenRecordService }: {
  activeTab: ActiveTab; setActiveTab: (tab: ActiveTab) => void;
  collapsed: boolean; setCollapsed: (collapsed: boolean) => void;
  dueTodayCount: number; overdueCount: number; inventoryLowStockCount?: number;
  onOpenRecordService: () => void;
}) {
  const { currentUser, logOut } = useAuth();
  const renderItem = ([id, label, Icon]: readonly [ActiveTab, string, LucideIcon]) => {
    const count = id === 'reminders' ? overdueCount + dueTodayCount : id === 'inventory' ? inventoryLowStockCount : 0;
    return <button key={id} type="button" onClick={() => setActiveTab(id)}
      className="side-link" aria-current={activeTab === id ? 'page' : undefined}
      title={collapsed ? label : undefined} aria-label={collapsed ? label : undefined}>
      <Icon size={17} strokeWidth={1.5} />{!collapsed && <span>{label}</span>}
      {!collapsed && count > 0 && <strong className="side-count">{count}</strong>}
    </button>;
  };

  return <aside className="workspace-sidebar" data-collapsed={collapsed}>
    <div className="side-brand"><AquaMark />{!collapsed && <div className="min-w-0">Aqua Plus RO Tech<small>Field operations</small></div>}</div>
    <button type="button" className="sidebar-fold" onClick={() => setCollapsed(!collapsed)}
      aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
      {collapsed ? <ChevronRight size={15} strokeWidth={1.5} /> : <ChevronLeft size={15} strokeWidth={1.5} />}
    </button>
    <nav aria-label="Main navigation" className="side-nav">
      <button type="button" className="side-link side-log" onClick={onOpenRecordService} aria-label="Log Visit" title="Log Visit">
        <Wrench size={17} strokeWidth={1.5} />{!collapsed && <span>Log Visit</span>}
      </button>
      {!collapsed && <p>Workspace</p>}
      {workspace.map(renderItem)}
      {!collapsed && <p>Business</p>}
      {businessNav.map(renderItem)}
    </nav>
    <div className="side-account">
      {!collapsed && <div className="min-w-0"><strong className="block truncate">{currentUser?.displayName || 'AquaPlus owner'}</strong>
        <span><MapPin size={12} strokeWidth={1.5} /> Madurai</span></div>}
      <button type="button" className="side-link" aria-label="Sign out" title="Sign out" onClick={logOut}><LogOut size={16} strokeWidth={1.5} /></button>
    </div>
  </aside>;
}
