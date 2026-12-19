import { useState } from 'react';
import {
  ExternalLink,
  Loader2,
  Play,
  RotateCw,
  ScrollText,
  SlidersHorizontal,
  Square,
  Terminal,
} from 'lucide-react';
import { InstalledApp } from '../types/serverOs';

interface ContainerQuickActionsProps {
  app: InstalledApp;
  isMockMode: boolean;
  compact?: boolean;
  onAction: (appId: string, action: 'start' | 'stop' | 'restart' | 'remove') => Promise<void>;
  onSelectApp: (app: InstalledApp) => void;
  onOpenWebUiPreview: (app: InstalledApp) => void;
  onOpenShell: (app: InstalledApp) => void;
  onOpenLogs: (app: InstalledApp) => void;
}

export function ContainerQuickActions({
  app,
  isMockMode,
  compact = false,
  onAction,
  onSelectApp,
  onOpenWebUiPreview,
  onOpenShell,
  onOpenLogs,
}: ContainerQuickActionsProps) {
  const [busyAction, setBusyAction] = useState<'start' | 'stop' | 'restart' | null>(null);
  const isRunning = app.status === 'running';
  const hasWebUrl = Boolean(app.webUrl && /^https?:\/\//i.test(app.webUrl) && isRunning);
  const btnSize = compact ? 'h-7 w-7' : 'h-8 w-8';

  const run = async (action: 'start' | 'stop' | 'restart') => {
    if (busyAction) return;
    setBusyAction(action);
    try {
      await onAction(app.id, action);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="flex items-center gap-1 shrink-0">
      {isRunning ? (
        <>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => run('restart')}
            title={`Restart ${app.name}`}
            aria-label={`Restart ${app.name}`}
            className={`liquid-glass-btn inline-flex ${btnSize} items-center justify-center p-0 text-white/80 hover:text-white disabled:opacity-50 cursor-pointer`}
          >
            {busyAction === 'restart' ? (
              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
            ) : (
              <RotateCw size={12} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => run('stop')}
            title={`Stop ${app.name}`}
            aria-label={`Stop ${app.name}`}
            className={`liquid-glass-btn inline-flex ${btnSize} items-center justify-center p-0 text-[#FFB4AB] hover:text-[#FFDAD6] disabled:opacity-50 cursor-pointer`}
          >
            {busyAction === 'stop' ? (
              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
            ) : (
              <Square size={11} aria-hidden="true" />
            )}
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => run('start')}
          title={`Start ${app.name}`}
          aria-label={`Start ${app.name}`}
          className={`liquid-glass-btn inline-flex ${btnSize} items-center justify-center p-0 text-[#9DE6B0] hover:text-[#C7F7D2] disabled:opacity-50 cursor-pointer`}
        >
          {busyAction === 'start' ? (
            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
          ) : (
            <Play size={12} aria-hidden="true" />
          )}
        </button>
      )}

      {isRunning && (
        <button
          type="button"
          onClick={() => onOpenShell(app)}
          title={`Open shell for ${app.name}`}
          aria-label={`Open shell for ${app.name}`}
          className={`liquid-glass-btn inline-flex ${btnSize} items-center justify-center p-0 text-white/75 hover:text-white cursor-pointer`}
        >
          <Terminal size={12} aria-hidden="true" />
        </button>
      )}

      <button
        type="button"
        onClick={() => onOpenLogs(app)}
        title={`View logs for ${app.name}`}
        aria-label={`View logs for ${app.name}`}
        className={`liquid-glass-btn inline-flex ${btnSize} items-center justify-center p-0 text-white/75 hover:text-white cursor-pointer`}
      >
        <ScrollText size={12} aria-hidden="true" />
      </button>

      {hasWebUrl &&
        (isMockMode ? (
          <button
            type="button"
            onClick={() => onOpenWebUiPreview(app)}
            title={`Open ${app.name} Web UI`}
            aria-label={`Open ${app.name} Web UI`}
            className={`liquid-glass-btn inline-flex ${btnSize} items-center justify-center p-0 text-white/85 hover:text-white cursor-pointer`}
          >
            <ExternalLink size={12} aria-hidden="true" />
          </button>
        ) : (
          <a
            href={app.webUrl || '#'}
            target="_blank"
            rel="noopener noreferrer"
            title={`Open ${app.name} Web UI`}
            aria-label={`Open ${app.name} Web UI`}
            className={`liquid-glass-btn inline-flex ${btnSize} items-center justify-center p-0 text-white/85 hover:text-white`}
          >
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        ))}

      <button
        type="button"
        onClick={() => onSelectApp(app)}
        aria-label={`Manage ${app.name}`}
        className={`liquid-glass-accent-btn inline-flex ${compact ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs'} items-center gap-1 font-semibold whitespace-nowrap cursor-pointer`}
      >
        <SlidersHorizontal size={11} aria-hidden="true" />
        <span>Manage</span>
      </button>
    </div>
  );
}
