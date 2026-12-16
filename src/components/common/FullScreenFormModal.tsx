import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

let openFullScreenModalCount = 0;
let previousBodyOverflow = '';

interface FullScreenFormModalProps {
  isOpen?: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  headerClassName?: string;
  headerRight?: React.ReactNode;
  headerExtra?: React.ReactNode;
  bodyClassName?: string;
  footer: React.ReactNode;
  zIndexClass?: string;
  children: React.ReactNode;
}

export const FullScreenFormModal: React.FC<FullScreenFormModalProps> = ({
  isOpen = true,
  onClose,
  title,
  subtitle,
  icon,
  headerClassName = 'bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white border-b border-slate-800',
  headerRight,
  headerExtra,
  bodyClassName = 'bg-white',
  footer,
  zIndexClass = 'z-[100]',
  children
}) => {
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;

    if (openFullScreenModalCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openFullScreenModalCount += 1;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      openFullScreenModalCount = Math.max(0, openFullScreenModalCount - 1);
      if (openFullScreenModalCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const modalContent = (
    <div
      className={`no-print fixed inset-0 ${zIndexClass} w-screen h-dvh m-0 p-0 bg-white flex flex-col overflow-hidden`}
      role="dialog"
      aria-modal="true"
    >
      {/* Sticky Top Header Bar — Full Edge-to-Edge */}
      <div
        className={`shrink-0 w-full px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex items-center justify-between gap-3 shadow-sm ${headerClassName}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {icon && <div className="shrink-0">{icon}</div>}
          <div className="min-w-0">
            <div className="font-bold text-sm sm:text-base lg:text-lg tracking-tight leading-snug">
              {title}
            </div>
            {subtitle && (
              <div className="text-[11px] sm:text-xs opacity-90 mt-0.5 truncate">
                {subtitle}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {headerRight}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-current text-xs font-semibold transition-colors cursor-pointer"
            aria-label="Tutup formulir"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Tutup</span>
          </button>
        </div>
      </div>

      {/* Optional Sticky Sub-Header (Tabs / Presets / Filter Bar) */}
      {headerExtra && <div className="shrink-0 w-full">{headerExtra}</div>}

      {/* Full-Height Edge-to-Edge Scrollable Form Content */}
      <div className={`flex-1 min-h-0 w-full overflow-y-auto overscroll-contain ${bodyClassName}`}>
        <div className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6">{children}</div>
      </div>

      {/* Sticky Bottom Action Bar — Always Anchored at Bottom */}
      <div className="shrink-0 w-full bg-white border-t border-slate-200 px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 shadow-[0_-4px_14px_rgba(15,23,42,0.06)]">
        {footer}
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
