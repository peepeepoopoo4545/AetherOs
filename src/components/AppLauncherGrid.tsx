import { ExternalLink, Plus, Search, SlidersHorizontal, Zap } from 'lucide-react';
import { InstalledApp } from '../types/serverOs';
import { AppIcon } from './AppIcon';

export type AppFilterMode = 'all' | 'running' | 'stopped' | 'gpu';

function isHiddenSystemContainer(app: InstalledApp): boolean {
  const tokens = [app.slug, app.name, app.id]
    .filter(Boolean)
    .map((v) => v.toLowerCase().replace(/^\//, ''));
  return tokens.some(
    (t) => t === 'aetheros-cloudflared' || t.includes('aetheros-cloudflared'),
  );
}

interface AppLauncherGridProps {
  apps: InstalledApp[];
  searchQuery: string;
  filterMode: AppFilterMode;
  onSearchChange: (q: string) => void;
  onFilterChange: (mode: AppFilterMode) => void;
  onSelectApp: (app: InstalledApp) => void;
  onOpenStore: () => void;
  onOpenWebUiPreview: (app: InstalledApp) => void;
  isMockMode: boolean;
}

export function AppLauncherGrid({
  apps,
  searchQuery,
  filterMode,
  onSearchChange,
  onFilterChange,
  onSelectApp,
  onOpenStore,
  onOpenWebUiPreview,
  isMockMode,
}: AppLauncherGridProps) {
  const visibleApps = apps.filter((app) => !isHiddenSystemContainer(app));

  const filteredApps = visibleApps.filter((app) => {
    const matchesSearch =
      !searchQuery.trim() ||
      app.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      app.image.toLowerCase().includes(searchQuery.toLowerCase()) ||
      app.category.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;
    if (filterMode === 'running') return app.status === 'running';
    if (filterMode === 'stopped') return app.status === 'stopped';
    if (filterMode === 'gpu') return app.gpuEnabled;
    return true;
  });

  const runningCount = visibleApps.filter((a) => a.status === 'running').length;
  const gpuCount = visibleApps.filter((a) => a.gpuEnabled).length;

  return (
    <section aria-label="Installed Applications" className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-white">
            Apps & Services
          </h1>
          <p className="mt-0.5 text-xs text-[var(--md-on-surface-variant)]">
            <span className="font-mono tabular-nums text-white/95">{runningCount}</span> running
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums text-white/95">{visibleApps.length}</span>{' '}
            {visibleApps.length === 1 ? 'app' : 'apps'}
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums text-white/95">{gpuCount}</span> GPU accelerated
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Field */}
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/60"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter containers..."
              aria-label="Filter installed containers"
              className="liquid-glass-input h-10 w-full pl-10 pr-4 text-xs text-white placeholder:text-white/50"
            />
          </div>

          {/* Adaptive Segmented Filter Group */}
          <div
            role="group"
            aria-label="Filter containers by state"
            className="liquid-glass ui-segmented-group flex items-center gap-1 rounded-full p-1"
          >
            {(
              [
                ['all', 'All'],
                ['running', 'Running'],
                ['stopped', 'Stopped'],
                ['gpu', 'GPU'],
              ] as const
            ).map(([key, label]) => {
              const active = filterMode === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onFilterChange(key)}
                  className={`px-3 py-1.5 text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'liquid-glass-accent-btn font-semibold'
                      : 'rounded-full text-white/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenStore}
            className="liquid-glass-accent-btn inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus size={15} aria-hidden="true" />
            <span>App Store</span>
          </button>
        </div>
      </div>

      {/* App Grid */}
      {filteredApps.length === 0 ? (
        <div className="liquid-glass flex flex-col items-center justify-center px-6 py-12 text-center">
          <p className="text-sm font-medium text-white">
            {visibleApps.length === 0
              ? 'No applications installed yet'
              : 'No containers match your current filter'}
          </p>
          <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
            {visibleApps.length === 0
              ? 'Browse the App Store to deploy self-hosted containers with one click.'
              : 'Clear your search query or install a self-hosted service from the App Store.'}
          </p>
          <div className="mt-4 flex items-center gap-3">
            {visibleApps.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onFilterChange('all');
                }}
                className="liquid-glass-btn px-4 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={onOpenStore}
              className="liquid-glass-accent-btn px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Browse App Store
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredApps.map((app) => {
            const isRunning = app.status === 'running';
            return (
              <article
                key={app.id}
                data-testid={`app-card-${app.slug}`}
                className="liquid-glass liquid-glass-specular liquid-glass-interactive flex flex-col justify-between p-5"
              >
                <div className="relative">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <AppIcon slug={app.slug} category={app.category} size="md" />
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-base font-semibold text-white">
                          {app.name}
                        </h2>
                        <p className="truncate text-xs text-[var(--md-on-surface-variant)]">
                          {app.category}
                          {app.webPort ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono tabular-nums">:{app.webPort}</span>
                            </>
                          ) : null}
                          {app.gpuEnabled ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span
                                title="GPU hardware passthrough enabled"
                                className="inline-flex items-center gap-1 font-medium text-[var(--md-primary)]"
                              >
                                <Zap size={10} aria-hidden="true" />
                                GPU
                              </span>
                            </>
                          ) : null}
                          {app.serviceCount && app.serviceCount > 1 ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span
                                title={`${app.serviceCount} services grouped in this stack`}
                                className="tabular-nums"
                              >
                                {app.serviceCount} services
                              </span>
                            </>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 shrink-0">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isRunning
                            ? 'ui-status-pulse-dot bg-[#9DE6B0] shadow-[0_0_8px_rgba(157,230,176,0.75)]'
                            : 'bg-[#FFABA2] shadow-[0_0_8px_rgba(255,171,162,0.55)]'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{isRunning ? 'Running' : 'Stopped'}</span>
                    </span>
                  </div>

                  <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
                    {app.description}
                  </p>
                </div>

                <div className="relative mt-4 flex items-center justify-between gap-3 border-t border-white/12 pt-3.5">
                  <span className="truncate font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                    {app.uptime}
                  </span>

                  <div className="flex items-center gap-2 shrink-0">
                    {app.webUrl && /^https?:\/\//i.test(app.webUrl) && isRunning && (
                      isMockMode ? (
                        <button
                          type="button"
                          onClick={() => onOpenWebUiPreview(app)}
                          className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap cursor-pointer"
                          aria-label={`Open ${app.name} Web UI`}
                        >
                          <span>Open UI</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </button>
                      ) : (
                        <a
                          href={app.webUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="liquid-glass-btn inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap"
                          aria-label={`Open ${app.name} Web UI`}
                        >
                          <span>Open UI</span>
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectApp(app)}
                      className="liquid-glass-accent-btn inline-flex h-8 items-center gap-1.5 px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
                      aria-label={`Manage ${app.name}`}
                    >
                      <SlidersHorizontal size={12} aria-hidden="true" />
                      <span>Manage</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
