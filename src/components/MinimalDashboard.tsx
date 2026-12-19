import { ExternalLink, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { InstalledApp, SystemStats } from '../types/serverOs';
import { AppFilterMode } from './AppLauncherGrid';
import { AppIcon } from './AppIcon';
import { filterApps, getVisibleApps } from '../utils/appViewHelpers';
import { formatUptime } from '../utils/telemetryFormat';

interface MinimalDashboardProps {
  variant: 'zen-minimal' | 'mono-list';
  stats: SystemStats;
  apps: InstalledApp[];
  searchQuery: string;
  filterMode: AppFilterMode;
  isMockMode: boolean;
  onSearchChange: (q: string) => void;
  onFilterChange: (mode: AppFilterMode) => void;
  onSelectApp: (app: InstalledApp) => void;
  onOpenStore: () => void;
  onOpenWebUiPreview: (app: InstalledApp) => void;
}

export function MinimalDashboard({
  variant,
  stats,
  apps,
  searchQuery,
  filterMode,
  isMockMode,
  onSearchChange,
  onFilterChange,
  onSelectApp,
  onOpenStore,
  onOpenWebUiPreview,
}: MinimalDashboardProps) {
  const visibleApps = getVisibleApps(apps);
  const filteredApps = filterApps(apps, searchQuery, filterMode);
  const runningCount = visibleApps.filter((a) => a.status === 'running').length;

  return (
    <div className={variant === 'mono-list' ? 'space-y-8' : 'space-y-6'}>
      {/* Quiet Single-Line System Metrics Strip */}
      <section
        aria-label="System Summary"
        className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-2 ${
          variant === 'mono-list'
            ? 'border-b border-white/10 pb-4'
            : 'liquid-glass px-5 py-3.5'
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--md-on-surface-variant)]">
          <span>
            CPU{' '}
            <strong className="font-mono font-medium tabular-nums text-[var(--md-on-surface)]">
              {stats.cpu.loadPercent.toFixed(0)}%
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            RAM{' '}
            <strong className="font-mono font-medium tabular-nums text-[var(--md-on-surface)]">
              {stats.memory.percent.toFixed(0)}%
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Disk{' '}
            <strong className="font-mono font-medium tabular-nums text-[var(--md-on-surface)]">
              {stats.storage.percent.toFixed(0)}%
            </strong>
          </span>
          {stats.gpu.available && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                GPU{' '}
                <strong className="font-mono font-medium tabular-nums text-[var(--md-on-surface)]">
                  {stats.gpu.utilizationPercent}%
                </strong>
              </span>
            </>
          )}
        </div>

        <div className="text-xs font-mono tabular-nums text-[var(--md-on-surface-variant)]">
          {runningCount} / {visibleApps.length} running
          <span aria-hidden="true"> · </span>
          Up {formatUptime(stats.uptimeSeconds)}
        </div>
      </section>

      {/* Quiet Toolbar */}
      <section aria-label="Installed Applications" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-lg font-semibold tracking-tight text-[var(--md-on-surface)]">
              Apps
            </h1>
            <div className="flex items-center gap-2 text-xs">
              {(
                [
                  ['all', 'All'],
                  ['running', 'Running'],
                  ['stopped', 'Stopped'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onFilterChange(key)}
                  className={`cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    filterMode === key
                      ? 'font-semibold text-[var(--md-on-surface)] underline underline-offset-4'
                      : 'text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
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
                placeholder="Search..."
                aria-label="Filter installed containers"
                className="liquid-glass-input h-9 w-full pl-9 pr-3 text-xs text-[var(--md-on-surface)] placeholder:text-[var(--md-on-surface-variant)]"
              />
            </div>

            <button
              type="button"
              onClick={onOpenStore}
              className="liquid-glass-accent-btn inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus size={14} aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* Empty State */}
        {filteredApps.length === 0 ? (
          <div className="border border-white/10 py-14 text-center rounded-[var(--ui-card-radius)]">
            <p className="text-sm text-[var(--md-on-surface)]">
              {visibleApps.length === 0 ? 'No apps installed' : 'No matching apps'}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              {visibleApps.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    onFilterChange('all');
                  }}
                  className="liquid-glass-btn px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Clear Filter
                </button>
              )}
              <button
                type="button"
                onClick={onOpenStore}
                className="liquid-glass-accent-btn px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Open App Store
              </button>
            </div>
          </div>
        ) : variant === 'mono-list' ? (
          /* Monolith Quiet — Pure Single-Row Index List */
          <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {filteredApps.map((app) => {
              const isRunning = app.status === 'running';
              const canOpen = Boolean(app.webUrl && /^https?:\/\//i.test(app.webUrl) && isRunning);
              return (
                <div
                  key={app.id}
                  data-testid={`app-card-${app.slug}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 px-1 transition-colors hover:bg-white/[0.025] sm:flex-nowrap"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <AppIcon slug={app.slug} category={app.category} size="sm" />
                    <span className="truncate text-sm font-medium text-[var(--md-on-surface)]">
                      {app.name}
                    </span>
                    <span className="hidden text-xs text-[var(--md-on-surface-variant)] sm:inline">
                      {app.webPort ? `:${app.webPort}` : ''}
                    </span>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <span className="text-xs text-[var(--md-on-surface-variant)]">
                      {isRunning ? 'Running' : 'Stopped'}
                    </span>

                    <div className="flex items-center gap-3">
                      {canOpen &&
                        (isMockMode ? (
                          <button
                            type="button"
                            onClick={() => onOpenWebUiPreview(app)}
                            className="inline-flex items-center gap-1 text-xs text-[var(--md-on-surface)] hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
                            aria-label={`Open ${app.name} Web UI`}
                          >
                            <span>Open</span>
                            <ExternalLink size={11} aria-hidden="true" />
                          </button>
                        ) : (
                          <a
                            href={app.webUrl || '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[var(--md-on-surface)] hover:underline underline-offset-4 whitespace-nowrap"
                            aria-label={`Open ${app.name} Web UI`}
                          >
                            <span>Open</span>
                            <ExternalLink size={11} aria-hidden="true" />
                          </a>
                        ))}
                      <button
                        type="button"
                        onClick={() => onSelectApp(app)}
                        className="text-xs text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)] whitespace-nowrap cursor-pointer"
                        aria-label={`Manage ${app.name}`}
                      >
                        Manage
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Zen Minimal — Clean Quiet Cards */
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredApps.map((app) => {
              const isRunning = app.status === 'running';
              const canOpen = Boolean(app.webUrl && /^https?:\/\//i.test(app.webUrl) && isRunning);
              return (
                <article
                  key={app.id}
                  data-testid={`app-card-${app.slug}`}
                  className="liquid-glass liquid-glass-interactive flex items-center justify-between gap-3 p-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <AppIcon slug={app.slug} category={app.category} size="md" />
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-sm font-semibold text-[var(--md-on-surface)]">
                        {app.name}
                      </h2>
                      <p className="truncate text-xs text-[var(--md-on-surface-variant)]">
                        {isRunning ? 'Running' : 'Stopped'}
                        {app.webPort ? ` · :${app.webPort}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {canOpen &&
                      (isMockMode ? (
                        <button
                          type="button"
                          onClick={() => onOpenWebUiPreview(app)}
                          aria-label={`Open ${app.name} Web UI`}
                          className="liquid-glass-btn inline-flex h-8 w-8 items-center justify-center p-0 cursor-pointer"
                        >
                          <ExternalLink size={13} aria-hidden="true" />
                        </button>
                      ) : (
                        <a
                          href={app.webUrl || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${app.name} Web UI`}
                          className="liquid-glass-btn inline-flex h-8 w-8 items-center justify-center p-0"
                        >
                          <ExternalLink size={13} aria-hidden="true" />
                        </a>
                      ))}
                    <button
                      type="button"
                      onClick={() => onSelectApp(app)}
                      aria-label={`Manage ${app.name}`}
                      className="liquid-glass-btn inline-flex h-8 w-8 items-center justify-center p-0 cursor-pointer"
                    >
                      <SlidersHorizontal size={13} aria-hidden="true" />
                    </button>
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
