import { AlertTriangle, X } from 'lucide-react';

interface ConfirmActionModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'warning' | 'danger';
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmActionModal({
  isOpen,
  title,
  subtitle = 'Confirm Destructive Action',
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'warning',
  busy = false,
  onCancel,
  onConfirm,
}: ConfirmActionModalProps) {
  if (!isOpen) return null;

  const isDanger = tone === 'danger';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#05080f]/60 p-4 backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-3xl liquid-glass-sheet p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                isDanger
                  ? 'bg-[#3A2326] text-[#FFB4AB]'
                  : 'bg-[#3E2F26] text-[#F2C97D]'
              }`}
            >
              <AlertTriangle size={18} />
            </div>
            <div>
              <h2
                id="confirm-action-title"
                className="font-display text-base font-semibold text-[var(--md-on-surface)]"
              >
                {title}
              </h2>
              <p className="text-xs text-[var(--md-on-surface-variant)]">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-white/[0.14] hover:text-[var(--md-on-surface)] disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
          {description}
        </p>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[44px] rounded-full bg-white/[0.11] px-5 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19] disabled:opacity-50 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void onConfirm();
            }}
            className={`min-h-[44px] rounded-full px-5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer ${
              isDanger
                ? 'bg-[#FFB4AB] text-[#690005]'
                : 'bg-[#DEC58D] text-[#3B2E08]'
            }`}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
