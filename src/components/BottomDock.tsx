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
  className?: string;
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
  className = '',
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
      className={`fixed bottom-4 left-1/2 z-30 max-w-[calc(100vw-1rem)] -translate-x-1/2 px-1 ${className}`}
    >
      <div className="liquid-glass-dock flex items-center gap-0.5 overflow-x-auto px-1.5 py-1.5 sm:gap-1.5 sm:px-2.5 sm:py-2">
        <button
          type="button"
          onClick={onResetWorkspace}
          className={`relative flex h-9 items-center gap-1.5 rounded-[var(--ui-control-radius)] px-2.5 text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5 cursor-pointer ${
            activeFilter === 'all'
              ? 'bg-white/16 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34)] border border-white/22'
              : 'border border-transparent text-white/75 hover:bg-white/10 hover:text-white'
          }`}
          aria-label="Dashboard overview"
        >
          <LayoutGrid size={16} aria-hidden="true" />
          <span className="hidden md:inline">Overview</span>
        </button>

        <button
          type="button"
          onClick={onOpenFiles}
          className="flex h-9 items-center gap-1.5 rounded-[var(--ui-control-radius)] border border-transparent px-2.5 text-xs font-medium text-white/75 transition-all duration-150 hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5 cursor-pointer"
          aria-label="Open Files & Drives"
        >
          <FolderOpen size={16} aria-hidden="true" />
          <span className="hidden md:inline">Files</span>
        </button>

        <button
          type="button"
          onClick={onOpenStore}
          className="liquid-glass-accent-btn flex h-9 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap shrink-0 sm:h-10 sm:px-4 cursor-pointer"
          aria-label="Open App Store"
        >
          <Store size={16} aria-hidden="true" />
          <span className="sm:hidden">Store</span>
          <span className="hidden sm:inline">App Store</span>
        </button>

        <button
          type="button"
          onClick={onOpenTerminal}
          className="flex h-9 items-center gap-1.5 rounded-[var(--ui-control-radius)] border border-transparent px-2.5 text-xs font-medium text-white/75 transition-all duration-150 hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5 cursor-pointer"
          aria-label="Open Host Terminal"
        >
          <Terminal size={16} aria-hidden="true" />
          <span className="hidden md:inline">Terminal</span>
        </button>

        <button
          type="button"
          onClick={onOpenLogs}
          className="flex h-9 items-center gap-1.5 rounded-[var(--ui-control-radius)] border border-transparent px-2.5 text-xs font-medium text-white/75 transition-all duration-150 hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5 cursor-pointer"
          aria-label="Container Logs"
        >
          <ScrollText size={16} aria-hidden="true" />
          <span className="hidden md:inline">Logs</span>
        </button>

        <button
          type="button"
          onClick={onToggleGpuFilter}
          className={`flex h-9 items-center gap-1.5 rounded-[var(--ui-control-radius)] px-2.5 text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5 cursor-pointer ${
            activeFilter === 'gpu'
              ? 'bg-white/16 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34)] border border-white/22'
              : 'border border-transparent text-white/75 hover:bg-white/10 hover:text-white'
          }`}
          aria-label="Filter GPU accelerated apps"
        >
          <Cpu size={16} aria-hidden="true" />
          <span className="hidden md:inline">GPU</span>
        </button>

        <span className="mx-0.5 h-5 w-px bg-white/18 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onOpenSettings}
          className="relative flex h-9 items-center gap-1.5 rounded-[var(--ui-control-radius)] border border-transparent px-2.5 text-xs font-medium text-white/75 transition-all duration-150 hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0 sm:h-10 sm:px-3.5 cursor-pointer"
          aria-label="System Settings"
        >
          <Settings size={16} aria-hidden="true" />
          <span className="hidden md:inline">Settings</span>
          {updateAvailable && (
            <span
              className="h-2 w-2 rounded-full bg-[var(--md-primary)] shadow-[0_0_8px_rgba(var(--lg-accent-rgb),0.9)]"
              aria-label="Update available"
            />
          )}
        </button>
      </div>
    </nav>
  );
}
