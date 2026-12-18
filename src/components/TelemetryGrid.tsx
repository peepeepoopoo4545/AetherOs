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
  if (level === 'moderate') return 'text-[#F2C97D]';
  return 'text-[#A6D5B0]';
}

function statusWord(level: HealthLevel): string {
  if (level === 'critical') return 'High';
  if (level === 'moderate') return 'Elevated';
  return 'Nominal';
}

function progressBarStyle(level: HealthLevel, percent: number) {
  const width = `${Math.min(100, Math.max(0, percent))}%`;
  if (level === 'critical') return { width, backgroundColor: '#FFB4AB' };
  if (level === 'moderate') return { width, backgroundColor: '#F2C97D' };
  return { width, backgroundColor: 'var(--md-primary)' };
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
      <article className="flex flex-col justify-between rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">CPU Load</p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--md-on-surface)]">
                {stats.cpu.loadPercent.toFixed(1)}%
              </span>
              <span className={`text-xs font-medium ${statusTextColor(cpuLevel)}`}>
                {statusWord(cpuLevel)}
              </span>
            </div>
          </div>
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{
              backgroundColor: 'var(--md-secondary-container)',
              color: 'var(--md-on-secondary-container)',
            }}
          >
            <Cpu size={18} aria-hidden="true" />
          </div>
        </div>

        {/* Material You Tonal Sparkline */}
        <div className="mt-4 flex h-8 items-end gap-1.5" aria-hidden="true">
          {stats.cpu.history.slice(-12).map((val, idx) => (
            <div
              key={idx}
              className="flex-1 rounded-full opacity-75"
              style={{
                height: `${Math.max(16, Math.min(100, val))}%`,
                backgroundColor: 'var(--md-primary)',
              }}
            />
          ))}
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-2 text-xs text-[var(--md-on-surface-variant)]">
          <span className="truncate">{stats.cpu.model}</span>
          <span className="font-mono tabular-nums shrink-0 text-[var(--md-on-surface)]">
            {stats.cpu.cores}T · {stats.cpu.temperatureC}°C
          </span>
        </div>
      </article>

      {/* Memory Card */}
      <article className="flex flex-col justify-between rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">Memory Usage</p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--md-on-surface)]">
                {stats.memory.usedGb.toFixed(1)}
                <span className="text-sm font-normal text-[var(--md-on-surface-variant)]">
                  {' '}
                  / {stats.memory.totalGb.toFixed(0)} GB
                </span>
              </span>
            </div>
          </div>
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{
              backgroundColor: 'var(--md-secondary-container)',
              color: 'var(--md-on-secondary-container)',
            }}
          >
            <MemoryStick size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--md-on-surface-variant)]">
            <span>Allocated</span>
            <span className="font-mono tabular-nums text-[var(--md-on-surface)]">
              {stats.memory.percent.toFixed(1)}%
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#282A30]">
            <div
              className="h-full rounded-full transition-[width] duration-200"
              style={progressBarStyle(ramLevel, stats.memory.percent)}
            />
          </div>
        </div>

        <div className="mt-3.5 flex items-center justify-between text-xs text-[var(--md-on-surface-variant)]">
          <span>Page Cache</span>
          <span className="font-mono tabular-nums text-[var(--md-on-surface)]">
            {stats.memory.cachedGb.toFixed(1)} GB
          </span>
        </div>
      </article>

      {/* Storage Pool Card */}
      <article className="flex flex-col justify-between rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">
              {stats.storage.poolName}
            </p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--md-on-surface)]">
                {stats.storage.usedTb.toFixed(2)}
                <span className="text-sm font-normal text-[var(--md-on-surface-variant)]">
                  {' '}
                  / {stats.storage.totalTb.toFixed(1)} TB
                </span>
              </span>
            </div>
          </div>
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{
              backgroundColor: 'var(--md-secondary-container)',
              color: 'var(--md-on-secondary-container)',
            }}
          >
            <HardDrive size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--md-on-surface-variant)]">
            <span className="font-mono">{stats.storage.mountPoint}</span>
            <span className="font-mono tabular-nums text-[var(--md-on-surface)]">
              {stats.storage.percent.toFixed(1)}%
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#282A30]">
            <div
              className="h-full rounded-full transition-[width] duration-200"
              style={progressBarStyle(diskLevel, stats.storage.percent)}
            />
          </div>
        </div>

        <div className="mt-3.5 flex items-center justify-between text-xs text-[var(--md-on-surface-variant)]">
          <span>Filesystem</span>
          <span className="font-mono text-[var(--md-on-surface)]">
            {stats.storage.filesystem.toUpperCase()} · Healthy
          </span>
        </div>
      </article>

      {/* GPU Telemetry Card */}
      <article className="flex flex-col justify-between rounded-3xl border border-[var(--md-outline-variant)] bg-[#1E1F25] p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">
              GPU Acceleration
            </p>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--md-on-surface)]">
                {stats.gpu.available ? `${stats.gpu.utilizationPercent}%` : 'N/A'}
              </span>
              {stats.gpu.available && (
                <span className={`font-mono text-xs tabular-nums ${statusTextColor(gpuLevel)}`}>
                  {stats.gpu.temperatureC}°C
                </span>
              )}
            </div>
          </div>
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{
              backgroundColor: 'var(--md-secondary-container)',
              color: 'var(--md-on-secondary-container)',
            }}
          >
            <Gauge size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--md-on-surface-variant)]">
            <span>{stats.gpu.vramTotalMb > 0 ? 'VRAM' : 'GPU Compute'}</span>
            <span className="font-mono tabular-nums text-[var(--md-on-surface)]">
              {stats.gpu.available
                ? formatVram(stats.gpu.vramUsedMb, stats.gpu.vramTotalMb)
                : 'CPU-only host'}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#282A30]">
            <div
              className="h-full rounded-full transition-[width] duration-200"
              style={{
                width: `${
                  stats.gpu.available
                    ? stats.gpu.vramTotalMb > 0
                      ? Math.max(4, vramPercent)
                      : Math.max(4, stats.gpu.utilizationPercent)
                    : 0
                }%`,
                backgroundColor: 'var(--md-tertiary)',
              }}
            />
          </div>
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-2 text-xs text-[var(--md-on-surface-variant)]">
          <span className="truncate">{stats.gpu.model}</span>
          <span className="font-mono shrink-0 text-[var(--md-on-surface)]">
            {stats.gpu.hasDri ? '/dev/dri' : stats.gpu.driverVersion}
          </span>
        </div>
      </article>
    </section>
  );
}
