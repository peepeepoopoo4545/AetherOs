import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Cpu,
  ExternalLink,
  FolderOpen,
  LayoutGrid,
  List,
  Plus,
  ScrollText,
  Search,
  Settings,
  Store,
  Terminal,
  Zap,
} from 'lucide-react';
import { InstalledApp, SystemStats, SystemVersionInfo } from '../types/serverOs';
import { AppFilterMode } from './AppLauncherGrid';
import { AppIcon } from './AppIcon';
import { ContainerQuickActions } from './ContainerQuickActions';
import {
  AppSortKey,
  computeFleetSummary,
  filterApps,
  formatContainerMemory,
  formatPortSummary,
  sortApps,
} from '../utils/appViewHelpers';
import { formatNetworkSpeed, formatUptime, formatVram } from '../utils/telemetryFormat';

interface BentoDashboardProps {
  stats: SystemStats;
  apps: InstalledApp[];
  versionInfo: SystemVersionInfo | null;
  searchQuery: string;
  filterMode: AppFilterMode;
  isMockMode: boolean;
  onSearchChange: (q: string) => void;
  onFilterChange: (mode: AppFilterMode) => void;
  onSelectApp: (app: InstalledApp) => void;
  onOpenStore: () => void;
  onOpenFiles: () => void;
  onOpenTerminal: () => void;
  onOpenLogs: () => void;
  onOpenSettings: () => void;
  onOpenUpdates: () => void;
  onOpenWebUiPreview: (app: InstalledApp) => void;
  onContainerAction: (appId: string, action: 'start' | 'stop' | 'restart' | 'remove') => Promise<void>;
  onOpenContainerShell: (app: InstalledApp) => void;
}

function RadialRing({
  percent,
  label,
  valueText,
  subText,
  color,
}: {
  percent: number;
  label: string;
  valueText: string;
  subText: string;
  color: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 28;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <div className="flex flex-col items-center text-center">
      <div className="relative h-[74px] w-[74px]">
        <svg viewBox="0 0 72 72" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle
            cx="36"
            cy="36"
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.1)"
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
            strokeDasharray={c}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="font-mono text-xs font-semibold tabular-nums text-[var(--md-on-surface)]">
            {Math.round(clamped)}%
          </span>
        </div>
      </div>
      <p className="mt-2 text-xs font-medium text-[var(--md-on-surface)]">{label}</p>
      <p className="font-mono text-[11px] tabular-nums text-[var(--md-on-surface-variant)]">
        {valueText}
      </p>
      <p className="text-[10px] text-[var(--md-on-surface-variant)]">{subText}</p>
    </div>
  );
}

