import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useDialog } from './useDialog';

interface SeedDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  hasSampleData: boolean;
  onSeedData: () => Promise<void>;
  onPurgeData: () => Promise<number>;
}

export const SeedDataModal: React.FC<SeedDataModalProps> = ({
  isOpen,
  onClose,
  hasSampleData,
  onSeedData,
  onPurgeData,
}) => {
  const [loading, setLoading] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialog(dialogRef, isOpen);
  if (!isOpen) return null;

  const handleSeed = async () => {
    setLoading(true);
    setResultMsg(null);
    try {
      await onSeedData();
      setResultMsg('Successfully loaded Madurai sample customers and service history for preview.');
    } catch (err: any) {
      setResultMsg(`Error loading sample data: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handlePurge = async () => {
    setLoading(true);
    setResultMsg(null);
    try {
      const count = await onPurgeData();
      setResultMsg(`Successfully purged all sample test records (${count} documents removed). Your database is now completely clean.`);
    } catch (err: any) {
      setResultMsg(`Error purging sample data: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="sheet-overlay">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="seed-data-title"
        onKeyDown={event => { if (event.key === 'Escape' && !loading) onClose(); }}
        className="sheet sheet-compact"
      >
        <div className="sheet-header">
          <div className="sheet-header-text">
            <h2 id="seed-data-title" data-dialog-focus tabIndex={-1}>Sample data</h2>
            <p>Database maintenance controls</p>
          </div>
          <button
            type="button"
            aria-label="Close sample data dialog"
            onClick={onClose}
            disabled={loading}
            className="sheet-close"
          >
            <X size={20} strokeWidth={1.5} />
          </button>
        </div>

        <div className="sheet-body">
          <p className="text-[14px] leading-relaxed text-[var(--color-ink)]">
            Sample preview customers are tagged with <code>isSampleData: true</code> so they stay isolated from real records.
          </p>

          <div className="sheet-kv">
            <div className="sheet-kv-row">
              <span>Current state</span>
              <strong>{hasSampleData ? 'Sample records present' : 'Clean (no sample data)'}</strong>
            </div>
          </div>

          {resultMsg && (
            <p className="field-hint" role="status">{resultMsg}</p>
          )}
        </div>

        <div className="sheet-footer">
          <button type="button" onClick={onClose} disabled={loading} className="action">
            Close
          </button>
          {hasSampleData ? (
            <button
              type="button"
              onClick={handlePurge}
              disabled={loading}
              className="action action-danger-solid"
            >
              {loading ? 'Purging...' : 'Purge sample data'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSeed}
              disabled={loading}
              className="action action-primary"
            >
              {loading ? 'Loading...' : 'Load sample records'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
