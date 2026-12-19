import dns from 'node:dns/promises';
import net from 'node:net';

export function normalizeDockerHubResult(item) {
  const rawName = typeof item?.name === 'string' ? item.name.trim() : '';
  const rawNs = typeof item?.namespace === 'string' ? item.namespace.trim() : '';
  const repoName = typeof item?.repo_name === 'string' ? item.repo_name.trim() : '';

  let resolvedName = repoName;
  if (!resolvedName) {
    if (rawNs && rawNs !== 'library' && rawName) {
      resolvedName = `${rawNs}/${rawName}`;
    } else {
      resolvedName = rawName || rawNs || 'library/unknown';
    }
  }

  return {
    name: resolvedName,
    description:
      (typeof item?.short_description === 'string' && item.short_description.trim()) ||
      'Docker Hub container image',
    stars: Number(item?.star_count) || 0,
    pulls: Number(item?.pull_count) || 0,
    isOfficial: Boolean(item?.is_official),
  };
}

export const HTTPS_LIKELY_PORTS = new Set([443, 7443, 8443, 8920, 9443, 10443]);

const IMAGE_REF_RE = /^[a-zA-Z0-9][a-zA-Z0-9._/:@-]{0,255}$/;
const PRIVATE_HOST_RE =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|0\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|\[.*\]|::1)$/i;

export function isHttpsLikelyPort(port) {
  return HTTPS_LIKELY_PORTS.has(Number(port));
}

function isPrivateOrReservedIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

export function isPrivateIpAddress(rawIp) {
  const ip = String(rawIp || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) return isPrivateOrReservedIpv4(ip);
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    const mappedV4 = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mappedV4) return isPrivateOrReservedIpv4(mappedV4[1]);
    if (/^f[cd][0-9a-f]{2}:/i.test(ip)) return true; // ULA fc00::/7
    if (/^fe[89ab][0-9a-f]:/i.test(ip)) return true; // Link-local fe80::/10
    if (/^ff[0-9a-f]{2}:/i.test(ip)) return true; // Multicast
    return false;
  }
  return false;
}

export function isSafeRegistryHost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  if (!host || !host.includes('.')) return false;
  if (PRIVATE_HOST_RE.test(host)) return false;
  if (/\.(localhost|local|internal|home\.arpa)$/i.test(host)) return false;
  // Block shorthand/obfuscated IPv4 literals (e.g., 127.1, 0x7f.1, 2130706433, 0177.0.0.1)
  if (/^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+)){0,3}$/i.test(host)) {
    return false;
  }
  if (net.isIP(host.replace(/^\[|\]$/g, '')) !== 0) {
    return !isPrivateIpAddress(host);
  }
  return /^[a-z0-9.-]+$/.test(host);
}

export function isSafeHttpsUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return isSafeRegistryHost(parsed.hostname);
  } catch {
    return false;
  }
}

export async function assertSafeRegistryUrlResolved(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid registry URL.');
  }
  if (parsed.protocol !== 'https:' || !isSafeRegistryHost(parsed.hostname)) {
    throw new Error('Blocked unsafe registry host.');
  }
  const cleanHost = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(cleanHost) !== 0) {
    if (isPrivateIpAddress(cleanHost)) {
      throw new Error('Blocked private registry IP address.');
    }
    return parsed;
  }
  const records = await dns.lookup(cleanHost, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error('Unable to resolve registry host.');
  }
  for (const record of records) {
    if (isPrivateIpAddress(record.address)) {
      throw new Error('Blocked registry host resolving to a private or reserved address.');
    }
  }
  return parsed;
}