export function BentoDashboard({
  stats,
  apps,
  versionInfo,
  searchQuery,
  filterMode,
  isMockMode,
  onSearchChange,
  onFilterChange,
  onSelectApp,
  onOpenStore,
  onOpenFiles,
  onOpenTerminal,
  onOpenLogs,
  onOpenSettings,
  onOpenUpdates,
  onOpenWebUiPreview,
  onContainerAction,
  onOpenContainerShell,
}: BentoDashboardProps) {
  const [sortKey, setSortKey] = useState<AppSortKey>('status');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const fleet = computeFleetSummary(apps);
  const filteredApps = sortApps(
    filterApps(apps, searchQuery, filterMode),
    sortKey,
    sortKey === 'cpu' || sortKey === 'memory' ? 'desc' : 'asc',
  );

  const gpuPercent = stats.gpu.available
    ? stats.gpu.vramTotalMb > 0
      ? Math.round((stats.gpu.vramUsedMb / stats.gpu.vramTotalMb) * 100)
      : stats.gpu.utilizationPercent
    : 0;

  return (
    <div className="space-y-6">
      {/* Asymmetric Feature-Rich Bento Row */}
      <section aria-label="Bento System Overview" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* CPU Pulse Card (4 cols) */}
        <article className="liquid-glass liquid-glass-specular flex flex-col justify-between p-5 lg:col-span-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">Processor Load</p>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className="font-mono text-3xl font-semibold tabular-nums text-[var(--md-on-surface)]">
                  {stats.cpu.loadPercent.toFixed(1)}%
                </span>
                <span className="font-mono text-xs tabular-nums text-[var(--md-on-surface-variant)]">
                  {stats.cpu.temperatureC}°C
                </span>
              </div>
              <p className="mt-1 truncate text-xs text-[var(--md-on-surface-variant)]">
                {stats.cpu.model} · {stats.cpu.cores} threads
              </p>
            </div>
            <div className="liquid-glass-icon-well flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-[var(--md-on-surface)]">
              <Cpu size={18} aria-hidden="true" />
            </div>
          </div>

          <div className="mt-5 flex h-16 items-end gap-1.5" aria-hidden="true">
            {(() => {
              const slice = stats.cpu.history.slice(-18);
              const maxVal = Math.max(40, ...slice);
              return slice.map((val, idx) => (
                <div
                  key={idx}
                  className="flex-1 rounded-t-[4px] rounded-b-[2px] transition-[height] duration-200"
                  style={{
                    height: `${Math.max(12, Math.min(100, (val / maxVal) * 100))}%`,
                    background:
                      'linear-gradient(180deg, rgba(var(--lg-accent-secondary-rgb), 0.92), rgba(var(--lg-accent-rgb), 0.36))',
                  }}
                />
              ));
            })()}
          </div>
        </article>

        {/* Radial Rings Card (4 cols) */}
        <article className="liquid-glass liquid-glass-specular flex flex-col justify-between p-5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">Resource Allocation</p>
            <span className="font-mono text-[11px] text-[var(--md-on-surface-variant)]">
              {stats.storage.filesystem.toUpperCase()}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <RadialRing
              percent={stats.memory.percent}
              label="Memory"
              valueText={`${stats.memory.usedGb.toFixed(1)}/${stats.memory.totalGb.toFixed(0)}G`}
              subText={`${stats.memory.cachedGb.toFixed(1)}G cache`}
              color="var(--md-primary)"
            />
            <RadialRing
              percent={stats.storage.percent}
              label="Storage"
              valueText={`${stats.storage.usedTb.toFixed(1)}/${stats.storage.totalTb.toFixed(1)}T`}
              subText={stats.storage.mountPoint}
              color="var(--md-tertiary)"
            />
            <RadialRing
              percent={gpuPercent}
              label="GPU"
              valueText={
                stats.gpu.available ? formatVram(stats.gpu.vramUsedMb, stats.gpu.vramTotalMb) : 'N/A'
              }
              subText={stats.gpu.available ? `${stats.gpu.temperatureC}°C` : 'CPU only'}
              color="#9DE6B0"
            />
          </div>
        </article>

        {/* Fleet & Quick Actions (4 cols, 2 stacked cards or single bento module) */}
        <article className="liquid-glass liquid-glass-specular flex flex-col justify-between p-5 lg:col-span-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">
                Network & Quick Launch
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-[var(--md-on-surface)]">
                {stats.hostname} · {stats.ipAddress}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--md-on-surface-variant)]">
                Up {formatUptime(stats.uptimeSeconds)} · {stats.network.iface || 'eth0'}
              </p>
            </div>
            <div className="text-right font-mono text-[11px] tabular-nums">
              <div className="flex items-center justify-end gap-1 text-[var(--md-on-surface)]">
                <ArrowDown size={11} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                <span>{formatNetworkSpeed(stats.network.rxMbps)}</span>
              </div>
              <div className="mt-0.5 flex items-center justify-end gap-1 text-[var(--md-on-surface)]">
                <ArrowUp size={11} style={{ color: 'var(--md-tertiary)' }} aria-hidden="true" />
                <span>{formatNetworkSpeed(stats.network.txMbps)}</span>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              { label: 'App Store', icon: Store, onClick: onOpenStore },
              { label: 'Files', icon: FolderOpen, onClick: onOpenFiles },
              { label: 'Terminal', icon: Terminal, onClick: onOpenTerminal },
              { label: 'Logs', icon: ScrollText, onClick: onOpenLogs },
              { label: 'Settings', icon: Settings, onClick: onOpenSettings },
              {
                label: 'Updates',
                icon: Plus,
                onClick: onOpenUpdates,
                accent: Boolean(versionInfo?.updateAvailable),
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className={`flex h-9 items-center justify-center gap-1.5 px-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    'accent' in item && item.accent ? 'liquid-glass-accent-btn' : 'liquid-glass-btn'
                  }`}
                >
                  <Icon size={13} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </article>
      </section>

      {/* Interactive Fleet Strip */}
      <section aria-label="Container Fleet Summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { key: 'all' as AppFilterMode, label: 'Total Containers', value: fleet.total },
          { key: 'running' as AppFilterMode, label: 'Running Now', value: fleet.running },
          { key: 'stopped' as AppFilterMode, label: 'Stopped', value: fleet.stopped },
          { key: 'gpu' as AppFilterMode, label: 'GPU Accelerated', value: fleet.gpuCount },
        ].map((item) => {
          const active = filterMode === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onFilterChange(item.key)}
              className={`liquid-glass flex items-center justify-between px-4 py-3 text-left transition-colors cursor-pointer ${
                active ? 'border-[var(--md-primary)] bg-white/[0.11]' : 'hover:bg-white/[0.06]'
              }`}
            >
              <span className="text-xs text-[var(--md-on-surface-variant)]">{item.label}</span>
              <span className="font-mono text-lg font-semibold tabular-nums text-[var(--md-on-surface)]">
                {item.value}
              </span>
            </button>
          );
        })}
      </section>

      {/* Advanced Toolbar + Rich App Grid / List */}
      <section aria-label="Installed Applications" className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="font-display text-lg font-semibold text-[var(--md-on-surface)]">
              Service Studio
            </h1>
            <p className="text-xs text-[var(--md-on-surface-variant)]">
              Fleet usage:{' '}
              <span className="font-mono tabular-nums text-[var(--md-on-surface)]">
                {fleet.totalCpuPercent.toFixed(1)}% CPU
              </span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums text-[var(--md-on-surface)]">
                {formatContainerMemory(fleet.totalMemoryMb)} RAM
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-52 sm:flex-none">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--md-on-surface-variant)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Filter services..."
                aria-label="Filter installed containers"
                className="liquid-glass-input h-9 w-full pl-9 pr-3 text-xs text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]"
              />
            </div>

            <label className="sr-only" htmlFor="bento-sort-select">
              Sort containers
            </label>
            <select
              id="bento-sort-select"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as AppSortKey)}
              className="liquid-glass-input h-9 px-3 text-xs text-[var(--md-on-surface)] cursor-pointer"
            >
              <option value="status" className="bg-[#121622] text-white">Sort: Status</option>
              <option value="name" className="bg-[#121622] text-white">Sort: Name</option>
              <option value="cpu" className="bg-[#121622] text-white">Sort: CPU</option>
              <option value="memory" className="bg-[#121622] text-white">Sort: Memory</option>
              <option value="port" className="bg-[#121622] text-white">Sort: Port</option>
            </select>

            <div className="liquid-glass flex items-center gap-0.5 rounded-[var(--ui-control-radius)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-[calc(var(--ui-control-radius)-2px)] cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-white/16 text-white'
                    : 'text-[var(--md-on-surface-variant)] hover:text-white'
                }`}
              >
                <LayoutGrid size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-[calc(var(--ui-control-radius)-2px)] cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-white/16 text-white'
                    : 'text-[var(--md-on-surface-variant)] hover:text-white'
                }`}
              >
                <List size={14} aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenStore}
              className="liquid-glass-accent-btn inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              <span>App Store</span>
            </button>
          </div>
        </div>

        {filteredApps.length === 0 ? (
          <div className="liquid-glass py-12 text-center">
            <p className="text-sm font-medium text-[var(--md-on-surface)]">No containers match your filter</p>
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onFilterChange('all');
              }}
              className="liquid-glass-btn mt-4 px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : viewMode === 'list' ? (
          <div className="liquid-glass overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-white/12 text-[11px] text-[var(--md-on-surface-variant)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Service</th>
                  <th className="px-4 py-3 font-medium">State</th>
                  <th className="px-4 py-3 font-medium">Ports</th>
                  <th className="px-4 py-3 font-medium text-right">CPU</th>
                  <th className="px-4 py-3 font-medium text-right">Memory</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {filteredApps.map((app) => (
                  <tr
                    key={app.id}
                    data-testid={`app-card-${app.slug}`}
                    className="hover:bg-white/[0.04]"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <AppIcon slug={app.slug} category={app.category} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[var(--md-on-surface)]">{app.name}</p>
                          <p className="truncate font-mono text-[10px] text-[var(--md-on-surface-variant)]">
                            {app.image}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-[var(--md-on-surface-variant)]">
                      {app.status === 'running' ? 'Running' : 'Stopped'}
                      {app.gpuEnabled ? ' · GPU' : ''}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[var(--md-on-surface-variant)]">
                      {formatPortSummary(app)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--md-on-surface)]">
                      {app.status === 'running' ? `${(app.cpuPercent || 0).toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--md-on-surface)]">
                      {app.status === 'running' ? formatContainerMemory(app.memoryMb) : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end">
                        <ContainerQuickActions
                          app={app}
                          isMockMode={isMockMode}
                          compact
                          onAction={onContainerAction}
                          onSelectApp={onSelectApp}
                          onOpenWebUiPreview={onOpenWebUiPreview}
                          onOpenShell={onOpenContainerShell}
                          onOpenLogs={onSelectApp}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredApps.map((app) => {
              const isRunning = app.status === 'running';
              return (
                <article
                  key={app.id}
                  data-testid={`app-card-${app.slug}`}
                  className="liquid-glass liquid-glass-specular liquid-glass-interactive flex flex-col justify-between p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <AppIcon slug={app.slug} category={app.category} size="md" />
                        <div className="min-w-0">
                          <h2 className="truncate font-display text-sm font-semibold text-[var(--md-on-surface)]">
                            {app.name}
                          </h2>
                          <p className="truncate font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                            {app.image}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-medium text-[var(--md-on-surface-variant)] shrink-0">
                        {isRunning ? 'Running' : 'Stopped'}
                      </span>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/10 pt-3 font-mono text-[11px] tabular-nums text-[var(--md-on-surface-variant)]">
                      <span>Ports {formatPortSummary(app)}</span>
                      <span>·</span>
                      <span>CPU {isRunning ? `${(app.cpuPercent || 0).toFixed(1)}%` : '—'}</span>
                      <span>·</span>
                      <span>RAM {isRunning ? formatContainerMemory(app.memoryMb) : '—'}</span>
                      {app.gpuEnabled && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-[var(--md-primary)]">
                            <Zap size={10} aria-hidden="true" />
                            GPU
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2">
                    {isRunning && app.webUrl && /^https?:\/\//i.test(app.webUrl) ? (
                      isMockMode ? (
                        <button
                          type="button"
                          onClick={() => onOpenWebUiPreview(app)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--md-primary)] hover:underline cursor-pointer"
                        >
                          <span>Open UI</span>
                          <ExternalLink size={11} aria-hidden="true" />
                        </button>
                      ) : (
                        <a
                          href={app.webUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--md-primary)] hover:underline"
                        >
                          <span>Open UI</span>
                          <ExternalLink size={11} aria-hidden="true" />
                        </a>
                      )
                    ) : (
                      <span className="truncate font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                        {app.uptime}
                      </span>
                    )}

                    <ContainerQuickActions
                      app={app}
                      isMockMode={isMockMode}
                      compact
                      onAction={onContainerAction}
                      onSelectApp={onSelectApp}
                      onOpenWebUiPreview={onOpenWebUiPreview}
                      onOpenShell={onOpenContainerShell}
                      onOpenLogs={onSelectApp}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
