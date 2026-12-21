import path from 'node:path';
import * as yaml from 'js-yaml';

const SLUG_REGEX = /^[a-z0-9][a-z0-9-_]{0,48}$/;
const CONTAINER_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;

export function sanitizeAppSlug(input) {
  if (typeof input !== 'string') {
    throw new Error('App slug must be a string.');
  }
  const normalized = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  if (!normalized || !SLUG_REGEX.test(normalized)) {
    throw new Error(`Invalid app slug: "${input}"`);
  }
  return normalized;
}

export function validateContainerId(id) {
  if (typeof id !== 'string' || !CONTAINER_ID_REGEX.test(id)) {
    throw new Error('Invalid container identifier.');
  }
  return id;
}

export function resolveSafeAppDir(baseDir, slug) {
  const safeBase = path.resolve(baseDir);
  const safeSlug = sanitizeAppSlug(slug);
  const targetDir = path.resolve(safeBase, safeSlug);
  if (!targetDir.startsWith(safeBase + path.sep)) {
    throw new Error('Resolved path escapes application directory.');
  }
  return targetDir;
}

function isNvidiaDeviceReservation(device) {
  if (!device || typeof device !== 'object') return false;
  if (device.driver === 'nvidia') return true;
  if (Array.isArray(device.capabilities) && device.capabilities.includes('gpu')) {
    return true;
  }
  return false;
}

function isDriDeviceMount(entry) {
  return typeof entry === 'string' && entry.split(':')[0].trim() === '/dev/dri';
}

export function detectGpuInCompose(yamlContent) {
  const parsed = yaml.load(yamlContent);
  if (!parsed || typeof parsed !== 'object' || !parsed.services) {
    return { enabled: false, hasNvidiaReservation: false, hasDriMount: false };
  }

  let hasNvidiaReservation = false;
  let hasDriMount = false;

  for (const service of Object.values(parsed.services)) {
    if (!service || typeof service !== 'object') continue;
    const devices = service.deploy?.resources?.reservations?.devices;
    if (Array.isArray(devices) && devices.some(isNvidiaDeviceReservation)) {
      hasNvidiaReservation = true;
    }
    if (Array.isArray(service.devices) && service.devices.some(isDriDeviceMount)) {
      hasDriMount = true;
    }
  }

  return {
    enabled: hasNvidiaReservation || hasDriMount,
    hasNvidiaReservation,
    hasDriMount,
  };
}

