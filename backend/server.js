import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import Docker from 'dockerode';
import express from 'express';
import si from 'systeminformation';
import {
  applyGpuPassthrough,
  demuxDockerLogs,
  detectGpuInCompose,
  resolveSafeAppDir,
  sanitizeAppSlug,
  validateContainerId,
} from './composeHelper.js';
import {
  buildSafeMountPoint,
  isCriticalSystemPath,
  isPathStrictlyInside,
  isSystemMountProtected,
  normalizePosixPath,
  validateBlockDevicePath,
  validateSingleFileName,
} from './pathGuard.js';
import { normalizeDockerHubResult } from './hubHelper.js';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const PORT = Number(process.env.PORT) || 8080;
const APPS_BASE_DIR = path.resolve(process.env.APPS_BASE_DIR || '/opt/server-os/apps');
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const AUTH_HASH_FILE = path.resolve(ROOT_DIR, '.admin-hash');
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const docker = new Docker({ socketPath: process.env.DOCKER_SOCKET || '/var/run/docker.sock' });
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '50mb' }));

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

function signSessionToken() {
  const payload = {
    sub: 'admin',
    iat: Date.now(),
    exp: Date.now() + 24 * 60 * 60 * 1000,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return false;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return false;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    return typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token || !verifySessionToken(token)) {
    return res.status(401).json({ error: 'Authentication required.' });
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
  const active = (interfaces || []).find(
    (iface) => !iface.internal && iface.ip4 && iface.operstate === 'up',
  );
  if (active) return active.ip4;
  const anyNonInternal = (interfaces || []).find((iface) => !iface.internal && iface.ip4);
  return anyNonInternal?.ip4 || '127.0.0.1';
}

function maskSensitiveEnv(key, value) {
  const sensitivePattern = /(pass|secret|token|key|auth|pwd|private)/i;
  const isSensitive = sensitivePattern.test(key);
  return {
    key,
    value: value ?? '',
    sensitive: isSensitive,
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
    try {
      const candidate = resolveSafeAppDir(APPS_BASE_DIR, project);
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // Ignore invalid project names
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
  if (/nextcloud|owncloud|syncthing|minio/.test(combined)) return 'Cloud';
  if (/adguard|pihole|traefik|nginx|wireguard/.test(combined)) return 'Network';
  return 'Utilities';
}

// --- Public Auth & Health Endpoints ---
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: 'live', uptime: process.uptime() });
});

