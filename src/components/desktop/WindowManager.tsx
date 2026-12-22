import { useState } from 'react';
import {
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  HardDrive,
  LayoutGrid,
  Play,
  RotateCw,
  Settings,
  Square,
  Store,
  Terminal,
} from 'lucide-react';
import { AppIcon } from '../AppIcon';
import { UI_STYLE_GROUPS } from '../../theme/uiStyles';
import {
  InstalledApp,
  MountedDrive,
  SystemStats,
  UiStyleKey,
} from '../../types/serverOs';
import { SnapEdge, WindowRect } from '../../utils/desktopState';
import { getMountedDriveHiddenReason, partitionMountedDrives } from '../../utils/driveFilters';
import { formatBytes } from '../../utils/telemetryFormat';
import { FloatingWindow } from './FloatingWindow';

export type DesktopWindowKind =
  | 'apps'
  | 'storage'
  | 'gpu'
  | 'settings'
  | 'terminal'
  | 'web-app';

export interface DesktopWindowInstance {
  id: string;
  kind: DesktopWindowKind;
  title: string;
  appId?: string;
  webUrl?: string | null;
  rect: WindowRect;
  zIndex: number;
  minimized: boolean;
  maximized: boolean;
  snapEdge: SnapEdge;
}

interface WindowManagerProps {
  windows: DesktopWindowInstance[];
  focusedId: string | null;
  snapPreview: SnapEdge;
  stats: SystemStats;
  apps: InstalledApp[];
  drives: MountedDrive[];
  uiStyle: UiStyleKey;
  isMockMode: boolean;
  onFocus: (id: string) => void;
  onClose: (id: string) => void;
  onMinimize: (id: string) => void;
  onToggleMaximize: (id: string) => void;
  onUpdateRect: (id: string, next: WindowRect, snappedEdge?: SnapEdge) => void;
  onSnapPreview: (edge: SnapEdge) => void;
  onOpenWebApp: (app: InstalledApp) => void;
  onManageApp: (app: InstalledApp) => void;
  onContainerAction: (appId: string, action: 'start' | 'stop' | 'restart') => Promise<void>;
  onOpenStore: () => void;
  onOpenFiles: () => void;
  onOpenFullSettings: () => void;
  onOpenHostTerminal: () => void;
  onChangeUiStyle: (style: UiStyleKey) => void;
}

function getWindowIcon(kind: DesktopWindowKind) {
  switch (kind) {
    case 'apps':
      return <LayoutGrid size={13} aria-hidden="true" />;
    case 'storage':
      return <HardDrive size={13} aria-hidden="true" />;
    case 'gpu':
      return <Cpu size={13} aria-hidden="true" />;
    case 'settings':
      return <Settings size={13} aria-hidden="true" />;
    case 'terminal':
      return <Terminal size={13} aria-hidden="true" />;
    default:
      return <ExternalLink size={13} aria-hidden="true" />;
  }
}

