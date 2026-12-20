import { useState } from 'react';
import { Power, RotateCw, X } from 'lucide-react';

interface PowerConfirmModalProps {
  action: 'reboot' | 'shutdown' | null;
  onClose: () => void;
  onConfirm: (action: 'reboot' | 'shutdown') => Promise<string>;
}

export function PowerConfirmModal({ action, onClose, onConfirm }: PowerConfirmModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [resultMessage, setResultMessage] = useState<string | null>(null);

  if (!action) return null;

  const isReboot = action === 'reboot';

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      const msg = await onConfirm(action);
      setResultMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="power-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#05080f]/52 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-md rounded-3xl liquid-glass-sheet p-6 ">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                isReboot
                  ? 'bg-[#3E2F26] text-[#FFB59D]'
                  : 'bg-[#3A2326] text-[#FFDAD6]'
              }`}
            >
              {isReboot ? <RotateCw size={18} /> : <Power size={18} />}
            </div>
            <div>
              <h2
                id="power-modal-title"
                className="font-display text-base font-semibold text-[var(--md-on-surface)]"
              >
                {isReboot ? 'Reboot Server Host' : 'Shut Down Server Host'}
              </h2>
              <p className="text-xs text-[var(--md-on-surface-variant)]">
                Ubuntu Server System Action
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setResultMessage(null);
              onClose();
            }}
            aria-label="Close power dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-white/[0.14] hover:text-[var(--md-on-surface)]"
          >
            <X size={16} />
          </button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
          {resultMessage
            ? resultMessage
            : isReboot
              ? 'All running Docker containers will be gracefully stopped while the Ubuntu Server restarts.'
              : 'The host machine will power off completely. Physical or Wake-on-LAN access will be required to boot again.'}
        </p>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={() => {
              setResultMessage(null);
              onClose();
            }}
            className="min-h-[44px] rounded-full bg-white/[0.11] px-5 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19] cursor-pointer"
          >
            {resultMessage ? 'Close' : 'Cancel'}
          </button>
          {!resultMessage && (
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirm}
              className={`min-h-[44px] rounded-full px-5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer ${
                isReboot
                  ? 'bg-[#DEC58D] text-[#3B2E08]'
                  : 'bg-[#FFB4AB] text-[#690005]'
              }`}
            >
              {submitting
                ? 'Sending Signal...'
                : isReboot
                  ? 'Confirm Reboot'
                  : 'Confirm Shutdown'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
