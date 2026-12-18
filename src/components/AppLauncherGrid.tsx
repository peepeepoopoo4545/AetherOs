import { ExternalLink, FolderOpen, Plus, Search, SlidersHorizontal, Zap } from 'lucide-react';
import { InstalledApp } from '../types/serverOs';
import { AppIcon } from './AppIcon';

export type AppFilterMode = 'all' | 'running' | 'stopped' | 'gpu';

interface AppLauncherGridProps {
  apps: InstalledApp[];
  searchQuery: string;
  filterMode: AppFilterMode;
  onSearchChange: (q: string) => void;
  onFilterChange: (mode: AppFilterMode) => void;
  onSelectApp: (app: InstalledApp) => void;
  onOpenStore: () => void;
  onOpenFiles: () => void;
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
  onOpenFiles,
  onOpenWebUiPreview,
  isMockMode,
}: AppLauncherGridProps) {
  const filteredApps = apps.filter((app) => {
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

  const runningCount = apps.filter((a) => a.status === 'running').length;
  const gpuCount = apps.filter((a) => a.gpuEnabled).length;

  return (
    <section aria-label="Installed Applications" className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-[var(--md-on-surface)]">
            Apps & Services
          </h1>
          <p className="mt-0.5 text-xs text-[var(--md-on-surface-variant)]">
            <span className="font-mono tabular-nums text-[var(--md-on-surface)]">
              {runningCount}
            </span>{' '}
            running
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums text-[var(--md-on-surface)]">
              {apps.length}
            </span>{' '}
            containers
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums text-[var(--md-on-surface)]">{gpuCount}</span>{' '}
            GPU accelerated
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Pill */}
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--md-on-surface-variant)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter containers..."
              aria-label="Filter installed containers"
              className="h-10 w-full rounded-full border border-[var(--md-outline-variant)] bg-[#1E1F25] pl-10 pr-4 text-xs text-[var(--md-on-surface)] placeholder:text-[#8E9099] focus:border-[var(--md-primary)] focus:outline-none"
            />
          </div>

          {/* Material 3 Segmented Button Pill */}
          <div
            role="group"
            aria-label="Filter containers by state"
            className="flex items-center gap-1 rounded-full border border-[var(--md-outline-variant)] bg-[#1E1F25] p-1"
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
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--md-primary-container)',
                          color: 'var(--md-on-primary-container)',
                        }
                      : undefined
                  }
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? ''
                      : 'text-[var(--md-on-surface-variant)] hover:bg-[#282A30] hover:text-[var(--md-on-surface)]'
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
            style={{
              backgroundColor: 'var(--md-primary)',
              color: 'var(--md-on-primary)',
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Plus size={15} aria-hidden="true" />
            <span>App Store</span>
          </button>
        </div>
      </div>

      {/* App Grid */}
      {filteredApps.length === 0 && filterMode !== 'all' ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] px-6 py-12 text-center">
          <p className="text-sm font-medium text-[var(--md-on-surface)]">
            No containers match your current filter
          </p>
          <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
            Clear your search query or install a self-hosted service from the App Store.
          </p>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onFilterChange('all');
              }}
              className="rounded-full bg-[#282A30] px-4 py-2 text-xs font-medium text-[var(--md-on-surface)] hover:bg-[#33353C] whitespace-nowrap"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={onOpenStore}
              style={{
                backgroundColor: 'var(--md-primary)',
                color: 'var(--md-on-primary)',
              }}
              className="rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              Browse App Store
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Built-in Material You System App Tile: Files & Drives (visible under All or matching search) */}
          {filterMode === 'all' &&
            (!searchQuery.trim() ||
              'files drives storage explorer'.includes(searchQuery.toLowerCase())) && (
              <article
                data-testid="app-card-files"
                className="flex flex-col justify-between rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-5 transition-colors hover:bg-[#23252C]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                        style={{
                          backgroundColor: 'var(--md-primary-container)',
                          color: 'var(--md-on-primary-container)',
                        }}
                        aria-hidden="true"
                      >
                        <FolderOpen size={20} strokeWidth={1.8} />
                      </div>
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-base font-semibold text-[var(--md-on-surface)]">
                          Files & Drives
                        </h2>
                        <p className="truncate text-xs text-[var(--md-on-surface-variant)]">
                          System Storage · Host FS
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A6D5B0] shrink-0">
                      <span className="h-2 w-2 rounded-full bg-[#A6D5B0]" aria-hidden="true" />
                      <span>Ready</span>
                    </span>
                  </div>

                  <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
                    Browse mounted pools, upload or download files, manage folders, and mount/unmount physical block devices.
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--md-outline-variant)] pt-3.5">
                  <span className="truncate font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                    / · /mnt/pool · lsblk
                  </span>
                  <button
                    type="button"
                    onClick={onOpenFiles}
                    style={{
                      backgroundColor: 'var(--md-primary-container)',
                      color: 'var(--md-on-primary-container)',
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-opacity hover:opacity-90 whitespace-nowrap"
                    aria-label="Open Files & Drives Explorer"
                  >
                    <span>Open Files</span>
                  </button>
                </div>
              </article>
            )}

          {filteredApps.map((app) => {
            const isRunning = app.status === 'running';
            return (
              <article
                key={app.id}
                data-testid={`app-card-${app.slug}`}
                className="flex flex-col justify-between rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-5 transition-colors hover:bg-[#23252C]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <AppIcon slug={app.slug} category={app.category} size="md" />
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-base font-semibold text-[var(--md-on-surface)]">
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
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {app.gpuEnabled && (
                        <span
                          title="GPU hardware passthrough enabled"
                          style={{
                            backgroundColor: 'var(--md-secondary-container)',
                            color: 'var(--md-on-secondary-container)',
                          }}
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-medium"
                        >
                          <Zap size={10} aria-hidden="true" />
                          <span>GPU</span>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--md-on-surface-variant)]">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            isRunning ? 'bg-[#A6D5B0]' : 'bg-[#FFB4AB]'
                          }`}
                          aria-hidden="true"
                        />
                        <span>{isRunning ? 'Running' : 'Stopped'}</span>
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[var(--md-on-surface-variant)]">
                    {app.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--md-outline-variant)] pt-3.5">
                  <span className="truncate font-mono text-[11px] text-[var(--md-on-surface-variant)]">
                    {app.uptime}
                  </span>

                  <div className="flex items-center gap-2 shrink-0">
                    {app.webUrl && /^https?:\/\//i.test(app.webUrl) && isRunning && (
                      isMockMode ? (
                        <button
                          type="button"
                          onClick={() => onOpenWebUiPreview(app)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#282A30] px-3 text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[#33353C] whitespace-nowrap"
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
                          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#282A30] px-3 text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[#33353C] whitespace-nowrap"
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
                      style={{
                        backgroundColor: 'var(--md-primary-container)',
                        color: 'var(--md-on-primary-container)',
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-opacity hover:opacity-90 whitespace-nowrap"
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
