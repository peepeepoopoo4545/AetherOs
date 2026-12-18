import { ExternalLink, Globe, X } from 'lucide-react';
import { InstalledApp } from '../types/serverOs';
import { AppIcon } from './AppIcon';

interface WebUiPreviewModalProps {
  app: InstalledApp | null;
  onClose: () => void;
}

export function WebUiPreviewModal({ app, onClose }: WebUiPreviewModalProps) {
  if (!app) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="webui-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-lg rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <AppIcon slug={app.slug} category={app.category} size="md" />
            <div>
              <h2
                id="webui-preview-title"
                className="font-display text-base font-semibold text-[var(--md-on-surface)]"
              >
                {app.name} Web Interface
              </h2>
              <p className="font-mono text-xs" style={{ color: 'var(--md-primary)' }}>
                {app.webUrl}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Web UI preview"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:bg-[#282A30] hover:text-[var(--md-on-surface)]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-[var(--md-outline-variant)] bg-[#121318] p-4 text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
          <div className="flex items-center gap-2 font-medium text-[var(--md-on-surface)]">
            <Globe size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
            <span>Preview Mode Route Simulation</span>
          </div>
          <p className="mt-2">
            In this preview workspace, LAN port{' '}
            <span className="font-mono text-[var(--md-on-surface)]">:{app.webPort}</span> is simulated.
            When deployed on your Ubuntu Server, clicking{' '}
            <span className="text-[var(--md-on-surface)]">Open UI</span> opens{' '}
            <span className="font-mono" style={{ color: 'var(--md-primary)' }}>
              {app.webUrl}
            </span>{' '}
            directly in a new tab.
          </p>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full bg-[#282A30] px-4 text-xs font-medium text-[var(--md-on-surface)] hover:bg-[#33353C]"
          >
            Close
          </button>
          {app.webUrl && (
            <a
              href={app.webUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                backgroundColor: 'var(--md-primary)',
                color: 'var(--md-on-primary)',
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold hover:opacity-90"
            >
              <span>Open LAN URL</span>
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
