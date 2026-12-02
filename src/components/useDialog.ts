import { type RefObject, useEffect } from 'react';

let openDialogs = 0;
let previousOverflow = '';

export function useDialog(dialogRef: RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement;
    if (openDialogs === 0) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openDialogs += 1;
    dialog.querySelector<HTMLElement>('[data-dialog-focus]')?.focus({ preventScroll: true });

    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const dialogs = Array.from(document.querySelectorAll('[aria-modal="true"]'));
      if (dialogs.at(-1) !== dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), textarea:not(:disabled), select:not(:disabled), summary, [tabindex="0"]'
      )).filter(item => item.getClientRects().length > 0 && item.tabIndex >= 0);
      const first = items[0];
      const last = items.at(-1);
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !items.includes(active as HTMLElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    const viewport = window.visualViewport;
    const resize = () => {
      if (!viewport || viewport.scale !== 1) return;
      const keyboardOpen = window.innerHeight - viewport.height > 100;
      if (keyboardOpen) {
        dialog.style.setProperty('--keyboard-height', `${viewport.height}px`);
        dialog.style.setProperty('--keyboard-top', `${viewport.offsetTop}px`);
      } else {
        dialog.style.removeProperty('--keyboard-height');
        dialog.style.removeProperty('--keyboard-top');
      }
    };
    document.addEventListener('keydown', trapTab);
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    resize();
    return () => {
      document.removeEventListener('keydown', trapTab);
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
      openDialogs -= 1;
      if (openDialogs === 0) document.body.style.overflow = previousOverflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [dialogRef, open]);
}
