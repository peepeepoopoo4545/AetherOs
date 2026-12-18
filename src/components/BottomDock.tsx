import { Cpu, FolderOpen, LayoutGrid, Lock, Store, Terminal } from 'lucide-react';
import { AppFilterMode } from './AppLauncherGrid';

interface BottomDockProps {
  activeFilter: AppFilterMode;
  onResetWorkspace: () => void;
  onOpenStore: () => void;
  onOpenFiles: () => void;
  onOpenLogs: () => void;
  onToggleGpuFilter: () => void;
  onOpenAuth: () => void;
}

export function BottomDock({
  activeFilter,
  onResetWorkspace,
  onOpenStore,
  onOpenFiles,
  onOpenLogs,
  onToggleGpuFilter,
  onOpenAuth,
}: BottomDockProps) {
  return (
    <nav
      aria-label="Workspace Dock"
      className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2 px-3"
    >
      <div className="flex items-center gap-1.5 rounded-full border border-[var(--md-outline-variant)] bg-[#1E1F25]/95 px-2.5 py-2 shadow-2xl backdrop-blur-md">
        <button
          type="button"
          onClick={onResetWorkspace}
          className={`flex h-10 items-center gap-2 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeFilter === 'all'
              ? 'bg-[#282A30] text-[var(--md-on-surface)]'
              : 'text-[var(--md-on-surface-variant)] hover:bg-[#282A30] hover:text-[var(--md-on-surface)]'
          }`}
          aria-label="Dashboard overview"
        >
          <LayoutGrid size={16} aria-hidden="true" />
          <span className="hidden sm:inline">Overview</span>
        </button>

        <button
          type="button"
          onClick={onOpenFiles}
          className="flex h-10 items-center gap-2 rounded-full px-3.5 text-xs font-medium text-[var(--md-on-surface-variant)] transition-colors hover:bg-[#282A30] hover:text-[var(--md-on-surface)] whitespace-nowrap shrink-0"
          aria-label="Open Files & Drives"
        >
          <FolderOpen size={16} aria-hidden="true" />
          <span className="hidden sm:inline">Files</span>
        </button>

        <button
          type="button"
          onClick={onOpenStore}
          style={{
            backgroundColor: 'var(--md-primary-container)',
            color: 'var(--md-on-primary-container)',
          }}
          className="flex h-10 items-center gap-2 rounded-full px-4 text-xs font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
          aria-label="Open App Store"
        >
          <Store size={16} aria-hidden="true" />
          <span>App Store</span>
        </button>

        <button
          type="button"
          onClick={onOpenLogs}
          className="flex h-10 items-center gap-2 rounded-full px-3.5 text-xs font-medium text-[var(--md-on-surface-variant)] transition-colors hover:bg-[#282A30] hover:text-[var(--md-on-surface)] whitespace-nowrap shrink-0"
          aria-label="Container Logs"
        >
          <Terminal size={16} aria-hidden="true" />
          <span className="hidden sm:inline">Logs</span>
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
          className={`flex h-10 items-center gap-2 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeFilter === 'gpu'
              ? ''
              : 'text-[var(--md-on-surface-variant)] hover:bg-[#282A30] hover:text-[var(--md-on-surface)]'
          }`}
          aria-label="Filter GPU accelerated apps"
        >
          <Cpu size={16} aria-hidden="true" />
          <span className="hidden sm:inline">GPU</span>
        </button>

        <span className="mx-0.5 h-5 w-px bg-[var(--md-outline-variant)]" aria-hidden="true" />

        <button
          type="button"
          onClick={onOpenAuth}
          className="flex h-10 items-center gap-2 rounded-full px-3.5 text-xs font-medium text-[var(--md-on-surface-variant)] transition-colors hover:bg-[#282A30] hover:text-[var(--md-on-surface)] whitespace-nowrap shrink-0"
          aria-label="Security & Access"
        >
          <Lock size={16} aria-hidden="true" />
          <span className="hidden sm:inline">Access</span>
        </button>
      </div>
    </nav>
  );
}
