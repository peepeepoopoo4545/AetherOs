import { InstalledApp } from '../types/serverOs';
import type { AppFilterMode } from '../components/AppLauncherGrid';

export type AppSortKey = 'name' | 'status' | 'port' | 'cpu' | 'memory';
export type SortDirection = 'asc' | 'desc';

export interface FleetSummary {
  total: number;
  running: number;
  stopped: number;
  gpuCount: number;
  totalCpuPercent: number;
  totalMemoryMb: number;
  topActive: InstalledApp[];
}

export function isHiddenSystemContainer(app: InstalledApp): boolean {
  const tokens = [app.slug, app.name, app.id]
    .filter(Boolean)
    .map((v) => v.toLowerCase().replace(/^\//, ''));
  return tokens.some(
    (t) => t === 'aetheros-cloudflared' || t.includes('aetheros-cloudflared'),
  );
}

export function getVisibleApps(apps: InstalledApp[]): InstalledApp[] {
  return apps.filter((app) => !isHiddenSystemContainer(app));
}

export function filterApps(
  apps: InstalledApp[],
  searchQuery: string,
  filterMode: AppFilterMode,
): InstalledApp[] {
  const q = searchQuery.trim().toLowerCase();
  return getVisibleApps(apps).filter((app) => {
    const matchesSearch =
      !q ||
      app.name.toLowerCase().includes(q) ||
      app.image.toLowerCase().includes(q) ||
      app.category.toLowerCase().includes(q) ||
      (app.webPort ? String(app.webPort).includes(q) : false);

    if (!matchesSearch) return false;
    if (filterMode === 'running') return app.status === 'running';
    if (filterMode === 'stopped') return app.status === 'stopped';
    if (filterMode === 'gpu') return app.gpuEnabled;
    return true;
  });
}

function statusRank(status: InstalledApp['status']): number {
  if (status === 'running') return 0;
  if (status === 'restarting') return 1;
  if (status === 'error') return 2;
  return 3;
}

export function sortApps(
  apps: InstalledApp[],
  sortKey: AppSortKey,
  direction: SortDirection = 'asc',
): InstalledApp[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...apps].sort((a, b) => {
    let cmp = 0;
    if (sortKey === 'name') {
      cmp = a.name.localeCompare(b.name);
    } else if (sortKey === 'status') {
      cmp = statusRank(a.status) - statusRank(b.status) || a.name.localeCompare(b.name);
    } else if (sortKey === 'port') {
      const pa = a.webPort ?? 999999;
      const pb = b.webPort ?? 999999;
      cmp = pa - pb || a.name.localeCompare(b.name);
    } else if (sortKey === 'cpu') {
      cmp = (a.cpuPercent || 0) - (b.cpuPercent || 0) || a.name.localeCompare(b.name);
    } else if (sortKey === 'memory') {
      cmp = (a.memoryMb || 0) - (b.memoryMb || 0) || a.name.localeCompare(b.name);
    }
    return cmp * factor;
  });
}

export function computeFleetSummary(apps: InstalledApp[]): FleetSummary {
  const visible = getVisibleApps(apps);
  const runningApps = visible.filter((a) => a.status === 'running');
  const stoppedCount = visible.filter((a) => a.status === 'stopped').length;
  const gpuCount = visible.filter((a) => a.gpuEnabled).length;
  const totalCpuPercent = Number(
    runningApps.reduce((sum, app) => sum + (Number(app.cpuPercent) || 0), 0).toFixed(1),
  );
  const totalMemoryMb = Math.round(
    runningApps.reduce((sum, app) => sum + (Number(app.memoryMb) || 0), 0),
  );
  const topActive = [...runningApps]
    .sort((a, b) => (b.cpuPercent || 0) - (a.cpuPercent || 0) || (b.memoryMb || 0) - (a.memoryMb || 0))
    .slice(0, 3);

  return {
    total: visible.length,
    running: runningApps.length,
    stopped: stoppedCount,
    gpuCount,
    totalCpuPercent,
    totalMemoryMb,
    topActive,
  };
}

export function formatContainerMemory(memoryMb: number): string {
  const safe = Math.max(0, Number(memoryMb) || 0);
  if (safe >= 1024) {
    return `${(safe / 1024).toFixed(1)} GB`;
  }
  return `${Math.round(safe)} MB`;
}

export function formatPortSummary(app: InstalledApp): string {
  if (app.ports && app.ports.length > 0) {
    const first = app.ports[0];
    const extra = app.ports.length > 1 ? ` +${app.ports.length - 1}` : '';
    return `${first.hostPort}:${first.containerPort}${extra}`;
  }
  return app.webPort ? `:${app.webPort}` : '—';
}
