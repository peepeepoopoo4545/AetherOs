import {
  AppWindow,
  CornerDownLeft,
  Search,
  Settings,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { filterSpotlightItems, SpotlightEntry } from '../../utils/desktopState';

export interface SpotlightActionItem extends SpotlightEntry {
  onSelect: () => void;
}

interface SpotlightModalProps {
  isOpen: boolean;
  items: SpotlightActionItem[];
  onClose: () => void;
}

const GROUP_META = {
  apps: { label: 'Apps & Open Windows', icon: AppWindow },
  actions: { label: 'One-Click Actions', icon: Zap },
  settings: { label: 'Settings Sections', icon: Settings },
} as const;

export function SpotlightModal({ isOpen, items, onClose }: SpotlightModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => filterSpotlightItems(items, query), [items, query]);

  const grouped = useMemo(() => {
    const order: ('apps' | 'actions' | 'settings')[] = ['apps', 'actions', 'settings'];
    return order
      .map((group) => ({
        group,
        entries: filtered.filter((item) => item.group === group),
      }))
      .filter((g) => g.entries.length > 0);
  }, [filtered]);

  const flatOrdered = useMemo(
    () => grouped.flatMap((g) => g.entries),
    [grouped],
  );

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (flatOrdered.length ? (prev + 1) % flatOrdered.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatOrdered.length ? (prev - 1 + flatOrdered.length) % flatOrdered.length : 0,
      );
      return;
    }
    if (e.key === 'Enter' && flatOrdered[activeIndex]) {
      e.preventDefault();
      const target = flatOrdered[activeIndex];
      onClose();
      target.onSelect();
    }
  };

  let runningIdx = -1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Spotlight Command Bar"
      className="fixed inset-0 z-[10020] flex items-start justify-center bg-black/50 px-4 pt-[14vh] backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ui-spotlight-in w-full max-w-xl overflow-hidden rounded-3xl border border-white/[0.2] bg-[#0e1424]/92 shadow-[0_32px_90px_-18px_rgba(0,0,0,0.9)] backdrop-blur-2xl">
        <div className="flex items-center gap-3 border-b border-white/[0.12] px-5 py-4">
          <Search size={18} className="shrink-0 text-[var(--md-primary)]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search apps, open windows, actions, or settings..."
            className="w-full bg-transparent text-sm text-white placeholder:text-white/45 focus:outline-none"
          />
          <kbd className="rounded-md bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-white/60">
            ESC
          </kbd>
        </div>

        <div className="max-h-[52vh] overflow-y-auto p-2.5">
          {grouped.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#9E9FA8]">
              No matching apps, actions, or settings found.
            </p>
          ) : (
            grouped.map(({ group, entries }) => {
              const meta = GROUP_META[group];
              const Icon = meta.icon;
              return (
                <div key={group} className="mb-3 last:mb-0">
                  <div className="flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9E9FA8]">
                    <Icon size={11} aria-hidden="true" />
                    <span>{meta.label}</span>
                  </div>
                  <div className="space-y-0.5">
                    {entries.map((entry) => {
                      runningIdx += 1;
                      const currentIdx = runningIdx;
                      const active = currentIdx === activeIndex;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(currentIdx)}
                          onClick={() => {
                            onClose();
                            entry.onSelect();
                          }}
                          className={`flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left transition cursor-pointer ${
                            active
                              ? 'bg-[var(--md-primary-container)]/55 text-white'
                              : 'text-white/85 hover:bg-white/[0.07]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold">{entry.title}</p>
                            <p className="truncate text-[11px] text-[#9E9FA8]">{entry.subtitle}</p>
                          </div>
                          {active && (
                            <CornerDownLeft size={13} className="shrink-0 text-white/75" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
