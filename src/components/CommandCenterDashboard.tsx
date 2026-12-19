import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Cpu,
  FolderOpen,
  LayoutGrid,
  List,
  Plus,
  ScrollText,
  Search,
  Server,
  Settings,
  Store,
  Terminal,
  Zap,
} from 'lucide-react';
import { InstalledApp, SystemStats, SystemVersionInfo } from '../types/serverOs';
import { AppFilterMode } from './AppLauncherGrid';
import { AppIcon } from './AppIcon';
import { ContainerQuickActions } from './ContainerQuickActions';
import { TelemetryGrid } from './TelemetryGrid';
import {
  AppSortKey,
  computeFleetSummary,
  filterApps,
  formatContainerMemory,
  formatPortSummary,
  sortApps,
} from '../utils/appViewHelpers';
import { formatNetworkSpeed, formatUptime } from '../utils/telemetryFormat';

interface CommandCenterDashboardProps {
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

export function CommandCenterDashboard({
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
}: CommandCenterDashboardProps) {
  const [sortKey, setSortKey] = useState<AppSortKey>('status');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const fleet = computeFleetSummary(apps);
  const filteredApps = sortApps(
    filterApps(apps, searchQuery, filterMode),
    sortKey,
    sortKey === 'cpu' || sortKey === 'memory' ? 'desc' : 'asc',
  );

  const navItems: { key: AppFilterMode; label: string; count: number }[] = [
    { key: 'all', label: 'All Containers', count: fleet.total },
    { key: 'running', label: 'Running', count: fleet.running },
    { key: 'stopped', label: 'Stopped', count: fleet.stopped },
    { key: 'gpu', label: 'GPU Apps', count: fleet.gpuCount },
  ];

  const cpuSlice = stats.cpu.history.slice(-24);

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      {/* Persistent Desktop Operations Sidebar */}
      <aside
        aria-label="Operations Navigation"
        className="hidden w-[236px] shrink-0 space-y-4 lg:sticky lg:top-[68px] lg:block"
      >
        <div className="liquid-glass space-y-1 p-3">
          <p className="px-2.5 pb-1 text-[11px] font-medium text-[var(--md-on-surface-variant)]">
            Fleet Views
          </p>
          {navItems.map((item) => {
            const active = filterMode === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onFilterChange(item.key)}
                className={`flex w-full items-center justify-between rounded-[var(--ui-control-radius)] px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/[0.12] text-[var(--md-on-surface)]'
                    : 'text-[var(--md-on-surface-variant)] hover:bg-white/[0.06] hover:text-[var(--md-on-surface)]'
                }`}
              >
                <span>{item.label}</span>
                <span className="font-mono text-[11px] tabular-nums">{item.count}</span>
              </button>
            );
          })}
        </div>

        <div className="liquid-glass space-y-1 p-3">
          <p className="px-2.5 pb-1 text-[11px] font-medium text-[var(--md-on-surface-variant)]">
            Tools
          </p>
          {[
            { label: 'App Store', icon: Store, onClick: onOpenStore },
            { label: 'Files & Drives', icon: FolderOpen, onClick: onOpenFiles },
            { label: 'Host Terminal', icon: Terminal, onClick: onOpenTerminal },
            { label: 'Container Logs', icon: ScrollText, onClick: onOpenLogs },
            { label: 'Settings', icon: Settings, onClick: onOpenSettings },
            {
              label: versionInfo?.updateAvailable ? 'Update Available' : 'System Updates',
              icon: Cpu,
              onClick: onOpenUpdates,
            },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.label}
                type="button"
                onClick={tool.onClick}
                className="flex w-full items-center gap-2.5 rounded-[var(--ui-control-radius)] px-2.5 py-2 text-xs font-medium text-[var(--md-on-surface-variant)] transition-colors hover:bg-white/[0.06] hover:text-[var(--md-on-surface)] cursor-pointer"
              >
                <Icon size={14} aria-hidden="true" />
                <span className="truncate">{tool.label}</span>
              </button>
            );
          })}
        </div>

        <div className="liquid-glass space-y-2 p-3.5 text-xs">
          <div className="flex items-center gap-2 font-medium text-[var(--md-on-surface)]">
            <Server size={13} aria-hidden="true" />
            <span className="truncate">{stats.hostname}</span>
          </div>
          <dl className="space-y-1.5 font-mono text-[11px] tabular-nums">
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--md-on-surface-variant)]">OS</dt>
              <dd className="truncate text-[var(--md-on-surface)]">{stats.osName}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--md-on-surface-variant)]">IP</dt>
              <dd className="text-[var(--md-on-surface)]">{stats.ipAddress}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--md-on-surface-variant)]">Uptime</dt>
              <dd className="text-[var(--md-on-surface)]">{formatUptime(stats.uptimeSeconds)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--md-on-surface-variant)]">CPU</dt>
              <dd className="text-[var(--md-on-surface)]">{stats.cpu.cores} threads</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--md-on-surface-variant)]">RAM</dt>
              <dd className="text-[var(--md-on-surface)]">{stats.memory.totalGb.toFixed(0)} GB</dd>
            </div>
          </dl>
        </div>
      </aside>

      {/* Main Operations Viewport */}
      <div className="min-w-0 flex-1 space-y-5">
        <TelemetryGrid stats={stats} />

        {/* Live Load History & Top Workloads Split */}
        <section
          aria-label="Live Performance and Top Workloads"
          className="grid grid-cols-1 gap-4 xl:grid-cols-12"
        >
          <article className="liquid-glass p-4 xl:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold text-[var(--md-on-surface)]">
                  CPU History & Network Throughput
                </h2>
                <p className="text-[11px] text-[var(--md-on-surface-variant)]">
                  Interface {stats.network.iface || 'primary'} · Total RX{' '}
                  <span className="font-mono tabular-nums">{stats.network.rxTotalGb.toFixed(1)} GB</span>
                  {' · '}TX{' '}
                  <span className="font-mono tabular-nums">{stats.network.txTotalGb.toFixed(1)} GB</span>
                </p>
              </div>
              <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                <span className="inline-flex items-center gap-1 text-[var(--md-on-surface)]">
                  <ArrowDown size={12} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
                  {formatNetworkSpeed(stats.network.rxMbps)}
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--md-on-surface)]">
                  <ArrowUp size={12} style={{ color: 'var(--md-tertiary)' }} aria-hidden="true" />
                  {formatNetworkSpeed(stats.network.txMbps)}
                </span>
              </div>
            </div>
            <div className="mt-4">
              {(() => {
                const points = cpuSlice.length >= 2 ? cpuSlice : [0, ...cpuSlice];
                const w = 520;
                const h = 88;
                const topPad = 6;
                const botPad = 6;
                const yMax = Math.max(50, Math.ceil(Math.max(...points) / 10) * 10 + 10);
                const coords = points.map((val, idx) => {
                  const x = (idx / Math.max(1, points.length - 1)) * w;
                  const y = topPad + (1 - Math.min(yMax, Math.max(0, val)) / yMax) * (h - topPad - botPad);
                  return { x, y };
                });
                const linePath = coords
                  .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                  .join(' ');
                const areaPath = `${linePath} L ${w} ${h - botPad} L 0 ${h - botPad} Z`;
                const last = coords[coords.length - 1];
                return (
                  <div className="relative flex items-stretch gap-2">
                    <div className="flex flex-col justify-between py-1 font-mono text-[10px] tabular-nums text-[var(--md-on-surface-variant)]">
                      <span>{yMax}%</span>
                      <span>{Math.round(yMax / 2)}%</span>
                      <span>0%</span>
                    </div>
                    <svg
                      viewBox={`0 0 ${w} ${h}`}
                      preserveAspectRatio="none"
                      className="h-[88px] w-full overflow-visible"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id="cmdCpuArea" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--md-primary)" stopOpacity="0.34" />
                          <stop offset="100%" stopColor="var(--md-primary)" stopOpacity="0.02" />
                        </linearGradient>
                      </defs>
                      {[topPad, h / 2, h - botPad].map((gy, idx) => (
                        <line
                          key={idx}
                          x1="0"
                          x2={w}
                          y1={gy}
                          y2={gy}
                          stroke="rgba(255,255,255,0.08)"
                          strokeWidth="1"
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                      <path d={areaPath} fill="url(#cmdCpuArea)" />
                      <path
                        d={linePath}
                        fill="none"
                        stroke="var(--md-primary)"
                        strokeWidth="2"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                      <circle
                        cx={last.x}
                        cy={last.y}
                        r="3"
                        fill="var(--md-primary)"
                      />
                    </svg>
                  </div>
                );
              })()}
            </div>
          </article>

          <article className="liquid-glass p-4 xl:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-[var(--md-on-surface)]">
                Top Active Services
              </h2>
              <span className="font-mono text-[11px] tabular-nums text-[var(--md-on-surface-variant)]">
                {fleet.totalCpuPercent.toFixed(1)}% · {formatContainerMemory(fleet.totalMemoryMb)}
              </span>
            </div>
            {fleet.topActive.length === 0 ? (
              <p className="mt-6 text-center text-xs text-[var(--md-on-surface-variant)]">
                No running containers reported
              </p>
            ) : (
              <div className="mt-3 divide-y divide-white/[0.08]">
                {fleet.topActive.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => onSelectApp(app)}
                    className="flex w-full items-center justify-between gap-3 py-2 text-left text-xs hover:bg-white/[0.04] cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <AppIcon slug={app.slug} category={app.category} size="sm" />
                      <span className="truncate font-medium text-[var(--md-on-surface)]">
                        {app.name}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--md-on-surface-variant)] shrink-0">
                      {(app.cpuPercent || 0).toFixed(1)}% · {formatContainerMemory(app.memoryMb)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </article>
        </section>

        {/* Container Operations Section */}
        <section aria-label="Installed Applications" className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h1 className="font-display text-base font-semibold text-[var(--md-on-surface)]">
              Container Fleet ({filteredApps.length})
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-48 sm:flex-none">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--md-on-surface-variant)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Filter..."
                  aria-label="Filter installed containers"
                  className="liquid-glass-input h-8.5 w-full pl-8 pr-3 text-xs text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]"
                />
              </div>

              <label className="sr-only" htmlFor="command-sort-select">
                Sort containers
              </label>
              <select
                id="command-sort-select"
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as AppSortKey)}
                className="liquid-glass-input h-8.5 px-2.5 text-xs text-[var(--md-on-surface)] cursor-pointer"
              >
                <option value="status" className="bg-[#0e131c] text-white">Status</option>
                <option value="name" className="bg-[#0e131c] text-white">Name</option>
                <option value="cpu" className="bg-[#0e131c] text-white">CPU</option>
                <option value="memory" className="bg-[#0e131c] text-white">Memory</option>
                <option value="port" className="bg-[#0e131c] text-white">Port</option>
              </select>

              <div className="liquid-glass flex items-center gap-0.5 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                  aria-pressed={viewMode === 'grid'}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-[4px] cursor-pointer ${
                    viewMode === 'grid' ? 'bg-white/15 text-white' : 'text-[var(--md-on-surface-variant)]'
                  }`}
                >
                  <LayoutGrid size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="List view"
                  aria-pressed={viewMode === 'list'}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-[4px] cursor-pointer ${
                    viewMode === 'list' ? 'bg-white/15 text-white' : 'text-[var(--md-on-surface-variant)]'
                  }`}
                >
                  <List size={13} aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                onClick={onOpenStore}
                className="liquid-glass-accent-btn inline-flex h-8.5 items-center gap-1.5 px-3 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Plus size={13} aria-hidden="true" />
                <span>Deploy</span>
              </button>
            </div>
          </div>

          {filteredApps.length === 0 ? (
            <div className="liquid-glass py-12 text-center text-xs text-[var(--md-on-surface-variant)]">
              <p>No containers match your current view.</p>
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onFilterChange('all');
                }}
                className="liquid-glass-btn mt-3 px-3.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                Show All Containers
              </button>
            </div>
          ) : viewMode === 'list' ? (
            <div className="liquid-glass overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="border-b border-white/10 text-[11px] text-[var(--md-on-surface-variant)]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Service</th>
                    <th className="px-4 py-2.5 font-medium">State</th>
                    <th className="px-4 py-2.5 font-medium">Ports</th>
                    <th className="px-4 py-2.5 font-medium text-right">CPU</th>
                    <th className="px-4 py-2.5 font-medium text-right">RAM</th>
                    <th className="px-4 py-2.5 font-medium text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.08]">
                  {filteredApps.map((app) => (
                    <tr key={app.id} data-testid={`app-card-${app.slug}`} className="hover:bg-white/[0.03]">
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
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredApps.map((app) => {
                const isRunning = app.status === 'running';
                return (
                  <article
                    key={app.id}
                    data-testid={`app-card-${app.slug}`}
                    className="liquid-glass flex flex-col justify-between gap-3 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <AppIcon slug={app.slug} category={app.category} size="md" />
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-sm font-semibold text-[var(--md-on-surface)]">
                            {app.name}
                          </h3>
                          <p className="truncate font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                            {app.image}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--md-on-surface-variant)] shrink-0">
                        {app.gpuEnabled && <Zap size={10} className="text-[var(--md-primary)]" aria-hidden="true" />}
                        <span>{isRunning ? 'Running' : 'Stopped'}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-[var(--md-on-surface-variant)]">
                        <span>{formatPortSummary(app)}</span>
                        <span>·</span>
                        <span>{isRunning ? `${(app.cpuPercent || 0).toFixed(1)}%` : '—'}</span>
                        <span>·</span>
                        <span>{isRunning ? formatContainerMemory(app.memoryMb) : '—'}</span>
                      </div>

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
    </div>
  );
}
