import crypto from 'node:crypto';
import fs from 'node:fs';

export const DEVICE_TOKEN_PREFIX = 'aether_dev_';
export const DEFAULT_TOUCH_THROTTLE_MS = 60 * 1000;
export const VALID_DEVICE_SCOPES = ['admin', 'readonly'];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function generateDeviceToken() {
  return `${DEVICE_TOKEN_PREFIX}${crypto.randomBytes(32).toString('base64url')}`;
}

export function hashDeviceToken(token) {
  if (typeof token !== 'string' || !token) return '';
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function sanitizeDeviceName(rawName) {
  const clean = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : '';
  if (!clean) {
    throw new Error('Device name is required.');
  }
  if (clean.length > 64) {
    throw new Error('Device name must be 64 characters or fewer.');
  }
  return clean;
}

export function sanitizeDeviceScope(rawScope, { strict = false } = {}) {
  if (rawScope === undefined || rawScope === null || String(rawScope).trim() === '') {
    return 'admin';
  }
  const clean = String(rawScope).trim().toLowerCase();
  if (VALID_DEVICE_SCOPES.includes(clean)) {
    return clean;
  }
  if (strict) {
    throw new Error('Device token scope must be "admin" or "readonly".');
  }
  return 'admin';
}

export function isReadOnlyAllowedRequest(method, pathname) {
  const upperMethod = String(method || 'GET').toUpperCase();
  if (upperMethod !== 'GET' && upperMethod !== 'HEAD' && upperMethod !== 'OPTIONS') {
    return false;
  }
  const rawPath = String(pathname || '').split('?')[0].replace(/\/+$/, '') || '/';
  if (
    rawPath === '/api/health' ||
    rawPath === '/api/auth/status' ||
    rawPath === '/api/auth/me' ||
    rawPath === '/api/mobile/summary' ||
    rawPath === '/api/stats' ||
    rawPath === '/api/apps' ||
    rawPath === '/api/drives' ||
    rawPath === '/api/system/version' ||
    rawPath === '/api/system/whats-new' ||
    rawPath === '/api/settings/folders'
  ) {
    return true;
  }
  if (/^\/api\/apps\/[^/]+\/logs$/.test(rawPath)) {
    return true;
  }
  return false;
}

export function isAllowedWsOrigin(origin, expectedHost) {
  // Native mobile clients (Android/iOS) omit the Origin header and authenticate via token.
  if (typeof origin !== 'string' || !origin.trim()) return true;
  const host = String(expectedHost || '').split(',')[0].trim().toLowerCase();
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

export function createDeviceRecord(name, nowIso = new Date().toISOString(), options = {}) {
  const safeName = sanitizeDeviceName(name);
  const scope = sanitizeDeviceScope(options?.scope, { strict: true });
  const plaintextToken = generateDeviceToken();
  const record = {
    id: crypto.randomUUID(),
    name: safeName,
    scope,
    tokenHash: hashDeviceToken(plaintextToken),
    createdAt: nowIso,
    lastUsedAt: null,
  };
  return { record, plaintextToken };
}

export function sanitizeDeviceRecord(record) {
  if (!record || typeof record !== 'object') return null;
  return {
    id: String(record.id || ''),
    name: String(record.name || ''),
    scope: sanitizeDeviceScope(record.scope, { strict: false }),
    createdAt: String(record.createdAt || ''),
    lastUsedAt: record.lastUsedAt ? String(record.lastUsedAt) : null,
  };
}

export function verifyDeviceToken(candidateToken, devices) {
  if (typeof candidateToken !== 'string' || candidateToken.length < 24) return null;
  if (!candidateToken.startsWith(DEVICE_TOKEN_PREFIX)) return null;
  if (!Array.isArray(devices) || devices.length === 0) return null;

  const candidateHex = hashDeviceToken(candidateToken);
  const candidateBuf = Buffer.from(candidateHex, 'hex');
  if (candidateBuf.length !== 32) return null;

  for (const record of devices) {
    if (!record || typeof record.tokenHash !== 'string' || record.tokenHash.length !== 64) {
      continue;
    }
    let storedBuf;
    try {
      storedBuf = Buffer.from(record.tokenHash, 'hex');
    } catch {
      continue;
    }
    if (storedBuf.length === 32 && crypto.timingSafeEqual(candidateBuf, storedBuf)) {
      return record;
    }
  }
  return null;
}

export function shouldTouchLastUsed(
  lastUsedAt,
  nowMs = Date.now(),
  throttleMs = DEFAULT_TOUCH_THROTTLE_MS,
) {
  if (!lastUsedAt) return true;
  const prevMs = Date.parse(String(lastUsedAt));
  if (!Number.isFinite(prevMs)) return true;
  return nowMs - prevMs >= throttleMs;
}

export function validatePairingUrl(rawUrl, { allowEmpty = true } = {}) {
  const clean = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!clean) {
    if (allowEmpty) return '';
    throw new Error('Server URL is required.');
  }
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error('Pairing URL must be a valid http:// or https:// address.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Pairing URL must use http:// or https://.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function buildPairingPayload({
  localUrl = '',
  remoteUrl = '',
  fallbackServerUrl = '',
  token,
  hostname,
  serverId = '',
  version = '1.6.3',
}) {
  const safeLocal = validatePairingUrl(localUrl, { allowEmpty: true });
  const safeRemote = validatePairingUrl(remoteUrl, { allowEmpty: true });
  const safeFallback = validatePairingUrl(fallbackServerUrl, { allowEmpty: true });
  const serverUrl = safeRemote || safeLocal || safeFallback;
  if (!serverUrl) {
    throw new Error('Provide at least one Local LAN URL or Remote Tunnel URL.');
  }
  if (typeof token !== 'string' || !token) {
    throw new Error('Device token is required to build pairing payload.');
  }
  return {
    serverUrl,
    localUrl: safeLocal || serverUrl,
    ...(safeRemote ? { remoteUrl: safeRemote } : { remoteUrl: '' }),
    token,
    name: String(hostname || 'AetherOS').trim() || 'AetherOS',
    serverId: String(serverId || '').trim(),
    version: String(version || '1.6.3'),
  };
}

export function createDeviceStore(filePath, { throttleMs = DEFAULT_TOUCH_THROTTLE_MS } = {}) {
  let devices = [];
  let serverId = '';
  let persistTimer = null;

  const persistNow = () => {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    const tmp = `${filePath}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, `${JSON.stringify({ serverId, devices }, null, 2)}\n`, { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, filePath);
  };

  const load = () => {
    let needsPersist = false;
    try {
      if (!fs.existsSync(filePath)) {
        devices = [];
        serverId = crypto.randomUUID();
        needsPersist = true;
      } else {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.serverId === 'string' && UUID_REGEX.test(parsed.serverId.trim())) {
          serverId = parsed.serverId.trim();
        } else {
          serverId = crypto.randomUUID();
          needsPersist = true;
        }
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.devices) ? parsed.devices : [];
        devices = list.filter(
          (d) =>
            d &&
            typeof d.id === 'string' &&
            typeof d.name === 'string' &&
            typeof d.tokenHash === 'string' &&
            d.tokenHash.length === 64,
        );
      }
    } catch {
      devices = [];
      if (!serverId) {
        serverId = crypto.randomUUID();
        needsPersist = true;
      }
    }
    if (needsPersist) {
      try {
        persistNow();
      } catch {
        // Ignore transient write errors on read-only filesystems
      }
    }
  };

  const persistSoon = () => {
    if (persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      try {
        persistNow();
      } catch {
        // Ignore transient write errors on read-only filesystems
      }
    }, 5000);
    if (typeof persistTimer.unref === 'function') persistTimer.unref();
  };

  load();

  return {
    getServerId() {
      return serverId;
    },
    list() {
      return devices.map(sanitizeDeviceRecord).filter(Boolean);
    },
    add(name, options = {}) {
      const { record, plaintextToken } = createDeviceRecord(name, new Date().toISOString(), options);
      devices = [record, ...devices];
      persistNow();
      return {
        device: sanitizeDeviceRecord(record),
        token: plaintextToken,
      };
    },
    verify(candidateToken, { touch = false } = {}) {
      const matched = verifyDeviceToken(candidateToken, devices);
      if (!matched) return null;
      if (touch) {
        const nowMs = Date.now();
        if (shouldTouchLastUsed(matched.lastUsedAt, nowMs, throttleMs)) {
          matched.lastUsedAt = new Date(nowMs).toISOString();
          persistSoon();
        }
      }
      return sanitizeDeviceRecord(matched);
    },
    revoke(id) {
      const targetId = typeof id === 'string' ? id.trim() : '';
      if (!targetId) return false;
      const before = devices.length;
      devices = devices.filter((d) => d.id !== targetId);
      if (devices.length === before) return false;
      persistNow();
      return true;
    },
    reload: load,
  };
}
