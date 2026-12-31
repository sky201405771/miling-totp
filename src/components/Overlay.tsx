import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const overlayStack: symbol[] = [];

interface OverlayProps {
  children: ReactNode;
  onClose?: () => void;
  labelledBy?: string;
  className?: string;
  fullOnMobile?: boolean;
  autoFocus?: boolean;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
}

export function Overlay({
  children,
  onClose,
  labelledBy,
  className = '',
  fullOnMobile = false,
  autoFocus = false,
  closeOnBackdrop = true,
  closeOnEscape = true,
}: OverlayProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const canCloseRef = useRef(Boolean(onClose));
  canCloseRef.current = Boolean(onClose);
  const backdropRef = useRef(closeOnBackdrop);
  backdropRef.current = closeOnBackdrop;
  const escapeRef = useRef(closeOnEscape);
  escapeRef.current = closeOnEscape;

  useEffect(() => {
    const id = Symbol('overlay');
    overlayStack.push(id);
    document.body.classList.add('has-overlay');
    const previousFocus = document.activeElement as HTMLElement | null;
    let focusTimer = 0;

    if (autoFocus) {
      focusTimer = window.setTimeout(() => {
        const root = sheetRef.current;
        if (!root) return;
        const target =
          root.querySelector<HTMLElement>('[data-autofocus]') ||
          root.querySelector<HTMLElement>(
            'input:not([type="hidden"]):not([disabled]), button:not([disabled]), select:not([disabled]), textarea:not([disabled])',
          );
        target?.focus({ preventScroll: true });
      }, 80);
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (overlayStack[overlayStack.length - 1] !== id) return;
      if (event.key === 'Escape' && escapeRef.current && canCloseRef.current) {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const root = sheetRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.getClientRects().length > 0);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (!active || !root.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown, true);
      const index = overlayStack.indexOf(id);
      if (index >= 0) overlayStack.splice(index, 1);
      if (overlayStack.length === 0) document.body.classList.remove('has-overlay');
      if (previousFocus && typeof previousFocus.focus === 'function' && document.contains(previousFocus)) {
        window.setTimeout(() => previousFocus.focus({ preventScroll: true }), 0);
      }
    };
  }, [autoFocus]);

  const handleBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && backdropRef.current && canCloseRef.current) {
      onCloseRef.current?.();
    }
  };

  return createPortal(
    <div
      className={`overlay ${fullOnMobile ? 'overlay--full-mobile' : ''}`}
      onMouseDown={handleBackdrop}
      role="presentation"
    >
      <div
        ref={sheetRef}
        className={`sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