export function applyGpuPassthrough(
  yamlContent,
  gpuEnabled,
  capabilities = { hasNvidia: true, hasDri: true },
  targetServiceName,
) {
  const parsed = yaml.load(yamlContent);
  if (!parsed || typeof parsed !== 'object' || !parsed.services || typeof parsed.services !== 'object') {
    throw new Error('Docker Compose YAML must define a valid "services" mapping.');
  }

  const serviceKeys = Object.keys(parsed.services);
  if (serviceKeys.length === 0) {
    throw new Error('Docker Compose YAML contains no services.');
  }

  const targetKeys =
    targetServiceName && parsed.services[targetServiceName]
      ? [targetServiceName]
      : [serviceKeys[0]];

  for (const key of serviceKeys) {
    const service = parsed.services[key];
    if (!service || typeof service !== 'object') continue;

    const shouldModify = gpuEnabled ? targetKeys.includes(key) : true;
    if (!shouldModify) continue;

    if (gpuEnabled) {
      if (capabilities.hasNvidia) {
        service.deploy = service.deploy ?? {};
        service.deploy.resources = service.deploy.resources ?? {};
        service.deploy.resources.reservations = service.deploy.resources.reservations ?? {};
        const existingDevices = Array.isArray(service.deploy.resources.reservations.devices)
          ? service.deploy.resources.reservations.devices
          : [];

        if (!existingDevices.some(isNvidiaDeviceReservation)) {
          existingDevices.push({
            driver: 'nvidia',
            count: 'all',
            capabilities: ['gpu'],
          });
        }
        service.deploy.resources.reservations.devices = existingDevices;
      }

      if (capabilities.hasDri) {
        const existingMounts = Array.isArray(service.devices) ? [...service.devices] : [];
        if (!existingMounts.some(isDriDeviceMount)) {
          existingMounts.push('/dev/dri:/dev/dri');
        }
        service.devices = existingMounts;
      }
    } else {
      const devices = service.deploy?.resources?.reservations?.devices;
      if (Array.isArray(devices)) {
        const filtered = devices.filter((d) => !isNvidiaDeviceReservation(d));
        if (filtered.length > 0) {
          service.deploy.resources.reservations.devices = filtered;
        } else {
          delete service.deploy.resources.reservations.devices;
          if (Object.keys(service.deploy.resources.reservations).length === 0) {
            delete service.deploy.resources.reservations;
          }
          if (Object.keys(service.deploy.resources).length === 0) {
            delete service.deploy.resources;
          }
          if (Object.keys(service.deploy).length === 0) {
            delete service.deploy;
          }
        }
      }

      if (Array.isArray(service.devices)) {
        const filteredMounts = service.devices.filter((d) => !isDriDeviceMount(d));
        if (filteredMounts.length > 0) {
          service.devices = filteredMounts;
        } else {
          delete service.devices;
        }
      }
    }
  }

  return yaml.dump(parsed, {
    indent: 2,
    lineWidth: 100,
    noRefs: true,
    sortKeys: false,
  });
}

export function applyPortsToCompose(yamlContent, ports, targetServiceName) {
  const parsed = yaml.load(yamlContent);
  if (!parsed || typeof parsed !== 'object' || !parsed.services || typeof parsed.services !== 'object') {
    throw new Error('Docker Compose YAML must define a valid "services" mapping.');
  }

  const keys = Object.keys(parsed.services);
  if (keys.length === 0) {
    throw new Error('Docker Compose YAML contains no services.');
  }
  const targetKey = targetServiceName && parsed.services[targetServiceName] ? targetServiceName : keys[0];
  const service = parsed.services[targetKey];
  if (!service || typeof service !== 'object') {
    throw new Error('Target service definition is invalid.');
  }

  if (!Array.isArray(ports)) {
    throw new Error('Ports must be an array of port mappings.');
  }

  const normalized = [];
  const seen = new Set();
  for (const entry of ports) {
    const hostPort = Number(entry?.hostPort);
    const containerPort = Number(entry?.containerPort);
    const protocol = entry?.protocol === 'udp' ? 'udp' : 'tcp';
    if (!Number.isInteger(hostPort) || hostPort < 1 || hostPort > 65535) {
      throw new Error(`Invalid host port: ${entry?.hostPort}`);
    }
    if (!Number.isInteger(containerPort) || containerPort < 1 || containerPort > 65535) {
      throw new Error(`Invalid container port: ${entry?.containerPort}`);
    }
    const key = `${hostPort}/${protocol}`;
    if (seen.has(key)) {
      throw new Error(`Duplicate host port mapping: ${hostPort}/${protocol}`);
    }
    seen.add(key);
    normalized.push(
      protocol === 'udp' ? `${hostPort}:${containerPort}/udp` : `${hostPort}:${containerPort}`,
    );
  }

  if (normalized.length > 0) {
    service.ports = normalized;
  } else {
    delete service.ports;
  }

  return yaml.dump(parsed, {
    indent: 2,
    lineWidth: 100,
    noRefs: true,
    sortKeys: false,
  });
}

