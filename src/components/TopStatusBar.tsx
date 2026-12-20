import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpCircle,
  CheckCircle2,
  ChevronDown,
  Lock,
  Power,
  RotateCw,
  Settings,
  Sparkles,
} from 'lucide-react';
import { CURRENT_APP_VERSION } from '../data/changelog';
import { SystemStats, SystemVersionInfo } from '../types/serverOs';
import { formatNetworkSpeed, formatUptime } from '../utils/telemetryFormat';

interface TopStatusBarProps {
  stats: SystemStats;
  isMockMode: boolean;
  versionInfo: SystemVersionInfo | null;
  onRequestPowerAction: (action: 'reboot' | 'shutdown') => void;
  onOpenAuth: () => void;
  onOpenSettings: () => void;
  onOpenUpdates: () => void;
  onOpenWhatsNew: () => void;
  appVersion?: string;
  justUpdated?: boolean;
}

export function TopStatusBar({
  stats,
  isMockMode,
  versionInfo,
  onRequestPowerAction,
  onOpenAuth,
  onOpenSettings,
  onOpenUpdates,
  onOpenWhatsNew,
  appVersion,
  justUpdated,
}: TopStatusBarProps) {
  const [clock, setClock] = useState(() => new Date());
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const formattedTime = clock.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const formattedDate = clock.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const updateAvailable = Boolean(versionInfo?.updateAvailable);

  return (
    <header className="ui-header-shell sticky top-0 z-30">
      <div className="liquid-glass-bar mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-4 py-2 sm:px-5 lg:flex-nowrap lg:gap-4">
        {/* Zone 1: Brand & Host IP */}
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-display text-base font-semibold tracking-tight text-white whitespace-nowrap sm:text-lg">
              AetherOS
            </span>
            <span className="rounded-md bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] font-medium text-white/75 whitespace-nowrap">
              V{appVersion || CURRENT_APP_VERSION}
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--md-on-surface-variant)] whitespace-nowrap">
            <span className="font-medium text-white/90">{stats.hostname}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{stats.ipAddress}</span>
            <span aria-hidden="true" className="hidden 2xl:inline">
              ·
            </span>
            <span className="hidden 2xl:inline font-mono tabular-nums">
              Up {formatUptime(stats.uptimeSeconds)}
            </span>
          </div>
        </div>

        {/* Zone 2: Live System Clock & Network Throughput */}
        <div className="hidden md:flex items-center gap-4 text-xs text-[var(--md-on-surface-variant)] whitespace-nowrap">
          <div className="flex items-center gap-2">
            <span>{formattedDate}</span>
            <span className="font-mono tabular-nums font-medium text-white/95">
              {formattedTime}
            </span>
          </div>

          <span className="h-3.5 w-px bg-white/18" aria-hidden="true" />

          <div className="flex items-center gap-3.5 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-white/95">
              <ArrowDown size={13} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
              <span>{formatNetworkSpeed(stats.network.rxMbps)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-white/95">
              <ArrowUp size={13} style={{ color: 'var(--md-tertiary)' }} aria-hidden="true" />
              <span>{formatNetworkSpeed(stats.network.txMbps)}</span>
            </span>
          </div>

          {isMockMode && (
            <>
              <span className="h-3.5 w-px bg-white/18" aria-hidden="true" />
              <span className="text-white/75">Preview Mode</span>
            </>
          )}
        </div>

        {/* Zone 3: System Dropdown Menu & Update Status Pill */}
        <div className="flex items-center gap-2 shrink-0">
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="System menu"
              className="liquid-glass-btn inline-flex h-8.5 items-center gap-1.5 rounded-[var(--ui-control-radius)] px-3.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings size={14} aria-hidden="true" />
              <span className="hidden sm:inline">System</span>
              <ChevronDown
                size={13}
                aria-hidden="true"
                className={`transition-transform duration-150 ${menuOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="System actions"
                className="liquid-glass-popover absolute right-0 mt-2.5 w-48 overflow-hidden rounded-2xl p-1.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition-colors hover:bg-white/12 cursor-pointer"
                >
                  <Settings size={14} aria-hidden="true" className="text-white/70" />
                  <span>Settings</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenWhatsNew();
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition-colors hover:bg-white/12 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Sparkles size={14} aria-hidden="true" className="text-[var(--md-primary)]" />
                    <span>What&rsquo;s New</span>
                  </span>
                  <span className="font-mono text-[10px] text-white/60">
                    {justUpdated ? 'New' : appVersion ? `v${appVersion}` : ''}
                  </span>
                </button>

                {!isMockMode && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAuth();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition-colors hover:bg-white/12 cursor-pointer"
                  >
                    <Lock size={14} aria-hidden="true" className="text-white/70" />
                    <span>Session</span>
                  </button>
                )}

                <div className="my-1 h-px bg-white/14" role="separator" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onRequestPowerAction('reboot');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition-colors hover:bg-white/12 cursor-pointer"
                >
                  <RotateCw size={14} aria-hidden="true" className="text-white/70" />
                  <span>Reboot</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onRequestPowerAction('shutdown');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#FFDAD6] transition-colors hover:bg-[#ff6b6b]/20 cursor-pointer"
                >
                  <Power size={14} aria-hidden="true" />
                  <span>Shutdown</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenUpdates}
            className={`inline-flex h-8.5 items-center gap-1.5 rounded-[var(--ui-control-radius)] px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              updateAvailable
                ? 'liquid-glass-accent-btn'
                : 'liquid-glass-btn text-[#C7F7D2]'
            }`}
          >
            {updateAvailable ? (
              <>
                <ArrowUpCircle size={14} aria-hidden="true" />
                <span>Update Available</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={14} aria-hidden="true" className="text-[#9DE6B0]" />
                <span>Up to Date</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
