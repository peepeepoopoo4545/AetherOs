import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Lock, Power, RotateCw } from 'lucide-react';
import { MATERIAL_ACCENTS } from '../theme/materialYou';
import { MaterialAccentKey, SystemStats } from '../types/serverOs';
import { formatNetworkSpeed, formatUptime } from '../utils/telemetryFormat';

interface TopStatusBarProps {
  stats: SystemStats;
  isMockMode: boolean;
  accentKey: MaterialAccentKey;
  onChangeAccent: (key: MaterialAccentKey) => void;
  onRequestPowerAction: (action: 'reboot' | 'shutdown') => void;
  onOpenAuth: () => void;
}

const ACCENT_ORDER: MaterialAccentKey[] = ['lavender', 'sage', 'ocean', 'terracotta'];

export function TopStatusBar({
  stats,
  isMockMode,
  accentKey,
  onChangeAccent,
  onRequestPowerAction,
  onOpenAuth,
}: TopStatusBarProps) {
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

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

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--md-outline-variant)] bg-[#121318]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:flex-nowrap lg:gap-6">
        {/* Zone 1: Brand & Host IP */}
        <div className="flex shrink-0 items-center gap-3.5">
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
        <div className="hidden md:flex items-center gap-5 text-xs text-[var(--md-on-surface-variant)] whitespace-nowrap">
          <div className="flex items-center gap-2">
            <span>{formattedDate}</span>
            <span className="font-mono tabular-nums font-medium text-[var(--md-on-surface)]">
              {formattedTime}
            </span>
          </div>

          <span className="h-3.5 w-px bg-[var(--md-outline-variant)]" aria-hidden="true" />

          <div className="flex items-center gap-4 font-mono tabular-nums">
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

        {/* Zone 3: Material You Accent Picker + Power Controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          {/* Quick Material Accent Picker */}
          <div
            role="group"
            aria-label="Material You theme accent"
            className="hidden sm:flex items-center gap-1 rounded-full bg-[#1E1F25] p-1 border border-[var(--md-outline-variant)]"
          >
            {ACCENT_ORDER.map((key) => {
              const item = MATERIAL_ACCENTS[key];
              const active = accentKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onChangeAccent(key)}
                  aria-label={`Set theme accent to ${item.label}`}
                  aria-pressed={active}
                  title={item.label}
                  className={`flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]'
                      : 'text-[var(--md-on-surface-variant)] hover:bg-[#282A30] hover:text-[var(--md-on-surface)]'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.swatch }}
                    aria-hidden="true"
                  />
                  <span className="hidden xl:inline">{item.label.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>

          {!isMockMode && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#282A30] px-3.5 text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[#33353C] whitespace-nowrap shrink-0"
              aria-label="Manage admin session"
            >
              <Lock size={14} aria-hidden="true" />
              <span className="hidden sm:inline">Session</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onRequestPowerAction('reboot')}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#282A30] px-3.5 text-xs font-medium text-[var(--md-on-surface)] transition-colors hover:bg-[#33353C] whitespace-nowrap shrink-0"
            aria-label="Reboot server"
          >
            <RotateCw size={14} aria-hidden="true" />
            <span>Reboot</span>
          </button>

          <button
            type="button"
            onClick={() => onRequestPowerAction('shutdown')}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#3A2326] px-3.5 text-xs font-medium text-[#FFDAD6] transition-colors hover:bg-[#4D2D31] whitespace-nowrap shrink-0"
            aria-label="Shut down server"
          >
            <Power size={14} aria-hidden="true" />
            <span>Shutdown</span>
          </button>
        </div>
      </div>
    </header>
  );
}
