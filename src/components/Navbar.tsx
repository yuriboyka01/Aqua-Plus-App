import { useEffect, useRef, useState } from 'react';
import { BellRing, ChevronDown, Database, LogOut, Menu, Search, X } from 'lucide-react';
import { type ActiveTab, businessNav, pageTitles } from './Sidebar';
import { useAuth } from '../context/AuthContext';
import { AquaMark } from './AquaMark';

export function Navbar({ activeTab, setActiveTab, searchQuery, setSearchQuery, onOpenSeedDataModal, hasSampleData, pendingCount = 0 }: {
  activeTab: ActiveTab; setActiveTab: (tab: ActiveTab) => void;
  searchQuery: string; setSearchQuery: (query: string) => void;
  onOpenSeedDataModal: () => void; hasSampleData: boolean;
  pendingCount?: number;
}) {
  const { logOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        if (document.querySelector('[aria-modal="true"]')) return;
        event.preventDefault();
        setSearchOpen(true);
        input.current?.focus();
      }
      if (event.key === 'Escape') {
        if (menuOpen) { setMenuOpen(false); menuButton.current?.focus(); }
        else if (searchOpen) { setSearchOpen(false); searchButton.current?.focus(); }
      }
    };
    const handlePointer = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('keydown', handleKey);
    document.addEventListener('pointerdown', handlePointer);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('pointerdown', handlePointer);
    };
  }, [menuOpen, searchOpen]);

  useEffect(() => { if (searchOpen) input.current?.focus(); }, [searchOpen]);

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    if (query.trim() && !['customers', 'inventory', 'wholesale_sales', 'customer_bills'].includes(activeTab)) setActiveTab('customers');
  };
  const placeholder = activeTab === 'inventory' ? 'Search parts and bins'
    : activeTab === 'wholesale_sales' ? 'Search wholesale bills'
    : activeTab === 'customer_bills' ? 'Search customer bills'
    : 'Search customers, phones or localities';

  return <header className="workspace-header">
    <div className="workspace-header-inner px-4">
      <div className="mobile-brand lg:hidden"><AquaMark /><span className="truncate">Aqua Plus RO Tech</span></div>
      <p className="workspace-crumb hidden lg:flex"><span>Workspace</span><span>/</span><strong>{pageTitles[activeTab]}</strong></p>
      <button ref={searchButton} className="header-button ml-auto shrink-0 lg:hidden" type="button" aria-label="Open workspace search"
        aria-expanded={searchOpen} onClick={() => setSearchOpen(!searchOpen)}><Search size={18} strokeWidth={1.5} /></button>
      <div className="header-search" data-open={searchOpen}>
        <Search size={16} strokeWidth={1.5} aria-hidden="true" />
        <input ref={input} type="search" aria-label="Workspace search" placeholder={placeholder} value={searchQuery}
          onChange={event => handleSearch(event.target.value)} onKeyDown={event => {
            if (event.key === 'Enter') { setSearchOpen(false); input.current?.blur(); }
          }} />
        {searchQuery ? <button className="header-button" type="button" aria-label="Clear workspace search" onClick={() => handleSearch('')}><X size={16} strokeWidth={1.5} /></button>
          : <kbd className="hidden lg:block">Ctrl K</kbd>}
      </div>
      <div className="relative shrink-0" ref={menu}>
        <button className="header-button header-more px-2.5 shrink-0" type="button" ref={menuButton} aria-label="More options"
          aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Menu className="lg:hidden" size={18} strokeWidth={1.5} /><span>More</span><ChevronDown size={14} strokeWidth={1.5} className="hidden lg:block" /></button>
        {menuOpen && <div className="workspace-menu">
          <button
            type="button"
            className="lg:hidden"
            onClick={() => { setActiveTab('reminders'); setMenuOpen(false); menuButton.current?.focus(); }}
          >
            <BellRing size={16} strokeWidth={1.5} />
            <span>Reminder queue</span>
            {pendingCount > 0 && <strong className="ml-auto font-bold text-xs tabular-nums text-[var(--color-stamp-red)]">{pendingCount}</strong>}
          </button>
          {businessNav.map(([id, label, Icon]) => <button type="button" key={id} onClick={() => { setActiveTab(id); setMenuOpen(false); menuButton.current?.focus(); }}><Icon size={16} strokeWidth={1.5} />{label}</button>)}
          <button type="button" onClick={() => { onOpenSeedDataModal(); setMenuOpen(false); }}><Database size={16} strokeWidth={1.5} />{hasSampleData ? 'Manage sample data' : 'Sample data'}</button>
          <button type="button" onClick={logOut}><LogOut size={16} strokeWidth={1.5} />Sign out</button>
        </div>}
      </div>
    </div>
  </header>;
}
