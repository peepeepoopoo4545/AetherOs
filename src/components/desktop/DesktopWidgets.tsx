import {
  Archive,
  Cloud,
  Cpu,
  ExternalLink,
  GripVertical,
  HardDrive,
  Image as ImageIcon,
  Plus,
  RotateCw,
  Sparkles,
  Trash2,
  Video,
  X,
  Zap,
} from 'lucide-react';
import React, { useState } from 'react';
import { AppIcon } from '../AppIcon';
import { InstalledApp, MountedDrive, SystemStats } from '../../types/serverOs';
import {
  BUILTIN_VIDEO_WALLPAPERS,
  DesktopWidgetItem,
  DesktopWidgetType,
  SHADER_WALLPAPERS,
  WallpaperConfig,
} from '../../utils/desktopState';
import { formatBytes } from '../../utils/telemetryFormat';

interface RingProps {
  label: string;
  value: number;
  detail: string;
  color: string;
}

function TelemetryRing({ label, value, detail, color }: RingProps) {
  const pct = Math.max(0, Math.min(100, value));
  const r = 28;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative h-16 w-16">
        <svg viewBox="0 0 72 72" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle
            cx="36"
            cy="36"
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="6"
          />
          <circle
            cx="36"
            cy="36"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-500 ease-out"
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center font-mono text-xs font-semibold tabular-nums text-white">
          {Math.round(pct)}%
        </span>
      </div>
      <div className="text-center">
        <p className="text-[11px] font-semibold text-white/90">{label}</p>
        <p className="font-mono text-[10px] text-[#9E9FA8]">{detail}</p>
      </div>
    </div>
  );
}

interface DesktopWidgetsProps {
  widgets: DesktopWidgetItem[];
  editMode: boolean;
  stats: SystemStats;
  apps: InstalledApp[];
  drives: MountedDrive[];
  tunnelActive: boolean;
  onOpenApp: (app: InstalledApp) => void;
  onRunBackup: () => void;
  onToggleTunnel: () => void;
  onRestartStopped: () => void;
  onRemoveWidget: (id: string) => void;
  onReorderWidgets: (fromId: string, toId: string) => void;
}

