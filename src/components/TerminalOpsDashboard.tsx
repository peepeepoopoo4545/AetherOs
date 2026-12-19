import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  FolderOpen,
  Plus,
  Search,
  Settings,
  Store,
  Terminal,
} from 'lucide-react';
import { InstalledApp, SystemStats } from '../types/serverOs';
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
  SortDirection,
} from '../utils/appViewHelpers';
import { formatNetworkSpeed, formatUptime, formatVram } from '../utils/telemetryFormat';

interface TerminalOpsDashboardProps {
  stats: SystemStats;
  apps: InstalledApp[];
  searchQuery: string;
  filterMode: AppFilterMode;
  isMockMode: boolean;
  onSearchChange: (q: string) => void;
  onFilterChange: (mode: AppFilterMode) => void;
  onSelectApp: (app: InstalledApp) => void;
  onOpenStore: () => void;
  onOpenFiles: () => void;
  onOpenTerminal: () => void;
  onOpenSettings: () => void;
  onOpenWebUiPreview: (app: InstalledApp) => void;
  onContainerAction: (appId: string, action: 'start' | 'stop' | 'restart' | 'remove') => Promise<void>;
  onOpenContainerShell: (app: InstalledApp) => void;
}

export function TerminalOpsDashboard({
  stats,
  apps,
  searchQuery,
  filterMode,
  isMockMode,
  onSearchChange,
  onFilterChange,
  onSelectApp,
  onOpenStore,
  onOpenFiles,
  onOpenTerminal,
  onOpenSettings,
  onOpenWebUiPreview,
  onContainerAction,
  onOpenContainerShell,
}: TerminalOpsDashboardProps) {
  const [sortKey, setSortKey] = useState<AppSortKey>('cpu');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');

  const fleet = computeFleetSummary(apps);
  const filteredApps = sortApps(filterApps(apps, searchQuery, filterMode), sortKey, sortDir);

  const toggleSort = (key: AppSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'cpu' || key === 'memory' ? 'desc' : 'asc');
    }
  };

  const renderSortIcon = (key: AppSortKey) => {
    if (sortKey !== key) return <ArrowUpDown size={11} className="opacity-45" aria-hidden="true" />;
    return sortDir === 'asc' ? (
      <ArrowUp size={11} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
    ) : (
      <ArrowDown size={11} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
    );
  };

  return (
    <div className="space-y-4 font-mono">
      {/* Dense Technical Telemetry Row */}
      <section
        aria-label="Host Telemetry Matrix"
        className="grid grid-cols-2 gap-2.5 lg:grid-cols-5"
      >
        <div className="liquid-glass px-3.5 py-2.5">
          <p className="text-[10px] text-[var(--md-on-surface-variant)]">CPU</p>
          <p className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--md-on-surface)]">
            {stats.cpu.loadPercent.toFixed(1)}%
          </p>
          <p className="truncate text-[10px] text-[var(--md-on-surface-variant)]">
            {stats.cpu.cores}T · {stats.cpu.temperatureC}°C
          </p>
        </div>

        <div className="liquid-glass px-3.5 py-2.5">
          <p className="text-[10px] text-[var(--md-on-surface-variant)]">Memory</p>
          <p className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--md-on-surface)]">
            {stats.memory.percent.toFixed(1)}%
          </p>
          <p className="truncate text-[10px] text-[var(--md-on-surface-variant)]">
            {stats.memory.usedGb.toFixed(1)}/{stats.memory.totalGb.toFixed(0)}G · {stats.memory.cachedGb.toFixed(1)}G cache
          </p>
        </div>

        <div className="liquid-glass px-3.5 py-2.5">
          <p className="text-[10px] text-[var(--md-on-surface-variant)]">Storage</p>
          <p className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--md-on-surface)]">
            {stats.storage.percent.toFixed(1)}%
          </p>
          <p className="truncate text-[10px] text-[var(--md-on-surface-variant)]">
            {stats.storage.usedTb.toFixed(2)}/{stats.storage.totalTb.toFixed(1)}T · {stats.storage.filesystem}
          </p>
        </div>

        <div className="liquid-glass px-3.5 py-2.5">
          <p className="text-[10px] text-[var(--md-on-surface-variant)]">GPU</p>
          <p className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--md-on-surface)]">
            {stats.gpu.available ? `${stats.gpu.utilizationPercent}%` : 'N/A'}
          </p>
          <p className="truncate text-[10px] text-[var(--md-on-surface-variant)]">
            {stats.gpu.available
              ? `${formatVram(stats.gpu.vramUsedMb, stats.gpu.vramTotalMb)} · ${stats.gpu.temperatureC}°C`
              : 'CPU-only host'}
          </p>
        </div>

        <div className="liquid-glass col-span-2 px-3.5 py-2.5 lg:col-span-1">
          <p className="text-[10px] text-[var(--md-on-surface-variant)]">Network / Up</p>
          <p className="mt-0.5 truncate text-xs font-semibold tabular-nums text-[var(--md-on-surface)]">
            ↓ {formatNetworkSpeed(stats.network.rxMbps)} · ↑ {formatNetworkSpeed(stats.network.txMbps)}
          </p>
          <p className="mt-1 truncate text-[10px] text-[var(--md-on-surface-variant)]">
            {stats.ipAddress} · Up {formatUptime(stats.uptimeSeconds)}
          </p>
        </div>
      </section>

      {/* Main Split: Sortable Matrix Table + Host Resource Rail */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section aria-label="Container Matrix" className="space-y-2.5 xl:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', `All (${fleet.total})`],
                  ['running', `Running (${fleet.running})`],
                  ['stopped', `Stopped (${fleet.stopped})`],
                  ['gpu', `GPU (${fleet.gpuCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onFilterChange(key)}
                  className={`px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer border rounded-[var(--ui-control-radius)] ${
                    filterMode === key
                      ? 'border-[var(--md-primary)] bg-white/[0.1] text-[var(--md-on-surface)]'
                      : 'border-white/10 text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  size={12}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--md-on-surface-variant)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="filter name/image/port"
                  aria-label="Filter installed containers"
                  className="liquid-glass-input h-8 w-44 pl-7 pr-2.5 text-[11px] text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]"
                />
              </div>

              <button
                type="button"
                onClick={onOpenStore}
                className="liquid-glass-accent-btn inline-flex h-8 items-center gap-1 px-3 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
              >
                <Plus size={12} aria-hidden="true" />
                <span>Deploy</span>
              </button>
            </div>
          </div>

          <div className="liquid-glass overflow-x-auto">
            {filteredApps.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--md-on-surface-variant)]">
                No containers match current filter.
              </div>
            ) : (
              <table className="w-full min-w-[780px] text-left text-[11px]">
                <thead className="border-b border-white/14 bg-white/[0.025] text-[var(--md-on-surface-variant)]">
                  <tr>
                    <th className="px-3 py-2 font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('status')}
                        className="inline-flex items-center gap-1 cursor-pointer hover:text-white"
                      >
                        State {renderSortIcon('status')}
                      </button>
                    </th>
                    <th className="px-3 py-2 font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('name')}
                        className="inline-flex items-center gap-1 cursor-pointer hover:text-white"
                      >
                        Service {renderSortIcon('name')}
                      </button>
                    </th>
                    <th className="px-3 py-2 font-medium">Image</th>
                    <th className="px-3 py-2 font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('port')}
                        className="inline-flex items-center gap-1 cursor-pointer hover:text-white"
                      >
                        Ports {renderSortIcon('port')}
                      </button>
                    </th>
                    <th className="px-3 py-2 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('cpu')}
                        className="inline-flex items-center gap-1 cursor-pointer hover:text-white"
                      >
                        CPU {renderSortIcon('cpu')}
                      </button>
                    </th>
                    <th className="px-3 py-2 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('memory')}
                        className="inline-flex items-center gap-1 cursor-pointer hover:text-white"
                      >
                        RAM {renderSortIcon('memory')}
                      </button>
                    </th>
                    <th className="px-3 py-2 font-medium">Uptime</th>
                    <th className="px-3 py-2 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.08]">
                  {filteredApps.map((app) => {
                    const isRunning = app.status === 'running';
                    return (
                      <tr
                        key={app.id}
                        data-testid={`app-card-${app.slug}`}
                        className="hover:bg-white/[0.035]"
                      >
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          <span className={isRunning ? 'text-[#9DE6B0]' : 'text-[#FFABA2]'}>
                            {isRunning ? 'RUN' : 'STOP'}
                          </span>
                          {app.gpuEnabled && (
                            <span className="ml-1.5 text-[var(--md-primary)]">GPU</span>
                          )}
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="flex items-center gap-2">
                            <AppIcon slug={app.slug} category={app.category} size="sm" />
                            <span className="truncate font-semibold text-[var(--md-on-surface)]">
                              {app.name}
                            </span>
                          </div>
                        </td>
                        <td className="max-w-[140px] truncate px-2.5 py-2 text-[var(--md-on-surface-variant)]" title={app.image}>
                          {app.image}
                        </td>
                        <td className="px-2.5 py-2 whitespace-nowrap tabular-nums text-[var(--md-on-surface-variant)]">
                          {formatPortSummary(app)}
                        </td>
                        <td className="px-2.5 py-2 text-right whitespace-nowrap tabular-nums text-[var(--md-on-surface)]">
                          {isRunning ? `${(app.cpuPercent || 0).toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right whitespace-nowrap tabular-nums text-[var(--md-on-surface)]">
                          {isRunning ? formatContainerMemory(app.memoryMb) : '—'}
                        </td>
                        <td className="max-w-[145px] truncate px-2.5 py-2 text-[var(--md-on-surface-variant)]" title={app.uptime}>
                          {app.uptime}
                        </td>
                        <td className="px-2.5 py-2">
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
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* Host Summary & Quick Launch Rail */}
        <aside aria-label="Host Specifications" className="space-y-3 xl:col-span-3">
          <div className="liquid-glass space-y-2 p-3.5 text-[11px]">
            <h2 className="font-semibold text-[var(--md-on-surface)]">Host Profile</h2>
            <dl className="space-y-1.5 tabular-nums">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--md-on-surface-variant)]">Node</dt>
                <dd className="truncate text-[var(--md-on-surface)]">{stats.hostname}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--md-on-surface-variant)]">OS</dt>
                <dd className="truncate text-[var(--md-on-surface)]">{stats.osName}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--md-on-surface-variant)]">CPU</dt>
                <dd className="truncate text-[var(--md-on-surface)]">{stats.cpu.model}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--md-on-surface-variant)]">GPU</dt>
                <dd className="truncate text-[var(--md-on-surface)]">{stats.gpu.model}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--md-on-surface-variant)]">Driver</dt>
                <dd className="truncate text-[var(--md-on-surface)]">
                  {stats.gpu.hasDri ? stats.gpu.driDevices.join(', ') || '/dev/dri' : stats.gpu.driverVersion}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--md-on-surface-variant)]">RX Total</dt>
                <dd className="text-[var(--md-on-surface)]">{stats.network.rxTotalGb.toFixed(1)} GB</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--md-on-surface-variant)]">TX Total</dt>
                <dd className="text-[var(--md-on-surface)]">{stats.network.txTotalGb.toFixed(1)} GB</dd>
              </div>
            </dl>
          </div>

          <div className="liquid-glass space-y-1.5 p-3">
            <h2 className="px-1 text-[11px] font-semibold text-[var(--md-on-surface)]">Quick Actions</h2>
            {[
              { label: 'App Store', icon: Store, onClick: onOpenStore },
              { label: 'Files & Drives', icon: FolderOpen, onClick: onOpenFiles },
              { label: 'Host Terminal', icon: Terminal, onClick: onOpenTerminal },
              { label: 'Settings', icon: Settings, onClick: onOpenSettings },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className="liquid-glass-btn flex h-8 w-full items-center gap-2 px-2.5 text-[11px] font-medium cursor-pointer"
                >
                  <Icon size={12} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
