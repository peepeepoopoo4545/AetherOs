import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import Docker from 'dockerode';
import express from 'express';
import si from 'systeminformation';
import { WebSocketServer } from 'ws';
import {
  applyGpuPassthrough,
  applyPortsToCompose,
  createDockerLogDemuxer,
  demuxDockerLogs,
  detectGpuInCompose,
  detectVolumeOwnershipSpec,
  extractHostVolumePaths,
  groupContainersIntoApps,
  inferPrimaryComposeService,
  resolveSafeAppDir,
  sanitizeAppSlug,
  validateContainerId,
  validateTarEntries,
} from './composeHelper.js';
import {
  buildSafeMountPoint,
  isCanonicalPathStrictlyInside,
  isCriticalOrSymlinkProtected,
  isCriticalSystemPath,
  isPathStrictlyInside,
  isSystemMountProtected,
  normalizePosixPath,
  validateBlockDevicePath,
  validateSingleFileName,
} from './pathGuard.js';
import {
  assertDeviceSafeToWipe,
  buildFormatCommandPlan,
  validateFormatDevicePath,
  validateFormatFilesystem,
} from './driveFormat.js';
import {
  analyzeAptGpuInstallFailure,
  deriveNvidiaUtilsPackage,
  detectContainerOrWsl,
  findOrphanedBootKernelVersions,
} from './gpuPreflight.js';
import {
  isPersistedInFstab,
  isUnmountedDirOnRootDisk,
  mergeLsblkWithProcMounts,
  parseFstabEntries,
  parseProcMounts,
  upsertFstabUuidEntry,
  validateFsUuid,
} from './storagePersist.js';
import {
  assertSafeRegistryUrlResolved,
  isSafeHttpsUrl,
  normalizeDockerHubResult,
  parseExposedPortsMap,
  parseImageReference,
  parseVolumesMap,
} from './hubHelper.js';
import {
  applyResourceLimitsToCompose,
  checkUfwAllowsSmb,
  ensureGlobalSmbSettings,
  extractCloudflareTunnelToken,
  inspectUfwSmbRules,
  normalizeGithubRepo,
  parseAetherSmbShares,
  parseDockerStatsOutput,
  parsePdbeditAccountFlags,
  parseUfwStatusOutput,
  removeAetherSmbShare,
  resolveEffectiveWebUrl,
  selectPrimaryIpAddress,
  updateEnvFileContent,
  upsertAetherSmbShare,
  validateAppsBaseDir,
  validateCustomLaunchUrl,
  validateGithubBranch,
  DEFAULT_VENDOR_GPU_PACKAGES,
  parseLspciGpuOutput,
  parseUbuntuDriversOutput,
  validateGpuDriverPackage,
  validateHostname,
  validateSmbShareName,
  validateTimezone,
  validateUfwPortSpec,
} from './systemGuard.js';
import {
  buildPairingPayload,
  createDeviceStore,
  isAllowedWsOrigin,
  isReadOnlyAllowedRequest,
  sanitizeDeviceScope,
} from './deviceAuth.js';
import {
  buildAetherNetplanYaml,
  isEditableNetworkInterface,
  NETPLAN_DROPIN_FILENAME,
  parseIpAddrPrefix,
  parseIpRouteDefaultGateway,
  parseNetplanConfig,
  validateNetworkConfigInput,
} from './networkConfig.js';
import {
  ALERT_EVENT_KEYS,
  createAlertCooldownTracker,
  createEndpointRecord,
  DEFAULT_NOTIFICATION_SETTINGS,
  formatAlertPayload,
  normalizeNotificationSettings,
  validateWebhookDestination,
} from './notificationsHelper.js';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');

dotenv.config({ path: ENV_PATH });

const PORT = Number(process.env.PORT) || 8080;
let APPS_BASE_DIR = path.resolve(process.env.APPS_BASE_DIR || '/opt/server-os/apps');
const STACKS_BASE_DIR = path.resolve(process.env.AETHEROS_STACKS_DIR || '/opt/aetheros/stacks');
const APPDATA_BASE_DIR = path.resolve(process.env.AETHEROS_APPDATA_DIR || '/opt/aetheros/appdata');
const DEFAULT_BACKUP_DIR = path.resolve(process.env.BACKUP_BASE_DIR || '/opt/server-os/backups');
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const AUTH_HASH_FILE = path.resolve(ROOT_DIR, '.admin-hash');
const SESSIONS_FILE = path.resolve(ROOT_DIR, '.sessions.json');
const DEVICES_FILE = path.resolve(ROOT_DIR, '.devices.json');
const OVERRIDES_FILE = path.resolve(ROOT_DIR, 'app-overrides.json');
const SETTINGS_FILE = path.resolve(ROOT_DIR, 'settings.json');
const GIT_COMMIT_FILE = path.resolve(ROOT_DIR, '.git-commit');
const JUST_UPDATED_FILE = path.resolve(ROOT_DIR, '.just-updated');
const SMB_CONF_PATH = '/etc/samba/smb.conf';
const TUNNEL_CONTAINER_NAME = 'aetheros-cloudflared';
const SERVER_BOOT_ID = crypto.randomUUID();
const deviceStore = createDeviceStore(DEVICES_FILE);
const activeDeviceSockets = new Map();
const alertCooldown = createAlertCooldownTracker();
const lastRunningApps = new Map();
let lastUpdateAlertCommit = '';
let systemUpdateInProgress = false;
let activeTunnelToken = '';

let sessionSecret =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const docker = new Docker({ socketPath: process.env.DOCKER_SOCKET || '/var/run/docker.sock' });
const app = express();
app.disable('x-powered-by');
const rawTrustProxy = String(process.env.TRUST_PROXY || '').trim();
if (rawTrustProxy && rawTrustProxy.toLowerCase() !== 'false' && rawTrustProxy !== '0') {
  app.set(
    'trust proxy',
    rawTrustProxy.toLowerCase() === 'true'
      ? true
      : /^\d+$/.test(rawTrustProxy)
        ? Number(rawTrustProxy)
        : rawTrustProxy,
  );
} else {
  app.set('trust proxy', false);
}
const jsonSmallParser = express.json({ limit: '2mb' });
const jsonUploadParser = express.json({ limit: '50mb' });
app.use((req, res, next) => {
  if (req.method === 'POST' && req.path === '/api/files/upload') {
    return jsonUploadParser(req, res, next);
  }
  return jsonSmallParser(req, res, next);
});

// Track rolling CPU load history for live sparklines
const cpuHistory = [];
let claimedPasswordRecord = null;

try {
  if (fs.existsSync(AUTH_HASH_FILE)) {
    claimedPasswordRecord = fs.readFileSync(AUTH_HASH_FILE, 'utf8').trim();
  }
} catch {
  claimedPasswordRecord = null;
}

// --- Persistent Settings & Overrides Helpers ---
const DEFAULT_SETTINGS = {
  accentKey: 'lavender',
  uiStyle: 'liquid-glass',
  animationsEnabled: true,
  autoLockMinutes: 0,
  defaultGpuForNewApps: true,
  backupDir: DEFAULT_BACKUP_DIR,
  githubRepo: process.env.GITHUB_REPO || '',
  githubBranch: process.env.GITHUB_BRANCH || 'main',
  lastSeenVersion: '',
};
const VALID_UI_STYLES = [
  'zen-minimal',
  'mono-list',
  'liquid-glass',
  'material-you',
  'obsidian',
  'nordic',
  'bento-studio',
  'command-center',
  'terminal-ops',
  'aether-desktop',
];

function loadJsonFile(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    }
  } catch {
    // Ignore corrupt JSON and return fallback
  }
  return structuredClone(fallback);
}

function saveJsonFile(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
}

function getSettings() {
  const stored = loadJsonFile(SETTINGS_FILE, {});
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
  };
}

function updateSettings(patch) {
  const next = { ...getSettings(), ...patch };
  saveJsonFile(SETTINGS_FILE, next);
  return next;
}

function getAppOverrides() {
  return loadJsonFile(OVERRIDES_FILE, {});
}

function saveAppOverrides(overrides) {
  saveJsonFile(OVERRIDES_FILE, overrides);
}

function persistEnvUpdates(updates) {
  let existing = '';
  try {
    if (fs.existsSync(ENV_PATH)) {
      existing = fs.readFileSync(ENV_PATH, 'utf8');
    }
  } catch {
    existing = '';
  }
  const nextContent = updateEnvFileContent(existing, updates);
  fs.writeFileSync(ENV_PATH, nextContent, { mode: 0o600 });
  for (const [k, v] of Object.entries(updates)) {
    process.env[k] = v;
  }
}

// --- Auth & Session Helpers ---
const SESSION_COOKIE_NAME = 'aetheros_session';
const SESSION_TTL_SEC = 24 * 60 * 60;
const SESSION_TTL_MS = SESSION_TTL_SEC * 1000;
const PASSIVE_AUTH_PATHS = new Set(['/api/stats', '/api/system/version', '/api/system/whats-new', '/api/auth/status']);
const activeSessions = new Map();
const loginAttempts = new Map();
const LOGIN_MAX_FAILURES = 5;
const LOGIN_BASE_LOCK_MS = 30 * 1000;
const LOGIN_MAX_LOCK_MS = 15 * 60 * 1000;
const LOGIN_CLEAN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ENTRIES = 5000;

function loadPersistedSessions() {
  try {
    if (!fs.existsSync(SESSIONS_FILE)) return;
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    const now = Date.now();
    for (const [sid, rec] of Object.entries(parsed)) {
      if (
        typeof sid === 'string' &&
        rec &&
        typeof rec.createdAt === 'number' &&
        typeof rec.lastActivityAt === 'number' &&
        now - rec.createdAt < SESSION_TTL_MS
      ) {
        activeSessions.set(sid, {
          createdAt: rec.createdAt,
          lastActivityAt: rec.lastActivityAt,
        });
      }
    }
  } catch {
    // Ignore corrupt session store
  }
}

