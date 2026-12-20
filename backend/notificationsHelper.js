import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

export const ALERT_EVENT_KEYS = [
  'containerStopped',
  'highTemp',
  'lowDisk',
  'backupFailed',
  'updateAvailable',
];

export const DEFAULT_NOTIFICATION_SETTINGS = {
  enabled: true,
  endpoints: [],
  events: {
    containerStopped: true,
    highTemp: true,
    lowDisk: true,
    backupFailed: true,
    updateAvailable: true,
  },
  thresholds: {
    cpuTempC: 85,
    gpuTempC: 85,
    diskUsedPercent: 90,
  },
  history: [],
};

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) >>> 0) + ((parts[1] << 16) >>> 0) + ((parts[2] << 8) >>> 0) + parts[3];
}

function isInCidr(ipInt, baseStr, prefixLen) {
  const baseInt = ipv4ToInt(baseStr);
  if (ipInt === null || baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isBlockedIpAddress(rawIp, { allowPrivateLan = false } = {}) {
  let ip = String(rawIp || '').trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  const kind = net.isIP(ip);
  if (kind === 4) {
    const ipInt = ipv4ToInt(ip);
    // Always block cloud instance metadata and unspecified addresses
    if (isInCidr(ipInt, '169.254.0.0', 16)) return true;
    if (isInCidr(ipInt, '0.0.0.0', 8)) return true;
    if (isInCidr(ipInt, '100.64.0.0', 10) && !allowPrivateLan) return true;

    const isLoopback = isInCidr(ipInt, '127.0.0.0', 8);
    const isPrivate =
      isInCidr(ipInt, '10.0.0.0', 8) ||
      isInCidr(ipInt, '172.16.0.0', 12) ||
      isInCidr(ipInt, '192.168.0.0', 16);

    if (allowPrivateLan) return false;
    return isLoopback || isPrivate;
  }
  if (kind === 6) {
    if (ip === '::' || ip === '::1') return !allowPrivateLan;
    if (ip.startsWith('fe80:')) return true; // link-local always blocked
    if (ip.startsWith('fc') || ip.startsWith('fd')) return !allowPrivateLan;
    return false;
  }
  return false;
}

export function validateWebhookUrlSyntax(rawUrl, { allowPrivateLan = false } = {}) {
  const clean = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!clean) {
    throw new Error('Webhook endpoint URL is required.');
  }
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error('Webhook URL must be a valid http:// or https:// address.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Webhook URL must use http:// or https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Webhook URL must not embed credentials in the URL.');
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname) {
    throw new Error('Webhook URL must include a valid hostname.');
  }

  if (hostname === 'metadata.google.internal' || hostname === '169.254.169.254') {
    throw new Error('Cloud metadata addresses are not allowed for alert webhooks.');
  }

  if (!allowPrivateLan) {
    if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.localhost')) {
      throw new Error(
        'Local/private webhook targets are blocked by default. Enable "Allow Local LAN / ntfy" if targeting a home server.',
      );
    }
  }

  if (net.isIP(hostname) && isBlockedIpAddress(hostname, { allowPrivateLan })) {
    throw new Error(
      allowPrivateLan
        ? 'That IP address is reserved and cannot be used for alert webhooks.'
        : 'Private or loopback IP addresses are blocked by default. Enable "Allow Local LAN / ntfy" for local servers.',
    );
  }

  return parsed.toString();
}

export async function validateWebhookDestination(rawUrl, { allowPrivateLan = false } = {}) {
  const safeUrl = validateWebhookUrlSyntax(rawUrl, { allowPrivateLan });
  const parsed = new URL(safeUrl);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();

  if (!net.isIP(hostname)) {
    let records = [];
    try {
      records = await dns.lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new Error(`Could not resolve webhook hostname "${hostname}".`);
    }
    if (records.length === 0) {
      throw new Error(`Webhook hostname "${hostname}" did not resolve to an IP address.`);
    }
    for (const rec of records) {
      if (isBlockedIpAddress(rec.address, { allowPrivateLan })) {
        throw new Error(
          allowPrivateLan
            ? `Webhook hostname "${hostname}" resolved to a reserved address.`
            : `Webhook hostname "${hostname}" resolved to a private/loopback address. Enable "Allow Local LAN / ntfy" for local servers.`,
        );
      }
    }
  }

  return safeUrl;
}

export function createEndpointRecord({ name, url, format = 'json', allowPrivateLan = false }) {
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 64) : '';
  if (!cleanName) {
    throw new Error('Endpoint name is required.');
  }
  const safeFormat = format === 'ntfy' ? 'ntfy' : 'json';
  const safeUrl = validateWebhookUrlSyntax(url, { allowPrivateLan: Boolean(allowPrivateLan) });
  return {
    id: crypto.randomUUID(),
    name: cleanName,
    url: safeUrl,
    format: safeFormat,
    allowPrivateLan: Boolean(allowPrivateLan),
    createdAt: new Date().toISOString(),
  };
}

export function normalizeNotificationSettings(raw) {
  const base = structuredClone(DEFAULT_NOTIFICATION_SETTINGS);
  if (!raw || typeof raw !== 'object') return base;
  base.enabled = raw.enabled !== false;
  base.endpoints = Array.isArray(raw.endpoints)
    ? raw.endpoints
        .filter((e) => e && typeof e.id === 'string' && typeof e.url === 'string')
        .slice(0, 20)
    : [];
  if (raw.events && typeof raw.events === 'object') {
    for (const key of ALERT_EVENT_KEYS) {
      if (typeof raw.events[key] === 'boolean') {
        base.events[key] = raw.events[key];
      }
    }
  }
  if (raw.thresholds && typeof raw.thresholds === 'object') {
    const cpu = Number(raw.thresholds.cpuTempC);
    const gpu = Number(raw.thresholds.gpuTempC);
    const disk = Number(raw.thresholds.diskUsedPercent);
    if (Number.isFinite(cpu) && cpu >= 50 && cpu <= 110) base.thresholds.cpuTempC = Math.round(cpu);
    if (Number.isFinite(gpu) && gpu >= 50 && gpu <= 110) base.thresholds.gpuTempC = Math.round(gpu);
    if (Number.isFinite(disk) && disk >= 50 && disk <= 99) base.thresholds.diskUsedPercent = Math.round(disk);
  }
  base.history = Array.isArray(raw.history) ? raw.history.slice(0, 25) : [];
  return base;
}

export function formatAlertPayload({ event, title, message, severity = 'warning', hostname = 'AetherOS', version = '1.6.0', metadata = {} }) {
  return {
    source: 'AetherOS',
    version: String(version || '1.6.0'),
    hostname: String(hostname || 'AetherOS'),
    event: String(event || 'test'),
    severity: String(severity || 'info'),
    title: String(title || 'AetherOS Alert'),
    message: String(message || ''),
    timestamp: new Date().toISOString(),
    metadata: metadata && typeof metadata === 'object' ? metadata : {},
  };
}

export function createAlertCooldownTracker(cooldownMs = 15 * 60 * 1000) {
  const lastSent = new Map();
  return {
    shouldSend(key, nowMs = Date.now()) {
      if (lastSent.has(key) && nowMs - lastSent.get(key) < cooldownMs) return false;
      lastSent.set(key, nowMs);
      return true;
    },
    reset(key) {
      if (key) lastSent.delete(key);
      else lastSent.clear();
    },
  };
}