export function demuxDockerLogs(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    return String(buffer || '').split('\n').filter(Boolean);
  }
  const lines = [];
  let offset = 0;

  // Check if multiplexed Docker stream header is present (stream byte 0, 1, or 2 followed by 3 zero bytes)
  const looksMultiplexed =
    buffer.length >= 8 &&
    (buffer[0] === 0 || buffer[0] === 1 || buffer[0] === 2) &&
    buffer[1] === 0 &&
    buffer[2] === 0 &&
    buffer[3] === 0;

  if (!looksMultiplexed) {
    return buffer
      .toString('utf8')
      .split('\n')
      .map((l) => l.trimEnd())
      .filter(Boolean);
  }

  while (offset + 8 <= buffer.length) {
    const payloadSize = buffer.readUInt32BE(offset + 4);
    offset += 8;
    if (offset + payloadSize > buffer.length) {
      const remainder = buffer.subarray(offset).toString('utf8');
      if (remainder.trim()) lines.push(...remainder.split('\n').filter(Boolean));
      break;
    }
    const chunk = buffer.subarray(offset, offset + payloadSize).toString('utf8');
    offset += payloadSize;
    for (const line of chunk.split('\n')) {
      if (line.trim()) lines.push(line.trimEnd());
    }
  }
  return lines;
}

export function createDockerLogDemuxer(onLine) {
  let buf = Buffer.alloc(0);
  let mode = null; // 'mux' | 'raw' | null

  const emitText = (text) => {
    for (const raw of text.split(/\r?\n/)) {
      const clean = raw.trimEnd();
      if (clean.trim()) onLine(clean);
    }
  };

  const push = (chunk) => {
    const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk || '');
    if (incoming.length === 0) return;
    buf = buf.length > 0 ? Buffer.concat([buf, incoming]) : incoming;

    if (mode === null && buf.length >= 8) {
      const isMux =
        (buf[0] === 0 || buf[0] === 1 || buf[0] === 2) &&
        buf[1] === 0 &&
        buf[2] === 0 &&
        buf[3] === 0;
      mode = isMux ? 'mux' : 'raw';
    }

    if (mode === 'raw') {
      const text = buf.toString('utf8');
      const lastNl = text.lastIndexOf('\n');
      if (lastNl >= 0) {
        emitText(text.slice(0, lastNl));
        buf = Buffer.from(text.slice(lastNl + 1), 'utf8');
      }
      return;
    }

    if (mode === 'mux') {
      while (buf.length >= 8) {
        const headerOk =
          (buf[0] === 0 || buf[0] === 1 || buf[0] === 2) &&
          buf[1] === 0 &&
          buf[2] === 0 &&
          buf[3] === 0;
        if (!headerOk) {
          mode = 'raw';
          const text = buf.toString('utf8');
          const lastNl = text.lastIndexOf('\n');
          if (lastNl >= 0) {
            emitText(text.slice(0, lastNl));
            buf = Buffer.from(text.slice(lastNl + 1), 'utf8');
          }
          return;
        }
        const payloadSize = buf.readUInt32BE(4);
        if (buf.length < 8 + payloadSize) break;
        const payload = buf.subarray(8, 8 + payloadSize).toString('utf8');
        buf = buf.subarray(8 + payloadSize);
        emitText(payload);
      }
    }
  };

  const flush = () => {
    if (buf.length === 0) return;
    if (mode === 'mux' && buf.length >= 8) {
      const headerOk =
        (buf[0] === 0 || buf[0] === 1 || buf[0] === 2) &&
        buf[1] === 0 &&
        buf[2] === 0 &&
        buf[3] === 0;
      if (headerOk) {
        emitText(buf.subarray(8).toString('utf8'));
      } else {
        emitText(buf.toString('utf8'));
      }
    } else {
      emitText(buf.toString('utf8'));
    }
    buf = Buffer.alloc(0);
  };

  return { push, flush };
}

