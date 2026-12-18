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
} from 'lucide-react';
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
}

export function TopStatusBar({
  stats,
  isMockMode,
  versionInfo,
  onRequestPowerAction,
  onOpenAuth,
  onOpenSettings,
  onOpenUpdates,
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
    <header className="sticky top-0 z-30 border-b border-[var(--md-outline-variant)] bg-[#121318]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-6 lg:flex-nowrap lg:gap-4">
        {/* Zone 1: Brand & Host IP */}
        <div className="flex min-w-0 items-center gap-3">
          <span className="font-display text-lg font-semibold tracking-tight text-[var(--md-on-surface)] whitespace-nowrap shrink-0">
            AetherOS
          </span>
          <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--md-on-surface-variant)] whitespace-nowrap">
            <span className="font-medium text-[var(--md-on-surface)]">{stats.hostname}</span>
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
            <span className="font-mono tabular-nums font-medium text-[var(--md-on-surface)]">
              {formattedTime}
            </span>
          </div>

          <span className="h-3.5 w-px bg-[var(--md-outline-variant)]" aria-hidden="true" />

          <div className="flex items-center gap-3.5 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-[var(--md-on-surface)]">
              <ArrowDown size={13} style={{ color: 'var(--md-primary)' }} aria-hidden="true" />
              <span>{formatNetworkSpeed(stats.network.rxMbps)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--md-on-surface)]">
              <ArrowUp size={13} style={{ color: 'var(--md-tertiary)' }} aria-hidden="true" />
              <span>{formatNetworkSpeed(stats.network.txMbps)}</span>
            </span>
          </div>

          {isMockMode && (
            <>
              <span className="h-3.5 w-px bg-[var(--md-outline-variant)]" aria-hidden="true" />
              <span>Preview Mode</span>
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
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--md-outline-variant)] bg-[#282A30] px-3.5 text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[#33353C] whitespace-nowrap shrink-0"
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
                className="absolute right-0 mt-2 w-48 overflow-hidden rounded-2xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-1.5 shadow-2xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[#282A30]"
                >
                  <Settings size={14} aria-hidden="true" className="text-[var(--md-on-surface-variant)]" />
                  <span>Settings</span>
                </button>

                {!isMockMode && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAuth();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[#282A30]"
                  >
                    <Lock size={14} aria-hidden="true" className="text-[var(--md-on-surface-variant)]" />
                    <span>Session</span>
                  </button>
                )}

                <div className="my-1 h-px bg-[var(--md-outline-variant)]" role="separator" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onRequestPowerAction('reboot');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[#282A30]"
                >
                  <RotateCw size={14} aria-hidden="true" className="text-[var(--md-on-surface-variant)]" />
                  <span>Reboot</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onRequestPowerAction('shutdown');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#FFDAD6] transition-colors hover:bg-[#3A2326]"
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
            style={
              updateAvailable
                ? {
                    backgroundColor: 'var(--md-primary-container)',
                    color: 'var(--md-on-primary-container)',
                  }
                : undefined
            }
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
              updateAvailable
                ? 'hover:opacity-90'
                : 'border border-[var(--md-outline-variant)] bg-[#1E1F25] text-[#C2F1CB] hover:bg-[#282A30]'
            }`}
          >
            {updateAvailable ? (
              <>
                <ArrowUpCircle size={14} aria-hidden="true" />
                <span>Update Available</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={14} aria-hidden="true" className="text-[#A6D5B0]" />
                <span>Up to Date</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
