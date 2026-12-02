import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './operations.css';
import { Capacitor } from '@capacitor/core';

if (Capacitor.isNativePlatform()) {
  import('@capgo/capacitor-updater').then(({ CapacitorUpdater }) => CapacitorUpdater.notifyAppReady()).catch(console.error);
}

class ProductionErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink)] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[var(--color-sheet)] border border-[var(--color-rule-strong)] rounded-[3px] p-6 space-y-4">
            <h1 className="text-xl font-bold text-[var(--color-stamp-red)]">
              Application runtime error
            </h1>
            <p className="text-[13px] text-[var(--color-ink-muted)] break-words">
              {this.state.error?.message || 'An unexpected error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="action action-primary"
            >
              Reload AquaPlus Service
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProductionErrorBoundary>
      <App />
    </ProductionErrorBoundary>
  </StrictMode>
);