export function DesktopWidgets({
  widgets,
  editMode,
  stats,
  apps,
  drives,
  tunnelActive,
  onOpenApp,
  onRunBackup,
  onToggleTunnel,
  onRestartStopped,
  onRemoveWidget,
  onReorderWidgets,
}: DesktopWidgetsProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const stoppedCount = apps.filter((a) => a.status !== 'running').length;

  return (
    <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {widgets.map((widget) => {
        const spanClass =
          widget.colSpan >= 2 ? 'sm:col-span-2' : 'col-span-1';

        const handleDrop = (e: React.DragEvent) => {
          e.preventDefault();
          const sourceId = draggingId || e.dataTransfer.getData('text/plain');
          if (sourceId && sourceId !== widget.id) {
            onReorderWidgets(sourceId, widget.id);
          }
          setDraggingId(null);
        };

        return (
          <div
            key={widget.id}
            draggable={editMode}
            onDragStart={(e) => {
              if (!editMode) return;
              setDraggingId(widget.id);
              e.dataTransfer.setData('text/plain', widget.id);
            }}
            onDragOver={(e) => {
              if (editMode) e.preventDefault();
            }}
            onDrop={handleDrop}
            onDragEnd={() => setDraggingId(null)}
            className={`${spanClass} relative rounded-2xl border backdrop-blur-md transition ${
              editMode
                ? 'cursor-move border-dashed border-[var(--md-primary)]/60 bg-[#0f1626]/72 ring-1 ring-[var(--md-primary)]/20'
                : 'border-white/[0.16] bg-[#0e1525]/58 hover:border-white/[0.24]'
            } p-4 shadow-[0_12px_40px_-16px_rgba(0,0,0,0.65)]`}
          >
            {editMode && (
              <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/[0.1] text-white/70">
                  <GripVertical size={12} aria-hidden="true" />
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveWidget(widget.id)}
                  aria-label="Remove widget"
                  className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#ff5f57]/25 text-[#ffd2cf] hover:bg-[#ff5f57]/55 cursor-pointer"
                >
                  <Trash2 size={12} aria-hidden="true" />
                </button>
              </div>
            )}

            {widget.type === 'telemetry' && (
              <div>
                <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-white">
                  <Cpu size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                  <span>System & GPU Telemetry</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <TelemetryRing
                    label="CPU"
                    value={stats.cpu.loadPercent}
                    detail={`${stats.cpu.temperatureC}°C`}
                    color="var(--md-primary)"
                  />
                  <TelemetryRing
                    label="RAM"
                    value={stats.memory.percent}
                    detail={`${stats.memory.usedGb.toFixed(0)}/${stats.memory.totalGb.toFixed(0)} GB`}
                    color="#7dd3fc"
                  />
                  <TelemetryRing
                    label="GPU"
                    value={stats.gpu.available ? stats.gpu.utilizationPercent : 0}
                    detail={
                      stats.gpu.available ? `${stats.gpu.temperatureC}°C` : 'N/A'
                    }
                    color="#9DE6B0"
                  />
                </div>
              </div>
            )}

            {widget.type === 'storage' && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <HardDrive size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                  <span>Storage & Drives</span>
                </div>
                {(drives.length > 0 ? drives.slice(0, 3) : null) ? (
                  <div className="space-y-2.5">
                    {drives.slice(0, 3).map((d) => (
                      <div key={d.mount} className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="truncate font-mono text-white/90">{d.mount}</span>
                          <span className="font-mono text-[#9E9FA8]">
                            {Math.round(d.usePercent)}% · {formatBytes(d.availableBytes)} free
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.12]">
                          <div
                            className="h-full rounded-full bg-[var(--md-primary)]"
                            style={{ width: `${Math.min(100, d.usePercent)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="font-mono text-white/90">{stats.storage.mountPoint}</span>
                      <span className="font-mono text-[#9E9FA8]">
                        {stats.storage.usedTb.toFixed(1)}/{stats.storage.totalTb.toFixed(1)} TB
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.12]">
                      <div
                        className="h-full rounded-full bg-[var(--md-primary)]"
                        style={{ width: `${Math.min(100, stats.storage.percent)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {widget.type === 'quick-actions' && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Zap size={14} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                  <span>Quick Actions</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={onRunBackup}
                    className="flex items-center justify-between rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/[0.12] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Archive size={13} className="text-[var(--md-primary)]" aria-hidden="true" />
                      Create Instant Backup
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleTunnel}
                    className="flex items-center justify-between rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/[0.12] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Cloud size={13} className={tunnelActive ? 'text-[#9DE6B0]' : 'text-[#9E9FA8]'} aria-hidden="true" />
                      Cloudflare Tunnel
                    </span>
                    <span className="font-mono text-[10px] text-[#9E9FA8]">
                      {tunnelActive ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onRestartStopped}
                    className="flex items-center justify-between rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/[0.12] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <RotateCw size={13} className="text-[#7dd3fc]" aria-hidden="true" />
                      Restart Stopped Apps
                    </span>
                    <span className="font-mono text-[10px] text-[#9E9FA8]">
                      {stoppedCount}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {widget.type === 'app-shortcut' && (() => {
              const target =
                apps.find((a) => widget.appId && a.id === widget.appId) ||
                apps.find((a) => widget.appSlug && a.slug.toLowerCase() === widget.appSlug.toLowerCase()) ||
                apps[0];
              if (!target) {
                return (
                  <p className="py-4 text-center text-xs text-[#9E9FA8]">No app installed</p>
                );
              }
              const running = target.status === 'running';
              return (
                <div className="flex h-full flex-col justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AppIcon slug={target.slug} category={target.category} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white">{target.name}</p>
                      <p className="flex items-center gap-1.5 text-[11px] text-[#9E9FA8]">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            running ? 'ui-status-pulse-dot bg-[#9DE6B0]' : 'bg-[#FFABA2]'
                          }`}
                        />
                        <span>{running ? 'Running' : 'Stopped'}</span>
                        {target.webPort ? (
                          <span className="font-mono">:{target.webPort}</span>
                        ) : null}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenApp(target)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/[0.1] py-2 text-xs font-semibold text-white transition hover:bg-white/[0.18] cursor-pointer"
                  >
                    <ExternalLink size={12} aria-hidden="true" />
                    Open
                  </button>
                </div>
              );
            })()}
          </div>
        );
      })}
    </div>
  );
}

interface CustomizeDesktopDrawerProps {
  isOpen: boolean;
  wallpaper: WallpaperConfig;
  apps: InstalledApp[];
  onClose: () => void;
  onChangeWallpaper: (next: WallpaperConfig) => void;
  onAddWidget: (type: DesktopWidgetType, app?: InstalledApp) => void;
  onResetLayout: () => void;
}

export function CustomizeDesktopDrawer({
  isOpen,
  wallpaper,
  apps,
  onClose,
  onChangeWallpaper,
  onAddWidget,
  onResetLayout,
}: CustomizeDesktopDrawerProps) {
  if (!isOpen) return null;

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeWallpaper({ ...wallpaper, type: 'image', imageUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <aside
      role="dialog"
      aria-label="Customize Desktop"
      className="fixed bottom-[86px] right-3 top-[58px] z-[9995] flex w-[320px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-white/[0.18] bg-[#0c1220]/92 shadow-2xl backdrop-blur-2xl"
    >
      <div className="flex items-center justify-between border-b border-white/[0.12] px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <Sparkles size={14} className="text-[var(--md-primary)]" aria-hidden="true" />
          <span>Customize Desktop</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close customize drawer"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-white/70 hover:bg-white/[0.12] hover:text-white cursor-pointer"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {/* Wallpaper Engine Selector */}
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#9E9FA8]">
            Live Wallpaper
          </h3>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['shader', 'Shader', Sparkles],
                ['video', 'Video', Video],
                ['image', 'Image', ImageIcon],
              ] as const
            ).map(([type, label, Icon]) => {
              const active = wallpaper.type === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => onChangeWallpaper({ ...wallpaper, type })}
                  className={`flex flex-col items-center gap-1 rounded-xl border py-2 text-[11px] font-medium transition cursor-pointer ${
                    active
                      ? 'border-[var(--md-primary)] bg-[var(--md-primary-container)]/40 text-white'
                      : 'border-white/[0.1] bg-white/[0.04] text-[#C4C6D0] hover:bg-white/[0.1]'
                  }`}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {wallpaper.type === 'shader' && (
            <div className="space-y-2">
              {SHADER_WALLPAPERS.map((preset) => {
                const active = wallpaper.shaderId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`wallpaper-preset-${preset.id}`}
                    aria-pressed={active}
                    onClick={() =>
                      onChangeWallpaper({ ...wallpaper, type: 'shader', shaderId: preset.id })
                    }
                    className={`flex w-full items-center gap-3 rounded-xl border p-2 text-left transition cursor-pointer ${
                      active
                        ? 'border-[var(--md-primary)] bg-[var(--md-primary-container)]/35 ring-1 ring-[var(--md-primary)]/50'
                        : 'border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08]'
                    }`}
                  >
                    <span
                      className="h-9 w-12 shrink-0 rounded-lg border border-white/20"
                      style={{ background: preset.preview }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-white">{preset.label}</p>
                      <p className="truncate text-[10px] text-[#9E9FA8]">{preset.subtitle}</p>
                    </div>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="mr-1 h-2 w-2 shrink-0 rounded-full bg-[var(--md-primary)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {wallpaper.type === 'video' && (
            <div className="space-y-2">
              <label className="block text-[11px] text-[#9E9FA8]">
                Direct .mp4 / .webm URL
              </label>
              <input
                type="url"
                value={wallpaper.videoUrl}
                onChange={(e) =>
                  onChangeWallpaper({ ...wallpaper, type: 'video', videoUrl: e.target.value })
                }
                placeholder="https://example.com/loop.mp4"
                className="w-full rounded-xl border border-white/[0.14] bg-white/[0.06] px-3 py-2 text-xs text-white focus:border-[var(--md-primary)] focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {BUILTIN_VIDEO_WALLPAPERS.filter((v) => v.url).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      onChangeWallpaper({ ...wallpaper, type: 'video', videoUrl: preset.url })
                    }
                    className="rounded-lg border border-white/[0.1] bg-white/[0.05] px-2.5 py-1 text-[10px] text-white/85 hover:bg-white/[0.12] cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {wallpaper.type === 'image' && (
            <div className="space-y-2">
              <label className="block text-[11px] text-[#9E9FA8]">Image URL</label>
              <input
                type="url"
                value={wallpaper.imageUrl.startsWith('data:') ? '' : wallpaper.imageUrl}
                onChange={(e) =>
                  onChangeWallpaper({ ...wallpaper, type: 'image', imageUrl: e.target.value })
                }
                placeholder="https://example.com/wallpaper.jpg"
                className="w-full rounded-xl border border-white/[0.14] bg-white/[0.06] px-3 py-2 text-xs text-white focus:border-[var(--md-primary)] focus:outline-none"
              />
              <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.06] px-3 py-2 text-xs font-medium text-white/90 hover:bg-white/[0.12]">
                <ImageIcon size={13} aria-hidden="true" />
                <span>Upload Local Image</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageFile}
                  className="hidden"
                />
              </label>
            </div>
          )}
        </section>

        {/* Add Widget Section */}
        <section className="space-y-2.5 border-t border-white/[0.1] pt-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#9E9FA8]">
            Add Widget
          </h3>
          <div className="grid grid-cols-1 gap-1.5">
            {(
              [
                ['telemetry', 'System & GPU Telemetry Rings'],
                ['storage', 'Storage & Drives Usage'],
                ['quick-actions', 'Quick Actions Card'],
              ] as const
            ).map(([type, label]) => (
              <button
                key={type}
                type="button"
                onClick={() => onAddWidget(type)}
                className="flex items-center justify-between rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-left text-xs text-white/90 hover:bg-white/[0.1] cursor-pointer"
              >
                <span>{label}</span>
                <Plus size={13} className="text-[var(--md-primary)]" aria-hidden="true" />
              </button>
            ))}
          </div>

          {apps.length > 0 && (
            <div className="space-y-1.5 pt-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#9E9FA8]">
                Pin App Shortcut
              </p>
              <div className="flex flex-wrap gap-1.5">
                {apps.slice(0, 8).map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => onAddWidget('app-shortcut', app)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.05] px-2 py-1 text-[11px] text-white/85 hover:bg-white/[0.12] cursor-pointer"
                  >
                    <Plus size={10} aria-hidden="true" />
                    <span>{app.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <button
          type="button"
          onClick={onResetLayout}
          className="w-full rounded-xl border border-white/[0.12] bg-white/[0.04] py-2 text-xs font-medium text-[#C4C6D0] hover:bg-white/[0.1] hover:text-white cursor-pointer"
        >
          Reset Default Desktop
        </button>
      </div>
    </aside>
  );
}
