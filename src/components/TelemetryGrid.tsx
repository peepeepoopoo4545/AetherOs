import { Cpu, Gauge, HardDrive, MemoryStick } from 'lucide-react';
import { SystemStats } from '../types/serverOs';
import {
  classifyTemperature,
  classifyUtilization,
  formatVram,
  HealthLevel,
} from '../utils/telemetryFormat';

interface TelemetryGridProps {
  stats: SystemStats;
}

function statusTextColor(level: HealthLevel): string {
  if (level === 'critical') return 'text-[#FFB4AB]';
  if (level === 'moderate') return 'text-[#F8D486]';
  return 'text-[#9DE6B0]';
}

function statusWord(level: HealthLevel): string {
  if (level === 'critical') return 'High';
  if (level === 'moderate') return 'Elevated';
  return 'Nominal';
}

function progressBarStyle(level: HealthLevel, percent: number) {
  const width = `${Math.min(100, Math.max(0, percent))}%`;
  if (level === 'critical') {
    return {
      width,
      background: 'linear-gradient(90deg, rgba(255,130,120,0.85), rgba(255,190,180,0.95))',
      boxShadow: '0 0 12px rgba(255, 130, 120, 0.45)',
    };
  }
  if (level === 'moderate') {
    return {
      width,
      background: 'linear-gradient(90deg, rgba(242,196,104,0.85), rgba(255,224,158,0.95))',
      boxShadow: '0 0 12px rgba(242, 196, 104, 0.42)',
    };
  }
  return {
    width,
    background:
      'linear-gradient(90deg, rgba(var(--lg-accent-rgb), 0.72), rgba(var(--lg-accent-secondary-rgb), 0.96))',
    boxShadow: '0 0 14px rgba(var(--lg-accent-rgb), 0.45)',
  };
}

