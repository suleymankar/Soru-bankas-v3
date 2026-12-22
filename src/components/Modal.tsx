import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose?: () => void;
  preventClose?: boolean;
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  title,
  subtitle,
  onClose,
  preventClose = false,
  maxWidthClass = 'max-w-lg',
  children,
  footer,
}) => {
  useEffect(() => {
    if (!open || preventClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, preventClose, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--overlay-backdrop)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ap-modal-title"
      onClick={() => {
        if (!preventClose && onClose) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} rounded-xl overflow-hidden flex flex-col max-h-[90vh]`}
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-strong)',
          color: 'var(--text-primary)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-start justify-between gap-4 px-5 py-4"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="min-w-0">
            <h2
              id="ap-modal-title"
              className="text-base font-semibold leading-snug"
              style={{ color: 'var(--text-primary)' }}
            >
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                {subtitle}
              </p>
            )}
          </div>
          {!preventClose && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="px-5 py-4 overflow-y-auto text-sm leading-relaxed">{children}</div>

        {footer && (
          <div
            className="flex items-center justify-end gap-2 px-5 py-3.5"
            style={{
              borderTop: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-elevated)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