export function validateTarEntries(entries, expectedTopDir = '') {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error('Backup archive is empty.');
  }
  const safeTop = expectedTopDir ? sanitizeAppSlug(expectedTopDir) : '';
  for (const rawEntry of entries) {
    const entry = String(rawEntry || '').trim();
    if (!entry) continue;
    if (entry.includes('\0') || entry.startsWith('/') || entry.startsWith('\\')) {
      throw new Error(`Unsafe archive entry path: "${entry}"`);
    }
    const normalized = entry.replace(/^\.\//, '');
    const parts = normalized.split('/');
    if (parts.some((p) => p === '..')) {
      throw new Error(`Archive entry contains traversal segment: "${entry}"`);
    }
    if (safeTop && parts[0] && parts[0] !== safeTop) {
      throw new Error(`Archive contains unexpected top-level path: "${parts[0]}"`);
    }
  }
  return true;
}

export function extractHostVolumePaths(yamlContent) {
  const parsed = yaml.load(yamlContent);
  if (!parsed || typeof parsed !== 'object' || !parsed.services) return [];
  const results = [];
  const seen = new Set();

  for (const service of Object.values(parsed.services)) {
    if (!service || typeof service !== 'object' || !Array.isArray(service.volumes)) continue;
    for (const entry of service.volumes) {
      let hostPath = '';
      if (typeof entry === 'string') {
        const parts = entry.split(':');
        if (parts.length < 2) continue;
        hostPath = parts[0].trim();
      } else if (entry && typeof entry === 'object' && typeof entry.source === 'string') {
        hostPath = entry.source.trim();
      }
      if (!hostPath || !hostPath.startsWith('/')) continue;
      if (hostPath.includes('\0') || hostPath.includes('..')) continue;
      if (seen.has(hostPath)) continue;
      seen.add(hostPath);
      results.push(hostPath);
    }
  }
  return results;
}

function readComposeEnvMap(service) {
  const map = {};
  if (!service || typeof service !== 'object' || !service.environment) return map;
  if (Array.isArray(service.environment)) {
    for (const item of service.environment) {
      if (typeof item !== 'string') continue;
      const idx = item.indexOf('=');
      if (idx <= 0) continue;
      map[item.slice(0, idx).trim()] = item.slice(idx + 1).trim();
    }
  } else if (typeof service.environment === 'object') {
    for (const [k, v] of Object.entries(service.environment)) {
      if (v === undefined || v === null) continue;
      map[String(k).trim()] = String(v).trim();
    }
  }
  return map;
}

export function detectVolumeOwnershipSpec(yamlContent) {
  let parsed;
  try {
    parsed = yaml.load(yamlContent);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.services) return null;

  let hasCrafty = false;
  let detectedPuid = null;
  let detectedPgid = null;

  for (const service of Object.values(parsed.services)) {
    if (!service || typeof service !== 'object') continue;
    const image = String(service.image || '').toLowerCase();
    const volumes = Array.isArray(service.volumes) ? service.volumes : [];
    const mountsCrafty = volumes.some((entry) => {
      const target =
        typeof entry === 'string'
          ? (entry.split(':')[1] || '').trim()
          : entry && typeof entry === 'object'
            ? String(entry.target || '').trim()
            : '';
      return target === '/crafty' || target.startsWith('/crafty/');
    });
    if (/crafty-controller|crafty-4|\/crafty(?::|$)/.test(image) || mountsCrafty) {
      hasCrafty = true;
      break;
    }
    const envMap = readComposeEnvMap(service);
    if (detectedPuid === null && /^\d+$/.test(envMap.PUID || '') && /^\d+$/.test(envMap.PGID || '')) {
      const uid = Number(envMap.PUID);
      const gid = Number(envMap.PGID);
      if (uid >= 0 && uid <= 65534 && gid >= 0 && gid <= 65534 && (uid > 0 || gid > 0)) {
        detectedPuid = uid;
        detectedPgid = gid;
      }
    }
  }

  if (hasCrafty) {
    // Crafty 4 runs internally as UID 1000 (crafty) with GID 0 (root) and expects group rwX + setgid on dirs
    return {
      uid: 1000,
      gid: 0,
      dirMode: 0o2775,
      fileMode: 0o664,
      recursive: true,
      label: 'Crafty Controller (1000:0)',
    };
  }

  if (detectedPuid !== null && detectedPgid !== null) {
    return {
      uid: detectedPuid,
      gid: detectedPgid,
      dirMode: 0o775,
      fileMode: null,
      recursive: false,
      label: `PUID:PGID (${detectedPuid}:${detectedPgid})`,
    };
  }

  return null;
}