export function TelemetryGrid({ stats }: TelemetryGridProps) {
  const cpuLevel = classifyUtilization(stats.cpu.loadPercent);
  const ramLevel = classifyUtilization(stats.memory.percent);
  const diskLevel = classifyUtilization(stats.storage.percent);
  const gpuLevel = stats.gpu.available
    ? classifyTemperature(stats.gpu.temperatureC)
    : ('nominal' as HealthLevel);

  const vramPercent =
    stats.gpu.vramTotalMb > 0
      ? Math.min(100, Math.round((stats.gpu.vramUsedMb / stats.gpu.vramTotalMb) * 100))
      : 0;

  return (
    <section
      aria-label="Live Host Telemetry"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* CPU Card */}
      <article className="liquid-glass liquid-glass-specular flex flex-col justify-between p-5">
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">CPU Load</p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-white">
                {stats.cpu.loadPercent.toFixed(1)}%
              </span>
              <span className={`text-xs font-medium ${statusTextColor(cpuLevel)}`}>
                {statusWord(cpuLevel)}
              </span>
            </div>
          </div>
          <div className="liquid-glass-icon-well flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white">
            <Cpu size={18} aria-hidden="true" />
          </div>
        </div>

        {/* Optical Sparkline */}
        <div className="relative mt-4 flex h-9 items-end gap-1.5" aria-hidden="true">
          {(() => {
            const slice = stats.cpu.history.slice(-12);
            const maxVal = Math.max(40, ...slice);
            const minVal = Math.min(...slice, 0);
            const span = Math.max(12, maxVal - minVal);
            return slice.map((val, idx) => {
              const normalized = 22 + ((val - minVal) / span) * 76;
              return (
                <div
                  key={idx}
                  className="mx-auto w-2.5 rounded-t-[4px] rounded-b-[2px] transition-[height] duration-200 sm:w-full sm:max-w-[12px]"
                  style={{
                    height: `${Math.max(20, Math.min(100, normalized))}%`,
                    background:
                      'linear-gradient(180deg, rgba(var(--lg-accent-secondary-rgb), 0.92), rgba(var(--lg-accent-rgb), 0.48))',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4)',
                  }}
                />
              );
            });
          })()}
        </div>

        <div className="relative mt-3.5 flex items-center justify-between gap-2 text-xs text-[var(--md-on-surface-variant)]">
          <span className="truncate">{stats.cpu.model}</span>
          <span className="font-mono tabular-nums shrink-0 text-white/90">
            {stats.cpu.cores}T · {stats.cpu.temperatureC}°C
          </span>
        </div>
      </article>

      {/* Memory Card */}
      <article className="liquid-glass liquid-glass-specular flex flex-col justify-between p-5">
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">Memory Usage</p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-white">
                {stats.memory.usedGb.toFixed(1)}
                <span className="text-sm font-normal text-[var(--md-on-surface-variant)]">
                  {' '}
                  / {stats.memory.totalGb.toFixed(0)} GB
                </span>
              </span>
            </div>
          </div>
          <div className="liquid-glass-icon-well flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white">
            <MemoryStick size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="relative mt-4">
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--md-on-surface-variant)]">
            <span>Allocated</span>
            <span className="font-mono tabular-nums text-white/90">
              {stats.memory.percent.toFixed(1)}%
            </span>
          </div>
          <div className="liquid-glass-meter-track h-2.5 w-full overflow-hidden">
            <div
              className="liquid-glass-meter-fill h-full transition-[width] duration-200"
              style={progressBarStyle(ramLevel, stats.memory.percent)}
            />
          </div>
        </div>

        <div className="relative mt-3.5 flex items-center justify-between text-xs text-[var(--md-on-surface-variant)]">
          <span>Page Cache</span>
          <span className="font-mono tabular-nums text-white/90">
            {stats.memory.cachedGb.toFixed(1)} GB
          </span>
        </div>
      </article>

      {/* Storage Pool Card */}
      <article className="liquid-glass liquid-glass-specular flex flex-col justify-between p-5">
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">
              {stats.storage.poolName}
            </p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-white">
                {stats.storage.usedTb.toFixed(2)}
                <span className="text-sm font-normal text-[var(--md-on-surface-variant)]">
                  {' '}
                  / {stats.storage.totalTb.toFixed(1)} TB
                </span>
              </span>
            </div>
          </div>
          <div className="liquid-glass-icon-well flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white">
            <HardDrive size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="relative mt-4">
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--md-on-surface-variant)]">
            <span className="font-mono">{stats.storage.mountPoint}</span>
            <span className="font-mono tabular-nums text-white/90">
              {stats.storage.percent.toFixed(1)}%
            </span>
          </div>
          <div className="liquid-glass-meter-track h-2.5 w-full overflow-hidden">
            <div
              className="liquid-glass-meter-fill h-full transition-[width] duration-200"
              style={progressBarStyle(diskLevel, stats.storage.percent)}
            />
          </div>
        </div>

        <div className="relative mt-3.5 flex items-center justify-between text-xs text-[var(--md-on-surface-variant)]">
          <span>Filesystem</span>
          <span className="font-mono text-white/90">
            {stats.storage.filesystem.toUpperCase()} · Healthy
          </span>
        </div>
      </article>

      {/* GPU Telemetry Card */}
      <article className="liquid-glass liquid-glass-specular flex flex-col justify-between p-5">
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">
              GPU Acceleration
            </p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-white">
                {stats.gpu.available ? `${stats.gpu.utilizationPercent}%` : 'N/A'}
              </span>
              {stats.gpu.available && (
                <span className={`font-mono text-xs tabular-nums ${statusTextColor(gpuLevel)}`}>
                  {stats.gpu.temperatureC}°C
                </span>
              )}
            </div>
          </div>
          <div className="liquid-glass-icon-well flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white">
            <Gauge size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="relative mt-4">
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--md-on-surface-variant)]">
            <span>{stats.gpu.vramTotalMb > 0 ? 'VRAM' : 'GPU Compute'}</span>
            <span className="font-mono tabular-nums text-white/90">
              {stats.gpu.available
                ? formatVram(stats.gpu.vramUsedMb, stats.gpu.vramTotalMb)
                : 'CPU-only host'}
            </span>
          </div>
          <div className="liquid-glass-meter-track h-2.5 w-full overflow-hidden">
            <div
              className="liquid-glass-meter-fill h-full transition-[width] duration-200"
              style={{
                width: `${
                  stats.gpu.available
                    ? stats.gpu.vramTotalMb > 0
                      ? Math.max(4, vramPercent)
                      : Math.max(4, stats.gpu.utilizationPercent)
                    : 0
                }%`,
                background:
                  'linear-gradient(90deg, rgba(var(--lg-accent-secondary-rgb), 0.72), var(--md-tertiary))',
              }}
            />
          </div>
        </div>

        <div className="relative mt-3.5 flex items-center justify-between gap-2 text-xs text-[var(--md-on-surface-variant)]">
          <span className="truncate">{stats.gpu.model}</span>
          <span className="font-mono shrink-0 text-white/90">
            {stats.gpu.hasDri ? '/dev/dri' : stats.gpu.driverVersion}
          </span>
        </div>
      </article>
    </section>
  );
}
