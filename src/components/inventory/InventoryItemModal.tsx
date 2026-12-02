import { useDialog } from '../useDialog';
import React, { useRef, useState, useEffect } from 'react';
import { X } from 'lucide-react';
import {
  InventoryItem,
  InventoryCategory,
  INVENTORY_CATEGORIES,
  INVENTORY_CATEGORY_LABELS,
} from '../../types';

interface InventoryItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (itemData: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>) => Promise<void>;
  itemToEdit?: InventoryItem | null;
}

export const InventoryItemModal: React.FC<InventoryItemModalProps> = ({
  isOpen,
  onClose,
  onSave,
  itemToEdit,
}) => {
  const isEditing = !!itemToEdit;

  const [name, setName] = useState('');
  const [category, setCategory] = useState<InventoryCategory>('spun_filter');
  const [quantity, setQuantity] = useState(10);
  const [lowStockThreshold, setLowStockThreshold] = useState(5);
  const [unitCost, setUnitCost] = useState(100);
  const [sellingPrice, setSellingPrice] = useState(180);
  const [storageLocation, setStorageLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (itemToEdit) {
      setName(itemToEdit.name);
      setCategory(itemToEdit.category);
      setQuantity(itemToEdit.quantity);
      setLowStockThreshold(itemToEdit.lowStockThreshold);
      setUnitCost(itemToEdit.unitCost);
      setSellingPrice(itemToEdit.sellingPrice);
      setStorageLocation(itemToEdit.storageLocation || '');
      setNotes(itemToEdit.notes || '');
    } else {
      setName('');
      setCategory('spun_filter');
      setQuantity(10);
      setLowStockThreshold(5);
      setUnitCost(100);
      setSellingPrice(180);
      setStorageLocation('');
      setNotes('');
    }
    setErrorMessage(null);
  }, [itemToEdit, isOpen]);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialog(dialogRef, isOpen);
  if (!isOpen) return null;


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage('Please enter an item or spare part name.');
      return;
    }

    if (quantity < 0) {
      setErrorMessage('Quantity cannot be negative.');
      return;
    }

    if (lowStockThreshold < 0) {
      setErrorMessage('Low stock threshold cannot be negative.');
      return;
    }

    if (unitCost < 0 || sellingPrice < 0) {
      setErrorMessage('Prices cannot be negative.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSave({
        name: trimmedName,
        category,
        quantity: Math.floor(quantity),
        lowStockThreshold: Math.floor(lowStockThreshold),
        unitCost: Math.round(unitCost * 100) / 100,
        sellingPrice: Math.round(sellingPrice * 100) / 100,
        storageLocation: storageLocation.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      onClose();
    } catch (err: any) {
      const raw = err instanceof Error ? err.message : String(err || 'Failed to save inventory item.');
      let friendly = raw;
      if (raw.startsWith('{') && raw.includes('"error"')) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed?.error) {
            friendly = parsed.path
              ? `${parsed.error} (${parsed.operationType || 'write'} on ${parsed.path})`
              : String(parsed.error);
          }
        } catch {
          // Keep raw message if JSON parse fails
        }
      }
      setErrorMessage(friendly);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="sheet-overlay">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="inventory-item-title"
        onKeyDown={event => { if (event.key === 'Escape' && !isSubmitting) onClose(); }}
        className="sheet"
      >
        <div className="sheet-header">
          <div className="sheet-header-text">
            <h2 id="inventory-item-title" data-dialog-focus tabIndex={-1}>
              {isEditing ? 'Edit spare part' : 'Add spare part'}
            </h2>
            <p>
              {isEditing ? 'Update stock quantity, threshold, or pricing' : 'Record a component or spare part in stock'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close part form"
            disabled={isSubmitting}
            onClick={onClose}
            className="sheet-close"
          >
            <X size={20} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="sheet-body">
            {errorMessage && (
              <p className="field-error" role="alert">{errorMessage}</p>
            )}

            <label className="field">
              <span className="field-label">Spare part name *</span>
              <input
                type="text"
                required
                placeholder="e.g. 10-inch PP Spun Filter (5 Micron)"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Category *</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as InventoryCategory)}
              >
                {INVENTORY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {INVENTORY_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </label>

            <div className="field-row">
              <label className="field">
                <span className="field-label">Current stock (units) *</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(0, parseInt(e.target.value, 10) || 0))}
                />
              </label>

              <label className="field">
                <span className="field-label">Low-stock alert level *</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(Math.max(0, parseInt(e.target.value, 10) || 0))}
                />
              </label>
            </div>

            <div className="field-row">
              <label className="field">
                <span className="field-label">Procurement cost (₹) *</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={unitCost}
                  onChange={(e) => setUnitCost(Math.max(0, parseFloat(e.target.value) || 0))}
                />
                <span className="field-hint">Purchase / wholesale price</span>
              </label>

              <label className="field">
                <span className="field-label">Selling price (₹) *</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(Math.max(0, parseFloat(e.target.value) || 0))}
                />
                <span className="field-hint">Service / retail price</span>
              </label>
            </div>

            <label className="field">
              <span className="field-label">Storage location / bin <span className="field-optional">Optional</span></span>
              <input
                type="text"
                placeholder="e.g. Rack A-02, Shelf 3, Service Van 1"
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Notes &amp; compatibility <span className="field-optional">Optional</span></span>
              <textarea
                rows={2}
                placeholder="e.g. Fits all standard 10-inch pre-filter bowls, 75 GPD Dow Filmtec compatible"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          </div>

          <div className="sheet-footer">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="action"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="action action-primary"
            >
              {isSubmitting ? 'Saving...' : isEditing ? 'Update item' : 'Add item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