app.get('/api/auth/status', (req, res) => {
  const token = extractBearerToken(req);
  const authenticated = Boolean(token && verifySessionToken(token));
  res.json({
    requiresAuth: true,
    requiresSetup: !hasAnyAdminCredential(),
    authenticated,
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
  claimedPasswordRecord = hashPasswordScrypt(password);
  try {
    fs.writeFileSync(AUTH_HASH_FILE, claimedPasswordRecord, { mode: 0o600 });
  } catch (err) {
    console.error('Failed to persist admin hash:', err.message);
  }
  const token = signSessionToken();
  return res.json({ token, expiresIn: 86400 });
});

app.post('/api/auth/login', (req, res) => {
  if (!hasAnyAdminCredential()) {
    return res.status(409).json({ error: 'Initial admin setup required.', requiresSetup: true });
  }
  const { password } = req.body || {};
  if (!verifyPassword(password)) {
    return res.status(401).json({ error: 'Invalid admin password.' });
  }
  const token = signSessionToken();
  return res.json({ token, expiresIn: 86400 });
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

    const activeNet =
      netStats.find((n) => n.operstate === 'up' && n.iface !== 'lo') || netStats[0] || {};
    const rxMbps = Math.max(0, Math.round(((activeNet.rx_sec || 0) / (1024 * 1024)) * 100) / 100);
    const txMbps = Math.max(0, Math.round(((activeNet.tx_sec || 0) / (1024 * 1024)) * 100) / 100);

    const ipAddress = getPrimaryIpAddress(netIfaces);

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

// --- Protected Docker Apps Endpoints ---
app.get('/api/apps', requireAuth, async (req, res) => {
  try {
    const containers = await docker.listContainers({ all: true });
    const reqHost = (req.headers.host || 'localhost').split(':')[0];

    const detailed = await Promise.all(
      containers.map(async (c) => {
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

        const primaryPort = ports[0]?.hostPort || null;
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
          webPort: primaryPort,
          webUrl: primaryPort ? `http://${reqHost}:${primaryPort}` : null,
          uptime: c.Status || status,
          cpuPercent: 0,
          memoryMb: 0,
          ports,
          env,
          composeYaml,
          composePath: composePath || '',
          logs: [],
        };
      }),
    );

    res.json({ apps: detailed });
  } catch (err) {
    res.status(500).json({ error: `Unable to query Docker daemon: ${err.message}` });
  }
});

app.post('/api/apps/install', requireAuth, async (req, res) => {
  try {
    const { appId, name, composeYaml, gpuEnabled } = req.body || {};
    if (typeof composeYaml !== 'string' || !composeYaml.trim()) {
      return res.status(400).json({ error: 'composeYaml is required.' });
    }

    const slug = sanitizeAppSlug(appId || name || 'custom-app');
    const appDir = resolveSafeAppDir(APPS_BASE_DIR, slug);
    fs.mkdirSync(appDir, { recursive: true });

    const hostGpu = await detectHostGpuCapabilities();
    const capabilities = {
      hasNvidia: hostGpu.hasNvidia || !hostGpu.hasDri,
      hasDri: hostGpu.hasDri,
    };

    const finalYaml = applyGpuPassthrough(composeYaml, Boolean(gpuEnabled), capabilities);
    const composePath = path.join(appDir, 'docker-compose.yml');
    fs.writeFileSync(composePath, finalYaml, 'utf8');

    const { stdout, stderr } = await execFileAsync(
      'docker',
      ['compose', '-f', composePath, 'up', '-d'],
      { cwd: appDir, timeout: 180000 },
    );

    const detected = detectGpuInCompose(finalYaml);
    return res.json({
      ok: true,
      slug,
      composePath,
      gpuEnabled: detected.enabled,
      output: `${stdout}\n${stderr}`.trim(),
    });
  } catch (err) {
    return res.status(500).json({ error: `Installation failed: ${err.message}` });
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
        hasNvidia: hostGpu.hasNvidia || !hostGpu.hasDri,
        hasDri: hostGpu.hasDri,
      },
      serviceName,
    );

    fs.writeFileSync(resolvedCompose, updatedYaml, 'utf8');

    const { stdout, stderr } = await execFileAsync(
      'docker',
      ['compose', '-f', resolvedCompose, 'up', '-d', '--force-recreate'],
      { cwd: composeDir, timeout: 180000 },
    );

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

    if (action === 'start') {
      await container.start();
    } else if (action === 'stop') {
      await container.stop();
    } else if (action === 'restart') {
      await container.restart();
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

      if (deleteData && composeDir && isPathStrictlyInside(composeDir, APPS_BASE_DIR)) {
        fs.rmSync(composeDir, { recursive: true, force: true });
        deletedData = true;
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

    logStream.on('data', (chunk) => {
      const lines = demuxDockerLogs(chunk);
      for (const line of lines) {
        res.write(`data: ${JSON.stringify({ line })}\n\n`);
      }
    });

    logStream.on('error', (err) => {
      res.write(`event: error\ndata: ${JSON.stringify({ error: err.message })}\n\n`);
      res.end();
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

// --- Protected Drive Management Endpoints ---
app.get('/api/drives', requireAuth, async (_req, res) => {
  try {
    const fsList = await si.fsSize();
    const mounted = (fsList || []).map((d) => ({
      fs: d.fs,
      type: d.type,
      mount: d.mount,
      sizeBytes: d.size || 0,
      usedBytes: d.used || 0,
      availableBytes: d.available || Math.max(0, (d.size || 0) - (d.used || 0)),
      usePercent: Math.round((d.use || 0) * 10) / 10,
      protected: isSystemMountProtected(d.mount || '/'),
    }));

    let blockDevices = [];
    try {
      const { stdout } = await execFileAsync(
        'lsblk',
        ['-J', '-b', '-o', 'NAME,PATH,SIZE,TYPE,FSTYPE,MOUNTPOINT,MODEL,LABEL'],
        { timeout: 4000 },
      );
      const parsed = JSON.parse(stdout || '{}');
      const flatten = (nodes, parentModel = '') => {
        const list = [];
        for (const node of nodes || []) {
          const model = node.model || parentModel || '';
          const devPath = node.path || (node.name ? `/dev/${node.name}` : '');
          list.push({
            name: node.name || '',
            path: devPath,
            sizeBytes: Number(node.size) || 0,
            type: node.type || 'disk',
            fstype: node.fstype || '',
            mountpoint: node.mountpoint || null,
            model: model.trim(),
            label: node.label || '',
          });
          if (Array.isArray(node.children)) {
            list.push(...flatten(node.children, model));
          }
        }
        return list;
      };
      blockDevices = flatten(parsed.blockdevices || []);
    } catch {
      blockDevices = [];
    }

    return res.json({ mounted, blockDevices, appsBaseDir: APPS_BASE_DIR });
  } catch (err) {
    return res.status(500).json({ error: `Failed to inspect drives: ${err.message}` });
  }
});

app.post('/api/drives/mount', requireAuth, async (req, res) => {
  try {
    const { device, label } = req.body || {};
    const safeDevice = validateBlockDevicePath(device);
    const mountPoint = buildSafeMountPoint(label || safeDevice);

    fs.mkdirSync(mountPoint, { recursive: true });
    await execFileAsync('mount', [safeDevice, mountPoint], { timeout: 15000 });
    return res.json({ ok: true, device: safeDevice, mountPoint });
  } catch (err) {
    return res.status(500).json({ error: `Mount failed: ${err.message}` });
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

    if (!cleanTarget.startsWith('/dev/') && isSystemMountProtected(cleanTarget)) {
      return res.status(403).json({ error: 'Cannot unmount a protected system filesystem.' });
    }

    await execFileAsync('umount', [cleanTarget], { timeout: 15000 });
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

    fs.mkdirSync(targetPath, { recursive: false });
    return res.json({ ok: true, path: targetPath });
  } catch (err) {
    return res.status(500).json({ error: `Unable to create folder: ${err.message}` });
  }
});

app.post('/api/files/rename', requireAuth, (req, res) => {
  try {
    const { targetPath, newName } = req.body || {};
    const safeSource = normalizePosixPath(targetPath);
    if (isCriticalSystemPath(safeSource)) {
      return res.status(403).json({ error: 'Cannot rename protected system path.' });
    }
    const safeName = validateSingleFileName(newName);
    const destPath = path.posix.join(path.posix.dirname(safeSource), safeName);
    if (isCriticalSystemPath(destPath)) {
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
    if (isCriticalSystemPath(safeTarget)) {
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
    if (isCriticalSystemPath(targetPath)) {
      return res.status(403).json({ error: 'Cannot write directly inside protected system path.' });
    }
    const buffer = Buffer.from(dataBase64, 'base64');
    fs.writeFileSync(targetPath, buffer);
    return res.json({ ok: true, path: targetPath, size: buffer.length });
  } catch (err) {
    return res.status(500).json({ error: `Upload failed: ${err.message}` });
  }
});

app.get('/api/files/download', requireAuth, (req, res) => {
  try {
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const safeTarget = normalizePosixPath(rawPath);
    const stat = fs.statSync(safeTarget);
    if (stat.isDirectory()) {
      return res.status(400).json({ error: 'Cannot download a directory directly.' });
    }
    return res.download(safeTarget, path.posix.basename(safeTarget));
  } catch (err) {
    return res.status(500).json({ error: `Download failed: ${err.message}` });
  }
});

// --- Protected Host Power Endpoints ---
app.post('/api/system/:action', requireAuth, (req, res) => {
  const action = req.params.action;
  if (action !== 'reboot' && action !== 'shutdown') {
    return res.status(400).json({ error: 'Unsupported system action.' });
  }

  res.json({ ok: true, action, message: `System ${action} scheduled.` });

  setTimeout(() => {
    const cmdArg = action === 'reboot' ? 'reboot' : 'poweroff';
    execFile('systemctl', [cmdArg], (err) => {
      if (err) {
        console.error(`Failed to execute systemctl ${cmdArg}:`, err.message);
      }
    });
  }, 800);
});

// --- Serve Built React Frontend Static Files ---
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  fs.mkdirSync(APPS_BASE_DIR, { recursive: true });
  console.log(`AetherOS Server listening on http://0.0.0.0:${PORT}`);
});