export function extractHostPortBindings(yamlContent) {
  const parsed = yaml.load(yamlContent);
  if (!parsed || typeof parsed !== 'object' || !parsed.services) return [];
  const results = [];
  for (const service of Object.values(parsed.services)) {
    if (!service || typeof service !== 'object' || !Array.isArray(service.ports)) continue;
    for (const entry of service.ports) {
      if (typeof entry === 'string') {
        const [rawSpec, protoPart] = entry.trim().split('/');
        const protocol = (protoPart || 'tcp').toLowerCase() === 'udp' ? 'udp' : 'tcp';
        const segments = rawSpec.split(':');
        if (segments.length < 2) continue;
        const hostPort = Number(segments[segments.length - 2]);
        if (Number.isInteger(hostPort) && hostPort >= 1 && hostPort <= 65535) {
          results.push({ port: hostPort, protocol });
        }
      } else if (entry && typeof entry === 'object' && entry.published) {
        const hostPort = Number(entry.published);
        const protocol = String(entry.protocol || 'tcp').toLowerCase() === 'udp' ? 'udp' : 'tcp';
        if (Number.isInteger(hostPort) && hostPort >= 1 && hostPort <= 65535) {
          results.push({ port: hostPort, protocol });
        }
      }
    }
  }
  return results;
}

const INFRA_NAME_REGEX =
  /(^|[-_])(postgres|postgresql|pgvector|mariadb|mysql|redis|valkey|mongo|mongodb|elasticsearch|opensearch|memcached|broker|db|database|cache|worker|queue|init|migrate|migration)([-_]|$)/i;

const INFRA_IMAGE_REGEX =
  /(^|\/)(postgres|postgresql|mariadb|mysql|redis|valkey|mongo|elasticsearch|opensearch|memcached|rabbitmq)(:|$|@)/i;

const PRIMARY_SERVICE_SUFFIX_REGEX =
  /(^|[-_])(server|web|app|frontend|ui|api|main)$/i;

export function isInfraContainer(name = '', serviceName = '', image = '') {
  const safeName = String(name || '').toLowerCase();
  const safeService = String(serviceName || '').toLowerCase();
  const safeImage = String(image || '').toLowerCase();
  return (
    INFRA_NAME_REGEX.test(safeName) ||
    INFRA_NAME_REGEX.test(safeService) ||
    INFRA_IMAGE_REGEX.test(safeImage)
  );
}

export function pickPrimaryContainer(members, projectSlug = '') {
  if (!Array.isArray(members) || members.length === 0) return null;
  if (members.length === 1) return members[0];

  const target = String(projectSlug || '').toLowerCase();
  const score = (m) => {
    const name = String(m.name || '').toLowerCase();
    const service = String(m.serviceName || '').toLowerCase();
    const isInfra = isInfraContainer(name, service, m.image);
    const hasPorts = Array.isArray(m.ports) && m.ports.length > 0;
    let pts = 0;

    if (target && name === target) pts += 1000;
    if (target && service === target) pts += 800;
    if (target && service === `${target}-server`) pts += 700;
    if (target && (service === `${target}-web` || service === `${target}-app`)) pts += 650;
    if (!isInfra && PRIMARY_SERVICE_SUFFIX_REGEX.test(service)) pts += 300;
    if (!isInfra) pts += 200;
    if (hasPorts) pts += 150;
    if (m.gpuEnabled) pts += 50;
    return pts;
  };

  return [...members].sort((a, b) => {
    const diff = score(b) - score(a);
    if (diff !== 0) return diff;
    return String(a.name || '').localeCompare(String(b.name || ''));
  })[0];
}

