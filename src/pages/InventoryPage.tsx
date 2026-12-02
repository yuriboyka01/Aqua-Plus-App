import React, { lazy, Suspense, useState, useMemo, useEffect } from 'react';
import { Camera, Download, Edit2, Ellipsis, Minus, Plus, ShoppingBag, SlidersHorizontal, Trash2 } from 'lucide-react';
import {
  InventoryItem,
  INVENTORY_CATEGORIES,
  INVENTORY_CATEGORY_LABELS,
  getStockStatus,
} from '../types';
import { InventoryItemModal } from '../components/inventory/InventoryItemModal';
import { EmptyState, PageHeading, SearchField } from '../components/OperationsUI';
const InventoryScanModal = lazy(() => import('../components/inventory/InventoryScanModal').then(module => ({ default: module.InventoryScanModal })));
import { exportInventoryToCsv } from '../utils/csvExport';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

interface InventoryPageProps {
  inventory: InventoryItem[];
  onAddItem: (data: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>) => Promise<void>;
  onUpdateItem: (id: string, updates: Partial<InventoryItem>) => Promise<void>;
  onAdjustQuantity: (id: string, delta: number, reason?: string) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  ownerId: string;
  initialSearch?: string;
  onOpenWholesaleSales?: () => void;
}

export const InventoryPage: React.FC<InventoryPageProps> = ({
  inventory,
  onAddItem,
  onUpdateItem,
  onAdjustQuantity,
  onDeleteItem,
  ownerId,
  initialSearch = '',
  onOpenWholesaleSales,
}) => {
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [sortBy, setSortBy] = useState<'name' | 'stock_asc' | 'value_desc'>('name');

  useEffect(() => {
    setSearchTerm(initialSearch);
  }, [initialSearch]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  // Modals
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [itemToEdit, setItemToEdit] = useState<InventoryItem | null>(null);
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<InventoryItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Compute KPI metrics
  const metrics = useMemo(() => {
    let totalUnits = 0;
    let totalProcurementValue = 0;
    let totalRetailValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const item of inventory) {
      const qty = Math.max(0, item.quantity);
      totalUnits += qty;
      totalProcurementValue += qty * (item.unitCost || 0);
      totalRetailValue += qty * (item.sellingPrice || 0);

      const status = getStockStatus(item);
      if (status === 'out_of_stock') {
        outOfStockCount++;
      } else if (status === 'low_stock') {
        lowStockCount++;
      }
    }

    return {
      totalSkus: inventory.length,
      totalUnits,
      totalProcurementValue,
      totalRetailValue,
      lowStockCount,
      outOfStockCount,
    };
  }, [inventory]);

  // Filter and sort items
  const filteredItems = useMemo(() => {
    const matched = inventory.filter((item) => {
      // Search term
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase().trim();
        const matchesName = item.name.toLowerCase().includes(query);
        const matchesCategory = (INVENTORY_CATEGORY_LABELS[item.category] || '')
          .toLowerCase()
          .includes(query);
        const matchesLocation = (item.storageLocation || '').toLowerCase().includes(query);
        const matchesNotes = (item.notes || '').toLowerCase().includes(query);
        if (!matchesName && !matchesCategory && !matchesLocation && !matchesNotes) {
          return false;
        }
      }

      // Category filter
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }

      // Stock status filter
      if (selectedStatus !== 'all') {
        const status = getStockStatus(item);
        if (status !== selectedStatus) {
          return false;
        }
      }

      return true;
    });
    return [...matched].sort((a, b) => {
      if (sortBy === 'stock_asc') return a.quantity - b.quantity;
      if (sortBy === 'value_desc') return b.quantity * (b.unitCost || 0) - a.quantity * (a.unitCost || 0);
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [inventory, searchTerm, selectedCategory, selectedStatus, sortBy]);

  const handleOpenAddModal = () => {
    setItemToEdit(null);
    setIsItemModalOpen(true);
  };

  const handleOpenEditModal = (item: InventoryItem) => {
    setItemToEdit(item);
    setIsItemModalOpen(true);
  };

  const handleSaveItem = async (
    data: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>
  ) => {
    if (itemToEdit) {
      await onUpdateItem(itemToEdit.id, data);
    } else {
      await onAddItem(data);
    }
  };

  const formatActionError = (err: unknown, fallback: string): string => {
    const raw = err instanceof Error ? err.message : String(err || fallback);
    if (raw.startsWith('{') && raw.includes('"error"')) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.error) {
          return parsed.path
            ? `${parsed.error} (${parsed.operationType || 'write'} on ${parsed.path})`
            : String(parsed.error);
        }
      } catch {
        // Fall through to raw message
      }
    }
    return raw || fallback;
  };

  const handleQuickAdjust = async (item: InventoryItem, delta: number) => {
    setActionError(null);
    try {
      if (item.quantity + delta < 0) {
        setActionError(`Cannot decrease ${item.name} below 0.`);
        return;
      }
      await onAdjustQuantity(
        item.id,
        delta,
        delta > 0 ? 'Quick stock increment' : 'Quick stock reduction'
      );
    } catch (err: any) {
      setActionError(formatActionError(err, 'Failed to adjust stock quantity.'));
    }
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    setActionError(null);
    try {
      await onDeleteItem(itemToDelete.id);
      setItemToDelete(null);
    } catch (err: any) {
      setActionError(formatActionError(err, 'Failed to delete inventory item.'));
    } finally {
      setIsDeleting(false);
    }
  };

  const stockFilterTabs = [
    ['all', 'All', metrics.totalSkus],
    ['low_stock', 'Low', metrics.lowStockCount],
    ['out_of_stock', 'Out', metrics.outOfStockCount],
  ] as const;
  const stockGroups = [
    ['in_stock', 'In stock'],
    ['low_stock', 'Low stock'],
    ['out_of_stock', 'Out of stock'],
  ] as const;
  const activeFilters = searchTerm.trim() || selectedCategory !== 'all' || selectedStatus !== 'all';
  const resetFilters = () => {
    setSearchTerm('');
    setSelectedCategory('all');
    setSelectedStatus('all');
    setSortBy('name');
  };

  return (
    <div className="stock-page">
      <PageHeading
        title="Stock"
        detail={<span className="tabular-nums">{rupees.format(metrics.totalProcurementValue)} at cost · {rupees.format(metrics.totalRetailValue)} retail</span>}
        actions={
          <>
            <button type="button" className="action" onClick={() => setIsScanModalOpen(true)}>
              <Camera size={16} strokeWidth={1.5} /><span className="hidden xs:inline sm:inline">AI photo scan</span><span className="xs:hidden">Scan</span>
            </button>
            <button type="button" className="action action-primary" onClick={handleOpenAddModal} aria-label="Add part">
              <Plus size={16} strokeWidth={1.5} /><span>Add</span>
            </button>
            <details className="directory-menu" onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
            }} onKeyDown={event => {
              if (event.key === 'Escape') {
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}>
              <summary className="action min-w-11 min-h-11 px-0" aria-label="More stock actions"><Ellipsis size={18} strokeWidth={1.5} /></summary>
              <div>
                {onOpenWholesaleSales && (
                  <button type="button" onClick={event => { event.currentTarget.closest('details')!.open = false; onOpenWholesaleSales(); }}>
                    <ShoppingBag size={16} strokeWidth={1.5} /> Wholesale sales
                  </button>
                )}
                <button type="button" disabled={!inventory.length} onClick={event => { event.currentTarget.closest('details')!.open = false; exportInventoryToCsv(inventory); }}>
                  <Download size={16} strokeWidth={1.5} /> Export CSV
                </button>
              </div>
            </details>
          </>
        }
      />
      <div className="register-tabs" role="tablist" aria-label="Filter by stock level">
        {stockFilterTabs.map(([id, label, count]) => {
          const active = selectedStatus === id;
          return (
            <button
              type="button"
              key={id}
              role="tab"
              aria-selected={active}
              data-stock-state={id}
              onClick={() => setSelectedStatus(id)}
            >
              <span>{label}</span>
              <small>{count}</small>
            </button>
          );
        })}
      </div>
      <div className="stock-search-tools">
        <SearchField label="Search parts" placeholder="Search parts, category, bin..." value={searchTerm} onChange={setSearchTerm} />
        <details className="stock-filter-menu" onKeyDown={event => {
          if (event.key === 'Escape') {
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary')?.focus();
          }
        }}>
          <summary className="action min-w-11 min-h-11" aria-label="Inventory filters and sort"><SlidersHorizontal size={16} strokeWidth={1.5} /><span>Filters</span>
            {(selectedCategory !== 'all' || selectedStatus !== 'all' || sortBy !== 'name') && <i aria-hidden="true" />}
          </summary>
          <div className="stock-filters" aria-label="Inventory filters">
            <select aria-label="Part category" value={selectedCategory} onChange={event => setSelectedCategory(event.target.value)}>
              <option value="all">All categories</option>
              {INVENTORY_CATEGORIES.map(category => <option key={category} value={category}>{INVENTORY_CATEGORY_LABELS[category]}</option>)}
            </select>
            <select aria-label="Stock status" value={selectedStatus} onChange={event => setSelectedStatus(event.target.value)}>
              <option value="all">All stock levels</option>
              {stockGroups.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <select aria-label="Sort inventory" value={sortBy} onChange={event => setSortBy(event.target.value as typeof sortBy)}>
              <option value="name">Name A–Z</option><option value="stock_asc">Lowest stock</option><option value="value_desc">Highest value</option>
            </select>
          </div>
        </details>
      </div>
      {actionError && <div className="visit-error flex items-start justify-between gap-2" role="alert">
        <span className="break-all">{actionError}</span><button type="button" className="font-bold" onClick={() => setActionError(null)}>Dismiss</button>
      </div>}
      <div className="section-title"><h2>Parts catalog</h2><p className="tabular-nums" aria-live="polite">{filteredItems.length} of {metrics.totalSkus} · {metrics.totalUnits} units</p></div>
      {filteredItems.length ? <ul className="register-list stock-list">
        {filteredItems.map(item => {
          const status = getStockStatus(item);
          const meta = [INVENTORY_CATEGORY_LABELS[item.category] || item.category, item.storageLocation].filter(Boolean).join(' · ');
          return <li className="register-row stock-row" key={item.id}>
            <div className="register-row-main">
              <strong className="register-row-title">{item.name}</strong>
              {meta && <p className="register-row-meta">{meta}</p>}
              <p className="register-row-meta tabular-nums">
                Cost {rupees.format(item.unitCost || 0)} · Sell {rupees.format(item.sellingPrice || 0)}
              </p>
              {item.notes && <p className="register-row-meta stock-note-clamp">{item.notes}</p>}
            </div>
            {(status === 'out_of_stock' || status === 'low_stock') && (
              <div className="register-row-aside">
                <div className="stock-qty-readout">
                  {status === 'out_of_stock' && <span className="stamp-overdue">OUT</span>}
                  {status === 'low_stock' && <span className="stock-low-label">Low</span>}
                </div>
              </div>
            )}
            <div className="register-row-footer stock-row-footer">
              <div className="quantity-stepper">
                <button type="button" aria-label={`Decrease ${item.name} quantity`} disabled={item.quantity <= 0} onClick={() => void handleQuickAdjust(item, -1)}><Minus size={15} strokeWidth={1.5} /></button>
                <output aria-label={`${item.name} quantity`}>{item.quantity}</output>
                <button type="button" aria-label={`Increase ${item.name} quantity`} onClick={() => void handleQuickAdjust(item, 1)}><Plus size={15} strokeWidth={1.5} /></button>
              </div>
              <details className="directory-menu" onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }} onKeyDown={event => {
                if (event.key === 'Escape') {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector('summary')?.focus();
                }
              }}>
                <summary className="action action-subtle min-w-11 min-h-11 px-0" aria-label={`Actions for ${item.name}`}><Ellipsis size={18} strokeWidth={1.5} /></summary>
                <div>
                  <button type="button" onClick={event => { event.currentTarget.closest('details')!.open = false; handleOpenEditModal(item); }}>
                    <Edit2 size={15} strokeWidth={1.5} /> Edit
                  </button>
                  <button type="button" onClick={event => { event.currentTarget.closest('details')!.open = false; setItemToDelete(item); }}>
                    <Trash2 size={15} strokeWidth={1.5} /> Delete
                  </button>
                </div>
              </details>
            </div>
          </li>;
        })}
      </ul> : <EmptyState title={!inventory.length ? 'Your stock catalog is empty' : 'No matching parts'}
        action={inventory.length ? <button type="button" className="action" onClick={resetFilters}>Clear filters</button>
          : <button type="button" className="action action-primary" onClick={handleOpenAddModal}><Plus size={16} strokeWidth={1.5} /> Add first part</button>}>
        {inventory.length && activeFilters ? 'Try another search or change the inventory filters.' : 'Add a part manually or scan a photo of a supplier invoice.'}
      </EmptyState>}

      {/* Add / Edit Modal */}
      <InventoryItemModal
        isOpen={isItemModalOpen}
        onClose={() => setIsItemModalOpen(false)}
        onSave={handleSaveItem}
        itemToEdit={itemToEdit}
      />

      {/* AI Vision Scanner Modal */}
      {isScanModalOpen && <Suspense fallback={<div className="modal-loading" role="status">Opening scanner…</div>}><InventoryScanModal
        isOpen={isScanModalOpen}
        onClose={() => setIsScanModalOpen(false)}
        existingInventory={inventory}
        ownerId={ownerId}
        onScanComplete={() => {
          setIsScanModalOpen(false);
        }}
        onManualFallback={() => {
          setIsScanModalOpen(false);
          handleOpenAddModal();
        }}
      /></Suspense>}

      {/* Delete Confirmation Dialog */}
      {itemToDelete && (
        <div className="sheet-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-part-title"
            onKeyDown={event => { if (event.key === 'Escape' && !isDeleting) setItemToDelete(null); }}
            className="sheet sheet-compact"
          >
            <div className="sheet-header">
              <div className="sheet-header-text">
                <h3 id="delete-part-title">Delete spare part</h3>
                <p>This action cannot be undone.</p>
              </div>
            </div>

            <div className="sheet-body">
              <p className="text-[14px] text-[var(--color-ink)] leading-relaxed">
                Remove <strong>{itemToDelete.name}</strong> ({itemToDelete.quantity} in stock) from inventory?
              </p>
            </div>

            <div className="sheet-footer">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                disabled={isDeleting}
                className="action"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="action action-danger-solid"
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
