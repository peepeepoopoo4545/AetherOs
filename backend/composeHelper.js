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

