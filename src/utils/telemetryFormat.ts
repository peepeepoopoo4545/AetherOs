export type HealthLevel = 'nominal' | 'moderate' | 'critical';

export function classifyUtilization(percent: number): HealthLevel {
  if (percent >= 85) return 'critical';
  if (percent >= 65) return 'moderate';
  return 'nominal';
}

export function classifyTemperature(tempC: number): HealthLevel {
  if (tempC >= 82) return 'critical';
  if (tempC >= 68) return 'moderate';
  return 'nominal';
}

export function formatUptime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function formatVram(usedMb: number, totalMb: number): string {
  if (totalMb <= 0) return 'Shared';
  const usedGb = (usedMb / 1024).toFixed(1);
  const totalGb = (totalMb / 1024).toFixed(1);
  return `${usedGb} / ${totalGb} GB`;
}

export function formatNetworkSpeed(mbps: number): string {
  if (mbps < 1) {
    return `${Math.round(mbps * 1000)} KB/s`;
  }
  return `${mbps.toFixed(1)} MB/s`;
}

export function buildHostWebUrl(hostnameOrIp: string, port: number | null): string | null {
  if (!port || port <= 0 || port > 65535) return null;
  const cleanHost = hostnameOrIp && hostnameOrIp.trim() ? hostnameOrIp.trim() : 'localhost';
  return `http://${cleanHost}:${port}`;
}