export function parseImageReference(rawInput) {
  let raw = typeof rawInput === 'string' ? rawInput.trim() : '';
  if (!raw) {
    throw new Error('Image reference is required.');
  }
  // Allow pasting a registry HTTPS URL like https://registry.gitlab.com/org/repo:tag
  if (/^https?:\/\//i.test(raw)) {
    const parsedUrl = new URL(raw);
    if (parsedUrl.protocol !== 'https:') {
      throw new Error('Only HTTPS registry URLs are supported.');
    }
    raw = `${parsedUrl.hostname}${parsedUrl.pathname}`.replace(/\/+$/, '');
  }
  if (!IMAGE_REF_RE.test(raw) || raw.includes('..') || raw.includes('//')) {
    throw new Error(`Invalid Docker image reference: "${rawInput}"`);
  }

  // Strip digest if provided alongside image name
  const withoutDigest = raw.split('@')[0];
  let refPart = withoutDigest;
  let tag = 'latest';

  const lastColon = withoutDigest.lastIndexOf(':');
  const lastSlash = withoutDigest.lastIndexOf('/');
  if (lastColon > lastSlash) {
    tag = withoutDigest.slice(lastColon + 1).trim() || 'latest';
    refPart = withoutDigest.slice(0, lastColon);
  }

  if (!/^[a-zA-Z0-9._-]{1,128}$/.test(tag)) {
    throw new Error(`Invalid image tag: "${tag}"`);
  }

  const segments = refPart.split('/').filter(Boolean);
  if (segments.length === 0) {
    throw new Error('Invalid image repository name.');
  }

  let registry = 'registry-1.docker.io';
  let isDockerHub = true;
  let repoSegments = segments;

  if (
    segments.length > 1 &&
    (segments[0].includes('.') ||
      segments[0].includes(':') ||
      segments[0].toLowerCase() === 'localhost')
  ) {
    const candidateHost = segments[0].toLowerCase();
    if (candidateHost === 'docker.io' || candidateHost === 'index.docker.io') {
      registry = 'registry-1.docker.io';
      isDockerHub = true;
    } else {
      if (!isSafeRegistryHost(candidateHost)) {
        throw new Error(`Unsupported or unsafe container registry host: "${candidateHost}"`);
      }
      registry = candidateHost;
      isDockerHub = false;
    }
    repoSegments = segments.slice(1);
  }

  if (repoSegments.length === 0) {
    throw new Error('Invalid image repository path.');
  }

  if (isDockerHub && repoSegments.length === 1) {
    repoSegments = ['library', repoSegments[0]];
  }

  const repository = repoSegments.join('/').toLowerCase();
  const namespace = repoSegments.length > 1 ? repoSegments[0].toLowerCase() : 'library';
  const name = repoSegments[repoSegments.length - 1].toLowerCase();
  const fullImage = isDockerHub
    ? `${namespace === 'library' ? name : repository}:${tag}`
    : `${registry}/${repository}:${tag}`;

  return {
    fullImage,
    registry,
    repository,
    namespace,
    name,
    tag,
    isDockerHub,
  };
}

export function parseExposedPortsMap(exposedPorts) {
  if (!exposedPorts) return [];
  const entries = Array.isArray(exposedPorts)
    ? exposedPorts
    : typeof exposedPorts === 'object'
      ? Object.keys(exposedPorts)
      : [];

  const result = [];
  const seen = new Set();

  for (const key of entries) {
    const match = String(key).trim().match(/^(\d{1,5})(?:\/(tcp|udp))?$/i);
    if (!match) continue;
    const port = Number(match[1]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) continue;
    const protocol = (match[2] || 'tcp').toLowerCase() === 'udp' ? 'udp' : 'tcp';
    const dedupeKey = `${port}/${protocol}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push({
      port,
      protocol,
      isHttpsLikely: isHttpsLikelyPort(port),
    });
  }

  // Sort: HTTPS web ports first (e.g. 8443/9443/443), then HTTP/TCP ports, then UDP
  result.sort((a, b) => {
    const aScore = a.protocol === 'tcp' ? (a.isHttpsLikely ? 0 : 1) : 2;
    const bScore = b.protocol === 'tcp' ? (b.isHttpsLikely ? 0 : 1) : 2;
    if (aScore !== bScore) return aScore - bScore;
    return a.port - b.port;
  });

  return result;
}

export function parseVolumesMap(volumes) {
  if (!volumes) return [];
  const entries = Array.isArray(volumes)
    ? volumes
    : typeof volumes === 'object'
      ? Object.keys(volumes)
      : [];

  const result = [];
  const seen = new Set();
  for (const raw of entries) {
    const clean = String(raw || '').trim();
    if (!clean.startsWith('/') || clean.includes('\0') || clean.includes('..')) continue;
    const normalized = clean.replace(/\/+/g, '/').replace(/\/+$/, '') || '/';
    if (normalized === '/' || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result.sort();
}

