import { useEffect, useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { InstalledApp } from '../types/serverOs';
import { AppIcon } from './AppIcon';

interface UninstallConfirmModalProps {
  app: InstalledApp | null;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: (deleteData: boolean) => Promise<void>;
}

export function UninstallConfirmModal({
  app,
  isSubmitting,
  onClose,
  onConfirm,
}: UninstallConfirmModalProps) {
  // Always unchecked by default for safety
  const [deleteData, setDeleteData] = useState(false);

  useEffect(() => {
    setDeleteData(false);
  }, [app?.id]);

  if (!app) return null;

  const composeDir =
    app.composePath && app.composePath.includes('/')
      ? app.composePath.slice(0, app.composePath.lastIndexOf('/'))
      : `/opt/server-os/apps/${app.slug}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="uninstall-modal-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#05080f]/52 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-md rounded-3xl liquid-glass-sheet p-6 ">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <AppIcon slug={app.slug} category={app.category} size="md" />
            <div>
              <h2
                id="uninstall-modal-title"
                className="font-display text-base font-semibold text-[var(--md-on-surface)]"
              >
                Uninstall {app.name}?
              </h2>
              <p className="text-xs text-[var(--md-on-surface-variant)]">
                Stops & removes Docker Compose stack
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close uninstall dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-white/[0.14] hover:text-[var(--md-on-surface)] disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
          Running <span className="font-mono text-[var(--md-on-surface)]">docker compose down</span>{' '}
          will stop and remove the <span className="font-medium text-[var(--md-on-surface)]">{app.name}</span>{' '}
          container. By default, configuration files and persistent volumes are preserved on disk.
        </p>

        {/* Optional App Data Deletion Checkbox (unchecked by default) */}
        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-white/[0.14] bg-black/30 p-3.5 transition-colors hover:border-[#FFB4AB]/40">
          <input
            type="checkbox"
            checked={deleteData}
            disabled={isSubmitting}
            onChange={(e) => setDeleteData(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#FFB4AB]"
          />
          <div className="min-w-0">
            <span className="block text-xs font-medium text-[var(--md-on-surface)]">
              Also permanently delete app configuration and data folders
            </span>
            <span className="mt-1 block font-mono text-[11px] text-[var(--md-on-surface-variant)] break-all">
              {composeDir}
            </span>
          </div>
        </label>

        {deleteData && (
          <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-[#FFB4AB]/30 bg-[#3A2326]/70 px-3.5 py-2.5 text-xs text-[#FFDAD6]">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-[#FFB4AB]" aria-hidden="true" />
            <span>
              Warning: Compose volumes and <span className="font-mono">{composeDir}</span> will be
              permanently erased and cannot be recovered.
            </span>
          </div>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="min-h-[44px] rounded-full bg-white/[0.11] px-5 text-xs font-medium text-[var(--md-on-surface)] hover:bg-white/[0.19] disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => onConfirm(deleteData)}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[#FFB4AB] px-5 text-xs font-semibold text-[#690005] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Trash2 size={13} aria-hidden="true" />
            <span>
              {isSubmitting
                ? 'Uninstalling...'
                : deleteData
                  ? 'Delete Data & Uninstall'
                  : 'Uninstall App'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