export function groupContainersIntoApps(containers) {
  if (!Array.isArray(containers) || containers.length === 0) return [];

  const groups = new Map();
  for (const item of containers) {
    if (!item || typeof item !== 'object') continue;
    const project = String(item.composeProject || '').trim();
    const key = project ? `project:${project.toLowerCase()}` : `container:${item.id}`;
    if (!groups.has(key)) {
      groups.set(key, { project, members: [] });
    }
    groups.get(key).members.push(item);
  }

  const results = [];
  for (const { project, members } of groups.values()) {
    if (members.length === 1) {
      const { composeProject: _cp, serviceName: _sn, ...clean } = members[0];
      results.push({
        ...clean,
        serviceCount: 1,
      });
      continue;
    }

    const projectSlug = project || members[0].slug || members[0].name;
    const primary = pickPrimaryContainer(members, projectSlug);
    const { composeProject: _cp, serviceName: _sn, ...cleanPrimary } = primary;

    const displayName =
      String(primary.name || '').toLowerCase() === String(projectSlug || '').toLowerCase()
        ? primary.name
        : projectSlug;

    const anyGpu = members.some((m) => Boolean(m.gpuEnabled));
    const gpuMember = primary.gpuEnabled
      ? primary
      : members.find((m) => Boolean(m.gpuEnabled));
    const totalCpuPercent = Number(
      members
        .reduce((sum, m) => sum + (m.status === 'running' ? Number(m.cpuPercent) || 0 : 0), 0)
        .toFixed(1),
    );
    const totalMemoryMb = Math.round(
      members.reduce((sum, m) => sum + (m.status === 'running' ? Number(m.memoryMb) || 0 : 0), 0),
    );
    const fallbackComposeMember = members.find((m) => m.composeYaml || m.composePath);

    const stackContainers = [...members]
      .sort((a, b) => {
        if (a.id === primary.id) return -1;
        if (b.id === primary.id) return 1;
        return String(a.name || '').localeCompare(String(b.name || ''));
      })
      .map((m) => ({
        id: m.id,
        name: m.name,
        service: m.serviceName || m.name,
        image: m.image,
        status: m.status,
        cpuPercent: m.status === 'running' ? Number(m.cpuPercent) || 0 : 0,
        memoryMb: m.status === 'running' ? Math.round(Number(m.memoryMb) || 0) : 0,
      }));

    results.push({
      ...cleanPrimary,
      slug: projectSlug,
      name: displayName,
      gpuEnabled: anyGpu,
      gpuMode: gpuMember ? gpuMember.gpuMode : 'none',
      cpuPercent: totalCpuPercent,
      memoryMb: totalMemoryMb,
      composeYaml: cleanPrimary.composeYaml || fallbackComposeMember?.composeYaml || '',
      composePath: cleanPrimary.composePath || fallbackComposeMember?.composePath || '',
      serviceCount: members.length,
      stackContainers,
    });
  }

  return results;
}

export function inferPrimaryComposeService(yamlContent, projectSlug = '') {
  const parsed = yaml.load(yamlContent);
  if (!parsed || typeof parsed !== 'object' || !parsed.services || typeof parsed.services !== 'object') {
    return undefined;
  }
  const entries = Object.entries(parsed.services).filter(
    ([, def]) => def && typeof def === 'object',
  );
  if (entries.length === 0) return undefined;
  if (entries.length === 1) return entries[0][0];

  const members = entries.map(([serviceName, def]) => ({
    name: String(def.container_name || serviceName),
    serviceName,
    image: String(def.image || ''),
    ports: Array.isArray(def.ports) ? def.ports : [],
    gpuEnabled: Boolean(
      def.deploy?.resources?.reservations?.devices?.some(isNvidiaDeviceReservation) ||
        def.devices?.some?.(isDriDeviceMount),
    ),
  }));
  const primary = pickPrimaryContainer(members, projectSlug);
  return primary?.serviceName;
}
