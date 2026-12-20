import {
  ChevronDown,
  Cpu,
  LayoutTemplate,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CURRENT_APP_VERSION } from '../../data/changelog';
import { UI_STYLE_LIST } from '../../theme/uiStyles';
import { SystemStats, UiStyleKey } from '../../types/serverOs';

interface TopBarProps {
  stats: SystemStats;
  appVersion: string;
  uiStyle: UiStyleKey;
  editMode: boolean;
  onOpenSpotlight: () => void;
  onToggleEditMode: () => void;
  onChangeUiStyle: (next: UiStyleKey) => void;
}

export function TopBar({
  stats,
  appVersion,
  uiStyle,
  editMode,
  onOpenSpotlight,
  onToggleEditMode,
  onChangeUiStyle,
}: TopBarProps) {
  const [clock, setClock] = useState(() => new Date());
  const [styleOpen, setStyleOpen] = useState(false);
  const styleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!styleOpen) return;
    const onClick = (e: MouseEvent) => {
      if (styleRef.current && !styleRef.current.contains(e.target as Node)) {
        setStyleOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [styleOpen]);

  const timeStr = clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <header className="fixed left-2.5 right-2.5 top-2 z-[9980] flex h-10 items-center justify-between gap-2 rounded-full border border-white/[0.16] bg-[#0b101d]/72 px-3 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.75)] backdrop-blur-2xl">
      {/* Left: Hostname & Version */}
      <div className="flex min-w-0 items-center gap-2">
        <span className="font-display text-xs font-semibold tracking-tight text-white whitespace-nowrap">
          AetherOS
        </span>
        <span className="rounded-md bg-[var(--md-primary-container)]/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--md-on-primary-container)]">
          V{appVersion || CURRENT_APP_VERSION}
        </span>
        <span className="hidden truncate text-[11px] text-white/70 sm:inline">
          {stats.hostname}
        </span>
      </div>

      {/* Center: Telemetry Pills & Spotlight Trigger */}
      <div className="flex items-center gap-1.5">
        <div className="hidden items-center gap-1.5 font-mono text-[10px] tabular-nums text-white/85 lg:flex">
          <span className="rounded-full border border-white/[0.1] bg-white/[0.06] px-2 py-0.5">
            CPU {Math.round(stats.cpu.loadPercent)}%
          </span>
          <span className="rounded-full border border-white/[0.1] bg-white/[0.06] px-2 py-0.5">
            RAM {Math.round(stats.memory.percent)}%
          </span>
          {stats.gpu.available && (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.06] px-2 py-0.5 text-[#9DE6B0]">
              <Cpu size={10} aria-hidden="true" />
              GPU {Math.round(stats.gpu.utilizationPercent)}%
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenSpotlight}
          data-testid="desktop-spotlight-trigger"
          className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.07] px-2.5 text-[11px] text-white/85 transition hover:bg-white/[0.14] cursor-pointer"
        >
          <Search size={11} aria-hidden="true" />
          <span className="hidden sm:inline">Search</span>
          <kbd className="hidden rounded bg-black/30 px-1 py-0.5 font-mono text-[9px] text-white/65 md:inline">
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Right: Customize Desktop, UI Style Switcher & Clock */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleEditMode}
          aria-pressed={editMode}
          data-testid="desktop-customize-toggle"
          className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition cursor-pointer ${
            editMode
              ? 'border-[var(--md-primary)] bg-[var(--md-primary)] text-[var(--md-on-primary)]'
              : 'border-white/[0.14] bg-white/[0.06] text-white/85 hover:bg-white/[0.14]'
          }`}
        >
          <SlidersHorizontal size={11} aria-hidden="true" />
          <span className="hidden md:inline">Customize Desktop</span>
        </button>

        <div ref={styleRef} className="relative">
          <button
            type="button"
            onClick={() => setStyleOpen((p) => !p)}
            data-testid="desktop-style-switcher"
            className="inline-flex h-7 items-center gap-1 rounded-full border border-white/[0.14] bg-white/[0.06] px-2.5 text-[11px] font-medium text-white/85 transition hover:bg-white/[0.14] cursor-pointer"
          >
            <LayoutTemplate size={11} aria-hidden="true" />
            <span className="hidden sm:inline">UI Style</span>
            <ChevronDown size={11} aria-hidden="true" />
          </button>
          {styleOpen && (
            <div
              role="menu"
              aria-label="Switch UI Style"
              className="liquid-glass-popover absolute right-0 mt-2 max-h-80 w-60 overflow-y-auto rounded-2xl p-1.5"
            >
              {UI_STYLE_LIST.map((style) => {
                const active = style.key === uiStyle;
                return (
                  <button
                    key={style.key}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setStyleOpen(false);
                      onChangeUiStyle(style.key);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition cursor-pointer ${
                      active
                        ? 'bg-[var(--md-primary-container)]/50 font-semibold text-white'
                        : 'text-white/80 hover:bg-white/[0.1]'
                    }`}
                  >
                    <span className="truncate">{style.label}</span>
                    <span className="shrink-0 text-[10px] text-white/55">{style.tierLabel}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <span className="hidden pl-1 font-mono text-[11px] tabular-nums text-white/80 sm:inline">
          {timeStr}
        </span>
      </div>
    </header>
  );
}
