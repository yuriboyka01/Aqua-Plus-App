import { useDialog } from '../useDialog';
import React, { useState, useRef } from 'react';
import { X, Camera, Upload, RotateCw } from 'lucide-react';
import {
  InventoryItem,
  InventoryCategory,
  INVENTORY_CATEGORIES,
  INVENTORY_CATEGORY_LABELS,
  InventoryScanResult,
  ScannedItemSuggestion,
} from '../../types';
import { compressImage, formatFileSize, CompressedImageResult } from '../../utils/imageCompressor';
import { scanInventoryImage } from '../../services/apiService';
import { addInventoryItem, adjustInventoryQuantity } from '../../services/dbService';

interface InventoryScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingInventory: InventoryItem[];
  ownerId: string;
  onScanComplete: () => void;
  onManualFallback?: () => void;
}

export const InventoryScanModal: React.FC<InventoryScanModalProps> = ({
  isOpen,
  onClose,
  existingInventory,
  ownerId,
  onScanComplete,
  onManualFallback,
}) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [compressedResult, setCompressedResult] = useState<CompressedImageResult | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [scanResult, setScanResult] = useState<InventoryScanResult | null>(null);
  const [editableItems, setEditableItems] = useState<(ScannedItemSuggestion & { selected: boolean })[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialog(dialogRef, isOpen);
  if (!isOpen) return null;


  const resetState = () => {
    setSelectedFile(null);
    setImagePreview(null);
    setCompressedResult(null);
    setIsProcessingImage(false);
    setIsScanning(false);
    setIsSaving(false);
    setScanResult(null);
    setEditableItems([]);
    setErrorMessage(null);
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const processFile = async (file: File) => {
    setErrorMessage(null);
    setSelectedFile(file);
    setIsProcessingImage(true);

    try {
      const compressed = await compressImage(file, { maxDimension: 1600, quality: 0.85 });
      setCompressedResult(compressed);
      setImagePreview(compressed.dataUrl || null);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to process selected image.');
      setSelectedFile(null);
      setImagePreview(null);
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void processFile(file);
    } else {
      setErrorMessage('Please drop an image file (JPEG, PNG, WebP).');
    }
  };

  const handleTriggerScan = async () => {
    if (!compressedResult) {
      setErrorMessage('Please select or capture a photo first.');
      return;
    }

    setIsScanning(true);
    setErrorMessage(null);

    try {
      const result = await scanInventoryImage(
        compressedResult.base64Data,
        compressedResult.mimeType
      );

      setScanResult(result);

      if (result.scanType === 'unrecognized' || result.items.length === 0) {
        setErrorMessage(
          result.error ||
          result.rawSummary ||
          'No spare parts or invoice line items were recognized in this photo. You can try another photo or enter items manually.'
        );
        setEditableItems([]);
        return;
      }

      // Pre-match scanned items against existing inventory by name similarity or category
      const initialized = result.items.map((item) => {
        const itemLower = item.name.toLowerCase().trim();
        const matched = existingInventory.find((inv) => {
          const invLower = inv.name.toLowerCase().trim();
          return (
            invLower === itemLower ||
            (inv.category === item.category &&
              (invLower.includes(itemLower) || itemLower.includes(invLower)))
          );
        });

        return {
          ...item,
          selected: true,
          action: matched ? ('increment_existing' as const) : ('add_new' as const),
          matchedItemId: matched ? matched.id : undefined,
          unitCost: item.unitCost ?? (matched ? matched.unitCost : 100),
          sellingPrice: item.sellingPrice ?? (matched ? matched.sellingPrice : 180),
        };
      });

      setEditableItems(initialized);
    } catch (err: any) {
      setErrorMessage(err?.message || 'AI Vision scan failed. Please check network connection.');
    } finally {
      setIsScanning(false);
    }
  };

  const updateItemField = <K extends keyof ScannedItemSuggestion>(
    index: number,
    field: K,
    value: ScannedItemSuggestion[K]
  ) => {
    setEditableItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const toggleItemSelection = (index: number) => {
    setEditableItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], selected: !copy[index].selected };
      return copy;
    });
  };

  const handleConfirmImport = async () => {
    const selected = editableItems.filter((i) => i.selected);
    if (selected.length === 0) {
      setErrorMessage('Please select at least one item to import.');
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    try {
      for (const item of selected) {
        if (item.action === 'increment_existing' && item.matchedItemId) {
          // Increment stock on existing item
          await adjustInventoryQuantity(
            item.matchedItemId,
            item.quantity,
            scanResult?.scanType === 'supplier_invoice'
              ? `Supplier Invoice ${scanResult.invoiceNumber || 'Restock'}`
              : 'AI Camera Scan Restock',
            ownerId
          );
        } else {
          // Add as new item
          await addInventoryItem(
            {
              name: item.name.trim(),
              category: item.category,
              quantity: Math.max(1, item.quantity),
              lowStockThreshold: 5,
              unitCost: item.unitCost ?? 100,
              sellingPrice: item.sellingPrice ?? 180,
              notes: item.notes
                ? `${item.notes} (Scanned: ${scanResult?.scanType === 'supplier_invoice' ? 'Invoice' : 'Photo'})`
                : undefined,
            },
            ownerId
          );
        }
      }

      onScanComplete();
      handleClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to save scanned items to inventory.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="sheet-overlay">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="inventory-scan-title"
        onKeyDown={event => { if (event.key === 'Escape' && !isSaving) handleClose(); }}
        className="sheet"
      >
        <div className="sheet-header">
          <div className="sheet-header-text">
            <h2 id="inventory-scan-title" data-dialog-focus tabIndex={-1}>AI photo scan</h2>
            <p>Snap spare parts or upload a supplier invoice to populate stock</p>
          </div>
          <button
            type="button"
            aria-label="Close scanner"
            disabled={isSaving}
            onClick={handleClose}
            className="sheet-close"
          >
            <X size={20} strokeWidth={1.5} />
          </button>
        </div>

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileInputChange}
          className="hidden"
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileInputChange}
          className="hidden"
        />

        <div className="sheet-body">
          {errorMessage && (
            <p className="field-error" role="alert">{errorMessage}</p>
          )}

          {!scanResult && (
            <div className="grid gap-3">
              {!imagePreview ? (
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className="sheet-dropzone"
                  style={isDragging ? { borderColor: 'var(--color-accent)', background: 'var(--color-paper-alt)' } : undefined}
                >
                  <strong className="text-[15px] font-semibold">Take a photo or upload an image</strong>
                  <p className="field-hint max-w-sm">
                    Capture RO spare parts or a supplier paper bill/invoice.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="action action-primary"
                    >
                      <Camera size={16} strokeWidth={1.5} /> Take photo
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="action"
                    >
                      <Upload size={16} strokeWidth={1.5} /> Browse files
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-3">
                  <div className="relative border border-[var(--color-rule-strong)] rounded-[3px] bg-[var(--color-sheet)] flex items-center justify-center max-h-64 overflow-hidden">
                    <img
                      src={imagePreview}
                      alt="Captured spare part or invoice"
                      className="max-h-64 object-contain mx-auto"
                    />
                  </div>

                  {compressedResult && (
                    <div className="flex items-center justify-between field-hint tabular-nums">
                      <span>
                        {formatFileSize(compressedResult.originalSize)} → {formatFileSize(compressedResult.compressedSize)}
                      </span>
                      <span>{compressedResult.width} × {compressedResult.height}px</span>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button type="button" onClick={resetState} className="action">
                      <RotateCw size={15} strokeWidth={1.5} /> Retake
                    </button>
                    <button
                      type="button"
                      onClick={handleTriggerScan}
                      disabled={isScanning || isProcessingImage}
                      className="action action-primary flex-1"
                    >
                      {isScanning ? 'Analyzing photo...' : 'Scan & extract items'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {scanResult && editableItems.length === 0 && (
            <section className="sheet-section">
              <h3 className="sheet-section-title">No spare parts or invoice recognized</h3>
              <p className="field-hint">
                Try taking a clearer, well-lit photo of the parts or paper bill, or enter the item manually.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={resetState} className="action action-primary">
                  Try another photo
                </button>
                {onManualFallback && (
                  <button
                    type="button"
                    onClick={() => {
                      resetState();
                      onManualFallback();
                    }}
                    className="action"
                  >
                    Enter manually
                  </button>
                )}
              </div>
            </section>
          )}

          {scanResult && editableItems.length > 0 && (
            <div className="grid gap-3">
              <section className="sheet-section">
                <div className="section-title">
                  <h3 className="sheet-section-title">
                    {scanResult.scanType === 'supplier_invoice' ? 'Supplier invoice' : 'Detected spare parts'}
                  </h3>
                  <button type="button" onClick={resetState} className="action action-subtle">
                    Scan another
                  </button>
                </div>
                {scanResult.supplierName && (
                  <p className="field-hint">
                    Vendor: {scanResult.supplierName}
                    {scanResult.invoiceNumber ? ` · Invoice #${scanResult.invoiceNumber}` : ''}
                    {scanResult.invoiceDate ? ` · ${scanResult.invoiceDate}` : ''}
                  </p>
                )}
                {scanResult.rawSummary && <p className="field-hint">{scanResult.rawSummary}</p>}
              </section>

              <div className="section-title">
                <span className="field-label">Detected items ({editableItems.filter((i) => i.selected).length} selected)</span>
                <span className="field-hint">Review before importing</span>
              </div>

              <ul className="register-list">
                {editableItems.map((item, idx) => (
                  <li
                    key={idx}
                    className="py-3 grid gap-2.5"
                    style={item.selected ? undefined : { opacity: 0.55 }}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        aria-label={`Select ${item.name}`}
                        onChange={() => toggleItemSelection(idx)}
                        className="w-5 h-5 accent-[var(--color-accent)] shrink-0"
                      />
                      <label className="field flex-1">
                        <input
                          type="text"
                          aria-label="Part name"
                          value={item.name}
                          onChange={(e) => updateItemField(idx, 'name', e.target.value)}
                          placeholder="Part name"
                        />
                      </label>
                      <label className="field w-20 shrink-0">
                        <input
                          type="number"
                          aria-label="Quantity"
                          min="1"
                          step="1"
                          value={item.quantity}
                          onChange={(e) =>
                            updateItemField(idx, 'quantity', Math.max(1, parseInt(e.target.value, 10) || 1))
                          }
                        />
                      </label>
                    </div>

                    <div className="field-row">
                      <label className="field">
                        <span className="field-label">Category</span>
                        <select
                          value={item.category}
                          onChange={(e) => updateItemField(idx, 'category', e.target.value as InventoryCategory)}
                        >
                          {INVENTORY_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {INVENTORY_CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="field">
                        <span className="field-label">Action</span>
                        <select
                          value={item.action}
                          onChange={(e) =>
                            updateItemField(
                              idx,
                              'action',
                              e.target.value as 'add_new' | 'increment_existing'
                            )
                          }
                        >
                          <option value="add_new">Add as new part</option>
                          <option value="increment_existing">Increment existing stock</option>
                        </select>
                      </label>
                    </div>

                    <div className="field-row">
                      <label className="field">
                        <span className="field-label">Unit cost (₹)</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={item.unitCost ?? 0}
                          onChange={(e) =>
                            updateItemField(idx, 'unitCost', Math.max(0, parseFloat(e.target.value) || 0))
                          }
                        />
                      </label>

                      <label className="field">
                        <span className="field-label">Sell price (₹)</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={item.sellingPrice ?? 0}
                          onChange={(e) =>
                            updateItemField(idx, 'sellingPrice', Math.max(0, parseFloat(e.target.value) || 0))
                          }
                        />
                      </label>
                    </div>

                    {item.action === 'increment_existing' && (
                      <label className="field">
                        <span className="field-label">Match to stock</span>
                        <select
                          value={item.matchedItemId || ''}
                          onChange={(e) => updateItemField(idx, 'matchedItemId', e.target.value || undefined)}
                        >
                          <option value="">-- Select existing part --</option>
                          {existingInventory.map((inv) => (
                            <option key={inv.id} value={inv.id}>
                              {inv.name} ({inv.quantity} in stock)
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="sheet-footer">
          <button type="button" className="action" onClick={handleClose} disabled={isSaving}>
            Cancel
          </button>
          {scanResult && editableItems.length > 0 && (
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={isSaving || editableItems.filter((i) => i.selected).length === 0}
              className="action action-primary"
            >
              {isSaving
                ? 'Saving...'
                : `Import ${editableItems.filter((i) => i.selected).length} items`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