let sessionPersistTimer = null;
function persistSessionsSoon() {
  if (sessionPersistTimer) return;
  sessionPersistTimer = setTimeout(() => {
    sessionPersistTimer = null;
    try {
      const obj = Object.fromEntries(activeSessions.entries());
      const tmp = `${SESSIONS_FILE}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, `${JSON.stringify(obj)}\n`, { mode: 0o600 });
      fs.chmodSync(tmp, 0o600);
      fs.renameSync(tmp, SESSIONS_FILE);
    } catch {
      // Ignore write failures in read-only environments
    }
  }, 500);
  if (typeof sessionPersistTimer.unref === 'function') sessionPersistTimer.unref();
}

function getClientIp(req) {
  return String(req.ip || req.socket?.remoteAddress || 'unknown');
}

function pruneLoginAttempts(now = Date.now()) {
  for (const [ip, rec] of loginAttempts.entries()) {
    const expiredLock = rec.lockedUntil && rec.lockedUntil <= now;
    const staleFailure = !rec.lockedUntil && now - (rec.lastFailureAt || 0) > LOGIN_CLEAN_WINDOW_MS;
    if (expiredLock && now - rec.lockedUntil > LOGIN_CLEAN_WINDOW_MS) {
      loginAttempts.delete(ip);
    } else if (staleFailure) {
      loginAttempts.delete(ip);
    }
  }
  if (loginAttempts.size > LOGIN_MAX_ENTRIES) {
    const excess = loginAttempts.size - LOGIN_MAX_ENTRIES;
    let removed = 0;
    for (const key of loginAttempts.keys()) {
      loginAttempts.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

function checkLoginThrottle(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec) return { blocked: false, retryAfterSec: 0 };
  if (rec.lockedUntil && rec.lockedUntil > now) {
    return { blocked: true, retryAfterSec: Math.ceil((rec.lockedUntil - now) / 1000) };
  }
  if (rec.lockedUntil && rec.lockedUntil <= now) {
    loginAttempts.delete(ip);
    return { blocked: false, retryAfterSec: 0 };
  }
  if (now - (rec.lastFailureAt || 0) > LOGIN_CLEAN_WINDOW_MS) {
    loginAttempts.delete(ip);
  }
  return { blocked: false, retryAfterSec: 0 };
}

function recordLoginFailure(ip) {
  const now = Date.now();
  pruneLoginAttempts(now);
  const existing = loginAttempts.get(ip);
  const shouldReset =
    !existing ||
    (existing.lockedUntil && existing.lockedUntil <= now) ||
    now - (existing.lastFailureAt || 0) > LOGIN_CLEAN_WINDOW_MS;
  const rec = shouldReset ? { failures: 0, lockedUntil: 0, lastFailureAt: now } : existing;
  rec.failures += 1;
  rec.lastFailureAt = now;
  if (rec.failures >= LOGIN_MAX_FAILURES) {
    const exponent = Math.min(6, rec.failures - LOGIN_MAX_FAILURES);
    const lockMs = Math.min(LOGIN_MAX_LOCK_MS, LOGIN_BASE_LOCK_MS * Math.pow(2, exponent));
    rec.lockedUntil = now + lockMs;
  }
  loginAttempts.set(ip, rec);
}

function clearLoginFailures(ip) {
  loginAttempts.delete(ip);
}

loadPersistedSessions();

function getConfiguredAdminPassword() {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function hasAnyAdminCredential() {
  return Boolean(getConfiguredAdminPassword() || claimedPasswordRecord);
}

function hashPasswordScrypt(password, saltHex = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, saltHex, 64).toString('hex');
  return `${saltHex}:${derived}`;
}

function saveAdminPasswordHash(password, extraEnvUpdates = {}) {
  const hashRecord = hashPasswordScrypt(password);
  const tmpFile = `${AUTH_HASH_FILE}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  fs.writeFileSync(tmpFile, hashRecord, { mode: 0o600 });
  fs.chmodSync(tmpFile, 0o600);
  fs.renameSync(tmpFile, AUTH_HASH_FILE);
  claimedPasswordRecord = hashRecord;

  const envUpdates = {
    ...extraEnvUpdates,
    ADMIN_PASSWORD: '',
  };
  persistEnvUpdates(envUpdates);
  process.env.ADMIN_PASSWORD = '';
  return hashRecord;
}

function verifyPassword(inputPassword) {
  if (typeof inputPassword !== 'string' || inputPassword.length === 0) return false;
  const envPass = getConfiguredAdminPassword();
  if (envPass) {
    const a = crypto.createHash('sha256').update(inputPassword).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (claimedPasswordRecord && claimedPasswordRecord.includes(':')) {
    const [saltHex, storedHex] = claimedPasswordRecord.split(':');
    const derived = crypto.scryptSync(inputPassword, saltHex, 64);
    const stored = Buffer.from(storedHex, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  }
  return false;
}

function getAutoLockMs() {
  const mins = Number(getSettings().autoLockMinutes) || 0;
  return mins > 0 ? mins * 60 * 1000 : 0;
}

function pruneExpiredSessions(now = Date.now()) {
  const autoLockMs = getAutoLockMs();
  for (const [sid, session] of activeSessions.entries()) {
    if (now - session.createdAt >= SESSION_TTL_MS) {
      activeSessions.delete(sid);
    } else if (autoLockMs > 0 && now - session.lastActivityAt > autoLockMs) {
      activeSessions.delete(sid);
    }
  }
}

function signSessionToken() {
  const now = Date.now();
  pruneExpiredSessions(now);
  const sid = crypto.randomBytes(16).toString('hex');
  activeSessions.set(sid, {
    createdAt: now,
    lastActivityAt: now,
  });
  persistSessionsSoon();
  const payload = {
    sub: 'admin',
    sid,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', sessionSecret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token, { touch = false } = {}) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', sessionSecret).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    const now = Date.now();
    if (typeof parsed.exp !== 'number' || parsed.exp <= now) return null;
    if (typeof parsed.sid !== 'string' || !parsed.sid) return null;
    const session = activeSessions.get(parsed.sid);
    if (!session) return null;
    const autoLockMs = getAutoLockMs();
    if (autoLockMs > 0 && now - session.lastActivityAt > autoLockMs) {
      activeSessions.delete(parsed.sid);
      persistSessionsSoon();
      return null;
    }
    if (touch) {
      session.lastActivityAt = now;
      persistSessionsSoon();
    }
    return { sid: parsed.sid, session };
  } catch {
    return null;
  }
}

function revokeSessionToken(token) {
  const verified = verifySessionToken(token, { touch: false });
  if (verified) {
    activeSessions.delete(verified.sid);
    persistSessionsSoon();
  }
}

function parseCookies(req) {
  const raw = req.headers?.cookie;
  const cookies = {};
  if (typeof raw !== 'string' || !raw) return cookies;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function isHttpsRequest(req) {
  const forwardedProto = String(req.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return Boolean(req.secure || forwardedProto === 'https');
}

function formatSessionCookie(req, token, maxAgeSec) {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`,
  ];
  if (isHttpsRequest(req)) {
    attrs.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    attrs.push('SameSite=Strict');
  }
  return attrs.join('; ');
}

function setSessionCookie(req, res, token, maxAgeSec = SESSION_TTL_SEC) {
  res.setHeader('Set-Cookie', formatSessionCookie(req, token, maxAgeSec));
}

function clearSessionCookie(req, res) {
  res.setHeader('Set-Cookie', formatSessionCookie(req, '', 0));
}

function isSameOriginRequest(req) {
  const origin = req.headers?.origin;
  if (typeof origin !== 'string' || !origin) return false;
  const expectedHost = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!expectedHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

function isSafeCookieMutation(req) {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const xrw = req.headers?.['x-requested-with'];
  if (typeof xrw === 'string' && xrw.trim().length > 0) return true;
  return isSameOriginRequest(req);
}

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function extractAuthContext(req) {
  const bearer = extractBearerToken(req);
  if (bearer) return { token: bearer, source: 'bearer' };
  const cookieToken = parseCookies(req)[SESSION_COOKIE_NAME];
  if (cookieToken) return { token: cookieToken, source: 'cookie' };
  return null;
}

function verifyAnyAuthToken(token, { touch = false } = {}) {
  const session = verifySessionToken(token, { touch });
  if (session) return { ...session, authKind: 'session' };
  const device = deviceStore.verify(token, { touch });
  if (device) return { ...device, authKind: 'device', deviceId: device.id };
  return null;
}

function getNotificationSettings() {
  return normalizeNotificationSettings(getSettings().notifications || DEFAULT_NOTIFICATION_SETTINGS);
}

function saveNotificationSettings(next) {
  const normalized = normalizeNotificationSettings(next);
  updateSettings({ notifications: normalized });
  return normalized;
}

function recordAlertHistory(entry) {
  try {
    const current = getNotificationSettings();
    const history = [entry, ...(current.history || [])].slice(0, 25);
    saveNotificationSettings({ ...current, history });
  } catch {
    // Ignore history persistence error
  }
}

async function emitAlert(event, { title, message, severity = 'warning', metadata = {}, force = false, cooldownKey = '' } = {}) {
  const cfg = getNotificationSettings();
  if (!force && (!cfg.enabled || !cfg.events[event])) {
    return { sent: 0, failed: 0, skipped: true };
  }
  const endpoints = Array.isArray(cfg.endpoints) ? cfg.endpoints : [];
  if (endpoints.length === 0) {
    return { sent: 0, failed: 0, skipped: true };
  }
  if (!force) {
    const key = cooldownKey || `${event}:${title || ''}`;
    if (!alertCooldown.shouldSend(key)) {
      return { sent: 0, failed: 0, skipped: true };
    }
  }

  const payload = formatAlertPayload({
    event,
    title,
    message,
    severity,
    hostname: os.hostname(),
    version: readLocalAppVersion(),
    metadata,
  });

  let sent = 0;
  let failed = 0;
  let lastError = '';

  await Promise.allSettled(
    endpoints.map(async (ep) => {
      try {
        const safeUrl = await validateWebhookDestination(ep.url, {
          allowPrivateLan: Boolean(ep.allowPrivateLan),
        });
        const isNtfy = ep.format === 'ntfy';
        const resp = await fetch(safeUrl, {
          method: 'POST',
          redirect: 'error',
          headers: isNtfy
            ? {
                'Content-Type': 'text/plain; charset=utf-8',
                Title: payload.title.slice(0, 120),
                Priority: severity === 'critical' ? 'urgent' : severity === 'warning' ? 'high' : 'default',
                Tags: 'server,aetheros',
              }
            : { 'Content-Type': 'application/json', 'User-Agent': `AetherOS/${payload.version}` },
          body: isNtfy ? `${payload.message}\n(${payload.hostname})` : JSON.stringify(payload),
          signal: AbortSignal.timeout(5000),
        });
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        sent += 1;
      } catch (err) {
        failed += 1;
        lastError = err instanceof Error ? err.message : 'Delivery failed';
      }
    }),
  );

  recordAlertHistory({
    id: crypto.randomUUID(),
    event,
    title: payload.title,
    message: payload.message,
    severity,
    sent,
    failed,
    error: lastError || undefined,
    timestamp: payload.timestamp,
  });

  return { sent, failed, error: lastError || undefined };
}

function registerDeviceSocket(deviceId, ws) {
  if (!deviceId) return;
  let set = activeDeviceSockets.get(deviceId);
  if (!set) {
    set = new Set();
    activeDeviceSockets.set(deviceId, set);
  }
  set.add(ws);
}

function unregisterDeviceSocket(deviceId, ws) {
  if (!deviceId) return;
  const set = activeDeviceSockets.get(deviceId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) activeDeviceSockets.delete(deviceId);
}

function closeSocketsForDevice(deviceId) {
  const set = activeDeviceSockets.get(deviceId);
  if (!set) return;
  for (const sock of set) {
    try {
      if (sock.readyState === sock.OPEN) {
        sock.send(JSON.stringify({ type: 'error', message: 'Paired device token was revoked.' }));
      }
      sock.close();
    } catch {
      // Ignore close failures
    }
  }
  activeDeviceSockets.delete(deviceId);
}

function requireAuth(req, res, next) {
  const auth = extractAuthContext(req);
  if (!auth) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (auth.source === 'cookie' && !isSafeCookieMutation(req)) {
    return res.status(403).json({ error: 'Cross-origin request blocked.' });
  }
  const shouldTouch = !PASSIVE_AUTH_PATHS.has(req.path);
  const verified = verifyAnyAuthToken(auth.token, { touch: shouldTouch });
  if (!verified) {
    if (auth.source === 'cookie') {
      clearSessionCookie(req, res);
    }
    return res.status(401).json({ error: 'Authentication required.' });
  }
  req.authSession = verified;
  req.authSource = auth.source;
  const authScope =
    verified.authKind === 'device' ? sanitizeDeviceScope(verified.scope, { strict: false }) : 'admin';
  req.auth = {
    type: verified.authKind,
    scope: authScope,
    ...(verified.authKind === 'device'
      ? {
          deviceId: verified.deviceId,
          deviceName: verified.name,
        }
      : {}),
  };
  if (
    req.auth.type === 'device' &&
    req.auth.scope === 'readonly' &&
    !isReadOnlyAllowedRequest(req.method, req.path)
  ) {
    return res.status(403).json({ error: 'Read-only device token cannot perform this action.' });
  }
  return next();
}

// --- Hardware / GPU Detection ---
async function detectHostGpuCapabilities() {
  let driDevices = [];
  try {
    if (fs.existsSync('/dev/dri')) {
      driDevices = fs
        .readdirSync('/dev/dri')
        .filter((name) => name.startsWith('renderD') || name.startsWith('card'));
    }
  } catch {
    driDevices = [];
  }

  let nvidiaInfo = null;
  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi',
      [
        '--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,driver_version',
        '--format=csv,noheader,nounits',
      ],
      { timeout: 3000 },
    );
    const firstLine = stdout.trim().split('\n')[0];
    if (firstLine) {
      const [model, util, memUsed, memTotal, temp, driver] = firstLine.split(',').map((s) => s.trim());
      nvidiaInfo = {
        model: model || 'NVIDIA GPU',
        utilizationPercent: Number(util) || 0,
        vramUsedMb: Number(memUsed) || 0,
        vramTotalMb: Number(memTotal) || 0,
        temperatureC: Number(temp) || 0,
        driverVersion: driver || 'Unknown',
      };
    }
  } catch {
    nvidiaInfo = null;
  }

  if (nvidiaInfo) {
    return {
      available: true,
      vendor: 'nvidia',
      model: nvidiaInfo.model,
      utilizationPercent: nvidiaInfo.utilizationPercent,
      vramUsedMb: nvidiaInfo.vramUsedMb,
      vramTotalMb: nvidiaInfo.vramTotalMb,
      temperatureC: nvidiaInfo.temperatureC,
      driverVersion: nvidiaInfo.driverVersion,
      hasNvidia: true,
      hasDri: driDevices.length > 0,
      driDevices,
    };
  }

  if (driDevices.length > 0) {
    let igpuModel = 'Integrated GPU (/dev/dri)';
    let utilPct = 0;
    let tempC = 0;
    try {
      const graphics = await si.graphics();
      if (graphics.controllers && graphics.controllers.length > 0) {
        const ctrl = graphics.controllers[0];
        igpuModel = ctrl.model || ctrl.name || igpuModel;
        utilPct = Number(ctrl.utilizationGpu) || 0;
        tempC = Number(ctrl.temperatureGpu) || 0;
      }
    } catch {
      // Fallback to sysfs checks if available
    }

    try {
      const busyPath = '/sys/class/drm/card0/device/gpu_busy_percent';
      if (!utilPct && fs.existsSync(busyPath)) {
        utilPct = Number(fs.readFileSync(busyPath, 'utf8').trim()) || 0;
      }
    } catch {
      // Ignore sysfs read errors
    }

    const lower = igpuModel.toLowerCase();
    const vendor = lower.includes('amd') || lower.includes('radeon') ? 'amd' : 'intel';
    return {
      available: true,
      vendor,
      model: igpuModel,
      utilizationPercent: utilPct,
      vramUsedMb: 0,
      vramTotalMb: 0,
      temperatureC: tempC,
      driverVersion: 'Mesa / Kernel DRM',
      hasNvidia: false,
      hasDri: true,
      driDevices,
    };
  }

  return {
    available: false,
    vendor: 'none',
    model: 'No GPU Detected',
    utilizationPercent: 0,
    vramUsedMb: 0,
    vramTotalMb: 0,
    temperatureC: 0,
    driverVersion: 'N/A',
    hasNvidia: false,
    hasDri: false,
    driDevices: [],
  };
}

function getPrimaryIpAddress(interfaces) {
  return selectPrimaryIpAddress(interfaces);
}

function maskSensitiveEnv(key, value) {
  const sensitivePattern = /(pass|secret|token|key|auth|pwd|private)/i;
  const isSensitive = sensitivePattern.test(key);
  return {
    key,
    value: isSensitive ? '' : (value ?? ''),
    sensitive: isSensitive,
    redacted: isSensitive,
  };
}

function extractComposeDir(inspectData) {
  const labels = inspectData?.Config?.Labels || {};
  const workingDir = labels['com.docker.compose.project.working_dir'];
  const project = labels['com.docker.compose.project'];

  if (workingDir && fs.existsSync(workingDir)) {
    return path.resolve(workingDir);
  }
  if (project) {
    for (const baseDir of [APPS_BASE_DIR, STACKS_BASE_DIR]) {
      try {
        const candidate = resolveSafeAppDir(baseDir, project);
        if (fs.existsSync(candidate)) return candidate;
      } catch {
        // Ignore invalid project names
      }
    }
  }
  return null;
}

function findComposeFile(dir) {
  if (!dir) return null;
  for (const filename of ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml']) {
    const candidate = path.join(dir, filename);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function inferCategory(name, image) {
  const combined = `${name} ${image}`.toLowerCase();
  if (/jellyfin|plex|emby|immich|photoprism/.test(combined)) return 'Media';
  if (/localai|ollama|vllm|whisper|stable/.test(combined)) return 'AI & ML';
  if (/nextcloud|owncloud|syncthing|minio|vaultwarden|filebrowser/.test(combined)) return 'Cloud';
  if (/adguard|pihole|traefik|nginx|wireguard|cloudflared|uptime/.test(combined)) return 'Network';
  return 'Utilities';
}

async function readLocalCommitSha() {
  try {
    if (fs.existsSync(GIT_COMMIT_FILE)) {
      const val = fs.readFileSync(GIT_COMMIT_FILE, 'utf8').trim();
      if (val) return val;
    }
  } catch {
    // Fallback to git rev-parse
  }
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], {
      cwd: ROOT_DIR,
      timeout: 3000,
    });
    return stdout.trim();
  } catch {
    return '';
  }
}

async function fetchLiveContainerStatsMap() {
  try {
    const { stdout } = await execFileAsync(
      'docker',
      ['stats', '--no-stream', '--no-trunc', '--format', '{{.ID}}|{{.CPUPerc}}|{{.MemUsage}}'],
      { timeout: 6000 },
    );
    return parseDockerStatsOutput(stdout);
  } catch {
    return new Map();
  }
}

// --- Public Auth & Health Endpoints ---
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mode: 'live',
    serverId: deviceStore.getServerId(),
    hostname: os.hostname(),
    version: readLocalAppVersion(),
    bootId: SERVER_BOOT_ID,
    uptime: process.uptime(),
  });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const authInfo = req.auth || { type: 'session', scope: 'admin' };
  return res.json({
    type: authInfo.type,
    ...(authInfo.type === 'device'
      ? {
          deviceId: authInfo.deviceId,
          deviceName: authInfo.deviceName,
        }
      : {}),
    scope: authInfo.scope,
    serverId: deviceStore.getServerId(),
    hostname: os.hostname(),
    version: readLocalAppVersion(),
  });
});

app.get('/api/auth/status', (req, res) => {
  const auth = extractAuthContext(req);
  const verified = auth ? verifyAnyAuthToken(auth.token, { touch: false }) : null;
  if (auth && auth.source === 'cookie' && !verified) {
    clearSessionCookie(req, res);
  }
  res.json({
    requiresAuth: true,
    requiresSetup: !hasAnyAdminCredential(),
    authenticated: Boolean(verified),
    authKind: verified?.authKind || null,
    scope:
      verified?.authKind === 'device'
        ? sanitizeDeviceScope(verified.scope, { strict: false })
        : verified
          ? 'admin'
          : null,
  });
});

app.post('/api/auth/setup', (req, res) => {
  if (hasAnyAdminCredential()) {
    return res.status(403).json({ error: 'Admin password has already been configured.' });
  }
  const { password } = req.body || {};
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
  }
  try {
    const envUpdates = {};
    if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 16) {
      sessionSecret = crypto.randomBytes(32).toString('hex');
      envUpdates.SESSION_SECRET = sessionSecret;
    }
    saveAdminPasswordHash(password, envUpdates);
  } catch (err) {
    console.error('Failed to persist admin hash:', err.message);
    return res.status(500).json({ error: 'Failed to store admin password securely.' });
  }
  const token = signSessionToken();
  setSessionCookie(req, res, token);
  return res.json({ token, expiresIn: SESSION_TTL_SEC });
});

app.post('/api/auth/login', (req, res) => {
  if (!hasAnyAdminCredential()) {
    return res.status(409).json({ error: 'Initial admin setup required.', requiresSetup: true });
  }
  const clientIp = getClientIp(req);
  const throttle = checkLoginThrottle(clientIp);
  if (throttle.blocked) {
    res.setHeader('Retry-After', String(throttle.retryAfterSec));
    return res.status(429).json({
      error: `Too many failed login attempts. Try again in ${throttle.retryAfterSec}s.`,
    });
  }
  const { password } = req.body || {};
  if (!verifyPassword(password)) {
    recordLoginFailure(clientIp);
    return res.status(401).json({ error: 'Invalid admin password.' });
  }
  clearLoginFailures(clientIp);
  const token = signSessionToken();
  setSessionCookie(req, res, token);
  return res.json({ token, expiresIn: SESSION_TTL_SEC });
});

app.post('/api/auth/touch', requireAuth, (_req, res) => {
  return res.json({ ok: true });
});

app.post('/api/auth/logout', (req, res) => {
  const auth = extractAuthContext(req);
  if (auth?.source === 'cookie' && !isSafeCookieMutation(req)) {
    return res.status(403).json({ error: 'Cross-origin request blocked.' });
  }
  if (auth) {
    revokeSessionToken(auth.token);
  }
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});

// --- Paired Mobile Device Tokens & QR Pairing ---
app.get('/api/auth/devices', requireAuth, async (req, res) => {
  try {
    const netIfaces = await si.networkInterfaces().catch(() => []);
    const primaryIp = getPrimaryIpAddress(Array.isArray(netIfaces) ? netIfaces : []);
    const defaultLocalUrl = primaryIp && primaryIp !== '127.0.0.1' ? `http://${primaryIp}:${PORT}` : '';
    return res.json({
      devices: deviceStore.list(),
      suggestedLocalUrl: defaultLocalUrl,
      hostname: os.hostname(),
      serverId: deviceStore.getServerId(),
      version: readLocalAppVersion(),
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to list paired devices: ${err.message}` });
  }
});

app.post('/api/auth/devices', requireAuth, async (req, res) => {
  try {
    const { name, localUrl = '', remoteUrl = '', scope = 'admin' } = req.body || {};
    const safeScope = sanitizeDeviceScope(scope, { strict: true });
    const netIfaces = await si.networkInterfaces().catch(() => []);
    const primaryIp = getPrimaryIpAddress(Array.isArray(netIfaces) ? netIfaces : []);
    const reqProto = req.protocol === 'https' ? 'https' : 'http';
    const rawHost = String(req.headers.host || '').trim();
    const fallbackServerUrl =
      rawHost ? `${reqProto}://${rawHost}` : primaryIp ? `http://${primaryIp}:${PORT}` : `http://localhost:${PORT}`;
    const detectedLan =
      localUrl || (primaryIp && primaryIp !== '127.0.0.1' ? `http://${primaryIp}:${PORT}` : fallbackServerUrl);

    const serverId = deviceStore.getServerId();
    const { device, token } = deviceStore.add(name, { scope: safeScope });
    const pairingPayload = buildPairingPayload({
      localUrl: detectedLan,
      remoteUrl,
      fallbackServerUrl,
      token,
      hostname: os.hostname(),
      serverId,
      version: readLocalAppVersion(),
    });

    return res.status(201).json({
      id: device.id,
      name: device.name,
      scope: device.scope,
      createdAt: device.createdAt,
      lastUsedAt: device.lastUsedAt,
      token,
      pairingPayload,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/auth/devices/:id', requireAuth, (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!id || id.length > 80) {
    return res.status(400).json({ error: 'Invalid device identifier.' });
  }
  const removed = deviceStore.revoke(id);
  if (!removed) {
    return res.status(404).json({ error: 'Paired device not found.' });
  }
  closeSocketsForDevice(id);
  return res.json({ ok: true, id });
});

// --- Push / Alert Webhook Readiness ---
app.get('/api/notifications', requireAuth, (_req, res) => {
  return res.json(getNotificationSettings());
});

app.put('/api/notifications', requireAuth, (req, res) => {
  try {
    const current = getNotificationSettings();
    const body = req.body || {};
    const nextEvents = { ...current.events };
    if (body.events && typeof body.events === 'object') {
      for (const key of ALERT_EVENT_KEYS) {
        if (typeof body.events[key] === 'boolean') nextEvents[key] = body.events[key];
      }
    }
    const nextThresholds = { ...current.thresholds };
    if (body.thresholds && typeof body.thresholds === 'object') {
      const cpu = Number(body.thresholds.cpuTempC);
      const gpu = Number(body.thresholds.gpuTempC);
      const disk = Number(body.thresholds.diskUsedPercent);
      if (Number.isFinite(cpu) && cpu >= 50 && cpu <= 110) nextThresholds.cpuTempC = Math.round(cpu);
      if (Number.isFinite(gpu) && gpu >= 50 && gpu <= 110) nextThresholds.gpuTempC = Math.round(gpu);
      if (Number.isFinite(disk) && disk >= 50 && disk <= 99) nextThresholds.diskUsedPercent = Math.round(disk);
    }
    const saved = saveNotificationSettings({
      ...current,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : current.enabled,
      events: nextEvents,
      thresholds: nextThresholds,
    });
    return res.json(saved);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/notifications/endpoints', requireAuth, async (req, res) => {
  try {
    const { name, url, format = 'json', allowPrivateLan = false } = req.body || {};
    const record = createEndpointRecord({ name, url, format, allowPrivateLan });
    await validateWebhookDestination(record.url, { allowPrivateLan: record.allowPrivateLan });
    const current = getNotificationSettings();
    const saved = saveNotificationSettings({
      ...current,
      endpoints: [record, ...current.endpoints].slice(0, 20),
    });
    return res.status(201).json(saved);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.delete('/api/notifications/endpoints/:id', requireAuth, (req, res) => {
  const id = String(req.params.id || '').trim();
  const current = getNotificationSettings();
  const filtered = current.endpoints.filter((e) => e.id !== id);
  if (filtered.length === current.endpoints.length) {
    return res.status(404).json({ error: 'Alert endpoint not found.' });
  }
  const saved = saveNotificationSettings({ ...current, endpoints: filtered });
  return res.json(saved);
});

app.post('/api/notifications/test', requireAuth, async (_req, res) => {
  const current = getNotificationSettings();
  if (current.endpoints.length === 0) {
    return res.status(400).json({ error: 'Register at least one push webhook endpoint first.' });
  }
  const result = await emitAlert('test', {
    title: 'AetherOS Test Alert',
    message: `Connected to ${os.hostname()} (v${readLocalAppVersion()}) — mobile notifications are working.`,
    severity: 'info',
    force: true,
  });
  return res.json({ ...result, settings: getNotificationSettings() });
});

function redactTunnelLogs(lines, knownToken = '') {
  const tokenCandidates = [knownToken, activeTunnelToken].filter(
    (t) => typeof t === 'string' && t.length >= 8,
  );
  return (lines || []).map((raw) => {
    let line = String(raw || '');
    for (const tok of tokenCandidates) {
      line = line.replaceAll(tok, '[REDACTED]');
    }
    line = line.replace(/(TUNNEL_TOKEN=)[^\s"']+/gi, '$1[REDACTED]');
    return line;
  });
}

async function startCloudflareTunnelContainer(token) {
  // Ensure cloudflare/cloudflared:latest image exists locally BEFORE removing any working container
  try {
    await docker.getImage('cloudflare/cloudflared:latest').inspect();
  } catch {
    try {
      await new Promise((resolve, reject) => {
        docker.pull('cloudflare/cloudflared:latest', (err, stream) => {
          if (err) return reject(err);
          let streamError = null;
          docker.modem.followProgress(
            stream,
            (pullErr) => {
              if (pullErr) return reject(pullErr);
              if (streamError) return reject(new Error(streamError));
              return resolve();
            },
            (event) => {
              if (event?.error || event?.errorDetail?.message) {
                streamError = event.errorDetail?.message || event.error;
              }
            },
          );
        });
      });
    } catch {
      await execFileAsync('docker', ['pull', 'cloudflare/cloudflared:latest'], {
        timeout: 180000,
      });
    }
  }

  // Remove existing container only after the replacement image is verified ready
  try {
    const existing = docker.getContainer(TUNNEL_CONTAINER_NAME);
    await existing.remove({ force: true });
  } catch {
    // Container did not exist
  }

  const created = await docker.createContainer({
    name: TUNNEL_CONTAINER_NAME,
    Image: 'cloudflare/cloudflared:latest',
    Env: [`TUNNEL_TOKEN=${token}`],
    Cmd: ['tunnel', '--no-autoupdate', 'run'],
    HostConfig: {
      NetworkMode: 'host',
      RestartPolicy: { Name: 'unless-stopped' },
    },
  });
  activeTunnelToken = token;
  await created.start();

  // Give cloudflared a moment to validate the token and report initial status
  await new Promise((resolve) => setTimeout(resolve, 1200));

  let inspect = null;
  let logs = [];
  try {
    inspect = await created.inspect();
  } catch {
    inspect = null;
  }
  try {
    const raw = await created.logs({ stdout: true, stderr: true, tail: 50, timestamps: true });
    logs = redactTunnelLogs(demuxDockerLogs(raw), token);
  } catch {
    logs = [];
  }

  const isRestarting = inspect?.State?.Restarting === true;
  const isRunning = inspect?.State?.Running === true && !isRestarting;
  const uptime = isRestarting
    ? 'Restarting (check logs)'
    : isRunning
      ? `Started ${inspect?.State?.StartedAt || ''}`
      : inspect?.State?.Status || 'Stopped';

  return {
    isRunning,
    containerId: created.id,
    uptime,
    logs,
  };
}

// --- GPU Driver Detection, Pre-Flight & Guided Ubuntu Installation ---
let gpuDriverInstallInProgress = false;

function resolveSystemBinary(name) {
  const candidates = [`/usr/bin/${name}`, `/bin/${name}`, `/usr/sbin/${name}`, `/sbin/${name}`];
  for (const candidate of candidates) {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // Try next candidate
    }
  }
  return name;
}

async function detectHostEnvironment() {
  let detectVirtOutput = '';
  try {
    const { stdout } = await execFileAsync(resolveSystemBinary('systemd-detect-virt'), ['--container'], {
      timeout: 3000,
    });
    detectVirtOutput = stdout.trim();
  } catch (err) {
    detectVirtOutput = typeof err?.stdout === 'string' ? err.stdout.trim() : '';
  }
  let procOsRelease = '';
  try {
    procOsRelease = fs.readFileSync('/proc/sys/kernel/osrelease', 'utf8');
  } catch {
    procOsRelease = os.release() || '';
  }
  const hasDockerEnv = fs.existsSync('/.dockerenv');
  const hasContainerEnv = fs.existsSync('/run/.containerenv');
  return detectContainerOrWsl({
    detectVirtOutput,
    hasDockerEnv,
    hasContainerEnv,
    procOsRelease,
  });
}

function getRunningKernelVersion() {
  try {
    return os.release().trim();
  } catch {
    return '';
  }
}

function findOrphanedBootKernels(runningKernel) {
  let bootEntries = [];
  let moduleDirs = [];
  try {
    bootEntries = fs.readdirSync('/boot');
  } catch {
    bootEntries = [];
  }
  try {
    moduleDirs = fs.readdirSync('/lib/modules');
  } catch {
    moduleDirs = [];
  }
  return findOrphanedBootKernelVersions({ bootEntries, moduleDirs, runningKernel });
}

async function isDebPackageInstalled(pkgName) {
  try {
    const { stdout } = await execFileAsync('dpkg-query', ['-W', '-f=${Status}', pkgName], {
      timeout: 3000,
    });
    return stdout.includes('install ok installed');
  } catch {
    return false;
  }
}

async function detectGpuDriverStatus() {
  const [gpu, envInfo] = await Promise.all([
    detectHostGpuCapabilities(),
    detectHostEnvironment(),
  ]);
  const runningKernel = getRunningKernelVersion();
  const kernelModulesPresent = runningKernel
    ? fs.existsSync(path.join('/lib/modules', runningKernel))
    : true;
  const orphanedKernels = findOrphanedBootKernels(runningKernel);

  let allGpus = [];
  try {
    const { stdout } = await execFileAsync('lspci', ['-nn'], { timeout: 4000 });
    allGpus = parseLspciGpuOutput(stdout);
  } catch {
    try {
      const { stdout } = await execFileAsync('lspci', [], { timeout: 4000 });
      allGpus = parseLspciGpuOutput(stdout);
    } catch {
      allGpus = [];
    }
  }

  const vendorPriority = { nvidia: 0, amd: 1, intel: 2 };
  const primaryPci = [...allGpus].sort(
    (a, b) => (vendorPriority[a.vendor] ?? 9) - (vendorPriority[b.vendor] ?? 9),
  )[0];

  const detected = Boolean(primaryPci || gpu.available);
  const vendor = primaryPci?.vendor || (gpu.vendor !== 'none' ? gpu.vendor : 'none');
  const model = primaryPci?.model || gpu.model || 'No GPU Detected';
  const pciId = primaryPci?.pciId || '';

  if (!detected || vendor === 'none') {
    return {
      detected: false,
      vendor: 'none',
      model: 'No GPU Detected',
      pciId: '',
      driverInstalled: false,
      driverVersion: '',
      containerToolkitInstalled: false,
      recommendedPackage: '',
      availablePackages: [],
      needsInstall: false,
      requiresReboot: false,
      environmentType: envInfo.environmentType,
      environmentReason: envInfo.reason || undefined,
      kernelModulesPresent,
      orphanedBootKernels: orphanedKernels.length,
      message: 'No dedicated NVIDIA, AMD, or Intel GPU was detected on this host.',
      allGpus: [],
    };
  }

  if (vendor === 'nvidia') {
    const driverInstalled = Boolean(gpu.hasNvidia && gpu.driverVersion && gpu.driverVersion !== 'N/A');
    const containerToolkitInstalled = await isDebPackageInstalled('nvidia-container-toolkit');

    let availablePackages = [];
    let recommendedPackage = '';
    try {
      const { stdout } = await execFileAsync('ubuntu-drivers', ['devices'], { timeout: 8000 });
      const parsed = parseUbuntuDriversOutput(stdout, model);
      availablePackages = parsed.availablePackages;
      recommendedPackage = parsed.recommendedPackage;
    } catch {
      try {
        const { stdout } = await execFileAsync('ubuntu-drivers', ['list'], { timeout: 8000 });
        const parsed = parseUbuntuDriversOutput(stdout, model);
        availablePackages = parsed.availablePackages;
        recommendedPackage = parsed.recommendedPackage;
      } catch {
        availablePackages = DEFAULT_VENDOR_GPU_PACKAGES.nvidia;
        recommendedPackage = DEFAULT_VENDOR_GPU_PACKAGES.nvidia[0];
      }
    }
    if (availablePackages.length === 0) {
      availablePackages = DEFAULT_VENDOR_GPU_PACKAGES.nvidia;
      recommendedPackage = DEFAULT_VENDOR_GPU_PACKAGES.nvidia[0];
    }

    const needsInstall = !driverInstalled || !containerToolkitInstalled;
    let message;
    if (envInfo.isContainerOrWsl && !driverInstalled) {
      message = envInfo.reason;
    } else if (!driverInstalled) {
      message = `Detected ${model} without active drivers. Install ${recommendedPackage} and NVIDIA Container Toolkit to enable hardware acceleration.`;
    } else if (!containerToolkitInstalled) {
      message = `${model} driver ${gpu.driverVersion} is active, but NVIDIA Container Toolkit is missing. Install it so Docker containers can use your GPU.`;
    } else {
      message = `${model} is ready with driver ${gpu.driverVersion} and NVIDIA Container Toolkit.`;
    }

    return {
      detected: true,
      vendor: 'nvidia',
      model,
      pciId,
      driverInstalled,
      driverVersion: driverInstalled ? gpu.driverVersion : '',
      containerToolkitInstalled,
      recommendedPackage,
      availablePackages,
      needsInstall,
      requiresReboot: false,
      environmentType: envInfo.environmentType,
      environmentReason: envInfo.reason || undefined,
      kernelModulesPresent,
      orphanedBootKernels: orphanedKernels.length,
      message,
      allGpus,
    };
  }

  // Intel or AMD VA-API / DRI driver check
  const defaultPkgs = DEFAULT_VENDOR_GPU_PACKAGES[vendor] || [];
  const primaryPkg = defaultPkgs[0] || '';
  const pkgInstalled = primaryPkg ? await isDebPackageInstalled(primaryPkg) : false;
  const driverInstalled = Boolean(gpu.hasDri && pkgInstalled);
  const needsInstall = !driverInstalled;
  const message =
    envInfo.isContainerOrWsl && !driverInstalled
      ? envInfo.reason
      : !driverInstalled
        ? `Detected ${model}. Install ${primaryPkg} for optimal VA-API hardware transcoding in Docker apps.`
        : `${model} is ready with hardware acceleration via /dev/dri.`;

  return {
    detected: true,
    vendor,
    model,
    pciId,
    driverInstalled,
    driverVersion: gpu.hasDri ? 'VA-API / DRI' : '',
    containerToolkitInstalled: true,
    recommendedPackage: primaryPkg,
    availablePackages: defaultPkgs,
    needsInstall,
    requiresReboot: false,
    environmentType: envInfo.environmentType,
    environmentReason: envInfo.reason || undefined,
    kernelModulesPresent,
    orphanedBootKernels: orphanedKernels.length,
    message,
    allGpus,
  };
}

function runCommandStreaming(cmd, args, { env, cwd, onLine }) {
  return new Promise((resolve, reject) => {
    const commandStr = `${cmd} ${args.join(' ')}`.trim();
    const child = spawn(cmd, args, {
      shell: false,
      cwd: cwd || undefined,
      env: env || process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const combinedTail = [];
    const stderrTail = [];
    const pushLine = (target, line) => {
      target.push(line);
      if (target.length > 80) target.shift();
    };
    const makeFlusher = (isStderr) => {
      let buffer = '';
      return {
        push(chunk) {
          buffer += chunk.toString('utf8');
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const clipped = trimmed.slice(0, 260);
            pushLine(combinedTail, clipped);
            if (isStderr) pushLine(stderrTail, clipped);
            onLine(clipped);
          }
        },
        flush() {
          const trimmed = buffer.trim();
          if (!trimmed) return;
          const clipped = trimmed.slice(0, 260);
          pushLine(combinedTail, clipped);
          if (isStderr) pushLine(stderrTail, clipped);
          onLine(clipped);
          buffer = '';
        },
      };
    };
    const outFlusher = makeFlusher(false);
    const errFlusher = makeFlusher(true);
    child.stdout.on('data', (chunk) => outFlusher.push(chunk));
    child.stderr.on('data', (chunk) => errFlusher.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      outFlusher.flush();
      errFlusher.flush();
      if (code === 0) {
        resolve({ output: combinedTail.join('\n'), stderr: stderrTail.join('\n'), command: commandStr });
      } else {
        const err = new Error(`${cmd} exited with status ${code}`);
        err.exitCode = code;
        err.command = commandStr;
        err.stderr = stderrTail.join('\n');
        err.output = combinedTail.join('\n');
        reject(err);
      }
    });
  });
}

async function cleanupOrphanedBootKernels(send) {
  const runningKernel = getRunningKernelVersion();
  const orphans = findOrphanedBootKernels(runningKernel);
  if (orphans.length === 0) {
    return 0;
  }
  let removed = 0;
  for (const orphan of orphans) {
    send({
      step: 'preflight',
      message: `Found orphaned /boot entries for missing kernel modules ${orphan.version}: ${orphan.files.join(', ')}`,
    });
    for (const fileName of orphan.files) {
      const fullPath = path.join('/boot', fileName);
      try {
        const resolved = path.resolve(fullPath);
        if (resolved.startsWith('/boot/') && fs.existsSync(resolved)) {
          fs.unlinkSync(resolved);
          removed += 1;
          send({ step: 'preflight', message: `Removed orphaned boot file ${resolved}` });
        }
      } catch (err) {
        send({
          step: 'preflight',
          message: `Warning: could not remove ${fullPath}: ${err.message}`,
        });
      }
    }
  }
  return removed;
}

async function runAptDpkgRecovery(aptEnv, send) {
  send({ step: 'repair', message: 'Running dpkg --configure -a to finish interrupted packages…' });
  try {
    await runCommandStreaming('dpkg', ['--configure', '-a'], {
      env: aptEnv,
      onLine: (line) => send({ step: 'repair', message: line }),
    });
  } catch (err) {
    send({ step: 'repair', message: `dpkg --configure -a warning: ${err.message}` });
  }
  send({ step: 'repair', message: 'Running apt-get install -f -y to repair broken dependencies…' });
  await runCommandStreaming('apt-get', ['install', '-f', '-y'], {
    env: aptEnv,
    onLine: (line) => send({ step: 'repair', message: line }),
  });
}

async function handleStreamGpuDriverInstall(req, res) {
  if (gpuDriverInstallInProgress) {
    return res.status(409).json({ error: 'A GPU driver installation is already running.' });
  }

  let status;
  try {
    status = await detectGpuDriverStatus();
  } catch (err) {
    return res.status(500).json({ error: `Failed to inspect GPU hardware: ${err.message}` });
  }

  if (!status.detected || status.vendor === 'none') {
    return res.status(400).json({ error: 'No supported NVIDIA, AMD, or Intel GPU detected.' });
  }

  const requestedPkg =
    typeof req.body?.packageName === 'string' && req.body.packageName.trim()
      ? req.body.packageName.trim()
      : status.recommendedPackage;

  let safePkg = '';
  try {
    safePkg = validateGpuDriverPackage(requestedPkg, status.vendor, status.availablePackages);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  gpuDriverInstallInProgress = true;
  res.setHeader('Content-Type', 'application/x-ndjson');
  res.setHeader('Cache-Control', 'no-cache');
  res.flushHeaders?.();

  const send = (ev) => {
    try {
      res.write(`${JSON.stringify(ev)}\n`);
    } catch {
      // Client disconnected
    }
  };

  const aptEnv = {
    ...process.env,
    DEBIAN_FRONTEND: 'noninteractive',
    APT_LISTCHANGES_FRONTEND: 'none',
    NEEDRESTART_MODE: 'l',
  };
  let requiresReboot = false;
  const installUtilsOnly = Boolean(req.body?.installUtilsOnly);

  try {
    // 1. Container & WSL Pre-Flight Check
    const envInfo = await detectHostEnvironment();
    if (envInfo.isContainerOrWsl) {
      send({ step: 'preflight', message: envInfo.reason });
      if (status.vendor === 'nvidia' && installUtilsOnly) {
        const utilsPkg = deriveNvidiaUtilsPackage(safePkg);
        if (utilsPkg) {
          send({
            step: 'apt',
            message: `Installing user-space utilities only (${utilsPkg}) without kernel modules or initramfs…`,
          });
          await runCommandStreaming('apt-get', ['update', '-y'], {
            env: aptEnv,
            onLine: (line) => send({ step: 'apt', message: line }),
          });
          await runCommandStreaming('apt-get', ['install', '-y', '--no-install-recommends', utilsPkg], {
            env: aptEnv,
            onLine: (line) => send({ step: 'driver', message: line }),
          });
          send({
            step: 'done',
            done: true,
            requiresReboot: false,
            skippedContainer: true,
            message: `Installed user-space ${utilsPkg}. Kernel GPU driver remains managed by the host.`,
          });
          return;
        }
      }
      send({
        step: 'done',
        done: true,
        requiresReboot: false,
        skippedContainer: true,
        environmentType: envInfo.environmentType,
        message: envInfo.reason,
      });
      return;
    }

    // 2. Clean interrupted dpkg states and orphaned /boot entries before installing
    send({ step: 'preflight', message: 'Running pre-flight dpkg and kernel module checks…' });
    await cleanupOrphanedBootKernels(send);
    try {
      await runCommandStreaming('dpkg', ['--configure', '-a'], {
        env: aptEnv,
        onLine: (line) => send({ step: 'preflight', message: line }),
      });
    } catch (preDpkgErr) {
      send({
        step: 'preflight',
        message: `Pre-flight dpkg notice: ${preDpkgErr.message}`,
      });
    }

    send({ step: 'prepare', message: `Refreshing package index for ${status.model}…` });
    await runCommandStreaming('apt-get', ['update', '-y'], {
      env: aptEnv,
      onLine: (line) => send({ step: 'apt', message: line }),
    });

    // 3. Bare-metal kernel module directory check
    const runningKernel = getRunningKernelVersion();
    const runningModulesDir = runningKernel ? path.join('/lib/modules', runningKernel) : '';
    if (runningModulesDir && !fs.existsSync(runningModulesDir)) {
      send({
        step: 'preflight',
        message: `Missing kernel module directory ${runningModulesDir}. Attempting to install linux-headers-${runningKernel} and linux-modules-${runningKernel} first…`,
      });
      try {
        await runCommandStreaming(
          'apt-get',
          ['install', '-y', `linux-headers-${runningKernel}`, `linux-modules-${runningKernel}`],
          {
            env: aptEnv,
            onLine: (line) => send({ step: 'preflight', message: line }),
          },
        );
      } catch (modErr) {
        send({
          step: 'error',
          error: true,
          done: true,
          suggestRepair: true,
          failedCommand: modErr.command || `apt-get install -y linux-headers-${runningKernel} linux-modules-${runningKernel}`,
          stderrExcerpt: modErr.stderr || modErr.output || modErr.message,
          message: `Cannot safely install GPU kernel drivers because ${runningModulesDir} is missing and kernel headers/modules could not be installed automatically. Reboot into an installed kernel or install headers manually first.`,
        });
        return;
      }
    }

    if (status.vendor === 'nvidia') {
      if (!status.driverInstalled || req.body?.forceDriver === true) {
        send({ step: 'driver', message: `Installing ${safePkg} (this may take a few minutes)…` });
        await runCommandStreaming('apt-get', ['install', '-y', safePkg], {
          env: aptEnv,
          onLine: (line) => send({ step: 'driver', message: line }),
        });
        requiresReboot = true;
      } else {
        send({
          step: 'driver',
          message: `NVIDIA driver ${status.driverVersion} is already active; skipping kernel driver install.`,
        });
      }

      if (!status.containerToolkitInstalled) {
        send({ step: 'toolkit', message: 'Installing NVIDIA Container Toolkit repository & package…' });
        const keyringUrl = 'https://nvidia.github.io/libnvidia-container/gpgkey';
        const listUrl = 'https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list';
        const keyResp = await fetch(keyringUrl, { signal: AbortSignal.timeout(15000) });
        if (!keyResp.ok) throw new Error(`Failed to fetch NVIDIA keyring (HTTP ${keyResp.status}).`);
        const keyBuf = Buffer.from(await keyResp.arrayBuffer());
        await new Promise((resolve, reject) => {
          const gpg = spawn(
            'gpg',
            ['--dearmor', '--yes', '-o', '/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg'],
            { shell: false, stdio: ['pipe', 'ignore', 'pipe'] },
          );
          gpg.on('error', reject);
          gpg.on('close', (code) =>
            code === 0 ? resolve() : reject(new Error(`gpg exited with code ${code}`)),
          );
          gpg.stdin.end(keyBuf);
        });

        const listResp = await fetch(listUrl, { signal: AbortSignal.timeout(15000) });
        if (!listResp.ok) throw new Error(`Failed to fetch NVIDIA apt list (HTTP ${listResp.status}).`);
        const rawList = await listResp.text();
        const signedList = rawList.replace(
          /^deb https:\/\//gm,
          'deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://',
        );
        fs.writeFileSync('/etc/apt/sources.list.d/nvidia-container-toolkit.list', signedList, 'utf8');

        await runCommandStreaming('apt-get', ['update', '-y'], {
          env: aptEnv,
          onLine: (line) => send({ step: 'toolkit', message: line }),
        });
        await runCommandStreaming('apt-get', ['install', '-y', 'nvidia-container-toolkit'], {
          env: aptEnv,
          onLine: (line) => send({ step: 'toolkit', message: line }),
        });
        try {
          await runCommandStreaming('nvidia-ctk', ['runtime', 'configure', '--runtime=docker'], {
            env: aptEnv,
            onLine: (line) => send({ step: 'toolkit', message: line }),
          });
          await execFileAsync('systemctl', ['restart', 'docker'], { timeout: 15000 });
        } catch (cfgErr) {
          send({ step: 'toolkit', message: `Warning configuring Docker runtime: ${cfgErr.message}` });
        }
      }
    } else {
      const pkgs = status.availablePackages.length > 0 ? status.availablePackages : [safePkg];
      const safePkgs = pkgs.map((p) => validateGpuDriverPackage(p, status.vendor, status.availablePackages));
      send({ step: 'driver', message: `Installing ${safePkgs.join(', ')}…` });
      await runCommandStreaming('apt-get', ['install', '-y', ...safePkgs], {
        env: aptEnv,
        onLine: (line) => send({ step: 'driver', message: line }),
      });
    }

    send({
      step: 'done',
      done: true,
      requiresReboot,
      message: requiresReboot
        ? `${safePkg} and GPU runtime installed! Reboot your server so the new kernel driver loads.`
        : `GPU acceleration packages installed and configured for ${status.model}.`,
    });
  } catch (err) {
    const analysis = analyzeAptGpuInstallFailure(
      `${err.output || ''}\n${err.stderr || ''}\n${err.message || ''}`,
      err.command || 'apt-get install',
    );
    if (analysis.isDracutOrInitramfs || analysis.isDpkgBroken) {
      send({
        step: 'repair',
        message: 'Attempting automatic dpkg recovery after package error…',
      });
      try {
        await runAptDpkgRecovery(aptEnv, send);
      } catch (recErr) {
        send({
          step: 'repair',
          message: `Automatic recovery could not complete: ${recErr.message}`,
        });
      }
    }
    send({
      step: 'error',
      error: true,
      done: true,
      suggestRepair: true,
      failedCommand: analysis.command,
      stderrExcerpt: analysis.stderrExcerpt || err.message,
      message: `${analysis.summary} (${err.message})`,
    });
  } finally {
    gpuDriverInstallInProgress = false;
    res.end();
  }
}

async function handleStreamGpuDriverRepair(_req, res) {
  if (gpuDriverInstallInProgress) {
    return res.status(409).json({ error: 'A GPU driver operation is already running.' });
  }
  gpuDriverInstallInProgress = true;
  res.setHeader('Content-Type', 'application/x-ndjson');
  res.setHeader('Cache-Control', 'no-cache');
  res.flushHeaders?.();

  const send = (ev) => {
    try {
      res.write(`${JSON.stringify(ev)}\n`);
    } catch {
      // Client disconnected
    }
  };
  const aptEnv = {
    ...process.env,
    DEBIAN_FRONTEND: 'noninteractive',
    APT_LISTCHANGES_FRONTEND: 'none',
    NEEDRESTART_MODE: 'l',
  };

  try {
    send({ step: 'repair', message: 'Scanning for orphaned /boot kernel entries…' });
    const removed = await cleanupOrphanedBootKernels(send);
    if (removed > 0) {
      send({ step: 'repair', message: `Cleaned up ${removed} orphaned /boot file(s).` });
    } else {
      send({ step: 'repair', message: 'No orphaned /boot kernel entries found.' });
    }
    await runAptDpkgRecovery(aptEnv, send);
    send({
      step: 'done',
      done: true,
      requiresReboot: false,
      message: 'Package state repaired (dpkg --configure -a & apt-get install -f -y complete). You can retry driver installation now.',
    });
  } catch (err) {
    send({
      step: 'error',
      error: true,
      done: true,
      suggestRepair: true,
      failedCommand: err.command || 'apt-get install -f -y',
      stderrExcerpt: err.stderr || err.output || err.message,
      message: `Package repair failed: ${err.message}`,
    });
  } finally {
    gpuDriverInstallInProgress = false;
    res.end();
  }
}

app.get('/api/gpu/drivers', requireAuth, async (_req, res) => {
  try {
    const status = await detectGpuDriverStatus();
    return res.json(status);
  } catch (err) {
    return res.status(500).json({ error: `Failed to inspect GPU drivers: ${err.message}` });
  }
});

app.post('/api/gpu/drivers/install', requireAuth, handleStreamGpuDriverInstall);
app.post('/api/gpu/drivers/repair', requireAuth, handleStreamGpuDriverRepair);

app.post('/api/setup/gpu/install', async (req, res) => {
  if (hasAnyAdminCredential()) {
    return res.status(403).json({ error: 'Initial setup has already been completed.' });
  }
  return handleStreamGpuDriverInstall(req, res);
});

app.post('/api/setup/gpu/repair', async (req, res) => {
  if (hasAnyAdminCredential()) {
    return res.status(403).json({ error: 'Initial setup has already been completed.' });
  }
  return handleStreamGpuDriverRepair(req, res);
});

// --- One-Time First-Run Setup Wizard Endpoints ---
app.get('/api/setup/info', async (_req, res) => {
  if (hasAnyAdminCredential()) {
    return res.status(403).json({ error: 'Initial setup has already been completed.' });
  }
  try {
    const [cpuInfo, mem, fsList, gpu, gpuDrivers] = await Promise.all([
      si.cpu().catch(() => ({ brand: 'Unknown CPU', cores: os.cpus().length || 1 })),
      si.mem().catch(() => ({ total: os.totalmem() })),
      si.fsSize().catch(() => []),
      detectHostGpuCapabilities(),
      detectGpuDriverStatus().catch(() => null),
    ]);
    const mountedDrives = (fsList || [])
      .filter((d) => d.mount && !isSystemMountProtected(d.mount))
      .map((d) => ({
        fs: d.fs,
        type: d.type,
        mount: d.mount,
        sizeBytes: d.size || 0,
        availableBytes: d.available || Math.max(0, (d.size || 0) - (d.used || 0)),
      }));
    return res.json({
      hostname: os.hostname(),
      appsBaseDir: APPS_BASE_DIR,
      cpu: {
        model: [cpuInfo.manufacturer, cpuInfo.brand].filter(Boolean).join(' ').trim() || 'Server CPU',
        cores: cpuInfo.cores || os.cpus().length || 1,
      },
      memory: {
        totalGb: Math.max(1, Math.round((mem.total || os.totalmem()) / 1024 ** 3)),
      },
      gpu,
      gpuDrivers,
      mountedDrives,
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to inspect setup environment: ${err.message}` });
  }
});

app.post('/api/setup/complete', async (req, res) => {
  if (hasAnyAdminCredential()) {
    return res.status(403).json({ error: 'Setup has already been completed.' });
  }
  try {
    const {
      hostname,
      password,
      accentKey,
      uiStyle,
      animationsEnabled,
      appsBaseDir,
      defaultGpuForNewApps,
      cloudflareToken,
    } = req.body || {};

    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
    }

    const safeHost =
      typeof hostname === 'string' && hostname.trim() ? validateHostname(hostname) : os.hostname();
    const safeAccent =
      typeof accentKey === 'string' && ['lavender', 'sage', 'ocean', 'terracotta'].includes(accentKey)
        ? accentKey
        : 'lavender';
    const safeUiStyle =
      typeof uiStyle === 'string' && VALID_UI_STYLES.includes(uiStyle)
        ? uiStyle
        : 'liquid-glass';
    const safeAnimations = typeof animationsEnabled === 'boolean' ? animationsEnabled : true;
    const safeAppsDir =
      typeof appsBaseDir === 'string' && appsBaseDir.trim()
        ? validateAppsBaseDir(appsBaseDir)
        : APPS_BASE_DIR;
    const gpuDefault =
      typeof defaultGpuForNewApps === 'boolean' ? defaultGpuForNewApps : true;

    let cleanTunnelToken = '';
    if (typeof cloudflareToken === 'string' && cloudflareToken.trim()) {
      cleanTunnelToken = extractCloudflareTunnelToken(cloudflareToken);
    }

    // Store scrypt password hash in .admin-hash (0o600) and clear ADMIN_PASSWORD= in .env
    const envUpdates = {
      APPS_BASE_DIR: safeAppsDir,
    };
    if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 16) {
      sessionSecret = crypto.randomBytes(32).toString('hex');
      envUpdates.SESSION_SECRET = sessionSecret;
    }
    saveAdminPasswordHash(password, envUpdates);

    // Apply APPS_BASE_DIR live without requiring restart
    APPS_BASE_DIR = path.resolve(safeAppsDir);
    fs.mkdirSync(APPS_BASE_DIR, { recursive: true });

    // Save appearance & GPU defaults
    updateSettings({
      accentKey: safeAccent,
      uiStyle: safeUiStyle,
      animationsEnabled: safeAnimations,
      defaultGpuForNewApps: gpuDefault,
    });

    // Apply hostname when hostnamectl is available
    let hostnameApplied = safeHost === os.hostname();
    if (!hostnameApplied) {
      try {
        await execFileAsync('hostnamectl', ['set-hostname', safeHost], { timeout: 5000 });
        hostnameApplied = true;
      } catch {
        hostnameApplied = false;
      }
    }

    // Optionally connect Cloudflare Tunnel
    let tunnelResult = { status: 'skipped', message: '' };
    if (cleanTunnelToken) {
      try {
        const started = await startCloudflareTunnelContainer(cleanTunnelToken);
        tunnelResult = started.isRunning
          ? {
              status: 'connected',
              message: 'Cloudflare Tunnel connected.',
              containerId: started.containerId,
              uptime: started.uptime,
              logs: started.logs,
            }
          : {
              status: 'error',
              message:
                started.logs.filter(Boolean).slice(-1)[0] ||
                'Tunnel container exited immediately. You can retry in Settings → Cloudflare Tunnel.',
              containerId: started.containerId,
              uptime: started.uptime,
              logs: started.logs,
            };
      } catch (tunnelErr) {
        tunnelResult = {
          status: 'error',
          message: `Tunnel setup failed (${tunnelErr.message}). You can retry in Settings → Cloudflare Tunnel.`,
        };
      }
    }

    const token = signSessionToken();
    setSessionCookie(req, res, token);
    return res.json({
      ok: true,
      token,
      expiresIn: SESSION_TTL_SEC,
      hostname: os.hostname(),
      hostnameApplied,
      appsBaseDir: APPS_BASE_DIR,
      accentKey: safeAccent,
      uiStyle: safeUiStyle,
      animationsEnabled: safeAnimations,
      defaultGpuForNewApps: gpuDefault,
      tunnel: tunnelResult,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// --- Protected Telemetry Endpoint ---
app.get('/api/stats', requireAuth, async (req, res) => {
  try {
    const [cpuInfo, cpuLoad, cpuTemp, mem, fsList, netStats, netIfaces, osInfo, gpu] =
      await Promise.all([
        si.cpu(),
        si.currentLoad(),
        si.cpuTemperature(),
        si.mem(),
        si.fsSize(),
        si.networkStats(),
        si.networkInterfaces(),
        si.osInfo(),
        detectHostGpuCapabilities(),
      ]);

    const loadPercent = Math.round((cpuLoad.currentLoad || 0) * 10) / 10;
    cpuHistory.push(loadPercent);
    if (cpuHistory.length > 24) cpuHistory.shift();

    const primaryDisk =
      fsList.find((d) => d.mount === '/mnt/pool') ||
      fsList.find((d) => d.mount === '/') ||
      fsList[0] || {
        mount: '/',
        fs: 'ext4',
        used: 0,
        size: 1,
        use: 0,
      };

    const VIRTUAL_IFACE_RE = /^(lo|docker\d*|br-|veth|virbr|tun|tap|cni|flannel|wg)/i;
    const activeNet =
      netStats.find((n) => n.operstate === 'up' && n.iface && !VIRTUAL_IFACE_RE.test(n.iface)) ||
      netStats.find((n) => n.operstate === 'up' && n.iface !== 'lo') ||
      netStats[0] ||
      {};
    const rxMbps = Math.max(0, Math.round(((activeNet.rx_sec || 0) / (1024 * 1024)) * 100) / 100);
    const txMbps = Math.max(0, Math.round(((activeNet.tx_sec || 0) / (1024 * 1024)) * 100) / 100);

    const ipAddress = getPrimaryIpAddress(netIfaces);

    const notifCfg = getNotificationSettings();
    const cpuTempMain = Math.round(cpuTemp.main || 0);
    const gpuTempMain = Math.round(gpu?.temperatureC || 0);
    const diskPercent = Math.round((primaryDisk.use || 0) * 10) / 10;
    if (cpuTempMain >= notifCfg.thresholds.cpuTempC) {
      void emitAlert('highTemp', {
        title: `High CPU Temperature (${cpuTempMain}°C)`,
        message: `${os.hostname()} CPU reached ${cpuTempMain}°C (threshold ${notifCfg.thresholds.cpuTempC}°C).`,
        severity: 'warning',
        cooldownKey: 'highTemp:cpu',
        metadata: { metric: 'cpuTempC', value: cpuTempMain },
      });
    }
    if (gpu?.available && gpuTempMain >= notifCfg.thresholds.gpuTempC) {
      void emitAlert('highTemp', {
        title: `High GPU Temperature (${gpuTempMain}°C)`,
        message: `${os.hostname()} GPU reached ${gpuTempMain}°C (threshold ${notifCfg.thresholds.gpuTempC}°C).`,
        severity: 'warning',
        cooldownKey: 'highTemp:gpu',
        metadata: { metric: 'gpuTempC', value: gpuTempMain },
      });
    }
    if (diskPercent >= notifCfg.thresholds.diskUsedPercent) {
      void emitAlert('lowDisk', {
        title: `Low Disk Space (${diskPercent}% used)`,
        message: `Volume ${primaryDisk.mount || '/'} on ${os.hostname()} is ${diskPercent}% full.`,
        severity: 'warning',
        cooldownKey: `lowDisk:${primaryDisk.mount || '/'}`,
        metadata: { mount: primaryDisk.mount || '/', percent: diskPercent },
      });
    }

    res.json({
      hostname: os.hostname(),
      osName: `${osInfo.distro || 'Ubuntu Server'} ${osInfo.release || ''}`.trim(),
      ipAddress,
      uptimeSeconds: si.time().uptime || os.uptime(),
      timestamp: new Date().toISOString(),
      cpu: {
        model: `${cpuInfo.manufacturer || ''} ${cpuInfo.brand || 'x86_64 CPU'}`.trim(),
        cores: cpuInfo.cores || os.cpus().length,
        loadPercent,
        temperatureC: Math.round(cpuTemp.main || 0),
        history: [...cpuHistory],
      },
      memory: {
        usedGb: Math.round((mem.active / 1024 ** 3) * 10) / 10,
        totalGb: Math.round((mem.total / 1024 ** 3) * 10) / 10,
        percent: Math.round((mem.active / Math.max(1, mem.total)) * 1000) / 10,
        cachedGb: Math.round(((mem.buffcache || 0) / 1024 ** 3) * 10) / 10,
      },
      storage: {
        poolName: primaryDisk.mount === '/mnt/pool' ? 'Storage Pool' : 'Root Volume',
        mountPoint: primaryDisk.mount || '/',
        usedTb: Math.round((primaryDisk.used / 1024 ** 4) * 100) / 100,
        totalTb: Math.round((primaryDisk.size / 1024 ** 4) * 100) / 100,
        percent: Math.round((primaryDisk.use || 0) * 10) / 10,
        filesystem: primaryDisk.type || primaryDisk.fs || 'ext4',
      },
      network: {
        iface: activeNet.iface || 'eth0',
        rxMbps,
        txMbps,
        rxTotalGb: Math.round(((activeNet.rx_bytes || 0) / 1024 ** 3) * 10) / 10,
        txTotalGb: Math.round(((activeNet.tx_bytes || 0) / 1024 ** 3) * 10) / 10,
      },
      gpu,
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to collect host telemetry: ${err.message}` });
  }
});

// Lightweight snapshot tailored for native mobile home-screen widgets
app.get('/api/mobile/summary', requireAuth, async (_req, res) => {
  try {
    const [cpuLoad, cpuTemp, mem, fsList, gpu, containers, currentCommit] = await Promise.all([
      si.currentLoad(),
      si.cpuTemperature(),
      si.mem(),
      si.fsSize(),
      detectHostGpuCapabilities(),
      docker.listContainers({ all: true }).catch(() => []),
      readLocalCommitSha().catch(() => ''),
    ]);

    const primaryDisk =
      fsList.find((d) => d.mount === '/mnt/pool') ||
      fsList.find((d) => d.mount === '/') ||
      fsList[0] || { use: 0 };

    const visibleItems = (Array.isArray(containers) ? containers : [])
      .filter((c) => {
        const rawName = (c.Names?.[0] || '').replace(/^\//, '').toLowerCase();
        return rawName !== TUNNEL_CONTAINER_NAME.toLowerCase();
      })
      .map((c) => {
        const rawName = (c.Names?.[0] || c.Id?.slice(0, 12) || '').replace(/^\//, '');
        const state = String(c.State || '').toLowerCase();
        return {
          id: c.Id || rawName,
          name: rawName,
          slug: c.Labels?.['com.docker.compose.project'] || rawName,
          image: c.Image || '',
          composeProject: c.Labels?.['com.docker.compose.project'] || '',
          serviceName: c.Labels?.['com.docker.compose.service'] || '',
          status: state === 'running' ? 'running' : state === 'paused' ? 'paused' : 'stopped',
          gpuEnabled: false,
          ports: [],
          env: [],
        };
      });

    const grouped = groupContainersIntoApps(visibleItems);
    let runningApps = 0;
    let stoppedApps = 0;
    for (const item of grouped) {
      if (item.status === 'running') runningApps += 1;
      else stoppedApps += 1;
    }

    const updateAvailable = Boolean(
      lastUpdateAlertCommit && currentCommit && currentCommit !== lastUpdateAlertCommit,
    );

    return res.json({
      hostname: os.hostname(),
      version: readLocalAppVersion(),
      serverId: deviceStore.getServerId(),
      uptimeSeconds: Math.round(si.time().uptime || os.uptime()),
      cpuPercent: Math.round((cpuLoad.currentLoad || 0) * 10) / 10,
      cpuTempC: Math.round(cpuTemp.main || 0),
      memoryPercent: Math.round((mem.active / Math.max(1, mem.total)) * 1000) / 10,
      storagePercent: Math.round((primaryDisk.use || 0) * 10) / 10,
      gpu: {
        available: Boolean(gpu?.available),
        vendor: gpu?.vendor || 'none',
        model: gpu?.model || 'No GPU Detected',
        utilizationPercent: Number(gpu?.utilizationPercent) || 0,
        temperatureC: Number(gpu?.temperatureC) || 0,
        vramUsedMb: Number(gpu?.vramUsedMb) || 0,
        vramTotalMb: Number(gpu?.vramTotalMb) || 0,
      },
      runningApps,
      stoppedApps,
      updateAvailable,
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to collect mobile summary: ${err.message}` });
  }
});

// --- Protected Docker Apps Endpoints ---
app.get('/api/apps', requireAuth, async (req, res) => {
  try {
    const [containers, statsMap] = await Promise.all([
      docker.listContainers({ all: true }),
      fetchLiveContainerStatsMap(),
    ]);
    const rawHostHeader = String(req.headers.host || 'localhost').trim();
    let reqHost = 'localhost';
    try {
      reqHost = new URL(`http://${rawHostHeader}`).hostname || 'localhost';
    } catch {
      reqHost = rawHostHeader.startsWith('[')
        ? rawHostHeader.slice(0, rawHostHeader.indexOf(']') + 1) || 'localhost'
        : rawHostHeader.split(':')[0] || 'localhost';
    }
    const overrides = getAppOverrides();

    const visibleContainers = containers.filter((c) => {
      const rawName = (c.Names?.[0] || '').replace(/^\//, '').toLowerCase();
      return rawName !== TUNNEL_CONTAINER_NAME.toLowerCase();
    });

    const settled = await Promise.allSettled(
      visibleContainers.map(async (c) => {
        const containerObj = docker.getContainer(c.Id);
        const inspect = await containerObj.inspect();
        const rawName = (c.Names?.[0] || c.Id.slice(0, 12)).replace(/^\//, '');
        const slug = inspect.Config?.Labels?.['com.docker.compose.project'] || rawName;

        const deviceRequests = inspect.HostConfig?.DeviceRequests || [];
        const hasNvidia = deviceRequests.some(
          (dr) =>
            dr.Driver === 'nvidia' ||
            (Array.isArray(dr.Capabilities) &&
              dr.Capabilities.some((group) => Array.isArray(group) && group.includes('gpu'))),
        );
        const devices = inspect.HostConfig?.Devices || [];
        const hasDri = devices.some(
          (d) => typeof d.PathOnHost === 'string' && d.PathOnHost.startsWith('/dev/dri'),
        );

        const gpuEnabled = hasNvidia || hasDri;
        const gpuMode =
          hasNvidia && hasDri ? 'both' : hasNvidia ? 'nvidia' : hasDri ? 'dri' : 'none';

        const portBindings = inspect.HostConfig?.PortBindings || {};
        const ports = [];
        for (const [containerSpec, bindings] of Object.entries(portBindings)) {
          const [cPortStr, proto] = containerSpec.split('/');
          const cPort = Number(cPortStr);
          if (Array.isArray(bindings)) {
            for (const b of bindings) {
              const hPort = Number(b.HostPort);
              if (hPort) {
                ports.push({
                  hostPort: hPort,
                  containerPort: cPort,
                  protocol: proto === 'udp' ? 'udp' : 'tcp',
                });
              }
            }
          }
        }

        const appOverride = overrides[slug] || overrides[c.Id] || {};
        const fallbackPort = ports[0]?.hostPort || null;
        const resolvedLaunch = resolveEffectiveWebUrl({
          host: reqHost,
          protocol: appOverride.protocol === 'https' ? 'https' : 'http',
          primaryPort: appOverride.primaryPort ?? null,
          customUrl: appOverride.customUrl || '',
          fallbackPort,
        });

        const env = (inspect.Config?.Env || []).map((entry) => {
          const idx = entry.indexOf('=');
          const key = idx >= 0 ? entry.slice(0, idx) : entry;
          const val = idx >= 0 ? entry.slice(idx + 1) : '';
          return maskSensitiveEnv(key, val);
        });

        const composeDir = extractComposeDir(inspect);
        const composePath = findComposeFile(composeDir);
        let composeYaml = '';
        if (composePath) {
          try {
            composeYaml = fs.readFileSync(composePath, 'utf8');
          } catch {
            composeYaml = '';
          }
        }

        const status =
          c.State === 'running'
            ? 'running'
            : c.State === 'restarting'
              ? 'restarting'
              : 'stopped';

        const stat = statsMap.get(c.Id) || statsMap.get(c.Id.slice(0, 12));
        const hostMemLimit = inspect.HostConfig?.Memory
          ? Math.round(inspect.HostConfig.Memory / (1024 * 1024))
          : null;
        const hostCpuLimit = inspect.HostConfig?.NanoCpus
          ? Math.round((inspect.HostConfig.NanoCpus / 1e9) * 100) / 100
          : null;

        const composeProject = inspect.Config?.Labels?.['com.docker.compose.project'] || '';
        const serviceName = inspect.Config?.Labels?.['com.docker.compose.service'] || '';

        return {
          id: c.Id,
          slug,
          name: rawName,
          image: c.Image,
          category: inferCategory(rawName, c.Image),
          description: inspect.Config?.Labels?.['org.opencontainers.image.description'] || c.Image,
          status,
          gpuEnabled,
          gpuMode,
          webPort: resolvedLaunch.webPort,
          webUrl: resolvedLaunch.webUrl,
          override: {
            protocol: appOverride.protocol === 'https' ? 'https' : 'http',
            primaryPort: appOverride.primaryPort ?? null,
            customUrl: appOverride.customUrl || '',
          },
          memoryLimitMb: hostMemLimit ?? appOverride.memoryLimitMb ?? null,
          cpuLimit: hostCpuLimit ?? appOverride.cpuLimit ?? null,
          uptime: c.Status || status,
          cpuPercent: status === 'running' ? stat?.cpuPercent || 0 : 0,
          memoryMb: status === 'running' ? stat?.memoryMb || 0 : 0,
          ports,
          env,
          composeYaml,
          composePath: composePath || '',
          composeProject,
          serviceName,
          logs: [],
        };
      }),
    );

    const detailed = settled
      .filter((item) => item.status === 'fulfilled' && item.value)
      .map((item) => item.value);

    const groupedApps = groupContainersIntoApps(detailed);
    for (const appItem of groupedApps) {
      const prevStatus = lastRunningApps.get(appItem.id);
      if (prevStatus === 'running' && appItem.status !== 'running') {
        void emitAlert('containerStopped', {
          title: `${appItem.name} Stopped`,
          message: `Container "${appItem.name}" on ${os.hostname()} changed from running to ${appItem.status}.`,
          severity: 'critical',
          cooldownKey: `containerStopped:${appItem.id}`,
          metadata: { appId: appItem.id, slug: appItem.slug, status: appItem.status },
        });
      }
      lastRunningApps.set(appItem.id, appItem.status);
    }

    res.json({ apps: groupedApps });
  } catch (err) {
    res.status(500).json({ error: `Unable to query Docker daemon: ${err.message}` });
  }
});

function parseSsListeningPorts(stdout) {
  const ports = [];
  const seen = new Set();
  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('Netid')) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 5) continue;
    const protoRaw = parts[0].toLowerCase();
    const protocol = protoRaw.startsWith('udp') ? 'udp' : protoRaw.startsWith('tcp') ? 'tcp' : null;
    if (!protocol) continue;
    const localAddr = parts[4] || '';
    const lastColon = localAddr.lastIndexOf(':');
    if (lastColon === -1) continue;
    const port = Number(localAddr.slice(lastColon + 1));
    if (!Number.isInteger(port) || port < 1 || port > 65535) continue;
    const key = `${port}/${protocol}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const procMatch = line.match(/users:\(\("([^"]+)"/);
    const service = procMatch ? procMatch[1] : 'System service';
    ports.push({ port, protocol, service });
  }
  return ports;
}

app.get('/api/system/ports', requireAuth, async (_req, res) => {
  const ports = [];
  const seen = new Set();
  try {
    const { stdout } = await execFileAsync('ss', ['-tulnp'], { timeout: 5000 });
    for (const item of parseSsListeningPorts(stdout)) {
      const key = `${item.port}/${item.protocol}`;
      if (!seen.has(key)) {
        seen.add(key);
        ports.push(item);
      }
    }
  } catch {
    // ss may not be available in minimal containers; fall back to Docker container ports below
  }

  try {
    const containers = await docker.listContainers({ all: false });
    for (const ctr of containers) {
      const name = (ctr.Names?.[0] || ctr.Id.slice(0, 12)).replace(/^\//, '');
      for (const p of ctr.Ports || []) {
        if (!p.PublicPort) continue;
        const protocol = p.Type === 'udp' ? 'udp' : 'tcp';
        const key = `${p.PublicPort}/${protocol}`;
        if (!seen.has(key)) {
          seen.add(key);
          ports.push({ port: Number(p.PublicPort), protocol, service: name });
        }
      }
    }
  } catch {
    // Ignore Docker query failure if daemon is unreachable
  }

  return res.json({ ports });
});

function isInsideManagedAppDataRoot(targetPath) {
  const normalized = path.resolve(targetPath);
  const roots = [APPS_BASE_DIR, STACKS_BASE_DIR, APPDATA_BASE_DIR].map((r) => path.resolve(r));
  return roots.some((root) => isPathStrictlyInside(normalized, root));
}

function applyDirectoryOwnershipBestEffort(dirPath, spec, counters) {
  const maxEntries = 2000;
  const walk = (current, depth) => {
    if (counters.visited >= maxEntries || depth > 6) return;
    let stat;
    try {
      stat = fs.lstatSync(current);
    } catch {
      return;
    }
    if (stat.isSymbolicLink()) return;
    counters.visited += 1;
    try {
      fs.chownSync(current, spec.uid, spec.gid);
    } catch {
      // May fail if backend is not running as root or on filesystems without Unix ownership
    }
    try {
      if (stat.isDirectory()) {
        fs.chmodSync(current, spec.dirMode);
      } else if (spec.fileMode !== null && stat.isFile()) {
        const nextMode = (stat.mode & 0o777) | spec.fileMode;
        fs.chmodSync(current, nextMode);
      }
    } catch {
      // Ignore permission changes unsupported by filesystem
    }
    if (stat.isDirectory()) {
      counters.updated += 1;
      if (spec.recursive) {
        let entries = [];
        try {
          entries = fs.readdirSync(current);
        } catch {
          return;
        }
        for (const name of entries) {
          walk(path.join(current, name), depth + 1);
          if (counters.visited >= maxEntries) break;
        }
      }
    }
  };
  walk(dirPath, 0);
}

function ensureSafeHostVolumeDirs(composeYaml) {
  const created = [];
  const adjusted = [];
  const hostPaths = extractHostVolumePaths(composeYaml);
  const ownershipSpec = detectVolumeOwnershipSpec(composeYaml);
  const counters = { visited: 0, updated: 0 };

  for (const rawHostPath of hostPaths) {
    // Skip socket/device/system config mounts that should never be mkdir'd
    if (
      rawHostPath.startsWith('/var/run/') ||
      rawHostPath.startsWith('/dev/') ||
      rawHostPath.startsWith('/etc/') ||
      rawHostPath.startsWith('/proc/') ||
      rawHostPath.startsWith('/sys/')
    ) {
      continue;
    }
    try {
      if (isCriticalOrSymlinkProtected(rawHostPath)) continue;
      if (!fs.existsSync(rawHostPath)) {
        fs.mkdirSync(rawHostPath, { recursive: true });
        created.push(rawHostPath);
      }
      if (ownershipSpec && isInsideManagedAppDataRoot(rawHostPath)) {
        applyDirectoryOwnershipBestEffort(rawHostPath, ownershipSpec, counters);
        adjusted.push(rawHostPath);
      }
    } catch {
      // Leave non-creatable optional mounts (e.g. unmounted media pool) for Docker to report clearly
    }
  }
  return { created, adjusted, ownershipLabel: ownershipSpec?.label || null };
}

app.post('/api/apps/install', requireAuth, async (req, res) => {
  const wantsStream =
    Boolean(req.body?.stream) ||
    String(req.headers.accept || '').includes('application/x-ndjson');

  const emit = (payload) => {
    if (wantsStream && !res.writableEnded) {
      res.write(`${JSON.stringify(payload)}\n`);
    }
  };

  try {
    const { appId, name, composeYaml, gpuEnabled, protocol, webPort } = req.body || {};
    if (typeof composeYaml !== 'string' || !composeYaml.trim()) {
      return res.status(400).json({ error: 'composeYaml is required.' });
    }

    const slug = sanitizeAppSlug(appId || name || 'custom-app');
    const stackDir = resolveSafeAppDir(APPS_BASE_DIR, slug);

    if (wantsStream) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
    }

    emit({ step: 'prepare', message: `Preparing stack directory ${stackDir}...` });
    fs.mkdirSync(stackDir, { recursive: true });

    const hostGpu = await detectHostGpuCapabilities();
    const capabilities = {
      hasNvidia: hostGpu.hasNvidia,
      hasDri: hostGpu.hasDri,
    };

    const targetServiceName = inferPrimaryComposeService(composeYaml, slug);
    const finalYaml = applyGpuPassthrough(
      composeYaml,
      Boolean(gpuEnabled),
      capabilities,
      targetServiceName,
    );
    const composePath = path.join(stackDir, 'docker-compose.yml');
    fs.writeFileSync(composePath, finalYaml, 'utf8');
    emit({ step: 'compose', message: `Wrote ${composePath}` });

    const volumeResult = ensureSafeHostVolumeDirs(finalYaml);
    if (volumeResult.created.length > 0) {
      emit({
        step: 'volumes',
        message: `Created ${volumeResult.created.length} host volume director${volumeResult.created.length === 1 ? 'y' : 'ies'}.`,
      });
    }
    if (volumeResult.adjusted.length > 0 && volumeResult.ownershipLabel) {
      emit({
        step: 'permissions',
        message: `Applied ${volumeResult.ownershipLabel} permissions on ${volumeResult.adjusted.length} volume director${volumeResult.adjusted.length === 1 ? 'y' : 'ies'}.`,
      });
    }

    if (gpuEnabled && (capabilities.hasNvidia || capabilities.hasDri)) {
      emit({
        step: 'gpu',
        message: `Enabled GPU passthrough (${capabilities.hasNvidia ? 'NVIDIA runtime' : ''}${capabilities.hasNvidia && capabilities.hasDri ? ' + ' : ''}${capabilities.hasDri ? '/dev/dri' : ''})${targetServiceName ? ` on ${targetServiceName}` : ''}.`,
      });
    }

    emit({ step: 'deploy', message: `Running docker compose up -d for ${slug}...` });

    let output = '';
    if (wantsStream) {
      await runCommandStreaming('docker', ['compose', '-f', composePath, 'up', '-d'], {
        env: process.env,
        cwd: stackDir,
        onLine: (line) => {
          output += `${line}\n`;
          emit({ step: 'docker', message: line });
        },
      });
    } else {
      const { stdout, stderr } = await execFileAsync(
        'docker',
        ['compose', '-f', composePath, 'up', '-d'],
        { cwd: stackDir, timeout: 300000 },
      );
      output = `${stdout}\n${stderr}`.trim();
    }

    if (protocol === 'https' || protocol === 'http') {
      const safePort =
        webPort === null || webPort === undefined || webPort === '' ? null : Number(webPort);
      const validPort =
        safePort !== null && Number.isInteger(safePort) && safePort >= 1 && safePort <= 65535
          ? safePort
          : null;
      const overrides = getAppOverrides();
      overrides[slug] = {
        ...(overrides[slug] || {}),
        protocol,
        ...(validPort !== null ? { primaryPort: validPort } : {}),
      };
      saveAppOverrides(overrides);
    }

    const detected = detectGpuInCompose(finalYaml);
    const resultPayload = {
      ok: true,
      slug,
      composePath,
      gpuEnabled: detected.enabled,
      output: output.trim(),
    };

    if (wantsStream) {
      emit({
        step: 'done',
        done: true,
        message: `${name || slug} is deployed and running.`,
        ...resultPayload,
      });
      return res.end();
    }
    return res.json(resultPayload);
  } catch (err) {
    if (wantsStream) {
      emit({
        step: 'error',
        error: true,
        done: true,
        message: `Installation failed: ${err.message}`,
      });
      return res.end();
    }
    return res.status(500).json({ error: `Installation failed: ${err.message}` });
  }
});

app.post('/api/apps/:id/override', requireAuth, async (req, res) => {
  try {
    const id = validateContainerId(req.params.id);
    const container = docker.getContainer(id);
    const inspect = await container.inspect();
    const rawName = (inspect.Name || id).replace(/^\//, '');
    const slug = inspect.Config?.Labels?.['com.docker.compose.project'] || rawName;

    const { protocol, primaryPort, customUrl } = req.body || {};
    const safeProto = protocol === 'https' ? 'https' : 'http';
    const safePort =
      primaryPort === null || primaryPort === undefined || primaryPort === ''
        ? null
        : Number(primaryPort);
    if (safePort !== null && (!Number.isInteger(safePort) || safePort < 1 || safePort > 65535)) {
      return res.status(400).json({ error: 'primaryPort must be between 1 and 65535.' });
    }
    const safeCustomUrl = validateCustomLaunchUrl(typeof customUrl === 'string' ? customUrl : '');

    const overrides = getAppOverrides();
    overrides[slug] = {
      ...(overrides[slug] || {}),
      protocol: safeProto,
      primaryPort: safePort,
      customUrl: safeCustomUrl,
    };
    saveAppOverrides(overrides);

    return res.json({ ok: true, slug, override: overrides[slug] });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/apps/:id/ports', requireAuth, async (req, res) => {
  try {
    const id = validateContainerId(req.params.id);
    const rawPorts = req.body?.ports;
    if (!Array.isArray(rawPorts)) {
      return res.status(400).json({ error: 'ports must be an array of port mappings.' });
    }

    const container = docker.getContainer(id);
    const inspect = await container.inspect();
    if (inspect.State?.Running) {
      return res.status(409).json({
        error: 'Stop this container before editing its port mappings.',
      });
    }

    const rawName = (inspect.Name || id).replace(/^\//, '');
    const slug = inspect.Config?.Labels?.['com.docker.compose.project'] || rawName;
    const serviceName = inspect.Config?.Labels?.['com.docker.compose.service'];
    const composeDir = extractComposeDir(inspect);
    const composePath = findComposeFile(composeDir);

    if (!composeDir || !composePath) {
      return res.status(400).json({
        error: 'Container is not managed by an on-disk docker-compose.yml stack.',
      });
    }

    const normalizedPorts = [];
    for (const entry of rawPorts) {
      const hostPort = Number(entry?.hostPort);
      const containerPort = Number(entry?.containerPort);
      const protocol = entry?.protocol === 'udp' ? 'udp' : 'tcp';
      if (!Number.isInteger(hostPort) || hostPort < 1 || hostPort > 65535) {
        return res.status(400).json({ error: `Invalid host port: ${entry?.hostPort}` });
      }
      if (!Number.isInteger(containerPort) || containerPort < 1 || containerPort > 65535) {
        return res.status(400).json({ error: `Invalid container port: ${entry?.containerPort}` });
      }
      normalizedPorts.push({ hostPort, containerPort, protocol });
    }

    const oldPortBindings = inspect.HostConfig?.PortBindings || {};
    const oldPortsList = [];
    for (const [key, bindings] of Object.entries(oldPortBindings)) {
      if (!Array.isArray(bindings)) continue;
      const [cPort, proto] = key.split('/');
      for (const b of bindings) {
        if (b?.HostPort) {
          oldPortsList.push({
            hostPort: Number(b.HostPort),
            containerPort: Number(cPort),
            protocol: proto === 'udp' ? 'udp' : 'tcp',
          });
        }
      }
    }

    const existingYaml = fs.readFileSync(composePath, 'utf8');
    let updatedYaml;
    try {
      updatedYaml = applyPortsToCompose(existingYaml, normalizedPorts, serviceName);
    } catch (validationErr) {
      return res.status(400).json({ error: validationErr.message });
    }
    fs.writeFileSync(composePath, updatedYaml, 'utf8');

    try {
      const recreateArgs = ['compose', '-f', composePath, 'up', '--no-start', '--force-recreate'];
      if (serviceName && /^[a-zA-Z0-9._-]+$/.test(serviceName)) {
        recreateArgs.push(serviceName);
      }
      await execFileAsync('docker', recreateArgs, { cwd: composeDir, timeout: 120000 });
    } catch (composeErr) {
      try {
        fs.writeFileSync(composePath, existingYaml, 'utf8');
      } catch {
        // Ignore rollback write failure
      }
      throw composeErr;
    }

    const overrides = getAppOverrides();
    const currentOverride = overrides[slug] || {};
    const previousPrimary = currentOverride.primaryPort ?? oldPortsList[0]?.hostPort ?? null;
    const nextFirstTcp =
      normalizedPorts.find((p) => p.protocol === 'tcp')?.hostPort ??
      normalizedPorts[0]?.hostPort ??
      null;

    let nextWebPort = nextFirstTcp;
    if (previousPrimary !== null) {
      const matchedOld = oldPortsList.find((p) => p.hostPort === previousPrimary);
      const matchedNew = matchedOld
        ? normalizedPorts.find(
            (p) =>
              p.containerPort === matchedOld.containerPort && p.protocol === matchedOld.protocol,
          )
        : null;
      if (matchedNew) {
        nextWebPort = matchedNew.hostPort;
      }
    }

    overrides[slug] = {
      ...currentOverride,
      primaryPort: nextWebPort,
    };
    saveAppOverrides(overrides);

    return res.json({
      ok: true,
      slug,
      ports: normalizedPorts,
      composeYaml: updatedYaml,
      webPort: nextWebPort,
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to update port mappings: ${err.message}` });
  }
});

app.post('/api/apps/:id/resources', requireAuth, async (req, res) => {
  try {
    const id = validateContainerId(req.params.id);
    const { memoryLimitMb, cpuLimit } = req.body || {};

    let cleanMem = null;
    if (memoryLimitMb !== null && memoryLimitMb !== undefined && memoryLimitMb !== '') {
      const parsedMem = Number(memoryLimitMb);
      if (!Number.isFinite(parsedMem)) {
        return res.status(400).json({ error: 'memoryLimitMb must be a valid finite number.' });
      }
      if (parsedMem > 0) {
        cleanMem = Math.round(parsedMem);
        if (cleanMem < 64 || cleanMem > 262144) {
          return res.status(400).json({ error: 'memoryLimitMb must be between 64 and 262144 MB.' });
        }
      }
    }

    let cleanCpu = null;
    if (cpuLimit !== null && cpuLimit !== undefined && cpuLimit !== '') {
      const parsedCpu = Number(cpuLimit);
      if (!Number.isFinite(parsedCpu)) {
        return res.status(400).json({ error: 'cpuLimit must be a valid finite number.' });
      }
      if (parsedCpu > 0) {
        cleanCpu = Math.round(parsedCpu * 100) / 100;
        if (cleanCpu < 0.25 || cleanCpu > 128) {
          return res.status(400).json({ error: 'cpuLimit must be between 0.25 and 128 cores.' });
        }
      }
    }

    const container = docker.getContainer(id);
    const inspect = await container.inspect();
    const rawName = (inspect.Name || id).replace(/^\//, '');
    const slug = inspect.Config?.Labels?.['com.docker.compose.project'] || rawName;

    // Apply live limit via docker update
    const updateArgs = ['update'];
    if (cleanMem !== null) {
      updateArgs.push('--memory', `${cleanMem}m`, '--memory-swap', `${cleanMem}m`);
    } else {
      updateArgs.push('--memory', '0', '--memory-swap', '0');
    }
    if (cleanCpu !== null) {
      updateArgs.push('--cpus', String(cleanCpu));
    } else {
      updateArgs.push('--cpus', '0');
    }
    updateArgs.push(id);
    await execFileAsync('docker', updateArgs, { timeout: 20000 });

    // Persist in compose YAML if present
    const composeDir = extractComposeDir(inspect);
    const composePath = findComposeFile(composeDir);
    let updatedYaml = '';
    if (composePath) {
      const existingYaml = fs.readFileSync(composePath, 'utf8');
      const serviceName = inspect.Config?.Labels?.['com.docker.compose.service'];
      updatedYaml = applyResourceLimitsToCompose(
        existingYaml,
        { memoryLimitMb: cleanMem, cpuLimit: cleanCpu },
        serviceName,
      );
      fs.writeFileSync(composePath, updatedYaml, 'utf8');
    }

    const overrides = getAppOverrides();
    overrides[slug] = {
      ...(overrides[slug] || {}),
      memoryLimitMb: cleanMem,
      cpuLimit: cleanCpu,
    };
    saveAppOverrides(overrides);

    return res.json({
      ok: true,
      memoryLimitMb: cleanMem,
      cpuLimit: cleanCpu,
      composeYaml: updatedYaml,
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to apply resource limits: ${err.message}` });
  }
});

app.post('/api/apps/:id/update', requireAuth, async (req, res) => {
  try {
    const id = validateContainerId(req.params.id);
    const container = docker.getContainer(id);
    const inspect = await container.inspect();
    const composeDir = extractComposeDir(inspect);
    const composePath = findComposeFile(composeDir);

    if (!composeDir || !composePath) {
      return res.status(400).json({
        error: 'Container is not managed by an on-disk docker-compose.yml stack.',
      });
    }

    res.setHeader('Content-Type', 'application/x-ndjson');
    res.setHeader('Cache-Control', 'no-cache');

    const sendLine = (payload) => {
      res.write(`${JSON.stringify(payload)}\n`);
    };

    sendLine({ step: 'pulling', message: `Pulling latest images for ${path.basename(composeDir)}...` });
    const pullRes = await execFileAsync('docker', ['compose', '-f', composePath, 'pull'], {
      cwd: composeDir,
      timeout: 300000,
    });
    if (pullRes.stdout || pullRes.stderr) {
      sendLine({ step: 'pulling', message: `${pullRes.stdout}\n${pullRes.stderr}`.trim() });
    }

    sendLine({ step: 'recreating', message: 'Recreating container with updated image...' });
    const upRes = await execFileAsync('docker', ['compose', '-f', composePath, 'up', '-d'], {
      cwd: composeDir,
      timeout: 180000,
    });
    sendLine({
      step: 'complete',
      done: true,
      message: `${upRes.stdout}\n${upRes.stderr}`.trim() || 'Container updated cleanly.',
    });
    return res.end();
  } catch (err) {
    if (!res.headersSent) {
      return res.status(500).json({ error: `Container update failed: ${err.message}` });
    }
    res.write(`${JSON.stringify({ step: 'error', error: err.message, done: true })}\n`);
    return res.end();
  }
});

app.post('/api/apps/:id/gpu', requireAuth, async (req, res) => {
  try {
    const id = validateContainerId(req.params.id);
    const { gpuEnabled } = req.body || {};
    if (typeof gpuEnabled !== 'boolean') {
      return res.status(400).json({ error: 'gpuEnabled boolean is required.' });
    }

    const container = docker.getContainer(id);
    const inspect = await container.inspect();
    const composeDir = extractComposeDir(inspect);
    const composePath = findComposeFile(composeDir);

    if (!composeDir || !composePath) {
      return res.status(400).json({
        error: 'Container does not have an associated docker-compose.yml directory on disk.',
      });
    }

    const resolvedCompose = path.resolve(composePath);
    const existingYaml = fs.readFileSync(resolvedCompose, 'utf8');
    const hostGpu = await detectHostGpuCapabilities();
    const serviceName = inspect.Config?.Labels?.['com.docker.compose.service'];

    const updatedYaml = applyGpuPassthrough(
      existingYaml,
      gpuEnabled,
      {
        hasNvidia: hostGpu.hasNvidia,
        hasDri: hostGpu.hasDri,
      },
      serviceName,
    );

    fs.writeFileSync(resolvedCompose, updatedYaml, 'utf8');

    let stdout;
    let stderr;
    try {
      const resExec = await execFileAsync(
        'docker',
        ['compose', '-f', resolvedCompose, 'up', '-d', '--force-recreate'],
        { cwd: composeDir, timeout: 180000 },
      );
      stdout = resExec.stdout;
      stderr = resExec.stderr;
    } catch (composeErr) {
      try {
        fs.writeFileSync(resolvedCompose, existingYaml, 'utf8');
      } catch {
        // Ignore rollback write failure
      }
      throw composeErr;
    }

    return res.json({
      ok: true,
      gpuEnabled,
      composeYaml: updatedYaml,
      output: `${stdout}\n${stderr}`.trim(),
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to toggle GPU passthrough: ${err.message}` });
  }
});

app.post('/api/apps/:id/:action', requireAuth, async (req, res) => {
  try {
    const id = validateContainerId(req.params.id);
    const action = req.params.action;
    const allowed = new Set(['start', 'stop', 'restart', 'remove', 'uninstall']);
    if (!allowed.has(action)) {
      return res.status(400).json({ error: `Unsupported container action: ${action}` });
    }

    const container = docker.getContainer(id);
    let deletedData = false;

    if (action === 'start' || action === 'stop' || action === 'restart') {
      const inspect = await container.inspect();
      const composeDir = extractComposeDir(inspect);
      const composePath = findComposeFile(composeDir);

      if (composeDir && composePath) {
        await execFileAsync('docker', ['compose', '-f', composePath, action], {
          cwd: composeDir,
          timeout: 120000,
        });
      } else if (action === 'start') {
        await container.start();
      } else if (action === 'stop') {
        await container.stop();
      } else {
        await container.restart();
      }
    } else if (action === 'remove' || action === 'uninstall') {
      const deleteData = Boolean(req.body?.deleteData);
      const inspect = await container.inspect();
      const composeDir = extractComposeDir(inspect);
      const composePath = findComposeFile(composeDir);

      if (composeDir && composePath) {
        const downArgs = ['compose', '-f', composePath, 'down'];
        if (deleteData) downArgs.push('--volumes');
        await execFileAsync('docker', downArgs, {
          cwd: composeDir,
          timeout: 60000,
        });
      } else {
        await container.remove({ force: true, v: deleteData });
      }

      if (deleteData && composeDir) {
        const insideApps = isCanonicalPathStrictlyInside(composeDir, APPS_BASE_DIR);
        const insideStacks = isCanonicalPathStrictlyInside(composeDir, STACKS_BASE_DIR);
        if (insideApps || insideStacks) {
          fs.rmSync(composeDir, { recursive: true, force: true });
          deletedData = true;
        }
        const projectSlug = inspect.Config?.Labels?.['com.docker.compose.project'];
        if (projectSlug) {
          try {
            const legacyDataDir = resolveSafeAppDir(APPDATA_BASE_DIR, projectSlug);
            if (
              fs.existsSync(legacyDataDir) &&
              isCanonicalPathStrictlyInside(legacyDataDir, APPDATA_BASE_DIR)
            ) {
              fs.rmSync(legacyDataDir, { recursive: true, force: true });
              deletedData = true;
            }
          } catch {
            // Ignore invalid project slug
          }
        }
      }
    }

    return res.json({ ok: true, id, action, deletedData });
  } catch (err) {
    return res.status(500).json({ error: `Action "${req.params.action}" failed: ${err.message}` });
  }
});

app.get('/api/apps/:id/logs', requireAuth, async (req, res) => {
  try {
    const id = validateContainerId(req.params.id);
    const tail = Math.min(500, Math.max(10, Number(req.query.tail) || 150));
    const streamMode = req.query.stream === 'true';
    const container = docker.getContainer(id);

    if (!streamMode) {
      const raw = await container.logs({
        stdout: true,
        stderr: true,
        tail,
        timestamps: true,
        follow: false,
      });
      return res.json({ logs: demuxDockerLogs(raw) });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const logStream = await container.logs({
      stdout: true,
      stderr: true,
      tail,
      timestamps: true,
      follow: true,
    });

    const demuxer = createDockerLogDemuxer((line) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ line })}\n\n`);
      }
    });

    logStream.on('data', (chunk) => {
      demuxer.push(chunk);
    });

    logStream.on('end', () => {
      demuxer.flush();
      if (!res.writableEnded) {
        res.end();
      }
    });

    logStream.on('error', (err) => {
      demuxer.flush();
      if (!res.writableEnded) {
        res.write(`event: error\ndata: ${JSON.stringify({ error: err.message })}\n\n`);
        res.end();
      }
    });

    req.on('close', () => {
      if (typeof logStream.destroy === 'function') {
        logStream.destroy();
      }
    });
  } catch (err) {
    if (!res.headersSent) {
      return res.status(500).json({ error: `Unable to fetch logs: ${err.message}` });
    }
    res.end();
  }
});

// --- Protected Docker Hub Search ---
app.get('/api/hub/search', requireAuth, async (req, res) => {
  try {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const query = rawQ || 'linuxserver';
    const url = `https://hub.docker.com/v2/search/repositories/?query=${encodeURIComponent(query)}&page_size=24`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return res.status(502).json({ error: 'Docker Hub search unavailable.' });
    }
    const data = await response.json();
    const results = Array.isArray(data.results)
      ? data.results.map(normalizeDockerHubResult)
      : [];
    return res.json({ query, results });
  } catch (err) {
    return res.status(500).json({ error: `Docker Hub search failed: ${err.message}` });
  }
});

// --- Protected Image Metadata Inspection (ExposedPorts & Volumes) ---
const REGISTRY_ACCEPT = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');

function parseWwwAuthenticate(headerValue) {
  if (typeof headerValue !== 'string' || !/^bearer\s+/i.test(headerValue)) return null;
  const params = {};
  const re = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
  let match;
  while ((match = re.exec(headerValue)) !== null) {
    params[match[1].toLowerCase()] = match[2];
  }
  return params.realm ? params : null;
}

async function fetchWithValidatedRedirects(url, options = {}, maxRedirects = 4) {
  let currentUrl = url;
  const initialOrigin = new URL(url).origin;
  let currentHeaders = { ...(options.headers || {}) };

  for (let i = 0; i <= maxRedirects; i += 1) {
    const parsedCurrent = await assertSafeRegistryUrlResolved(currentUrl);
    if (parsedCurrent.origin !== initialOrigin) {
      // Never leak Authorization/Cookie tokens across cross-origin CDN redirects
      const stripped = {};
      for (const [k, v] of Object.entries(currentHeaders)) {
        const lower = k.toLowerCase();
        if (lower !== 'authorization' && lower !== 'cookie') {
          stripped[k] = v;
        }
      }
      currentHeaders = stripped;
    }

    const res = await fetch(currentUrl, {
      ...options,
      headers: currentHeaders,
      redirect: 'manual',
      signal: AbortSignal.timeout(7000),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    return res;
  }
  throw new Error('Too many redirects while contacting container registry.');
}

async function fetchRegistryBearerToken(challenge, ref) {
  if (!challenge?.realm || !isSafeHttpsUrl(challenge.realm)) {
    return null;
  }
  const tokenUrl = new URL(challenge.realm);
  if (challenge.service) tokenUrl.searchParams.set('service', challenge.service);
  tokenUrl.searchParams.set('scope', challenge.scope || `repository:${ref.repository}:pull`);
  const res = await fetchWithValidatedRedirects(tokenUrl.toString(), {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.token || data.access_token || null;
}

async function inspectImageViaRegistryV2(ref) {
  const manifestUrl = `https://${ref.registry}/v2/${ref.repository}/manifests/${encodeURIComponent(ref.tag)}`;
  let token = null;
  let manifestRes = await fetchWithValidatedRedirects(manifestUrl, {
    headers: { Accept: REGISTRY_ACCEPT },
  });

  if (manifestRes.status === 401) {
    const challenge = parseWwwAuthenticate(manifestRes.headers.get('www-authenticate'));
    token = await fetchRegistryBearerToken(challenge, ref);
    if (!token) {
      throw new Error('Registry authentication failed.');
    }
    manifestRes = await fetchWithValidatedRedirects(manifestUrl, {
      headers: {
        Accept: REGISTRY_ACCEPT,
        Authorization: `Bearer ${token}`,
      },
    });
  }

  if (!manifestRes.ok) {
    throw new Error(`Registry returned ${manifestRes.status} for ${ref.fullImage}`);
  }

  let manifest = await manifestRes.json();
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

  if (Array.isArray(manifest?.manifests) && manifest.manifests.length > 0) {
    const preferred =
      manifest.manifests.find(
        (m) => m?.platform?.os === 'linux' && m?.platform?.architecture === 'amd64',
      ) ||
      manifest.manifests.find((m) => m?.platform?.os === 'linux') ||
      manifest.manifests[0];
    if (!preferred?.digest) {
      throw new Error('Manifest list missing target digest.');
    }
    const targetManifestUrl = `https://${ref.registry}/v2/${ref.repository}/manifests/${encodeURIComponent(preferred.digest)}`;
    const childRes = await fetchWithValidatedRedirects(targetManifestUrl, {
      headers: { Accept: REGISTRY_ACCEPT, ...authHeaders },
    });
    if (!childRes.ok) {
      throw new Error(`Unable to fetch platform manifest (${childRes.status}).`);
    }
    manifest = await childRes.json();
  }

  const configDigest = manifest?.config?.digest;
  if (typeof configDigest !== 'string' || !/^sha256:[a-f0-9]{64}$/i.test(configDigest)) {
    throw new Error('Manifest did not include a valid OCI config digest.');
  }

  const blobUrl = `https://${ref.registry}/v2/${ref.repository}/blobs/${encodeURIComponent(configDigest)}`;
  const blobRes = await fetchWithValidatedRedirects(blobUrl, {
    headers: { Accept: 'application/json', ...authHeaders },
  });
  if (!blobRes.ok) {
    throw new Error(`Unable to fetch image config blob (${blobRes.status}).`);
  }

  const imageConfig = await blobRes.json();
  const cfg = imageConfig?.config || imageConfig?.container_config || {};
  return {
    exposedPorts: parseExposedPortsMap(cfg.ExposedPorts),
    volumes: parseVolumesMap(cfg.Volumes),
    source: 'registry-v2',
  };
}

app.get('/api/hub/inspect', requireAuth, async (req, res) => {
  const rawImage = typeof req.query.image === 'string' ? req.query.image.trim() : '';
  if (!rawImage) {
    return res.status(400).json({ error: 'image query parameter is required.' });
  }

  let ref;
  try {
    ref = parseImageReference(rawImage);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  try {
    const metadata = await inspectImageViaRegistryV2(ref);
    return res.json({
      image: ref.fullImage,
      ...metadata,
    });
  } catch {
    // Fallback 1: inspect locally cached image if present
    try {
      const { stdout } = await execFileAsync('docker', ['image', 'inspect', ref.fullImage], {
        timeout: 6000,
      });
      const parsed = JSON.parse(stdout || '[]');
      const cfg = parsed?.[0]?.Config || {};
      return res.json({
        image: ref.fullImage,
        exposedPorts: parseExposedPortsMap(cfg.ExposedPorts),
        volumes: parseVolumesMap(cfg.Volumes),
        source: 'docker-local',
      });
    } catch {
      // Fallback 2: check docker manifest inspect (no image pull)
      try {
        const { stdout } = await execFileAsync('docker', ['manifest', 'inspect', '-v', ref.fullImage], {
          timeout: 8000,
        });
        const parsed = JSON.parse(stdout || '{}');
        const entry = Array.isArray(parsed)
          ? parsed.find((m) => m?.Descriptor?.platform?.architecture === 'amd64') || parsed[0]
          : parsed;
        const cfg = entry?.SchemaV2Manifest?.config || entry?.OCIManifest?.config || {};
        return res.json({
          image: ref.fullImage,
          exposedPorts: parseExposedPortsMap(cfg.ExposedPorts),
          volumes: parseVolumesMap(cfg.Volumes),
          source: 'docker-manifest',
        });
      } catch {
        return res.json({
          image: ref.fullImage,
          exposedPorts: [],
          volumes: [],
          source: 'unavailable',
        });
      }
    }
  }
});

// --- Protected Drive Management Endpoints (Live Kernel Mounts + Persistent UUID fstab) ---
const FSTAB_PATH = '/etc/fstab';

function readLiveProcMounts() {
  try {
    return parseProcMounts(fs.readFileSync('/proc/mounts', 'utf8'));
  } catch {
    return [];
  }
}

function readLiveFstabEntries() {
  try {
    return parseFstabEntries(fs.readFileSync(FSTAB_PATH, 'utf8'));
  } catch {
    return [];
  }
}

async function lookupDeviceUuidAndFstype(devicePath) {
  const lsblkBin = resolveSystemBinary('lsblk');
  try {
    const { stdout } = await execFileAsync(
      lsblkBin,
      ['-no', 'UUID,FSTYPE', devicePath],
      { timeout: 4000 },
    );
    const firstLine = stdout.split(/\r?\n/).find((l) => l.trim()) || '';
    const parts = firstLine.trim().split(/\s+/);
    const uuid = validateFsUuid(parts[0]) || '';
    const fstype = parts[1] || '';
    if (uuid) return { uuid, fstype };
  } catch {
    // Fallback to blkid below
  }
  try {
    const { stdout } = await execFileAsync(
      resolveSystemBinary('blkid'),
      ['-s', 'UUID', '-s', 'TYPE', '-o', 'export', devicePath],
      { timeout: 4000 },
    );
    const uuidMatch = stdout.match(/^UUID=(.+)$/m);
    const typeMatch = stdout.match(/^TYPE=(.+)$/m);
    return {
      uuid: uuidMatch ? validateFsUuid(uuidMatch[1]) || '' : '',
      fstype: typeMatch ? typeMatch[1].trim() : '',
    };
  } catch {
    return { uuid: '', fstype: '' };
  }
}

async function persistDriveInFstab({ devicePath, preferredUuid, mountPoint, fstype }) {
  const probed = await lookupDeviceUuidAndFstype(devicePath);
  const resolvedUuid = validateFsUuid(preferredUuid) || probed.uuid;
  const resolvedFstype = fstype || probed.fstype || 'auto';
  if (!resolvedUuid) {
    return { persisted: false, uuid: '', warning: 'Filesystem UUID not available; mount succeeded for this session.' };
  }
  if (!fs.existsSync(FSTAB_PATH)) {
    return { persisted: false, uuid: resolvedUuid, warning: '/etc/fstab not found on this host.' };
  }
  const existing = fs.readFileSync(FSTAB_PATH, 'utf8');
  const updated = upsertFstabUuidEntry(existing, {
    uuid: resolvedUuid,
    mountPoint,
    fstype: resolvedFstype,
  });
  if (updated !== existing) {
    const backupPath = `${FSTAB_PATH}.aetheros.bak`;
    try {
      fs.writeFileSync(backupPath, existing, { encoding: 'utf8', mode: 0o644 });
    } catch {
      // Best-effort backup
    }
    const tmpPath = path.join(path.dirname(FSTAB_PATH), `.fstab.aetheros.${process.pid}.tmp`);
    fs.writeFileSync(tmpPath, updated, { encoding: 'utf8', mode: 0o644 });
    fs.chmodSync(tmpPath, 0o644);
    fs.renameSync(tmpPath, FSTAB_PATH);
  }
  try {
    await execFileAsync(resolveSystemBinary('systemctl'), ['daemon-reload'], { timeout: 6000 });
  } catch {
    // Non-systemd containers ignore daemon-reload
  }
  return { persisted: true, uuid: resolvedUuid, fstype: resolvedFstype };
}

async function isMountpointActive(mountPath) {
  try {
    await execFileAsync(resolveSystemBinary('mountpoint'), ['-q', mountPath], { timeout: 3000 });
    return true;
  } catch {
    const mounts = readLiveProcMounts();
    const norm = String(mountPath || '').replace(/\/+$/, '');
    return mounts.some((m) => String(m.mountpoint || '').replace(/\/+$/, '') === norm);
  }
}

app.get('/api/drives', requireAuth, async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const lsblkBin = resolveSystemBinary('lsblk');
    const procMounts = readLiveProcMounts();
    const fstabEntries = readLiveFstabEntries();

    const [fsList, lsblkResult] = await Promise.all([
      si.fsSize().catch(() => []),
      execFileAsync(
        lsblkBin,
        ['-J', '-b', '-o', 'NAME,PATH,UUID,LABEL,FSTYPE,SIZE,FSAVAIL,FSUSE%,MOUNTPOINT,MOUNTPOINTS,MODEL,TYPE'],
        { timeout: 5000 },
      ).catch(() => ({ stdout: '{}' })),
    ]);

    let blockDevices = [];
    try {
      const parsed = JSON.parse(lsblkResult.stdout || '{}');
      const merged = mergeLsblkWithProcMounts(parsed.blockdevices || [], procMounts);
      blockDevices = merged.map((dev) => ({
        name: dev.name,
        path: dev.path,
        uuid: dev.uuid || undefined,
        sizeBytes: dev.sizeBytes || 0,
        fsavailBytes: dev.fsavailBytes,
        usePercent: dev.usePercent,
        type: dev.type || 'disk',
        fstype: dev.fstype || '',
        mountpoint: dev.mountpoint || null,
        mountpoints: dev.mountpoints,
        model: dev.model || '',
        label: dev.label || '',
        persistedInFstab: isPersistedInFstab(fstabEntries, {
          uuid: dev.uuid,
          mountpoint: dev.mountpoint,
        }),
      }));
    } catch {
      blockDevices = [];
    }

    const byMount = new Map();
    const devByMount = new Map();
    for (const dev of blockDevices) {
      for (const mp of dev.mountpoints || []) {
        if (mp) devByMount.set(mp, dev);
      }
    }

    for (const d of fsList || []) {
      const mount = d.mount || '/';
      const matchedDev = devByMount.get(mount);
      byMount.set(mount, {
        fs: d.fs || matchedDev?.path || '',
        type: d.type || matchedDev?.fstype || '',
        mount,
        uuid: matchedDev?.uuid || undefined,
        sizeBytes: d.size || matchedDev?.sizeBytes || 0,
        usedBytes: d.used || 0,
        availableBytes: d.available ?? matchedDev?.fsavailBytes ?? Math.max(0, (d.size || 0) - (d.used || 0)),
        usePercent: Math.round((d.use || matchedDev?.usePercent || 0) * 10) / 10,
        protected: isSystemMountProtected(mount),
        persistedInFstab: isPersistedInFstab(fstabEntries, {
          uuid: matchedDev?.uuid,
          mountpoint: mount,
        }),
      });
    }

    // Supplement with live /proc/mounts block devices omitted by systeminformation
    for (const pm of procMounts) {
      if (!pm.device.startsWith('/dev/') || byMount.has(pm.mountpoint)) continue;
      if (pm.mountpoint.startsWith('/snap/')) continue;
      const matchedDev = devByMount.get(pm.mountpoint);
      const total = matchedDev?.sizeBytes || 0;
      const avail = matchedDev?.fsavailBytes ?? 0;
      const used = total > 0 && avail >= 0 ? Math.max(0, total - avail) : 0;
      byMount.set(pm.mountpoint, {
        fs: pm.device,
        type: pm.fstype,
        mount: pm.mountpoint,
        uuid: matchedDev?.uuid || undefined,
        sizeBytes: total,
        usedBytes: used,
        availableBytes: avail,
        usePercent: matchedDev?.usePercent ?? (total > 0 ? Math.round((used / total) * 1000) / 10 : 0),
        protected: isSystemMountProtected(pm.mountpoint),
        persistedInFstab: isPersistedInFstab(fstabEntries, {
          uuid: matchedDev?.uuid,
          mountpoint: pm.mountpoint,
        }),
      });
    }

    return res.json({ mounted: [...byMount.values()], blockDevices, appsBaseDir: APPS_BASE_DIR });
  } catch (err) {
    return res.status(500).json({ error: `Failed to inspect drives: ${err.message}` });
  }
});

app.post('/api/drives/mount', requireAuth, async (req, res) => {
  try {
    const { device, label, uuid: requestedUuid } = req.body || {};
    const safeDevice = validateBlockDevicePath(device);
    const mountPoint = buildSafeMountPoint(label || safeDevice);

    fs.mkdirSync(mountPoint, { recursive: true, mode: 0o755 });
    try {
      if (!fs.lstatSync(mountPoint).isSymbolicLink()) {
        fs.chmodSync(mountPoint, 0o755);
      }
    } catch {
      // Ignore chmod errors on existing mounts
    }

    const probed = await lookupDeviceUuidAndFstype(safeDevice);
    const safeUuid = validateFsUuid(requestedUuid) || probed.uuid;
    const mountBin = resolveSystemBinary('mount');

    const alreadyMounted = await isMountpointActive(mountPoint);
    if (!alreadyMounted) {
      if (safeUuid) {
        try {
          await execFileAsync(mountBin, [`UUID=${safeUuid}`, mountPoint], { timeout: 15000 });
        } catch {
          await execFileAsync(mountBin, [safeDevice, mountPoint], { timeout: 15000 });
        }
      } else {
        await execFileAsync(mountBin, [safeDevice, mountPoint], { timeout: 15000 });
      }
    }

    try {
      const stat = fs.lstatSync(mountPoint);
      if (stat.isDirectory() && !stat.isSymbolicLink() && (stat.mode & 0o055) !== 0o055) {
        fs.chmodSync(mountPoint, (stat.mode & 0o7777) | 0o755);
      }
    } catch {
      // Ignore chmod errors on non-POSIX filesystems (FAT/exFAT/NTFS)
    }

    const active = await isMountpointActive(mountPoint);
    if (!active) {
      return res.status(500).json({ error: `Mount command completed but ${mountPoint} is not an active kernel mount.` });
    }

    const fstabResult = await persistDriveInFstab({
      devicePath: safeDevice,
      preferredUuid: safeUuid,
      mountPoint,
      fstype: probed.fstype,
    });

    return res.json({
      ok: true,
      device: safeDevice,
      uuid: fstabResult.uuid || safeUuid || undefined,
      mountPoint,
      persistedInFstab: fstabResult.persisted,
      warning: fstabResult.warning || undefined,
    });
  } catch (err) {
    return res.status(500).json({ error: `Mount failed: ${err.message}` });
  }
});

let driveFormatInProgress = false;

app.post('/api/drives/format', requireAuth, async (req, res) => {
  if (driveFormatInProgress) {
    return res.status(409).json({ error: 'Another drive format operation is already running.' });
  }

  let lockAcquired = false;
  const completedSteps = [];
  try {
    const { device, filesystem, label, repartitionDisk, confirmDevice } = req.body || {};
    const safeRequested = validateFormatDevicePath(device);
    const safeFs = validateFormatFilesystem(filesystem);

    const expectedTargetCheck =
      typeof confirmDevice === 'string' ? confirmDevice.trim() : '';
    if (!expectedTargetCheck) {
      return res.status(400).json({ error: 'Typed device confirmation is required.' });
    }

    const lsblkBin = resolveSystemBinary('lsblk');
    const { stdout: lsblkOut } = await execFileAsync(
      lsblkBin,
      ['-J', '-b', '-o', 'NAME,PATH,UUID,SIZE,TYPE,FSTYPE,MOUNTPOINT,MOUNTPOINTS,MODEL,LABEL'],
      { timeout: 6000 },
    );
    const parsedLsblk = JSON.parse(lsblkOut || '{}');
    const lsblkNodes = Array.isArray(parsedLsblk.blockdevices) ? parsedLsblk.blockdevices : [];

    const safety = assertDeviceSafeToWipe({
      requestedDevice: safeRequested,
      repartitionDisk: Boolean(repartitionDisk),
      lsblkNodes,
    });

    const matchesExactTarget =
      expectedTargetCheck === safety.effectiveTarget ||
      expectedTargetCheck === safeRequested;
    if (!matchesExactTarget) {
      return res.status(400).json({
        error: `Confirmation must match "${safety.effectiveTarget}".`,
      });
    }

    const plan = buildFormatCommandPlan({
      effectiveTarget: safety.effectiveTarget,
      targetPartition: safety.targetPartition,
      effectiveWholeDisk: safety.effectiveWholeDisk,
      filesystem: safeFs,
      label,
      mountPointsToUnmount: safety.mountPointsToUnmount,
    });

    driveFormatInProgress = true;
    lockAcquired = true;

    for (const s of plan.steps) {
      if (s.step === 'mount' && s.mountPoint) {
        fs.mkdirSync(s.mountPoint, { recursive: true, mode: 0o755 });
        try {
          if (!fs.lstatSync(s.mountPoint).isSymbolicLink()) {
            fs.chmodSync(s.mountPoint, 0o755);
          }
        } catch {
          // Ignore chmod error on mount target
        }
      }
      const timeoutMs = s.step === 'format' ? 180000 : 30000;
      const bin = s.cmd === 'mount' || s.cmd === 'umount' || s.cmd === 'lsblk'
        ? resolveSystemBinary(s.cmd)
        : s.cmd;
      await execFileAsync(bin, s.args, { timeout: timeoutMs });
      if (s.step === 'mount' && s.mountPoint) {
        try {
          const stat = fs.lstatSync(s.mountPoint);
          if (stat.isDirectory() && !stat.isSymbolicLink()) {
            fs.chmodSync(s.mountPoint, 0o755);
          }
        } catch {
          // Ignore chmod errors on non-POSIX filesystems (FAT/exFAT/NTFS)
        }
      }
      completedSteps.push({ step: s.step, message: s.message });
    }

    const fstabResult = await persistDriveInFstab({
      devicePath: plan.targetPartition,
      mountPoint: plan.mountPoint,
      fstype: plan.filesystem,
    });
    if (fstabResult.persisted) {
      completedSteps.push({
        step: 'fstab',
        message: `Persisted UUID=${fstabResult.uuid} in /etc/fstab (defaults,nofail,x-systemd.device-timeout=10s).`,
      });
    }

    return res.json({
      ok: true,
      device: plan.effectiveTarget,
      partition: plan.targetPartition,
      uuid: fstabResult.uuid || undefined,
      filesystem: plan.filesystem,
      label: plan.label,
      mountPoint: plan.mountPoint,
      persistedInFstab: fstabResult.persisted,
      steps: completedSteps,
    });
  } catch (err) {
    const msg = err?.message || 'Drive wipe and format failed.';
    const isPolicyError = /cannot wipe|refusing to|unsupported|invalid|confirmation|not found/i.test(msg);
    return res.status(isPolicyError ? 400 : 500).json({
      error: msg,
      steps: completedSteps,
    });
  } finally {
    if (lockAcquired) {
      driveFormatInProgress = false;
    }
  }
});

app.post('/api/drives/unmount', requireAuth, async (req, res) => {
  try {
    const { target } = req.body || {};
    if (typeof target !== 'string' || !target.trim()) {
      return res.status(400).json({ error: 'Mount point or device path is required.' });
    }
    const cleanTarget = target.trim().startsWith('/dev/')
      ? validateBlockDevicePath(target)
      : normalizePosixPath(target);

    if (cleanTarget.startsWith('/dev/')) {
      let mountPoints = [];
      try {
        const { stdout } = await execFileAsync(
          resolveSystemBinary('lsblk'),
          ['-J', '-o', 'PATH,MOUNTPOINT,MOUNTPOINTS', cleanTarget],
          { timeout: 4000 },
        );
        const parsed = JSON.parse(stdout || '{}');
        for (const dev of parsed.blockdevices || []) {
          if (typeof dev.mountpoint === 'string' && dev.mountpoint.trim()) {
            mountPoints.push(dev.mountpoint.trim());
          }
          if (Array.isArray(dev.mountpoints)) {
            for (const mp of dev.mountpoints) {
              if (typeof mp === 'string' && mp.trim()) mountPoints.push(mp.trim());
            }
          }
        }
      } catch {
        const procMounts = readLiveProcMounts();
        mountPoints = procMounts
          .filter((m) => m.device === cleanTarget && m.mountpoint)
          .map((m) => m.mountpoint);
      }
      if (mountPoints.some((mp) => isSystemMountProtected(mp))) {
        return res.status(403).json({ error: 'Cannot unmount a protected system filesystem.' });
      }
    } else if (isSystemMountProtected(cleanTarget)) {
      return res.status(403).json({ error: 'Cannot unmount a protected system filesystem.' });
    }

    await execFileAsync(resolveSystemBinary('umount'), [cleanTarget], { timeout: 15000 });
    return res.json({ ok: true, target: cleanTarget });
  } catch (err) {
    return res.status(500).json({ error: `Unmount failed: ${err.message}` });
  }
});

// --- Protected File Explorer Endpoints ---
function formatUnixMode(mode) {
  const isDir = (mode & 0o170000) === 0o040000;
  const chars = ['r', 'w', 'x'];
  let perms = isDir ? 'd' : '-';
  for (let i = 6; i >= 0; i -= 3) {
    const tri = (mode >> i) & 0o7;
    perms += tri & 4 ? chars[0] : '-';
    perms += tri & 2 ? chars[1] : '-';
    perms += tri & 1 ? chars[2] : '-';
  }
  return perms;
}

app.get('/api/files', requireAuth, (req, res) => {
  try {
    const requested = typeof req.query.path === 'string' && req.query.path ? req.query.path : '/';
    const currentPath = normalizePosixPath(requested);
    const stat = fs.statSync(currentPath);
    if (!stat.isDirectory()) {
      return res.status(400).json({ error: 'Requested path is not a directory.' });
    }

    const rawEntries = fs.readdirSync(currentPath, { withFileTypes: true });
    const entries = rawEntries
      .map((dirent) => {
        const entryPath = path.posix.join(currentPath, dirent.name);
        try {
          const lst = fs.lstatSync(entryPath);
          const isDir = lst.isDirectory();
          return {
            name: dirent.name,
            path: entryPath,
            isDirectory: isDir,
            size: isDir ? 0 : lst.size,
            modifiedAt: lst.mtime.toISOString(),
            permissions: formatUnixMode(lst.mode),
            protected: isCriticalSystemPath(entryPath),
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => {
        if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    const parentPath = currentPath === '/' ? null : path.posix.dirname(currentPath);
    return res.json({ currentPath, parentPath, entries });
  } catch (err) {
    return res.status(500).json({ error: `Unable to list directory: ${err.message}` });
  }
});

app.post('/api/files/mkdir', requireAuth, (req, res) => {
  try {
    const { parentPath, name } = req.body || {};
    const safeParent = normalizePosixPath(parentPath || '/');
    const safeName = validateSingleFileName(name);
    const targetPath = path.posix.join(safeParent, safeName);
    if (isCriticalOrSymlinkProtected(targetPath)) {
      return res.status(403).json({ error: 'Cannot create folders inside protected system paths.' });
    }

    fs.mkdirSync(targetPath, { recursive: false, mode: 0o775 });
    try {
      // Explicit chmod overrides server-os.service UMask=0077 so SMB users can access new folders
      if (!fs.lstatSync(targetPath).isSymbolicLink()) {
        fs.chmodSync(targetPath, 0o775);
      }
    } catch {
      // Ignore chmod failures on non-POSIX mounts
    }
    return res.json({ ok: true, path: targetPath });
  } catch (err) {
    return res.status(500).json({ error: `Unable to create folder: ${err.message}` });
  }
});

app.post('/api/files/rename', requireAuth, (req, res) => {
  try {
    const { targetPath, newName } = req.body || {};
    const safeSource = normalizePosixPath(targetPath);
    if (isCriticalOrSymlinkProtected(safeSource)) {
      return res.status(403).json({ error: 'Cannot rename protected system path.' });
    }
    const safeName = validateSingleFileName(newName);
    const destPath = path.posix.join(path.posix.dirname(safeSource), safeName);
    if (isCriticalOrSymlinkProtected(destPath)) {
      return res.status(403).json({ error: 'Destination conflicts with protected system path.' });
    }
    fs.renameSync(safeSource, destPath);
    return res.json({ ok: true, oldPath: safeSource, newPath: destPath });
  } catch (err) {
    return res.status(500).json({ error: `Unable to rename entry: ${err.message}` });
  }
});

app.delete('/api/files', requireAuth, (req, res) => {
  try {
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const safeTarget = normalizePosixPath(rawPath);
    if (isCriticalOrSymlinkProtected(safeTarget)) {
      return res.status(403).json({ error: `Refusing to delete protected system path: ${safeTarget}` });
    }
    fs.rmSync(safeTarget, { recursive: true, force: false });
    return res.json({ ok: true, deletedPath: safeTarget });
  } catch (err) {
    return res.status(500).json({ error: `Unable to delete item: ${err.message}` });
  }
});

app.post('/api/files/upload', requireAuth, (req, res) => {
  try {
    const { dirPath, fileName, dataBase64 } = req.body || {};
    const safeDir = normalizePosixPath(dirPath || '/');
    const safeFile = validateSingleFileName(fileName);
    if (typeof dataBase64 !== 'string') {
      return res.status(400).json({ error: 'dataBase64 payload is required.' });
    }
    const targetPath = path.posix.join(safeDir, safeFile);
    if (isCriticalOrSymlinkProtected(targetPath)) {
      return res.status(403).json({ error: 'Cannot write directly inside protected system path.' });
    }
    const buffer = Buffer.from(dataBase64, 'base64');
    const tmpPath = path.posix.join(safeDir, `.${safeFile}.tmp.${process.pid}.${Date.now()}`);
    try {
      fs.writeFileSync(tmpPath, buffer, { mode: 0o664 });
      try {
        // Explicit chmod overrides server-os.service UMask=0077 so uploaded files remain SMB-readable
        fs.chmodSync(tmpPath, 0o664);
      } catch {
        // Ignore chmod failures on non-POSIX mounts
      }
      fs.renameSync(tmpPath, targetPath);
    } catch (writeErr) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore temp cleanup error
      }
      throw writeErr;
    }
    return res.json({ ok: true, path: targetPath, size: buffer.length });
  } catch (err) {
    return res.status(500).json({ error: `Upload failed: ${err.message}` });
  }
});

app.get('/api/files/download', requireAuth, (req, res) => {
  try {
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const safeTarget = normalizePosixPath(rawPath);
    if (isCriticalOrSymlinkProtected(safeTarget)) {
      return res.status(403).json({ error: 'Cannot download protected system files.' });
    }
    const stat = fs.statSync(safeTarget);
    if (stat.isDirectory()) {
      return res.status(400).json({ error: 'Cannot download a directory directly.' });
    }
    return res.download(safeTarget, path.posix.basename(safeTarget));
  } catch (err) {
    return res.status(500).json({ error: `Download failed: ${err.message}` });
  }
});

// --- Protected Samba (SMB) Network Shares ---
function writeSmbConfSafe(content) {
  fs.writeFileSync(SMB_CONF_PATH, content, { encoding: 'utf8', mode: 0o644 });
  fs.chmodSync(SMB_CONF_PATH, 0o644);
}

async function isSmbBinaryInstalled() {
  try {
    await execFileAsync('which', ['smbd'], { timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}

async function isSystemdServiceActive(serviceName) {
  try {
    const { stdout } = await execFileAsync('systemctl', ['is-active', serviceName], { timeout: 2000 });
    return stdout.trim() === 'active';
  } catch {
    return false;
  }
}

async function inspectSambaAetherUser() {
  try {
    const { stdout } = await execFileAsync('pdbedit', ['-Lv', 'aether'], { timeout: 3000 });
    const parsed = parsePdbeditAccountFlags(stdout);
    if (!parsed.found) {
      return { exists: false, enabled: false, status: 'missing', error: null };
    }
    if (parsed.disabled) {
      return { exists: true, enabled: false, status: 'disabled', error: null };
    }
    return { exists: true, enabled: true, status: 'ready', error: null };
  } catch (err) {
    const combined = `${err?.stderr || ''}\n${err?.stdout || ''}\n${err?.message || ''}`;
    if (err?.code === 'ENOENT') {
      return { exists: false, enabled: false, status: 'error', error: 'pdbedit is not installed on this host.' };
    }
    if (/username not found|failed to find|could not find|no such user|not found/i.test(combined)) {
      return { exists: false, enabled: false, status: 'missing', error: null };
    }
    return {
      exists: false,
      enabled: false,
      status: 'error',
      error: `Unable to inspect Samba user "aether": ${err?.message || 'unknown error'}`,
    };
  }
}

async function hasSambaAetherUser() {
  const info = await inspectSambaAetherUser();
  return info.status === 'ready';
}

async function inspectUfwSmbStatus() {
  try {
    const { stdout } = await execFileAsync('ufw', ['status', 'numbered'], { timeout: 3000 });
    const parsed = parseUfwStatusOutput(stdout);
    const ruleCheck = inspectUfwSmbRules(parsed);
    return {
      ufwActive: parsed.active,
      firewallAllowsSmb: ruleCheck.allowed,
      firewallStatus: ruleCheck.allowed ? 'allowed' : 'blocked',
      firewallWarning: ruleCheck.warning,
      ufwError: null,
    };
  } catch (err) {
    if (err?.code === 'ENOENT') {
      // UFW genuinely not installed on this host
      return {
        ufwActive: false,
        firewallAllowsSmb: true,
        firewallStatus: 'allowed',
        firewallWarning: null,
        ufwError: null,
      };
    }
    return {
      ufwActive: null,
      firewallAllowsSmb: null,
      firewallStatus: 'unknown',
      firewallWarning: `Could not verify UFW firewall status (${err?.message || 'command failed'}). Verify port 445/tcp is allowed.`,
      ufwError: err?.message || 'ufw check failed',
    };
  }
}

async function ensureUfwAllowsSmb() {
  const status = await inspectUfwSmbStatus();
  if (status.firewallStatus === 'unknown') {
    return status;
  }
  if (!status.ufwActive || status.firewallAllowsSmb === true) {
    return status;
  }
  try {
    await execFileAsync('ufw', ['allow', 'Samba'], { timeout: 5000 });
  } catch {
    try {
      await execFileAsync('ufw', ['allow', '445/tcp'], { timeout: 5000 });
      await execFileAsync('ufw', ['allow', '139/tcp'], { timeout: 5000 });
      await execFileAsync('ufw', ['allow', '137/udp'], { timeout: 5000 });
      await execFileAsync('ufw', ['allow', '138/udp'], { timeout: 5000 });
    } catch (fwErr) {
      return {
        ufwActive: true,
        firewallAllowsSmb: false,
        firewallStatus: 'blocked',
        firewallWarning: `Could not open Samba ports in UFW automatically (${fwErr.message}). Run: sudo ufw allow Samba`,
        ufwError: fwErr.message,
      };
    }
  }
  const after = await inspectUfwSmbStatus();
  if (after.firewallStatus === 'allowed') {
    return after;
  }
  return {
    ...after,
    firewallWarning:
      after.firewallWarning ||
      'UFW is active and SMB ports still appear blocked. Run: sudo ufw allow Samba',
  };
}

async function restartSmbServices() {
  await execFileAsync('systemctl', ['enable', '--now', 'smbd'], { timeout: 10000 });
  await execFileAsync('systemctl', ['restart', 'smbd'], { timeout: 10000 });

  // Enable/restart nmbd best-effort for LAN/NetBIOS discovery
  try {
    await execFileAsync('systemctl', ['enable', '--now', 'nmbd'], { timeout: 8000 });
    await execFileAsync('systemctl', ['restart', 'nmbd'], { timeout: 8000 });
  } catch {
    // nmbd may be absent on minimal installations; smbd on 445/tcp still serves SMB2/3
  }
  const nmbdRunning = await isSystemdServiceActive('nmbd');
  return { nmbdRunning };
}

function ensureParentDirsTraversable(safePath) {
  const protectedRoots = new Set(['/', '/bin', '/boot', '/dev', '/etc', '/lib', '/lib32', '/lib64', '/proc', '/root', '/run', '/sbin', '/sys', '/usr']);
  let current = path.posix.dirname(safePath);
  while (current && current !== '/' && !protectedRoots.has(current)) {
    try {
      const lstat = fs.lstatSync(current);
      if (!lstat.isSymbolicLink() && lstat.isDirectory() && (lstat.mode & 0o001) === 0) {
        fs.chmodSync(current, (lstat.mode & 0o7777) | 0o011);
      }
    } catch {
      // Ignore permission/non-POSIX errors on intermediate paths
    }
    const next = path.posix.dirname(current);
    if (next === current) break;
    current = next;
  }
}

async function ensureShareFolderPermissions(safePath, { guestOk = false, readOnly = false } = {}) {
  const warnings = [];
  ensureParentDirsTraversable(safePath);

  let lstat;
  try {
    lstat = fs.lstatSync(safePath);
  } catch (err) {
    return { warnings: [`Could not inspect share folder permissions: ${err.message}`] };
  }
  if (!lstat.isDirectory() || lstat.isSymbolicLink()) {
    return { warnings: ['Skipped ownership change because share path is not a regular directory.'] };
  }

  try {
    if (readOnly) {
      // Read-only shares only need read+execute for group/others
      if ((lstat.mode & 0o055) !== 0o055) {
        fs.chmodSync(safePath, (lstat.mode & 0o7777) | 0o055);
      }
      return { warnings };
    }

    if (guestOk) {
      // Writable guest shares run with `force user = nobody`
      try {
        await execFileAsync('chown', ['nobody:nogroup', safePath], { timeout: 3000 });
        fs.chmodSync(safePath, 0o2775);
      } catch {
        // Non-POSIX filesystems (FAT/exFAT/NTFS) reject chown; ensure o+rx/g+rx best-effort
        try {
          fs.chmodSync(safePath, (lstat.mode & 0o7777) | 0o755);
        } catch {
          warnings.push(`Could not update ownership/permissions on "${safePath}" for guest writes.`);
        }
      }
      return { warnings };
    }

    // Authenticated writable share runs with `force user = aether`
    try {
      await execFileAsync('chown', ['aether:aether', safePath], { timeout: 3000 });
      fs.chmodSync(safePath, 0o2775);
    } catch {
      try {
        fs.chmodSync(safePath, (lstat.mode & 0o7777) | 0o755);
      } catch {
        warnings.push(`Could not update ownership/permissions on "${safePath}" for user "aether".`);
      }
    }
  } catch (err) {
    warnings.push(`Permission check warning on "${safePath}": ${err.message}`);
  }
  return { warnings };
}

async function buildSmbStatusPayload(netIfacesOverride) {
  const netIfaces = netIfacesOverride || (await si.networkInterfaces());
  const serverIp = getPrimaryIpAddress(netIfaces);
  const installed = await isSmbBinaryInstalled();

  const [running, nmbdRunning, sambaUserInfo, ufwInfo] = installed
    ? await Promise.all([
        isSystemdServiceActive('smbd'),
        isSystemdServiceActive('nmbd'),
        inspectSambaAetherUser(),
        inspectUfwSmbStatus(),
      ])
    : [
        false,
        false,
        { exists: false, enabled: false, status: 'missing', error: null },
        {
          ufwActive: false,
          firewallAllowsSmb: true,
          firewallStatus: 'allowed',
          firewallWarning: null,
          ufwError: null,
        },
      ];

  let shares = [];
  if (fs.existsSync(SMB_CONF_PATH)) {
    const smbConf = fs.readFileSync(SMB_CONF_PATH, 'utf8');
    shares = parseAetherSmbShares(smbConf);
  }

  return {
    installed,
    running,
    nmbdRunning,
    ufwActive: ufwInfo.ufwActive,
    firewallAllowsSmb: ufwInfo.firewallAllowsSmb,
    firewallStatus: ufwInfo.firewallStatus,
    firewallWarning: ufwInfo.firewallWarning,
    ufwError: ufwInfo.ufwError,
    hasSambaUser: sambaUserInfo.status === 'ready',
    sambaUserStatus: sambaUserInfo.status,
    sambaUserError: sambaUserInfo.error,
    serverIp,
    shares,
  };
}

app.get('/api/shares', requireAuth, async (_req, res) => {
  try {
    return res.json(await buildSmbStatusPayload());
  } catch (err) {
    return res.status(500).json({ error: `Failed to inspect Samba shares: ${err.message}` });
  }
});

app.post('/api/shares', requireAuth, async (req, res) => {
  try {
    const { shareName, folderPath, readOnly, guestOk, comment, smbPassword } = req.body || {};
    const safeName = validateSmbShareName(shareName || '');
    const safePath = normalizePosixPath(folderPath || '');
    if (isCriticalOrSymlinkProtected(safePath)) {
      return res.status(403).json({ error: 'Cannot share a protected OS system path over SMB.' });
    }
    if (!fs.existsSync(safePath) || !fs.statSync(safePath).isDirectory()) {
      return res.status(400).json({ error: 'Selected folder does not exist.' });
    }
    // Never share an unmounted /mnt/* or /media/* directory sitting on the OS root disk
    const rootStat = fs.statSync('/');
    const targetStat = fs.statSync(safePath);
    const liveMounts = readLiveProcMounts();
    if (
      isUnmountedDirOnRootDisk({
        targetPath: safePath,
        rootDev: rootStat.dev,
        targetDev: targetStat.dev,
        procMounts: liveMounts,
      })
    ) {
      return res.status(400).json({
        error: `Refusing to share "${safePath}" because no physical drive is mounted there (it currently resides on the OS root disk). Mount your drive in Drive Manager first.`,
      });
    }

    // Require Samba to be pre-installed instead of running blocking apt-get in an HTTP request
    const hasSmbd = await isSmbBinaryInstalled();
    if (!hasSmbd) {
      return res.status(503).json({
        error: 'Samba (smbd) is not installed on this server. Install it with: sudo apt-get install -y samba',
      });
    }

    const wantsGuest = Boolean(guestOk);
    if (typeof smbPassword === 'string' && smbPassword.length > 0) {
      if (smbPassword.length < 4 || /[\r\n\0]/.test(smbPassword)) {
        return res.status(400).json({
          error: 'SMB password must be at least 4 characters and cannot contain newlines.',
        });
      }
      // Ensure dedicated non-login samba user exists, then update & enable smbpasswd safely via stdin
      try {
        await execFileAsync('id', ['aether'], { timeout: 2000 });
      } catch {
        await execFileAsync('useradd', ['-M', '-s', '/usr/sbin/nologin', 'aether'], { timeout: 5000 });
      }
      await new Promise((resolve, reject) => {
        const proc = spawn('smbpasswd', ['-s', '-a', 'aether']);
        proc.on('error', reject);
        proc.stdin.on('error', reject);
        proc.on('exit', (code) =>
          code === 0 ? resolve() : reject(new Error(`smbpasswd exited with ${code}`)),
        );
        proc.stdin.write(`${smbPassword}\n${smbPassword}\n`);
        proc.stdin.end();
      });
      await execFileAsync('smbpasswd', ['-e', 'aether'], { timeout: 3000 });
    } else if (!wantsGuest) {
      const userInfo = await inspectSambaAetherUser();
      if (userInfo.status === 'disabled') {
        return res.status(400).json({
          error: 'Samba user "aether" is disabled. Enter a Samba password above or click "Fix & Restart Samba" to re-enable it.',
        });
      }
      if (userInfo.status !== 'ready') {
        return res.status(400).json({
          error: 'Enter a Samba password for user "aether" (min 4 characters) or enable Guest access so your PC can sign in.',
        });
      }
    }

    const permResult = await ensureShareFolderPermissions(safePath, {
      guestOk: wantsGuest,
      readOnly: Boolean(readOnly),
    });

    const existingConf = fs.existsSync(SMB_CONF_PATH)
      ? fs.readFileSync(SMB_CONF_PATH, 'utf8')
      : '[global]\n   workgroup = WORKGROUP\n';

    const existingShares = parseAetherSmbShares(existingConf);
    const requireGuestMap =
      wantsGuest || existingShares.some((s) => s.name !== safeName && s.guestOk);
    const normalizedConf = ensureGlobalSmbSettings(existingConf, { requireGuestMap });

    const nextConf = upsertAetherSmbShare(normalizedConf, {
      name: safeName,
      path: safePath,
      readOnly: Boolean(readOnly),
      guestOk: wantsGuest,
      comment: typeof comment === 'string' ? comment : `AetherOS share (${safeName})`,
    });

    const tmpConf = path.join(os.tmpdir(), `aetheros-smb-${process.pid}-${crypto.randomBytes(6).toString('hex')}.conf`);
    fs.writeFileSync(tmpConf, nextConf, { encoding: 'utf8', mode: 0o644 });
    fs.chmodSync(tmpConf, 0o644);
    try {
      await execFileAsync('testparm', ['-s', tmpConf], { timeout: 5000 });
    } catch (testErr) {
      fs.rmSync(tmpConf, { force: true });
      return res.status(400).json({ error: `Invalid Samba configuration: ${testErr.message}` });
    }
    fs.rmSync(tmpConf, { force: true });

    writeSmbConfSafe(nextConf);
    let svcResult;
    try {
      svcResult = await restartSmbServices();
    } catch (svcErr) {
      try {
        writeSmbConfSafe(existingConf);
      } catch {
        // Ignore rollback failure
      }
      throw svcErr;
    }

    const fwResult = await ensureUfwAllowsSmb();
    const state = await buildSmbStatusPayload();
    const combinedWarning = [fwResult.firewallWarning, ...permResult.warnings]
      .filter(Boolean)
      .join(' ') || null;

    return res.json({
      ok: true,
      uncPath: `\\\\${state.serverIp}\\${safeName}`,
      nmbdRunning: svcResult.nmbdRunning,
      firewallAllowsSmb: fwResult.firewallAllowsSmb,
      firewallWarning: combinedWarning,
      shares: state.shares,
      state,
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to configure SMB share: ${err.message}` });
  }
});

app.post('/api/shares/repair', requireAuth, async (_req, res) => {
  try {
    const hasSmbd = await isSmbBinaryInstalled();
    if (!hasSmbd) {
      return res.status(503).json({
        error: 'Samba (smbd) is not installed on this server. Install it with: sudo apt-get install -y samba',
      });
    }

    const warnings = [];
    // Re-enable disabled `aether` Samba account from older versions automatically
    const userBefore = await inspectSambaAetherUser();
    if (userBefore.exists) {
      try {
        await execFileAsync('smbpasswd', ['-e', 'aether'], { timeout: 3000 });
      } catch (enErr) {
        warnings.push(`Could not re-enable Samba user "aether": ${enErr.message}`);
      }
    }

    const existingConf = fs.existsSync(SMB_CONF_PATH)
      ? fs.readFileSync(SMB_CONF_PATH, 'utf8')
      : '[global]\n   workgroup = WORKGROUP\n';
    const existingShares = parseAetherSmbShares(existingConf);
    const requireGuestMap = existingShares.some((s) => s.guestOk);

    let nextConf = ensureGlobalSmbSettings(existingConf, { requireGuestMap });
    for (const share of existingShares) {
      if (share.path && fs.existsSync(share.path)) {
        const permRes = await ensureShareFolderPermissions(share.path, {
          guestOk: share.guestOk,
          readOnly: share.readOnly,
        });
        warnings.push(...permRes.warnings);
      }
      nextConf = upsertAetherSmbShare(nextConf, share);
    }

    const tmpConf = path.join(os.tmpdir(), `aetheros-smb-repair-${process.pid}-${crypto.randomBytes(6).toString('hex')}.conf`);
    fs.writeFileSync(tmpConf, nextConf, { encoding: 'utf8', mode: 0o644 });
    fs.chmodSync(tmpConf, 0o644);
    try {
      await execFileAsync('testparm', ['-s', tmpConf], { timeout: 5000 });
    } catch (testErr) {
      fs.rmSync(tmpConf, { force: true });
      return res.status(400).json({ error: `Invalid Samba configuration: ${testErr.message}` });
    }
    fs.rmSync(tmpConf, { force: true });

    writeSmbConfSafe(nextConf);
    try {
      await restartSmbServices();
    } catch (svcErr) {
      try {
        writeSmbConfSafe(existingConf);
      } catch {
        // Ignore rollback failure
      }
      throw svcErr;
    }

    const fwResult = await ensureUfwAllowsSmb();
    if (fwResult.firewallWarning) warnings.unshift(fwResult.firewallWarning);
    const state = await buildSmbStatusPayload();
    return res.json({
      ok: true,
      repairedShares: existingShares.length,
      firewallWarning: warnings.filter(Boolean).join(' ') || null,
      state,
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to repair SMB configuration: ${err.message}` });
  }
});

app.delete('/api/shares/:name', requireAuth, async (req, res) => {
  try {
    const safeName = validateSmbShareName(req.params.name);
    if (!fs.existsSync(SMB_CONF_PATH)) {
      return res.json({ ok: true, shares: [] });
    }
    const existingConf = fs.readFileSync(SMB_CONF_PATH, 'utf8');
    const nextConf = removeAetherSmbShare(existingConf, safeName);
    writeSmbConfSafe(nextConf);
    try {
      await execFileAsync('systemctl', ['restart', 'smbd'], { timeout: 10000 });
    } catch {
      // Ignore if smbd not active
    }
    return res.json({ ok: true, shares: parseAetherSmbShares(nextConf) });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// --- Protected App Backup & Restore Endpoints ---
function resolveBackupDirectory() {
  const settings = getSettings();
  const safeDir = normalizePosixPath(settings.backupDir || DEFAULT_BACKUP_DIR);
  if (isCriticalOrSymlinkProtected(safeDir)) {
    return DEFAULT_BACKUP_DIR;
  }
  return safeDir;
}

app.get('/api/backups', requireAuth, (_req, res) => {
  try {
    const backupDir = resolveBackupDirectory();
    fs.mkdirSync(backupDir, { recursive: true });
    const files = fs
      .readdirSync(backupDir, { withFileTypes: true })
      .filter((d) => d.isFile() && d.name.endsWith('.tar.gz'))
      .map((d) => {
        const fullPath = path.join(backupDir, d.name);
        const stat = fs.statSync(fullPath);
        const appSlug = d.name.replace(/-\d{8}-\d{6}\.tar\.gz$/, '').replace(/\.tar\.gz$/, '');
        return {
          filename: d.name,
          appSlug,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
          path: fullPath,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return res.json({ backupDir, backups: files });
  } catch (err) {
    return res.status(500).json({ error: `Failed to list backups: ${err.message}` });
  }
});

app.post('/api/settings/backups', requireAuth, (req, res) => {
  try {
    const { backupDir } = req.body || {};
    const safeDir = normalizePosixPath(backupDir || DEFAULT_BACKUP_DIR);
    if (isCriticalOrSymlinkProtected(safeDir)) {
      return res.status(403).json({ error: 'Cannot set backup directory to a system path.' });
    }
    fs.mkdirSync(safeDir, { recursive: true });
    updateSettings({ backupDir: safeDir });
    return res.json({ ok: true, backupDir: safeDir });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/backups/create', requireAuth, async (req, res) => {
  try {
    const { slug } = req.body || {};
    const safeSlug = sanitizeAppSlug(slug || '');
    const primaryDir = resolveSafeAppDir(APPS_BASE_DIR, safeSlug);
    const legacyStackDir = resolveSafeAppDir(STACKS_BASE_DIR, safeSlug);
    const sourceBaseDir = fs.existsSync(primaryDir)
      ? APPS_BASE_DIR
      : fs.existsSync(legacyStackDir)
        ? STACKS_BASE_DIR
        : null;
    if (!sourceBaseDir) {
      return res.status(404).json({ error: `App data folder not found for "${safeSlug}".` });
    }

    const backupDir = resolveBackupDirectory();
    fs.mkdirSync(backupDir, { recursive: true });
    const now = new Date();
    const stamp = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(
      now.getUTCDate(),
    ).padStart(2, '0')}-${String(now.getUTCHours()).padStart(2, '0')}${String(
      now.getUTCMinutes(),
    ).padStart(2, '0')}${String(now.getUTCSeconds()).padStart(2, '0')}`;
    const filename = `${safeSlug}-${stamp}.tar.gz`;
    const archivePath = path.join(backupDir, filename);

    await execFileAsync('tar', ['-czf', archivePath, '-C', sourceBaseDir, safeSlug], {
      timeout: 300000,
    });
    const stat = fs.statSync(archivePath);

    return res.json({
      ok: true,
      backup: {
        filename,
        appSlug: safeSlug,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        path: archivePath,
      },
    });
  } catch (err) {
    void emitAlert('backupFailed', {
      title: 'Backup Failed',
      message: `Could not create backup for "${req.body?.slug || 'unknown'}": ${err.message}`,
      severity: 'critical',
      cooldownKey: `backupFailed:${req.body?.slug || 'unknown'}`,
    });
    return res.status(500).json({ error: `Backup failed: ${err.message}` });
  }
});

app.get('/api/backups/:filename/download', requireAuth, (req, res) => {
  try {
    const safeName = validateSingleFileName(req.params.filename);
    if (!safeName.endsWith('.tar.gz')) {
      return res.status(400).json({ error: 'Invalid backup archive extension.' });
    }
    const backupDir = resolveBackupDirectory();
    const fullPath = path.resolve(backupDir, safeName);
    if (!isPathStrictlyInside(fullPath, backupDir) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Backup archive not found.' });
    }
    return res.download(fullPath, safeName);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/backups/restore', requireAuth, async (req, res) => {
  try {
    const { filename } = req.body || {};
    const safeName = validateSingleFileName(filename || '');
    if (!safeName.endsWith('.tar.gz')) {
      return res.status(400).json({ error: 'Invalid backup archive extension.' });
    }
    const backupDir = resolveBackupDirectory();
    const fullPath = path.resolve(backupDir, safeName);
    if (!isPathStrictlyInside(fullPath, backupDir) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Backup archive not found.' });
    }

    const appSlug = safeName.replace(/-\d{8}-\d{6}\.tar\.gz$/, '').replace(/\.tar\.gz$/, '');
    const { stdout: archiveListRaw } = await execFileAsync('tar', ['-tzf', fullPath], {
      timeout: 30000,
      maxBuffer: 8 * 1024 * 1024,
    });
    validateTarEntries(
      archiveListRaw.split(/\r?\n/).filter(Boolean),
      appSlug,
    );

    fs.mkdirSync(APPS_BASE_DIR, { recursive: true });
    await execFileAsync('tar', ['--no-same-owner', '--no-same-permissions', '-xzf', fullPath, '-C', APPS_BASE_DIR], {
      timeout: 300000,
    });

    const appDir = resolveSafeAppDir(APPS_BASE_DIR, appSlug);
    const composePath = findComposeFile(appDir);
    if (composePath) {
      await execFileAsync('docker', ['compose', '-f', composePath, 'up', '-d'], {
        cwd: appDir,
        timeout: 180000,
      });
    }

    return res.json({ ok: true, restoredApp: appSlug });
  } catch (err) {
    return res.status(500).json({ error: `Restore failed: ${err.message}` });
  }
});

app.delete('/api/backups/:filename', requireAuth, (req, res) => {
  try {
    const safeName = validateSingleFileName(req.params.filename);
    if (!safeName.endsWith('.tar.gz')) {
      return res.status(400).json({ error: 'Invalid backup archive extension.' });
    }
    const backupDir = resolveBackupDirectory();
    const fullPath = path.resolve(backupDir, safeName);
    if (!isPathStrictlyInside(fullPath, backupDir) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Backup archive not found.' });
    }
    fs.unlinkSync(fullPath);
    return res.json({ ok: true, deleted: safeName });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// --- Protected GitHub Version Check, Release Notes State & One-Click Self-Updater ---
function readLocalAppVersion() {
  try {
    const pkgPath = path.join(ROOT_DIR, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (parsed && typeof parsed.version === 'string' && parsed.version.trim()) {
        return parsed.version.trim().replace(/^v/i, '');
      }
    }
  } catch {
    // Ignore unreadable package.json
  }
  return '1.6.3';
}

function readJustUpdatedMarker() {
  try {
    if (!fs.existsSync(JUST_UPDATED_FILE)) return null;
    const raw = fs.readFileSync(JUST_UPDATED_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        fromVersion: typeof parsed.fromVersion === 'string' ? parsed.fromVersion : '',
        toVersion: typeof parsed.toVersion === 'string' ? parsed.toVersion : '',
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      };
    }
  } catch {
    // Ignore corrupt marker
  }
  return null;
}

function writeJustUpdatedMarker(fromVersion, toVersion) {
  try {
    saveJsonFile(JUST_UPDATED_FILE, {
      fromVersion: String(fromVersion || ''),
      toVersion: String(toVersion || readLocalAppVersion()),
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-fatal if marker cannot be written
  }
}

function clearJustUpdatedMarker() {
  try {
    if (fs.existsSync(JUST_UPDATED_FILE)) {
      fs.unlinkSync(JUST_UPDATED_FILE);
    }
  } catch {
    // Non-fatal
  }
}

function getWhatsNewState() {
  const settings = getSettings();
  const appVersion = readLocalAppVersion();
  const lastSeenVersion = typeof settings.lastSeenVersion === 'string' ? settings.lastSeenVersion.trim() : '';
  const marker = readJustUpdatedMarker();
  const versionChanged = Boolean(lastSeenVersion && lastSeenVersion !== appVersion);
  const justUpdated = Boolean(marker || versionChanged);
  return {
    appVersion,
    previousVersion: marker?.fromVersion || (versionChanged ? lastSeenVersion : ''),
    lastSeenVersion,
    justUpdated,
    updatedAt: marker?.updatedAt || '',
  };
}

app.get('/api/system/whats-new', requireAuth, (req, res) => {
  return res.json(getWhatsNewState());
});

app.post('/api/system/whats-new/ack', requireAuth, (req, res) => {
  const appVersion = readLocalAppVersion();
  const bodyVersion =
    req.body && typeof req.body.version === 'string' && req.body.version.trim()
      ? req.body.version.trim().replace(/^v/i, '')
      : appVersion;
  updateSettings({ lastSeenVersion: bodyVersion });
  clearJustUpdatedMarker();
  return res.json(getWhatsNewState());
});

app.get('/api/system/version', requireAuth, async (req, res) => {
  try {
    const settings = getSettings();
    const rawRepo =
      typeof req.query.repo === 'string' && req.query.repo.trim()
        ? req.query.repo
        : settings.githubRepo || process.env.GITHUB_REPO || '';
    const repo = rawRepo ? normalizeGithubRepo(rawRepo) : '';
    const branch = validateGithubBranch(settings.githubBranch || process.env.GITHUB_BRANCH || 'main');
    const currentCommit = await readLocalCommitSha();
    const whatsNew = getWhatsNewState();

    if (!repo) {
      return res.json({
        configured: false,
        repo: '',
        branch,
        currentCommit,
        latestCommit: currentCommit,
        latestMessage: 'Set GITHUB_REPO (owner/repo) to enable automatic GitHub update checks.',
        latestDate: '',
        updateAvailable: false,
        ...whatsNew,
      });
    }

    const apiUrl = `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`;
    const response = await fetch(apiUrl, {
      headers: {
        'User-Agent': 'AetherOS-Updater',
        Accept: 'application/vnd.github+json',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return res.status(502).json({
        error: `GitHub API returned ${response.status} for ${repo} (${branch}).`,
      });
    }

    const data = await response.json();
    const latestCommit = typeof data.sha === 'string' ? data.sha : '';
    const latestMessage = (data.commit?.message || '').split('\n')[0] || 'Latest commit';
    const latestDate = data.commit?.committer?.date || data.commit?.author?.date || '';
    const updateAvailable = Boolean(
      latestCommit && (!currentCommit || currentCommit === 'initial' || currentCommit !== latestCommit),
    );
    if (updateAvailable && latestCommit !== lastUpdateAlertCommit) {
      lastUpdateAlertCommit = latestCommit;
      void emitAlert('updateAvailable', {
        title: 'AetherOS Update Available',
        message: `${repo} (${branch}) has a newer commit: ${latestMessage}`,
        severity: 'info',
        cooldownKey: `updateAvailable:${latestCommit}`,
        metadata: { repo, branch, latestCommit },
      });
    }

    return res.json({
      configured: true,
      repo,
      branch,
      currentCommit,
      latestCommit,
      latestMessage,
      latestDate,
      updateAvailable,
      ...whatsNew,
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to check GitHub version: ${err.message}` });
  }
});

app.post('/api/system/update', requireAuth, async (req, res) => {
  if (systemUpdateInProgress) {
    return res.status(409).json({ error: 'A system update is already in progress.' });
  }
  systemUpdateInProgress = true;
  res.setHeader('Content-Type', 'application/x-ndjson');
  res.setHeader('Cache-Control', 'no-cache');

  const emit = (step, message, extra = {}) => {
    if (!res.writableEnded) {
      res.write(`${JSON.stringify({ step, message, ...extra })}\n`);
    }
  };

  try {
    const settings = getSettings();
    const rawRepo = req.body?.repo || settings.githubRepo || process.env.GITHUB_REPO || '';
    const repo = normalizeGithubRepo(rawRepo);
    if (!repo) {
      emit('error', 'GitHub repository (owner/repo) is not configured in System Settings.', { done: true, error: true });
      return res.end();
    }
    const branch = validateGithubBranch(
      req.body?.branch || settings.githubBranch || process.env.GITHUB_BRANCH || 'main',
    );

    const previousVersion = readLocalAppVersion();
    emit('pulling', 'Pulling latest changes from GitHub...');
    let newCommit = '';

    // Check remote SHA before/after
    const metaResp = await fetch(
      `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`,
      {
        headers: { 'User-Agent': 'AetherOS-Updater', Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (metaResp.ok) {
      const meta = await metaResp.json();
      newCommit = typeof meta.sha === 'string' ? meta.sha : '';
    }

    if (fs.existsSync(path.join(ROOT_DIR, '.git'))) {
      await execFileAsync('git', ['pull', 'origin', branch], { cwd: ROOT_DIR, timeout: 120000 });
      if (!newCommit) {
        newCommit = await readLocalCommitSha();
      }
    } else {
      const archiveUrl = `https://github.com/${repo}/archive/refs/heads/${encodeURIComponent(branch)}.tar.gz`;
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aetheros-update-'));
      try {
        const tarPath = path.join(tmpDir, 'source.tar.gz');
        const extractDir = path.join(tmpDir, 'extracted');
        fs.mkdirSync(extractDir, { recursive: true });

        const resp = await fetch(archiveUrl, {
          headers: { 'User-Agent': 'AetherOS-Updater' },
          signal: AbortSignal.timeout(60000),
        });
        if (!resp.ok) {
          throw new Error(`Failed to download GitHub archive (${resp.status}).`);
        }
        const buf = Buffer.from(await resp.arrayBuffer());
        fs.writeFileSync(tarPath, buf);
        await execFileAsync('tar', ['-xzf', tarPath, '-C', extractDir, '--strip-components=1'], {
          timeout: 60000,
        });

        await execFileAsync(
          'rsync',
          [
            '-a',
            '--delete',
            '--exclude',
            'node_modules',
            '--exclude',
            'backend/node_modules',
            '--exclude',
            'dist',
            '--exclude',
            '.git',
            '--exclude',
            '.git-commit',
            '--exclude',
            '.just-updated',
            '--exclude',
            '.playwright-cli',
            '--exclude',
            '.env',
            '--exclude',
            '.admin-hash',
            '--exclude',
            '.sessions.json',
            '--exclude',
            '.devices.json',
            '--exclude',
            'app-overrides.json',
            '--exclude',
            'settings.json',
            '--exclude',
            'apps',
            '--exclude',
            'backups',
            `${extractDir}/`,
            `${ROOT_DIR}/`,
          ],
          { timeout: 60000 },
        );
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }

    emit('installing', 'Installing dependencies...');
    let usedBun = false;
    if (fs.existsSync(path.join(ROOT_DIR, 'bun.lock'))) {
      try {
        await execFileAsync('bun', ['install', '--frozen-lockfile'], {
          cwd: ROOT_DIR,
          timeout: 300000,
        });
        usedBun = true;
      } catch {
        usedBun = false;
      }
    }
    if (!usedBun) {
      await execFileAsync('npm', ['install', '--legacy-peer-deps'], {
        cwd: ROOT_DIR,
        timeout: 300000,
      });
    }
    if (fs.existsSync(path.join(ROOT_DIR, 'backend/package.json'))) {
      await execFileAsync(
        'npm',
        ['install', '--prefix', path.join(ROOT_DIR, 'backend'), '--omit=dev', '--no-audit', '--no-fund'],
        { cwd: ROOT_DIR, timeout: 300000 },
      );
    }

    emit('building', 'Rebuilding UI...');
    await execFileAsync('npm', ['run', 'build'], {
      cwd: ROOT_DIR,
      env: { ...process.env, VITE_MOCK_MODE: 'false' },
      timeout: 180000,
    });

    if (newCommit) {
      fs.writeFileSync(GIT_COMMIT_FILE, `${newCommit}\n`, 'utf8');
    } else if (!fs.existsSync(path.join(ROOT_DIR, '.git'))) {
      // Fall back to latest local version marker so tarball updates do not stay stuck on "Update available"
      try {
        const latestCheck = await fetch(
          `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`,
          {
            headers: { 'User-Agent': 'AetherOS-Updater', Accept: 'application/vnd.github+json' },
            signal: AbortSignal.timeout(5000),
          },
        );
        if (latestCheck.ok) {
          const meta = await latestCheck.json();
          if (typeof meta.sha === 'string' && meta.sha) {
            newCommit = meta.sha;
            fs.writeFileSync(GIT_COMMIT_FILE, `${newCommit}\n`, 'utf8');
          }
        }
      } catch {
        // Keep existing commit SHA if GitHub API is unreachable
      }
    }
    const newVersion = readLocalAppVersion();
    writeJustUpdatedMarker(previousVersion, newVersion);

    emit('restarting', 'Restarting AetherOS...', {
      done: true,
      newCommit,
      bootId: SERVER_BOOT_ID,
    });
    res.end();

    setTimeout(() => {
      execFile('systemctl', ['restart', 'server-os'], (err) => {
        if (err) {
          console.error('Failed to restart systemd service:', err.message);
        }
      });
    }, 600);
    return undefined;
  } catch (err) {
    emit('error', `Update failed: ${err.message}`, { done: true, error: true });
    return res.end();
  } finally {
    systemUpdateInProgress = false;
  }
});

// --- Protected System Settings Endpoints ---
app.get('/api/settings', requireAuth, async (_req, res) => {
  try {
    const settings = getSettings();
    let timezone = 'UTC';
    try {
      const { stdout } = await execFileAsync('timedatectl', ['show', '--property=Timezone', '--value'], {
        timeout: 2000,
      });
      if (stdout.trim()) timezone = stdout.trim();
    } catch {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    }

    let timezones = [
      'UTC',
      'America/New_York',
      'America/Chicago',
      'America/Denver',
      'America/Los_Angeles',
      'Europe/London',
      'Europe/Berlin',
      'Europe/Paris',
      'Asia/Tokyo',
      'Asia/Singapore',
      'Australia/Sydney',
    ];
    try {
      const { stdout } = await execFileAsync('timedatectl', ['list-timezones'], { timeout: 3000 });
      const list = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (list.length > 0) timezones = list;
    } catch {
      // Use curated fallback list
    }

    return res.json({
      general: {
        hostname: os.hostname(),
        timezone,
        port: PORT,
        accentKey: settings.accentKey,
        uiStyle: VALID_UI_STYLES.includes(settings.uiStyle) ? settings.uiStyle : 'liquid-glass',
        animationsEnabled: settings.animationsEnabled !== false,
        timezones,
      },
      security: {
        autoLockMinutes: Number(settings.autoLockMinutes) || 0,
        requiresAuth: true,
      },
      gpuDefaults: {
        defaultGpuForNewApps: Boolean(settings.defaultGpuForNewApps),
      },
      updates: {
        githubRepo: settings.githubRepo || '',
        githubBranch: settings.githubBranch || 'main',
      },
      backups: {
        backupDir: settings.backupDir || DEFAULT_BACKUP_DIR,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to load settings: ${err.message}` });
  }
});

app.post('/api/settings/general', requireAuth, async (req, res) => {
  try {
    const { hostname, timezone, port, accentKey, uiStyle, animationsEnabled } = req.body || {};
    let requiresRestart = false;

    if (typeof hostname === 'string' && hostname.trim() && hostname.trim() !== os.hostname()) {
      const safeHost = validateHostname(hostname);
      await execFileAsync('hostnamectl', ['set-hostname', safeHost], { timeout: 5000 });
      try {
        const hostsPath = '/etc/hosts';
        if (fs.existsSync(hostsPath)) {
          const content = fs.readFileSync(hostsPath, 'utf8');
          const line = `127.0.1.1\t${safeHost}`;
          const next = /^127\.0\.1\.1\s+.*/m.test(content)
            ? content.replace(/^127\.0\.1\.1\s+.*/m, line)
            : `${content.trimEnd()}\n${line}\n`;
          fs.writeFileSync(hostsPath, next, 'utf8');
        }
      } catch {
        // Ignore /etc/hosts update failures on read-only systems
      }
    }

    if (typeof timezone === 'string' && timezone.trim()) {
      const safeTz = validateTimezone(timezone);
      try {
        await execFileAsync('timedatectl', ['set-timezone', safeTz], { timeout: 5000 });
      } catch {
        // Ignore if timedatectl unavailable in container
      }
    }

    let pendingPort = null;
    if (port !== undefined && port !== null && Number(port) !== PORT) {
      const parsedPort = Number(port);
      if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
        return res.status(400).json({ error: 'PORT must be between 1 and 65535.' });
      }
      persistEnvUpdates({ PORT: String(parsedPort) });
      pendingPort = parsedPort;
      requiresRestart = true;
    }

    const styleUpdates = {};
    if (typeof accentKey === 'string' && ['lavender', 'sage', 'ocean', 'terracotta'].includes(accentKey)) {
      styleUpdates.accentKey = accentKey;
    }
    if (typeof uiStyle === 'string' && VALID_UI_STYLES.includes(uiStyle)) {
      styleUpdates.uiStyle = uiStyle;
    }
    if (typeof animationsEnabled === 'boolean') {
      styleUpdates.animationsEnabled = animationsEnabled;
    }
    if (Object.keys(styleUpdates).length > 0) {
      updateSettings(styleUpdates);
    }

    return res.json({
      ok: true,
      hostname: os.hostname(),
      port: PORT,
      ...(pendingPort !== null ? { pendingPort } : {}),
      requiresRestart,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/settings/appearance', requireAuth, (req, res) => {
  const { accentKey, uiStyle, animationsEnabled } = req.body || {};
  const updates = {};
  if (accentKey !== undefined) {
    if (!['lavender', 'sage', 'ocean', 'terracotta'].includes(accentKey)) {
      return res.status(400).json({ error: 'Invalid accent preset.' });
    }
    updates.accentKey = accentKey;
  }
  if (uiStyle !== undefined) {
    if (!VALID_UI_STYLES.includes(uiStyle)) {
      return res.status(400).json({ error: 'Invalid UI style preset.' });
    }
    updates.uiStyle = uiStyle;
  }
  if (animationsEnabled !== undefined) {
    if (typeof animationsEnabled !== 'boolean') {
      return res.status(400).json({ error: 'Invalid animationsEnabled value.' });
    }
    updates.animationsEnabled = animationsEnabled;
  }
  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No appearance settings provided.' });
  }
  const next = updateSettings(updates);
  return res.json({
    ok: true,
    accentKey: next.accentKey,
    uiStyle: next.uiStyle,
    animationsEnabled: next.animationsEnabled !== false,
  });
});

const VALID_APP_FOLDER_COLORS = ['lavender', 'sage', 'ocean', 'terracotta', 'amber', 'slate'];

function sanitizeAppFolders(raw) {
  if (!Array.isArray(raw)) {
    throw new Error('folders must be an array.');
  }
  const seenIds = new Set();
  const claimedKeys = new Set();
  const result = [];
  for (const item of raw) {
    if (result.length >= 32) break;
    if (!item || typeof item !== 'object') continue;
    const rawId = typeof item.id === 'string' ? item.id.trim() : '';
    const safeId = rawId && /^[a-zA-Z0-9_-]{1,64}$/.test(rawId)
      ? rawId
      : `fld-${crypto.randomUUID().slice(0, 12)}`;
    if (seenIds.has(safeId)) continue;
    const name = typeof item.name === 'string'
      ? item.name.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
      : '';
    if (!name || name.length > 40) continue;
    const color = typeof item.color === 'string' && VALID_APP_FOLDER_COLORS.includes(item.color)
      ? item.color
      : 'lavender';
    const rawKeys = Array.isArray(item.appKeys) ? item.appKeys : [];
    const appKeys = [];
    for (const key of rawKeys) {
      if (appKeys.length >= 200) break;
      if (typeof key !== 'string') continue;
      const normalized = key.trim().replace(/^\//, '').toLowerCase();
      if (!normalized || normalized.length > 128 || claimedKeys.has(normalized)) continue;
      claimedKeys.add(normalized);
      appKeys.push(normalized);
    }
    seenIds.add(safeId);
    result.push({ id: safeId, name, color, appKeys });
  }
  return result;
}

app.get('/api/settings/folders', requireAuth, (_req, res) => {
  const settings = getSettings();
  let folders = [];
  try {
    folders = Array.isArray(settings.appFolders) ? sanitizeAppFolders(settings.appFolders) : [];
  } catch {
    folders = [];
  }
  return res.json({ folders });
});

app.put('/api/settings/folders', requireAuth, (req, res) => {
  try {
    const folders = sanitizeAppFolders(req.body?.folders);
    updateSettings({ appFolders: folders });
    return res.json({ ok: true, folders });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

app.post('/api/settings/password', requireAuth, (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (hasAnyAdminCredential() && !verifyPassword(currentPassword || '')) {
      return res.status(401).json({ error: 'Current admin password is incorrect.' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }

    const nextSecret = crypto.randomBytes(32).toString('hex');
    sessionSecret = nextSecret;
    activeSessions.clear();
    saveAdminPasswordHash(newPassword, { SESSION_SECRET: nextSecret });
    const freshToken = signSessionToken();
    persistSessionsSoon();
    setSessionCookie(req, res, freshToken);

    return res.json({
      ok: true,
      token: freshToken,
      message: 'Admin password updated and all older sessions invalidated.',
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to update password: ${err.message}` });
  }
});

app.post('/api/settings/security', requireAuth, (req, res) => {
  const mins = Number(req.body?.autoLockMinutes);
  if (!Number.isFinite(mins) || mins < 0 || mins > 1440) {
    return res.status(400).json({ error: 'autoLockMinutes must be between 0 and 1440.' });
  }
  const next = updateSettings({ autoLockMinutes: Math.round(mins) });
  return res.json({ ok: true, autoLockMinutes: next.autoLockMinutes });
});

app.post('/api/settings/gpu', requireAuth, (req, res) => {
  const enabled = Boolean(req.body?.defaultGpuForNewApps);
  const next = updateSettings({ defaultGpuForNewApps: enabled });
  return res.json({ ok: true, defaultGpuForNewApps: next.defaultGpuForNewApps });
});

app.post('/api/settings/updates', requireAuth, (req, res) => {
  try {
    const repo = req.body?.githubRepo ? normalizeGithubRepo(req.body.githubRepo) : '';
    const branch = validateGithubBranch(req.body?.githubBranch || 'main');
    persistEnvUpdates({ GITHUB_REPO: repo, GITHUB_BRANCH: branch });
    const next = updateSettings({ githubRepo: repo, githubBranch: branch });
    return res.json({ ok: true, githubRepo: next.githubRepo, githubBranch: next.githubBranch });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

const NETPLAN_DIR = '/etc/netplan';
const NETPLAN_DROPIN_PATH = path.join(NETPLAN_DIR, NETPLAN_DROPIN_FILENAME);

function readHostNetplanState() {
  const result = {
    available: fs.existsSync(NETPLAN_DIR),
    renderer: 'networkd',
    interfaces: {},
    dropinYaml: '',
  };
  if (!result.available) return result;
  let files = [];
  try {
    files = fs
      .readdirSync(NETPLAN_DIR)
      .filter((f) => /\.ya?ml$/i.test(f))
      .sort();
  } catch {
    return result;
  }
  for (const file of files) {
    const full = path.join(NETPLAN_DIR, file);
    try {
      const content = fs.readFileSync(full, 'utf8');
      if (file === NETPLAN_DROPIN_FILENAME) {
        result.dropinYaml = content;
      }
      const parsed = parseNetplanConfig(content);
      if (parsed.renderer === 'NetworkManager') {
        result.renderer = 'NetworkManager';
      }
      for (const [iface, info] of Object.entries(parsed.interfaces)) {
        result.interfaces[iface] = {
          ...info,
          netplanManaged: true,
        };
      }
    } catch {
      // Skip unreadable files
    }
  }
  return result;
}

app.get('/api/settings/network', requireAuth, async (_req, res) => {
  try {
    const [interfacesRaw, routeOut, addrOut] = await Promise.all([
      si.networkInterfaces(),
      execFileAsync('ip', ['route', 'show', 'default'], { timeout: 3000 }).then((r) => r.stdout).catch(() => ''),
      execFileAsync('ip', ['-o', '-f', 'inet', 'addr', 'show'], { timeout: 3000 }).then((r) => r.stdout).catch(() => ''),
    ]);

    const routeInfo = parseIpRouteDefaultGateway(routeOut);
    const addrInfo = parseIpAddrPrefix(addrOut);
    const netplanState = readHostNetplanState();

    let dnsServers = [];
    try {
      if (fs.existsSync('/etc/resolv.conf')) {
        const resolv = fs.readFileSync('/etc/resolv.conf', 'utf8');
        dnsServers = resolv
          .split(/\r?\n/)
          .map((l) => l.trim().match(/^nameserver\s+([^\s#]+)/i)?.[1])
          .filter(Boolean);
      }
    } catch {
      dnsServers = [];
    }

    const interfaces = (interfacesRaw || [])
      .filter((i) => !i.internal)
      .map((i) => {
        const np = netplanState.interfaces[i.iface];
        const liveAddr = addrInfo[i.iface];
        const liveGateway = routeInfo.byIface[i.iface] || '';
        const mode = np?.mode || 'dhcp';
        return {
          iface: i.iface,
          ip4: i.ip4 || liveAddr?.address || '',
          ip6: i.ip6 || '',
          mac: i.mac || '',
          speed: i.speed || 0,
          operstate: i.operstate || 'unknown',
          editable: isEditableNetworkInterface(i.iface),
          mode,
          prefixLength: np?.prefixLength || liveAddr?.prefixLength || 24,
          gateway: np?.gateway || liveGateway || '',
          dnsServers: np?.dnsServers?.length ? np.dnsServers : dnsServers.slice(0, 3),
          netplanManaged: Boolean(np?.netplanManaged),
        };
      });

    let ufw = { available: false, active: false, rules: [] };
    try {
      const { stdout } = await execFileAsync('ufw', ['status', 'numbered'], { timeout: 4000 });
      const parsed = parseUfwStatusOutput(stdout);
      ufw = { available: true, ...parsed };
    } catch {
      ufw = { available: false, active: false, rules: [] };
    }

    return res.json({
      interfaces,
      dnsServers,
      netplanAvailable: netplanState.available,
      ufw,
    });
  } catch (err) {
    return res.status(500).json({ error: `Failed to query network configuration: ${err.message}` });
  }
});

app.post('/api/settings/network/ip', requireAuth, async (req, res) => {
  let validated;
  try {
    validated = validateNetworkConfigInput(req.body || {});
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  let interfacesRaw = [];
  try {
    interfacesRaw = await si.networkInterfaces();
  } catch {
    interfacesRaw = [];
  }
  const targetIface = (interfacesRaw || []).find((i) => !i.internal && i.iface === validated.iface);
  if (!targetIface) {
    return res.status(404).json({ error: `Network interface "${validated.iface}" was not found on this host.` });
  }

  const netplanState = readHostNetplanState();
  if (!netplanState.available) {
    return res.status(501).json({
      error: 'Netplan (/etc/netplan) is not available on this host. Configure the IP in your OS network manager or set a DHCP reservation on your router.',
    });
  }

  try {
    await execFileAsync('which', ['netplan'], { timeout: 3000 });
  } catch {
    return res.status(501).json({
      error: 'The netplan command is not installed on this host. Configure the IP manually or via your router DHCP reservation.',
    });
  }

  const nextYaml = buildAetherNetplanYaml(validated, {
    existingYaml: netplanState.dropinYaml,
    renderer: netplanState.renderer,
  });

  const hadPrevious = fs.existsSync(NETPLAN_DROPIN_PATH);
  const previousContent = hadPrevious ? fs.readFileSync(NETPLAN_DROPIN_PATH, 'utf8') : '';
  const tmpPath = `${NETPLAN_DROPIN_PATH}.tmp.${process.pid}`;

  const restoreBackup = () => {
    try {
      if (hadPrevious) {
        fs.writeFileSync(NETPLAN_DROPIN_PATH, previousContent, { mode: 0o600 });
        fs.chmodSync(NETPLAN_DROPIN_PATH, 0o600);
      } else if (fs.existsSync(NETPLAN_DROPIN_PATH)) {
        fs.unlinkSync(NETPLAN_DROPIN_PATH);
      }
    } catch {
      // Best-effort rollback
    }
  };

  try {
    fs.writeFileSync(tmpPath, nextYaml, { mode: 0o600 });
    fs.chmodSync(tmpPath, 0o600);
    fs.renameSync(tmpPath, NETPLAN_DROPIN_PATH);

    // Validate Netplan YAML strictly before applying
    await execFileAsync('netplan', ['generate'], { timeout: 15000 });
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore temp cleanup failure
    }
    restoreBackup();
    const details = err.stderr || err.message || 'Invalid Netplan configuration.';
    return res.status(400).json({ error: `Netplan validation failed and was rolled back: ${details}` });
  }

  const currentIp = String(targetIface.ip4 || '').trim();
  const targetIp = validated.mode === 'static' ? validated.address : currentIp;
  const ipChanged = validated.mode === 'static' && Boolean(currentIp) && currentIp !== targetIp;
  const reqProto = req.protocol === 'https' ? 'https' : 'http';
  const redirectUrl = validated.mode === 'static' ? `${reqProto}://${validated.address}:${PORT}` : '';

  if (ipChanged || validated.mode === 'dhcp') {
    const modeLabel =
      validated.mode === 'static'
        ? `static IP ${validated.address}/${validated.prefixLength}`
        : 'DHCP (automatic IP)';
    res.json({
      ok: true,
      config: validated,
      ipChanged: validated.mode === 'dhcp' || ipChanged,
      redirectUrl,
      message:
        validated.mode === 'static'
          ? `Applying ${modeLabel} on ${validated.iface}. Reconnect at ${redirectUrl} in a few seconds.`
          : `Switching ${validated.iface} back to DHCP. Check your router or server console if the IP address changes.`,
    });
    setTimeout(() => {
      execFile('netplan', ['apply'], { timeout: 25000 }, (applyErr) => {
        if (applyErr) {
          console.error('netplan apply failed:', applyErr.message);
        }
      });
    }, 450);
    return;
  }

  try {
    await execFileAsync('netplan', ['apply'], { timeout: 25000 });
    return res.json({
      ok: true,
      config: validated,
      ipChanged: false,
      redirectUrl,
      message: `Saved and applied static IP settings on ${validated.iface}.`,
    });
  } catch (err) {
    restoreBackup();
    return res.status(500).json({
      error: `Failed to apply Netplan configuration (previous config restored): ${err.stderr || err.message}`,
    });
  }
});

app.post('/api/settings/ufw', requireAuth, async (req, res) => {
  try {
    const { action, portSpec, ruleNum } = req.body || {};
    if (action === 'enable') {
      await execFileAsync('ufw', ['--force', 'enable'], { timeout: 10000 });
    } else if (action === 'disable') {
      await execFileAsync('ufw', ['disable'], { timeout: 10000 });
    } else if (action === 'allow') {
      const safeSpec = validateUfwPortSpec(portSpec || '');
      await execFileAsync('ufw', ['allow', safeSpec], { timeout: 10000 });
    } else if (action === 'delete') {
      const num = Number(ruleNum);
      if (!Number.isInteger(num) || num < 1 || num > 10000) {
        return res.status(400).json({ error: 'Invalid UFW rule number.' });
      }
      await execFileAsync('ufw', ['--force', 'delete', String(num)], { timeout: 10000 });
    } else {
      return res.status(400).json({ error: 'Unsupported UFW action.' });
    }

    const { stdout } = await execFileAsync('ufw', ['status', 'numbered'], { timeout: 4000 });
    return res.json({ ok: true, ufw: { available: true, ...parseUfwStatusOutput(stdout) } });
  } catch (err) {
    return res.status(500).json({ error: `UFW command failed: ${err.message}` });
  }
});

// --- Protected Cloudflare Tunnel Manager ---
app.get('/api/settings/tunnel', requireAuth, async (_req, res) => {
  try {
    const container = docker.getContainer(TUNNEL_CONTAINER_NAME);
    let inspect;
    try {
      inspect = await container.inspect();
    } catch {
      return res.json({
        status: 'disconnected',
        containerId: '',
        uptime: '',
        logs: [],
      });
    }

    let logs = [];
    try {
      const tokenEnv = (inspect.Config?.Env || []).find((e) => e.startsWith('TUNNEL_TOKEN='));
      const currentToken = tokenEnv ? tokenEnv.slice('TUNNEL_TOKEN='.length) : '';
      const raw = await container.logs({ stdout: true, stderr: true, tail: 50, timestamps: true });
      logs = redactTunnelLogs(demuxDockerLogs(raw), currentToken);
    } catch {
      logs = [];
    }

    const isRestarting = inspect.State?.Restarting === true;
    const isRunning = inspect.State?.Running === true && !isRestarting;
    return res.json({
      status: isRunning ? 'connected' : 'disconnected',
      containerId: inspect.Id || '',
      uptime: isRestarting
        ? 'Restarting (check logs)'
        : isRunning
          ? `Started ${inspect.State?.StartedAt || ''}`
          : inspect.State?.Status || 'Stopped',
      logs,
    });
  } catch (err) {
    return res.status(500).json({ error: `Tunnel inspection failed: ${err.message}` });
  }
});

app.post('/api/settings/tunnel/connect', requireAuth, async (req, res) => {
  let token;
  try {
    token = extractCloudflareTunnelToken(req.body?.token);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  try {
    const result = await startCloudflareTunnelContainer(token);

    if (!result.isRunning) {
      const lastLine = result.logs.filter(Boolean).slice(-1)[0] || '';
      return res.status(500).json({
        error: lastLine
          ? `Tunnel container did not stay running: ${lastLine}`
          : 'Tunnel container exited immediately. Verify your Cloudflare Tunnel token.',
        status: 'disconnected',
        containerId: result.containerId,
        uptime: result.uptime,
        logs: result.logs,
      });
    }

    return res.json({
      ok: true,
      status: 'connected',
      containerId: result.containerId,
      uptime: result.uptime,
      logs: result.logs,
    });
  } catch (err) {
    return res.status(500).json({ error: `Cloudflare Tunnel setup failed: ${err.message}` });
  }
});

app.post('/api/settings/tunnel/disconnect', requireAuth, async (_req, res) => {
  try {
    try {
      const existing = docker.getContainer(TUNNEL_CONTAINER_NAME);
      await existing.remove({ force: true });
    } catch {
      // Already absent
    }
    return res.json({ ok: true, status: 'disconnected' });
  } catch (err) {
    return res.status(500).json({ error: `Failed to disconnect tunnel: ${err.message}` });
  }
});

app.post('/api/system/docker-prune', requireAuth, async (_req, res) => {
  try {
    const { stdout, stderr } = await execFileAsync('docker', ['system', 'prune', '-f'], {
      timeout: 120000,
    });
    const output = `${stdout}\n${stderr}`.trim();
    const match = output.match(/Total reclaimed space:\s*(.+)$/im);
    return res.json({
      ok: true,
      reclaimed: match ? match[1].trim() : 'Completed',
      output,
    });
  } catch (err) {
    return res.status(500).json({ error: `Docker prune failed: ${err.message}` });
  }
});

// --- Protected Host Power & Service Restart Endpoints ---
app.post('/api/system/:action', requireAuth, (req, res) => {
  const action = req.params.action;
  if (action !== 'reboot' && action !== 'shutdown' && action !== 'restart-service') {
    return res.status(400).json({ error: 'Unsupported system action.' });
  }

  res.json({
    ok: true,
    action,
    message:
      action === 'restart-service'
        ? 'AetherOS service restart scheduled.'
        : `System ${action} scheduled.`,
  });

  setTimeout(() => {
    const args =
      action === 'reboot'
        ? ['reboot']
        : action === 'shutdown'
          ? ['poweroff']
          : ['restart', 'server-os'];
    execFile('systemctl', args, (err) => {
      if (err) {
        console.error(`Failed to execute systemctl ${args.join(' ')}:`, err.message);
      }
    });
  }, 800);
});

// --- JSON 404 Fallback for Unknown API Routes ---
app.use('/api', (req, res) => {
  return res.status(404).json({
    error: `API route not found (${req.method} ${req.originalUrl}).`,
  });
});

// --- Serve Built React Frontend Static Files ---
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// --- HTTP Server & Authenticated WebSocket Interactive Terminal ---
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  let urlObj;
  try {
    urlObj = new URL(request.url || '/', 'http://localhost');
  } catch {
    socket.destroy();
    return;
  }
  if (urlObj.pathname !== '/api/terminal') {
    socket.destroy();
    return;
  }
  const cookieToken = parseCookies(request)[SESSION_COOKIE_NAME] || '';
  const bearerHeaderToken = extractBearerToken(request) || '';
  const expectedHost = String(request.headers?.['x-forwarded-host'] || request.headers?.host || '');
  const originAllowed = isAllowedWsOrigin(request.headers?.origin, expectedHost);
  if (!originAllowed) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, cookieToken, bearerHeaderToken);
  });
});

wss.on('connection', (ws, cookieToken = '', bearerHeaderToken = '') => {
  let authenticated = false;
  let authDeviceId = '';
  let termHandle = null;
  let isPty = false;

  const authTimeout = setTimeout(() => {
    if (!authenticated && ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: 'error', message: 'Terminal authentication timed out.' }));
      ws.close();
    }
  }, 5000);

  const cleanup = () => {
    clearTimeout(authTimeout);
    if (authDeviceId) {
      unregisterDeviceSocket(authDeviceId, ws);
      authDeviceId = '';
    }
    if (termHandle) {
      try {
        termHandle.kill();
      } catch {
        // Ignore already exited shell
      }
      termHandle = null;
    }
  };

  ws.on('close', cleanup);
  ws.on('error', cleanup);

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (!authenticated) {
      const candidateToken =
        typeof msg?.token === 'string' && msg.token.trim()
          ? msg.token.trim()
          : bearerHeaderToken || cookieToken;
      const verified = msg?.type === 'auth' ? verifyAnyAuthToken(candidateToken, { touch: true }) : null;
      if (!verified) {
        ws.send(JSON.stringify({ type: 'error', message: 'Unauthorized terminal session.' }));
        ws.close();
        return;
      }
      if (
        verified.authKind === 'device' &&
        sanitizeDeviceScope(verified.scope, { strict: false }) === 'readonly'
      ) {
        ws.send(
          JSON.stringify({
            type: 'error',
            message: 'Read-only device tokens cannot access the interactive terminal.',
          }),
        );
        ws.close(4403, 'Forbidden');
        return;
      }
      clearTimeout(authTimeout);
      authenticated = true;
      if (verified.authKind === 'device' && verified.deviceId) {
        authDeviceId = verified.deviceId;
        registerDeviceSocket(authDeviceId, ws);
      }

      const mode = msg.mode === 'container' ? 'container' : 'host';
      const cols = Math.min(300, Math.max(20, Number(msg.cols) || 96));
      const rows = Math.min(120, Math.max(10, Number(msg.rows) || 28));

      let cmd = process.env.SHELL || '/bin/bash';
      let args = ['-l'];
      if (mode === 'container') {
        try {
          const safeId = validateContainerId(msg.containerId || '');
          cmd = 'docker';
          args = ['exec', '-it', safeId, '/bin/sh', '-c', 'if command -v bash >/dev/null 2>&1; then exec bash; else exec sh; fi'];
        } catch (err) {
          ws.send(JSON.stringify({ type: 'error', message: err.message }));
          ws.close();
          return;
        }
      }

      try {
        const ptyMod = await import('node-pty');
        const pty = ptyMod.default || ptyMod;
        termHandle = pty.spawn(cmd, args, {
          name: 'xterm-256color',
          cols,
          rows,
          cwd: ROOT_DIR,
          env: { ...process.env, TERM: 'xterm-256color' },
        });
        isPty = true;
        termHandle.onData((data) => {
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ type: 'output', data }));
          }
        });
        termHandle.onExit(() => {
          if (ws.readyState === ws.OPEN) {
            ws.close();
          }
        });
      } catch {
        // Fallback if node-pty native addon is unavailable (never pass -t without a PTY)
        const fallbackArgs =
          mode === 'container'
            ? args.map((arg) => (arg === '-it' ? '-i' : arg))
            : ['-i'];
        const child = spawn(cmd, fallbackArgs, {
          cwd: ROOT_DIR,
          env: { ...process.env, TERM: 'xterm-256color' },
        });
        termHandle = child;
        isPty = false;
        child.on('error', (err) => {
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ type: 'error', message: `Failed to start shell: ${err.message}` }));
            ws.close();
          }
        });
        child.stdin.on('error', () => {
          // Ignore broken pipe writes after shell exits
        });
        child.stdout.on('data', (d) => {
          if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: 'output', data: d.toString('utf8') }));
        });
        child.stderr.on('data', (d) => {
          if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: 'output', data: d.toString('utf8') }));
        });
        child.on('exit', () => {
          if (ws.readyState === ws.OPEN) ws.close();
        });
      }

      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: 'ready', mode }));
      }
      return;
    }

    if (!termHandle) return;
    if (msg?.type === 'input' && typeof msg.data === 'string') {
      if (isPty) {
        try {
          termHandle.write(msg.data);
        } catch {
          // Ignore write race on closing PTY
        }
      } else if (termHandle.stdin && !termHandle.stdin.destroyed && termHandle.stdin.writable) {
        termHandle.stdin.write(msg.data);
      }
    } else if (msg?.type === 'resize' && isPty) {
      const cols = Math.min(300, Math.max(20, Number(msg.cols) || 96));
      const rows = Math.min(120, Math.max(10, Number(msg.rows) || 28));
      try {
        termHandle.resize(cols, rows);
      } catch {
        // Ignore resize race on closing PTY
      }
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  fs.mkdirSync(APPS_BASE_DIR, { recursive: true });
  fs.mkdirSync(DEFAULT_BACKUP_DIR, { recursive: true });
  console.log(`AetherOS Server listening on http://0.0.0.0:${PORT}`);
});
