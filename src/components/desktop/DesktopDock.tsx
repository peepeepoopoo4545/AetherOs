import {
  FolderOpen,
  HardDrive,
  LayoutGrid,
  Settings,
  Store,
  Terminal,
} from 'lucide-react';
import { AppIcon } from '../AppIcon';
import { InstalledApp } from '../../types/serverOs';
import { DesktopWindowInstance, DesktopWindowKind } from './WindowManager';

interface DesktopDockProps {
  windows: DesktopWindowInstance[];
  apps: InstalledApp[];
  onOpenSystemWindow: (kind: DesktopWindowKind) => void;
  onOpenStore: () => void;
  onOpenFiles: () => void;
  onOpenTerminal: () => void;
  onOpenApp: (app: InstalledApp) => void;
  onFocusWindow: (id: string) => void;
}

export function DesktopDock({
  windows,
  apps,
  onOpenSystemWindow,
  onOpenStore,
  onOpenFiles,
  onOpenTerminal,
  onOpenApp,
  onFocusWindow,
}: DesktopDockProps) {
  const hasOpenKind = (kind: DesktopWindowKind) =>
    windows.some((w) => w.kind === kind);
  const runningApps = apps.filter((a) => a.status === 'running').slice(0, 5);
  const minimizedWindows = windows.filter((w) => w.minimized);

  return (
    <nav
      aria-label="Aether Desktop Dock"
      className="fixed bottom-3 left-1/2 z-[9980] max-w-[calc(100vw-16px)] -translate-x-1/2"
    >
      <div className="liquid-glass-dock flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.18] bg-[#0b101d]/76 px-2.5 py-2 shadow-[0_20px_50px_-14px_rgba(0,0,0,0.8)] backdrop-blur-2xl">
        {[
          { label: 'Apps', icon: LayoutGrid, active: hasOpenKind('apps'), onClick: () => onOpenSystemWindow('apps') },
          { label: 'Store', icon: Store, active: false, onClick: onOpenStore },
          { label: 'Files', icon: FolderOpen, active: false, onClick: onOpenFiles },
          { label: 'Storage', icon: HardDrive, active: hasOpenKind('storage'), onClick: () => onOpenSystemWindow('storage') },
          { label: 'Terminal', icon: Terminal, active: false, onClick: onOpenTerminal },
          { label: 'Settings', icon: Settings, active: hasOpenKind('settings'), onClick: () => onOpenSystemWindow('settings') },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              title={item.label}
              aria-label={item.label}
              className="group relative flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.06] text-white/90 transition hover:-translate-y-1 hover:bg-white/[0.15] cursor-pointer"
            >
              <Icon size={18} aria-hidden="true" />
              {item.active && (
                <span className="absolute -bottom-1 h-1 w-1 rounded-full bg-[var(--md-primary)]" />
              )}
            </button>
          );
        })}

        {runningApps.length > 0 && (
          <>
            <span className="mx-1 h-7 w-px bg-white/[0.16]" aria-hidden="true" />
            {runningApps.map((app) => {
              const win = windows.find((w) => w.kind === 'web-app' && w.appId === app.id);
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => (win ? onFocusWindow(win.id) : onOpenApp(app))}
                  title={app.name}
                  aria-label={`Open ${app.name}`}
                  className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition hover:-translate-y-1 cursor-pointer"
                >
                  <AppIcon slug={app.slug} category={app.category} size="sm" />
                  <span
                    className={`absolute -bottom-1 h-1 w-1 rounded-full ${
                      win ? 'bg-[var(--md-primary)]' : 'bg-[#9DE6B0]'
                    }`}
                  />
                </button>
              );
            })}
          </>
        )}

        {minimizedWindows.length > 0 && (
          <>
            <span className="mx-1 h-7 w-px bg-white/[0.16]" aria-hidden="true" />
            {minimizedWindows.map((win) => (
              <button
                key={win.id}
                type="button"
                onClick={() => onFocusWindow(win.id)}
                title={`Restore ${win.title}`}
                className="flex h-11 max-w-[110px] shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.16] bg-white/[0.1] px-2.5 text-[11px] font-medium text-white transition hover:-translate-y-1 hover:bg-white/[0.18] cursor-pointer"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--md-primary)]" />
                <span className="truncate">{win.title}</span>
              </button>
            ))}
          </>
        )}
      </div>
    </nav>
  );
}
