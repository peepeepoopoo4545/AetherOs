import {
  Cpu,
  FolderOpen,
  LayoutGrid,
  ScrollText,
  Settings,
  Store,
  Terminal,
} from 'lucide-react';
import { AppFilterMode } from './AppLauncherGrid';

interface BottomDockProps {
  activeFilter: AppFilterMode;
  updateAvailable?: boolean;
  onResetWorkspace: () => void;
  onOpenStore: () => void;
  onOpenFiles: () => void;
  onOpenLogs: () => void;
  onOpenTerminal: () => void;
  onToggleGpuFilter: () => void;
  onOpenSettings: () => void;
}

export function BottomDock({
  activeFilter,
  updateAvailable,
  onResetWorkspace,
  onOpenStore,
  onOpenFiles,
  onOpenLogs,
  onOpenTerminal,
  onToggleGpuFilter,
  onOpenSettings,
}: BottomDockProps) {
  return (
    <nav
      aria-label="Workspace Dock"
      className="fixed bottom-4 left-1/2 z-30 max-w-[calc(100vw-1rem)] -translate-x-1/2 px-1"
    >
      <div className="flex items-center gap-1 overflow-x-auto rounded-full border border-[var(--md-outline-variant)] bg-[#1E1F25]/95 px-2 py-1.5 shadow-2xl backdrop-blur-md sm:gap-1.5 sm:px-2.5 sm:py-2">
        <button
          type="button"
          onClick={onResetWorkspace}
          className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5 ${
            activeFilter === 'all'
              ? 'bg-[#282A30] text-[var(--md-on-surface)]'
              : 'text-[var(--md-on-surface-variant)] hover:bg-[#282A30] hover:text-[var(--md-on-surface)]'
          }`}
          aria-label="Dashboard overview"
        >
          <LayoutGrid size={16} aria-hidden="true" />
          <span className="hidden md:inline">Overview</span>
        </button>

        <button
          type="button"
          onClick={onOpenFiles}
          className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--md-on-surface-variant)] transition-colors hover:bg-[#282A30] hover:text-[var(--md-on-surface)] whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5"
          aria-label="Open Files & Drives"
        >
          <FolderOpen size={16} aria-hidden="true" />
          <span className="hidden md:inline">Files</span>
        </button>

        <button
          type="button"
          onClick={onOpenStore}
          style={{
            backgroundColor: 'var(--md-primary-container)',
            color: 'var(--md-on-primary-container)',
          }}
          className="flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 sm:h-10 sm:px-4"
          aria-label="Open App Store"
        >
          <Store size={16} aria-hidden="true" />
          <span>App Store</span>
        </button>

        <button
          type="button"
          onClick={onOpenTerminal}
          className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--md-on-surface-variant)] transition-colors hover:bg-[#282A30] hover:text-[var(--md-on-surface)] whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5"
          aria-label="Open Host Terminal"
        >
          <Terminal size={16} aria-hidden="true" />
          <span className="hidden md:inline">Terminal</span>
        </button>

        <button
          type="button"
          onClick={onOpenLogs}
          className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--md-on-surface-variant)] transition-colors hover:bg-[#282A30] hover:text-[var(--md-on-surface)] whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5"
          aria-label="Container Logs"
        >
          <ScrollText size={16} aria-hidden="true" />
          <span className="hidden md:inline">Logs</span>
        </button>

        <button
          type="button"
          onClick={onToggleGpuFilter}
          style={
            activeFilter === 'gpu'
              ? {
                  backgroundColor: 'var(--md-secondary-container)',
                  color: 'var(--md-on-secondary-container)',
                }
              : undefined
          }
          className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5 ${
            activeFilter === 'gpu'
              ? ''
              : 'text-[var(--md-on-surface-variant)] hover:bg-[#282A30] hover:text-[var(--md-on-surface)]'
          }`}
          aria-label="Filter GPU accelerated apps"
        >
          <Cpu size={16} aria-hidden="true" />
          <span className="hidden md:inline">GPU</span>
        </button>

        <span className="mx-0.5 h-5 w-px bg-[var(--md-outline-variant)] shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onOpenSettings}
          className="relative flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--md-on-surface-variant)] transition-colors hover:bg-[#282A30] hover:text-[var(--md-on-surface)] whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5"
          aria-label="System Settings"
        >
          <Settings size={16} aria-hidden="true" />
          <span className="hidden md:inline">Settings</span>
          {updateAvailable && (
            <span
              className="h-2 w-2 rounded-full bg-[var(--md-primary)]"
              aria-label="Update available"
            />
          )}
        </button>
      </div>
    </nav>
  );
}