export function WindowManager({
  windows,
  focusedId,
  snapPreview,
  stats,
  apps,
  drives,
  uiStyle,
  isMockMode,
  onFocus,
  onClose,
  onMinimize,
  onToggleMaximize,
  onUpdateRect,
  onSnapPreview,
  onOpenWebApp,
  onManageApp,
  onContainerAction,
  onOpenStore,
  onOpenFiles,
  onOpenFullSettings,
  onOpenHostTerminal,
  onChangeUiStyle,
}: WindowManagerProps) {
  const [showHiddenDrives, setShowHiddenDrives] = useState(false);
  const { visible: visibleDrives, hidden: hiddenDrives } = partitionMountedDrives(drives);
  const displayedDrives = showHiddenDrives ? drives : visibleDrives;

  return (
    <>
      {/* Translucent Edge-Snap Preview Overlay */}
      {snapPreview && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed bottom-[86px] top-[58px] z-[9990] w-[calc(50vw-16px)] rounded-2xl border-2 border-[var(--md-primary)]/70 bg-[var(--md-primary)]/15 backdrop-blur-sm transition-all duration-150 ${
            snapPreview === 'left' ? 'left-2.5' : 'right-2.5'
          }`}
        />
      )}

      {windows
        .filter((w) => !w.minimized)
        .map((win) => {
          const targetApp = win.appId ? apps.find((a) => a.id === win.appId) : null;
          const externalUrl = win.kind === 'web-app' ? (targetApp?.webUrl || win.webUrl || null) : null;

          return (
            <FloatingWindow
              key={win.id}
              id={win.id}
              title={win.title}
              icon={getWindowIcon(win.kind)}
              rect={win.rect}
              zIndex={win.zIndex}
              isFocused={focusedId === win.id}
              isMaximized={win.maximized}
              snapEdge={win.snapEdge}
              externalUrl={externalUrl}
              onFocus={onFocus}
              onClose={onClose}
              onMinimize={onMinimize}
              onToggleMaximize={onToggleMaximize}
              onUpdateRect={onUpdateRect}
              onSnapPreview={onSnapPreview}
            >
              {win.kind === 'apps' && (
                <div className="space-y-4 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-white">Installed Apps & Stacks</h3>
                      <p className="text-xs text-[#9E9FA8]">
                        {apps.filter((a) => a.status === 'running').length} running · {apps.length} total
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenStore}
                      className="liquid-glass-accent-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Store size={13} aria-hidden="true" />
                      <span>App Store</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {apps.map((app) => {
                      const running = app.status === 'running';
                      return (
                        <div
                          key={app.id}
                          className="flex flex-col justify-between gap-3 rounded-2xl border border-white/[0.1] bg-white/[0.04] p-3.5 transition hover:border-white/[0.2] hover:bg-white/[0.07]"
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex min-w-0 items-center gap-3">
                              <AppIcon slug={app.slug} category={app.category} size="sm" />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-white">{app.name}</p>
                                <p className="truncate font-mono text-[11px] text-[#9E9FA8]">
                                  {app.webPort ? `:${app.webPort}` : app.category}
                                  {app.serviceCount && app.serviceCount > 1
                                    ? ` · ${app.serviceCount} svcs`
                                    : ''}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                                running ? 'bg-[#9DE6B0]' : 'bg-[#FFABA2]'
                              }`}
                              title={app.status}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {running && app.webUrl && (
                              <button
                                type="button"
                                onClick={() => onOpenWebApp(app)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[var(--md-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--md-on-primary)] transition hover:opacity-90 cursor-pointer"
                              >
                                <ExternalLink size={11} aria-hidden="true" />
                                Open
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onContainerAction(app.id, running ? 'stop' : 'start')
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.06] px-2.5 py-1 text-[11px] text-white/85 transition hover:bg-white/[0.14] cursor-pointer"
                            >
                              {running ? (
                                <>
                                  <Square size={10} aria-hidden="true" />
                                  Stop
                                </>
                              ) : (
                                <>
                                  <Play size={10} aria-hidden="true" />
                                  Start
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onContainerAction(app.id, 'restart')}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.06] px-2 py-1 text-[11px] text-white/85 transition hover:bg-white/[0.14] cursor-pointer"
                              title="Restart"
                            >
                              <RotateCw size={11} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onManageApp(app)}
                              className="ml-auto rounded-lg border border-white/[0.12] bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/85 transition hover:bg-white/[0.14] cursor-pointer"
                            >
                              Manage
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {win.kind === 'storage' && (
                <div className="space-y-4 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-white">Storage & Mounted Drives</h3>
                      <p className="text-xs text-[#9E9FA8]">
                        Primary pool: {stats.storage.poolName} ({stats.storage.filesystem})
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {hiddenDrives.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowHiddenDrives((prev) => !prev)}
                          aria-label={
                            showHiddenDrives
                              ? 'Hide system mounts'
                              : `Show ${hiddenDrives.length} hidden system mounts`
                          }
                          aria-pressed={showHiddenDrives}
                          title={
                            showHiddenDrives
                              ? 'Hide system mounts'
                              : `Show ${hiddenDrives.length} hidden system mounts`
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            showHiddenDrives
                              ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                              : 'liquid-glass-btn text-white/80 hover:text-white'
                          }`}
                        >
                          {showHiddenDrives ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
                          <span className="font-mono text-[11px] tabular-nums">{hiddenDrives.length}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onOpenFiles}
                        className="liquid-glass-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer"
                      >
                        <FolderOpen size={13} aria-hidden="true" />
                        <span>File Explorer</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {displayedDrives.length > 0 ? (
                      displayedDrives.map((d) => {
                        const hiddenReason = getMountedDriveHiddenReason(d);
                        return (
                          <div
                            key={`${d.fs}-${d.mount}`}
                            className={`rounded-xl border bg-white/[0.04] p-3 ${
                              hiddenReason ? 'border-dashed border-white/[0.16] opacity-75' : 'border-white/[0.1]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="truncate font-mono font-semibold text-white">{d.mount}</span>
                                {hiddenReason && (
                                  <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] text-[#B8B9C2] shrink-0">
                                    {hiddenReason}
                                  </span>
                                )}
                              </span>
                              <span className="font-mono text-[#9E9FA8] shrink-0">
                                {formatBytes(d.usedBytes)} / {formatBytes(d.sizeBytes)} ({Math.round(d.usePercent)}%)
                              </span>
                            </div>
                            <div className="liquid-glass-meter-track mt-2 h-2 w-full overflow-hidden">
                              <div
                                className="liquid-glass-meter-fill h-full bg-[var(--md-primary)]"
                                style={{ width: `${Math.min(100, Math.max(2, d.usePercent))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold text-white">
                            {stats.storage.mountPoint}
                          </span>
                          <span className="font-mono text-[#9E9FA8]">
                            {stats.storage.usedTb.toFixed(2)} / {stats.storage.totalTb.toFixed(1)} TB ({stats.storage.percent.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="liquid-glass-meter-track mt-2 h-2 w-full overflow-hidden">
                          <div
                            className="liquid-glass-meter-fill h-full bg-[var(--md-primary)]"
                            style={{ width: `${Math.min(100, stats.storage.percent)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {win.kind === 'gpu' && (
                <div className="space-y-4 p-4">
                  <div className="rounded-2xl border border-white/[0.12] bg-white/[0.045] p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#9E9FA8]">Graphics Hardware</p>
                        <h3 className="mt-1 text-base font-semibold text-white">
                          {stats.gpu.available ? stats.gpu.model : 'No dedicated GPU detected'}
                        </h3>
                        <p className="mt-0.5 font-mono text-[11px] text-[#9E9FA8]">
                          Driver: {stats.gpu.driverVersion || '—'} · Vendor: {stats.gpu.vendor.toUpperCase()}
                        </p>
                      </div>
                      <span className="rounded-full bg-[var(--md-primary-container)] px-3 py-1 font-mono text-xs font-semibold text-[var(--md-on-primary-container)]">
                        {stats.gpu.utilizationPercent}% · {stats.gpu.temperatureC}°C
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl border border-white/[0.08] bg-black/25 p-3">
                        <p className="text-[#9E9FA8]">VRAM Usage</p>
                        <p className="mt-1 font-mono text-sm font-semibold text-white">
                          {(stats.gpu.vramUsedMb / 1024).toFixed(1)} / {(stats.gpu.vramTotalMb / 1024).toFixed(1)} GB
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-black/25 p-3">
                        <p className="text-[#9E9FA8]">Render Nodes</p>
                        <p className="mt-1 font-mono text-sm font-semibold text-white">
                          {stats.gpu.driDevices.join(', ') || (stats.gpu.hasNvidia ? 'NVIDIA CUDA' : 'None')}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                      GPU-Accelerated Apps
                    </h4>
                    <div className="space-y-1.5">
                      {apps.filter((a) => a.gpuEnabled).map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.035] px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <AppIcon slug={a.slug} category={a.category} size="sm" />
                            <span className="font-medium text-white">{a.name}</span>
                          </div>
                          <span className="font-mono text-[11px] text-[#9DE6B0]">
                            {a.gpuMode.toUpperCase()} · {a.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {win.kind === 'settings' && (
                <div className="space-y-4 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-white">Quick UI Style Switcher</h3>
                      <p className="text-xs text-[#9E9FA8]">
                        Switch back to any classic AetherOS dashboard without losing state.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenFullSettings}
                      className="liquid-glass-accent-btn px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      Open Full Settings
                    </button>
                  </div>

                  <div className="space-y-4">
                    {UI_STYLE_GROUPS.map((group) => (
                      <div key={group.category} className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9E9FA8]">
                          {group.title}
                        </p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {group.styles.map((style) => {
                            const active = uiStyle === style.key;
                            return (
                              <button
                                key={style.key}
                                type="button"
                                onClick={() => onChangeUiStyle(style.key)}
                                className={`rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                                  active
                                    ? 'border-[var(--md-primary)] bg-[var(--md-primary-container)]/35 text-white'
                                    : 'border-white/[0.1] bg-white/[0.04] text-white/80 hover:bg-white/[0.09]'
                                }`}
                              >
                                <p className="text-xs font-semibold">{style.label}</p>
                                <p className="mt-0.5 line-clamp-1 text-[11px] text-[#9E9FA8]">
                                  {style.description}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {win.kind === 'terminal' && (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
                    <Terminal size={22} aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-semibold text-white">Host Shell Ready</h3>
                  <p className="max-w-xs text-xs text-[#9E9FA8]">
                    Launch the full interactive xterm.js terminal connected to {stats.hostname}.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenHostTerminal}
                    className="liquid-glass-accent-btn px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    Launch Terminal
                  </button>
                </div>
              )}

              {win.kind === 'web-app' && (
                <div className="relative flex h-full w-full flex-col bg-[#080b12]">
                  {isMockMode ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                      {targetApp && (
                        <AppIcon slug={targetApp.slug} category={targetApp.category} size="lg" />
                      )}
                      <h3 className="text-base font-semibold text-white">{win.title}</h3>
                      <p className="max-w-sm text-xs leading-relaxed text-[#9E9FA8]">
                        Preview Mode sandboxed frame for <span className="font-mono text-white/85">{externalUrl || 'local port'}</span>. On a live Ubuntu server, this container&rsquo;s web UI loads directly inside this window.
                      </p>
                      {externalUrl && (
                        <a
                          href={externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="liquid-glass-accent-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
                        >
                          <ExternalLink size={13} aria-hidden="true" />
                          Open in New Tab
                        </a>
                      )}
                    </div>
                  ) : externalUrl ? (
                    <>
                      <iframe
                        src={externalUrl}
                        title={win.title}
                        sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-downloads"
                        className="h-full w-full flex-1 border-0 bg-white"
                      />
                      <div className="flex items-center justify-between gap-2 border-t border-white/[0.1] bg-[#0b101b] px-3 py-1.5 text-[11px] text-[#9E9FA8]">
                        <span className="truncate font-mono">{externalUrl}</span>
                        <a
                          href={externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 font-medium text-[var(--md-primary)] hover:underline"
                        >
                          Blocked? Open in New Tab
                        </a>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-1 items-center justify-center p-6 text-xs text-[#9E9FA8]">
                      No web UI URL exposed for this container.
                    </div>
                  )}
                </div>
              )}
            </FloatingWindow>
          );
        })}
    </>
  );
}
