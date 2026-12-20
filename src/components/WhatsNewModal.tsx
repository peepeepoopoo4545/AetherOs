import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Server,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  ChangelogCategory,
  CURRENT_APP_VERSION,
  RELEASE_NOTES,
  ReleaseNote,
} from '../data/changelog';
import {
  getReleasesSince,
  normalizeVersion,
} from '../utils/releaseNotes';

interface WhatsNewModalProps {
  isOpen: boolean;
  appVersion?: string;
  previousVersion?: string;
  justUpdated?: boolean;
  updatedAt?: string;
  onDismiss: (acknowledgedVersion: string) => void;
  onOpenUpdatesSettings?: () => void;
}

type FilterKey = 'all' | ChangelogCategory;

const CATEGORY_META: Record<
  ChangelogCategory,
  { label: string; shortLabel: string; icon: typeof Sparkles; colorClass: string; bgClass: string }
> = {
  feature: {
    label: 'New Features',
    shortLabel: 'New',
    icon: Sparkles,
    colorClass: 'text-[var(--md-primary)]',
    bgClass: 'border-[var(--md-primary)]/30 bg-[var(--md-primary-container)]/35',
  },
  improvement: {
    label: 'Improvements',
    shortLabel: 'Improved',
    icon: Zap,
    colorClass: 'text-[#A6D5B0]',
    bgClass: 'border-[#A6D5B0]/25 bg-[#1B3324]/55',
  },
  fix: {
    label: 'Bug Fixes',
    shortLabel: 'Fixed',
    icon: Wrench,
    colorClass: 'text-[#F5C58B]',
    bgClass: 'border-[#F5C58B]/25 bg-[#3A2D1A]/55',
  },
  security: {
    label: 'Security',
    shortLabel: 'Security',
    icon: ShieldCheck,
    colorClass: 'text-[#B4C8FF]',
    bgClass: 'border-[#B4C8FF]/25 bg-[#1E2A4A]/55',
  },
};

const FILTER_OPTIONS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All Changes' },
  { key: 'feature', label: 'New' },
  { key: 'improvement', label: 'Improved' },
  { key: 'fix', label: 'Fixed' },
  { key: 'security', label: 'Security' },
];

export function WhatsNewModal({
  isOpen,
  appVersion,
  previousVersion,
  justUpdated = false,
  updatedAt,
  onDismiss,
  onOpenUpdatesSettings,
}: WhatsNewModalProps) {
  const effectiveVersion = normalizeVersion(appVersion) || CURRENT_APP_VERSION;
  const [selectedVersion, setSelectedVersion] = useState<string>(effectiveVersion);
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all');

  useEffect(() => {
    if (!isOpen) return;
    const match = RELEASE_NOTES.find((r) => normalizeVersion(r.version) === effectiveVersion);
    setSelectedVersion(match ? match.version : RELEASE_NOTES[0].version);
    setActiveFilter('all');
  }, [isOpen, effectiveVersion]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismiss(effectiveVersion);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, effectiveVersion, onDismiss]);

  const newlyInstalledVersions = useMemo(() => {
    if (!justUpdated) return new Set<string>();
    const list = getReleasesSince(previousVersion, effectiveVersion, RELEASE_NOTES);
    return new Set(list.map((r) => r.version));
  }, [justUpdated, previousVersion, effectiveVersion]);

  const selectedRelease: ReleaseNote = useMemo(() => {
    return (
      RELEASE_NOTES.find((r) => r.version === selectedVersion) ||
      RELEASE_NOTES[0]
    );
  }, [selectedVersion]);

  const categoryCounts = useMemo(() => {
    const counts: Record<FilterKey, number> = {
      all: selectedRelease.entries.length,
      feature: 0,
      improvement: 0,
      fix: 0,
      security: 0,
    };
    for (const entry of selectedRelease.entries) {
      counts[entry.category] += 1;
    }
    return counts;
  }, [selectedRelease]);

  const visibleEntries = useMemo(() => {
    if (activeFilter === 'all') return selectedRelease.entries;
    return selectedRelease.entries.filter((entry) => entry.category === activeFilter);
  }, [selectedRelease, activeFilter]);

  if (!isOpen) return null;

  const isSelectedCurrent = normalizeVersion(selectedRelease.version) === effectiveVersion;
  const formattedUpdatedAt = updatedAt
    ? new Date(updatedAt).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '';

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-[#05080f]/68 p-3 sm:p-5 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`What's New in AetherOS v${effectiveVersion}`}
    >
      <div className="liquid-glass-sheet flex h-[86vh] max-h-[780px] w-full max-w-4xl flex-col overflow-hidden rounded-3xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.12] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-semibold tracking-tight text-white sm:text-xl">
                  What&rsquo;s New in AetherOS
                </h2>
                <span className="rounded-lg bg-[var(--md-primary)]/18 px-2 py-0.5 font-mono text-xs font-semibold text-[var(--md-primary)]">
                  v{effectiveVersion}
                </span>
                {justUpdated && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#A6D5B0]/30 bg-[#1B3324]/70 px-2 py-0.5 text-[11px] font-medium text-[#C2F1CB]">
                    {previousVersion ? (
                      <>
                        <span>v{normalizeVersion(previousVersion)}</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        <span>v{effectiveVersion}</span>
                      </>
                    ) : (
                      <span>Server Updated</span>
                    )}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#A6A8B3]">
                {justUpdated
                  ? `Your Ubuntu server finished updating${formattedUpdatedAt ? ` on ${formattedUpdatedAt}` : ''}. Here is what changed.`
                  : 'Browse release notes, new features, improvements, and fixes across AetherOS versions.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDismiss(effectiveVersion)}
            aria-label="Close release notes"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] text-[#C4C6D0] transition hover:bg-white/[0.16] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Version Sidebar (desktop) / Pills (mobile) */}
          <nav
            aria-label="Release versions"
            className="flex shrink-0 gap-2 overflow-x-auto border-b border-white/[0.1] p-3 md:w-56 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r md:p-4"
          >
            <p className="hidden px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8C8F9C] md:block">
              Release History
            </p>
            {RELEASE_NOTES.map((release) => {
              const isActive = release.version === selectedRelease.version;
              const isCurrent = normalizeVersion(release.version) === effectiveVersion;
              const isNewInUpgrade = newlyInstalledVersions.has(release.version);
              return (
                <button
                  key={release.version}
                  type="button"
                  onClick={() => {
                    setSelectedVersion(release.version);
                    setActiveFilter('all');
                  }}
                  aria-current={isActive ? 'true' : undefined}
                  className={`flex shrink-0 flex-col items-start rounded-2xl border px-3.5 py-2.5 text-left transition-colors duration-100 cursor-pointer md:w-full ${
                    isActive
                      ? 'border-[var(--md-primary)]/55 bg-[var(--md-primary-container)]/45 text-white'
                      : 'border-white/[0.08] bg-white/[0.03] text-[#C4C6D0] hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold">v{release.version}</span>
                    {isNewInUpgrade ? (
                      <span className="rounded-md bg-[#1B3324]/85 px-1.5 py-0.5 text-[10px] font-semibold text-[#A6D5B0]">
                        Updated
                      </span>
                    ) : isCurrent ? (
                      <span className="rounded-md bg-white/[0.12] px-1.5 py-0.5 text-[10px] font-medium text-[#E4E2E6]">
                        Current
                      </span>
                    ) : null}
                  </div>
                  <span className="mt-1 hidden text-[11px] text-[#9E9FA8] md:block">
                    {release.codename} · {release.releaseDate}
                  </span>
                </button>
              );
            })}

            <div className="mt-auto hidden rounded-2xl border border-white/[0.1] bg-white/[0.04] p-3 text-[11px] text-[#9E9FA8] md:block">
              <div className="flex items-center gap-1.5 font-medium text-[#D5D7E0]">
                <Server className="h-3.5 w-3.5 text-[var(--md-primary)]" aria-hidden="true" />
                <span>Ubuntu Server OS</span>
              </div>
              <p className="mt-1 leading-relaxed">
                This screen opens once automatically after each AetherOS update via the updater or{' '}
                <code className="font-mono text-[10px] text-[#E4E2E6]">install.sh</code>.
              </p>
            </div>
          </nav>

          {/* Main Release Content */}
          <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
            <div key={selectedRelease.version} className="ui-tab-panel-in">
            {/* Release Hero Summary */}
            <div className="rounded-2xl border border-white/[0.12] bg-white/[0.045] p-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#9E9FA8]">
                <span className="font-mono font-semibold text-[var(--md-primary)]">
                  Release v{selectedRelease.version} ({selectedRelease.codename})
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  {selectedRelease.releaseDate}
                </span>
                {isSelectedCurrent && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#A6D5B0]">Installed</span>
                  </>
                )}
              </div>

              <h3 className="mt-2 font-display text-lg font-semibold text-white sm:text-xl">
                {selectedRelease.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#C4C6D0] sm:text-sm">
                {selectedRelease.summary}
              </p>

              {/* Key Highlights */}
              {selectedRelease.highlights.length > 0 && (
                <div className="mt-4 grid grid-cols-1 gap-2 border-t border-white/[0.1] pt-4 sm:grid-cols-2">
                  {selectedRelease.highlights.map((item) => (
                    <div key={item} className="flex items-start gap-2 text-xs text-[#E4E2E6]">
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A6D5B0]"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Category Filter Bar */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9E9FA8]">
                Detailed Changelog
              </h4>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter changelog entries">
                {FILTER_OPTIONS.map((opt) => {
                  const count = categoryCounts[opt.key];
                  if (opt.key !== 'all' && count === 0) return null;
                  const active = activeFilter === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setActiveFilter(opt.key)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                        active
                          ? 'border-[var(--md-primary)]/45 bg-[var(--md-primary-container)]/45 text-white'
                          : 'border-white/[0.1] bg-white/[0.04] text-[#B4B6C2] hover:bg-white/[0.1] hover:text-white'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span className="font-mono text-[10px] opacity-75">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Changelog Entries */}
            <div className="mt-3 space-y-2.5">
              {visibleEntries.map((entry) => {
                const meta = CATEGORY_META[entry.category];
                const Icon = meta.icon;
                return (
                  <article
                    key={`${selectedRelease.version}-${activeFilter}-${entry.title}`}
                    className="ui-list-item-in flex items-start gap-3.5 rounded-2xl border border-white/[0.1] bg-white/[0.035] p-4 transition hover:bg-white/[0.06]"
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${meta.bgClass} ${meta.colorClass}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h5 className="text-sm font-semibold text-white">{entry.title}</h5>
                        <span className={`text-[10px] font-semibold uppercase tracking-wide ${meta.colorClass}`}>
                          {meta.shortLabel}
                        </span>
                        {entry.tag &&
                          entry.tag.toLowerCase() !== meta.shortLabel.toLowerCase() &&
                          entry.tag.toLowerCase() !== meta.label.toLowerCase() && (
                          <span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-medium text-[#C4C6D0]">
                            {entry.tag}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#B8BAC6]">
                        {entry.description}
                      </p>
                    </div>
                  </article>
                );
              })}

              {visibleEntries.length === 0 && (
                <div className="rounded-2xl border border-white/[0.1] bg-white/[0.03] px-4 py-8 text-center text-xs text-[#9E9FA8]">
                  No entries in this category for v{selectedRelease.version}.
                </div>
              )}
            </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.12] px-5 py-3.5 sm:px-6">
          <div className="text-xs text-[#9E9FA8]">
            Running <span className="font-mono font-semibold text-[#E4E2E6]">AetherOS v{effectiveVersion}</span>
          </div>
          <div className="flex items-center gap-2">
            {onOpenUpdatesSettings && (
              <button
                type="button"
                onClick={() => {
                  onDismiss(effectiveVersion);
                  onOpenUpdatesSettings();
                }}
                className="rounded-xl border border-white/[0.14] bg-white/[0.07] px-4 py-2 text-xs font-medium text-[#E4E2E6] transition hover:bg-white/[0.14] cursor-pointer"
              >
                Update Settings
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(effectiveVersion)}
              className="rounded-xl bg-[var(--md-primary)] px-5 py-2 text-xs font-semibold text-[var(--md-on-primary)] transition hover:opacity-90 cursor-pointer"
            >
              {justUpdated ? 'Awesome, continue' : 'Done'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
