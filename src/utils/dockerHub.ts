import * as yaml from 'js-yaml';
import { DockerHubResult, EnvVarItem, PortMapping } from '../types/serverOs';
import { sanitizeAppSlug } from './composeGpu';

export interface VolumeMapping {
  hostPath: string;
  containerPath: string;
}

export const HTTPS_LIKELY_PORTS = new Set([443, 7443, 8443, 8920, 9443, 10443]);

export function isHttpsLikelyPort(port: number): boolean {
  return HTTPS_LIKELY_PORTS.has(Number(port));
}

export function pickAvailableHostPort(desiredPort: number, usedHostPorts: Set<number>): number {
  let candidate = Math.max(1, Math.min(65535, Math.round(Number(desiredPort) || 8088)));
  while (usedHostPorts.has(candidate) && candidate < 65535) {
    candidate += 1;
  }
  return candidate;
}

export function buildVolumeHostSubpath(containerPath: string): string {
  const clean = containerPath
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'data';
}

export function applyPortsToCompose(
  yamlContent: string,
  ports: PortMapping[],
  targetServiceName?: string,
): string {
  const parsed = yaml.load(yamlContent) as { services?: Record<string, Record<string, unknown>> } | null;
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

  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const entry of ports) {
    const hostPort = Number(entry.hostPort);
    const containerPort = Number(entry.containerPort);
    const protocol = entry.protocol === 'udp' ? 'udp' : 'tcp';
    if (!Number.isInteger(hostPort) || hostPort < 1 || hostPort > 65535) {
      throw new Error(`Invalid host port: ${entry.hostPort}`);
    }
    if (!Number.isInteger(containerPort) || containerPort < 1 || containerPort > 65535) {
      throw new Error(`Invalid container port: ${entry.containerPort}`);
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

export interface RawDockerHubItem {
  repo_name?: string;
  namespace?: string;
  name?: string;
  short_description?: string;
  star_count?: number;
  pull_count?: number;
  is_official?: boolean;
}

export function normalizeDockerHubItem(item: RawDockerHubItem): DockerHubResult {
  const rawName = (item.name || '').trim();
  const rawNs = (item.namespace || '').trim();
  const repoName = (item.repo_name || '').trim();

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
    description: item.short_description?.trim() || 'Docker Hub container image',
    stars: Number(item.star_count) || 0,
    pulls: Number(item.pull_count) || 0,
    isOfficial: Boolean(item.is_official),
  };
}

export function formatPullCount(pulls: number): string {
  if (!Number.isFinite(pulls) || pulls <= 0) return '0 pulls';
  if (pulls >= 1_000_000_000) return `${(pulls / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B pulls`;
  if (pulls >= 1_000_000) return `${Math.round(pulls / 1_000_000)}M pulls`;
  if (pulls >= 1_000) return `${Math.round(pulls / 1_000)}K pulls`;
  return `${pulls} pulls`;
}

export interface InferredImageDefaults {
  slug: string;
  displayName: string;
  category: 'Media' | 'AI & ML' | 'Cloud' | 'Network' | 'Utilities';
  ports: PortMapping[];
  volumes: VolumeMapping[];
  env: EnvVarItem[];
  defaultGpuEnabled: boolean;
  defaultProtocol: 'http' | 'https';
}

export function inferImageDefaults(imageName: string, description = ''): InferredImageDefaults {
  const cleanImage = imageName.trim().split(':')[0] || imageName.trim();
  const shortName = cleanImage.includes('/') ? cleanImage.split('/').pop() || cleanImage : cleanImage;
  const slug = sanitizeAppSlug(shortName);
  const displayName = shortName
    .split(/[-_]/g)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ') || slug;

  const combined = `${cleanImage} ${description}`.toLowerCase();
  const isAi = /ollama|ai|llm|whisper|diffusion|pytorch|cuda|vllm/.test(combined);
  const isMedia = /plex|jellyfin|emby|immich|sonarr|radarr/.test(combined);
  const isCloud = /nextcloud|vaultwarden|filebrowser|n8n|owncloud/.test(combined);
  const isNetwork = /nginx|caddy|traefik|adguard|pihole|uptime-kuma|wireguard/.test(combined);

  const category: InferredImageDefaults['category'] = isAi
    ? 'AI & ML'
    : isMedia
      ? 'Media'
      : isCloud
        ? 'Cloud'
        : isNetwork
          ? 'Network'
          : 'Utilities';

  const defaultGpuEnabled = isAi || isMedia;

  let ports: PortMapping[] = [{ hostPort: 8088, containerPort: 80, protocol: 'tcp' }];
  let volumes: VolumeMapping[] = [
    { hostPath: `/opt/server-os/apps/${slug}/data`, containerPath: '/data' },
  ];
  let env: EnvVarItem[] = [{ key: 'TZ', value: 'UTC' }];
  let defaultProtocol: 'http' | 'https' = 'http';

  if (/ollama/.test(cleanImage)) {
    ports = [{ hostPort: 11434, containerPort: 11434, protocol: 'tcp' }];
    volumes = [{ hostPath: `/opt/server-os/apps/${slug}/models`, containerPath: '/root/.ollama' }];
    env = [{ key: 'OLLAMA_HOST', value: '0.0.0.0' }];
  } else if (/plex/.test(cleanImage)) {
    ports = [{ hostPort: 32400, containerPort: 32400, protocol: 'tcp' }];
    volumes = [
      { hostPath: `/opt/server-os/apps/${slug}/config`, containerPath: '/config' },
      { hostPath: '/mnt/media', containerPath: '/media' },
    ];
    env = [
      { key: 'PUID', value: '1000' },
      { key: 'PGID', value: '1000' },
      { key: 'TZ', value: 'UTC' },
      { key: 'VERSION', value: 'docker' },
    ];
  } else if (/jellyfin/.test(cleanImage)) {
    ports = [{ hostPort: 8096, containerPort: 8096, protocol: 'tcp' }];
    volumes = [
      { hostPath: `/opt/server-os/apps/${slug}/config`, containerPath: '/config' },
      { hostPath: '/mnt/media', containerPath: '/data/media' },
    ];
    env = [
      { key: 'PUID', value: '1000' },
      { key: 'PGID', value: '1000' },
      { key: 'TZ', value: 'UTC' },
    ];
  } else if (/crafty/.test(cleanImage)) {
    ports = [
      { hostPort: 8443, containerPort: 8443, protocol: 'tcp' },
      { hostPort: 25565, containerPort: 25565, protocol: 'tcp' },
      { hostPort: 19132, containerPort: 19132, protocol: 'udp' },
    ];
    defaultProtocol = 'https';
    volumes = [
      { hostPath: `/opt/server-os/apps/${slug}/backups`, containerPath: '/crafty/backups' },
      { hostPath: `/opt/server-os/apps/${slug}/logs`, containerPath: '/crafty/logs' },
      { hostPath: `/opt/server-os/apps/${slug}/servers`, containerPath: '/crafty/servers' },
      { hostPath: `/opt/server-os/apps/${slug}/config`, containerPath: '/crafty/app/config' },
      { hostPath: `/opt/server-os/apps/${slug}/import`, containerPath: '/crafty/import' },
    ];
    env = [{ key: 'TZ', value: 'UTC' }];
  } else if (/portainer/.test(cleanImage)) {
    ports = [
      { hostPort: 9443, containerPort: 9443, protocol: 'tcp' },
      { hostPort: 9000, containerPort: 9000, protocol: 'tcp' },
    ];
    defaultProtocol = 'https';
    volumes = [
      { hostPath: '/var/run/docker.sock', containerPath: '/var/run/docker.sock' },
      { hostPath: `/opt/server-os/apps/${slug}/data`, containerPath: '/data' },
    ];
    env = [{ key: 'TZ', value: 'UTC' }];
  } else if (/vaultwarden/.test(cleanImage)) {
    ports = [{ hostPort: 8086, containerPort: 80, protocol: 'tcp' }];
    volumes = [{ hostPath: `/opt/server-os/apps/${slug}/data`, containerPath: '/data' }];
    env = [{ key: 'SIGNUPS_ALLOWED', value: 'true' }];
  } else if (/home-assistant/.test(cleanImage)) {
    ports = [{ hostPort: 8123, containerPort: 8123, protocol: 'tcp' }];
    volumes = [{ hostPath: `/opt/server-os/apps/${slug}/config`, containerPath: '/config' }];
    env = [{ key: 'TZ', value: 'UTC' }];
  } else if (/uptime-kuma/.test(cleanImage)) {
    ports = [{ hostPort: 3002, containerPort: 3001, protocol: 'tcp' }];
    volumes = [{ hostPath: `/opt/server-os/apps/${slug}/data`, containerPath: '/app/data' }];
    env = [{ key: 'TZ', value: 'UTC' }];
  } else if (/^postgres$/.test(shortName)) {
    ports = [{ hostPort: 5432, containerPort: 5432, protocol: 'tcp' }];
    volumes = [
      { hostPath: `/opt/server-os/apps/${slug}/pgdata`, containerPath: '/var/lib/postgresql/data' },
    ];
    env = [
      { key: 'POSTGRES_USER', value: 'aether' },
      { key: 'POSTGRES_PASSWORD', value: 'changeme' },
      { key: 'POSTGRES_DB', value: 'app' },
    ];
  } else if (/^redis$/.test(shortName)) {
    ports = [{ hostPort: 6379, containerPort: 6379, protocol: 'tcp' }];
    volumes = [{ hostPath: `/opt/server-os/apps/${slug}/data`, containerPath: '/data' }];
    env = [{ key: 'TZ', value: 'UTC' }];
  } else if (/n8n/.test(cleanImage)) {
    ports = [{ hostPort: 5678, containerPort: 5678, protocol: 'tcp' }];
    volumes = [{ hostPath: `/opt/server-os/apps/${slug}/data`, containerPath: '/home/node/.n8n' }];
    env = [{ key: 'GENERIC_TIMEZONE', value: 'UTC' }];
  } else if (/filebrowser/.test(cleanImage)) {
    ports = [{ hostPort: 8087, containerPort: 80, protocol: 'tcp' }];
    volumes = [
      { hostPath: '/srv', containerPath: '/srv' },
      { hostPath: `/opt/server-os/apps/${slug}/filebrowser.db`, containerPath: '/database/filebrowser.db' },
    ];
    env = [{ key: 'TZ', value: 'UTC' }];
  } else if (/minecraft-server/.test(cleanImage)) {
    ports = [{ hostPort: 25565, containerPort: 25565, protocol: 'tcp' }];
    volumes = [{ hostPath: `/opt/server-os/apps/${slug}/data`, containerPath: '/data' }];
    env = [
      { key: 'EULA', value: 'TRUE' },
      { key: 'TYPE', value: 'PAPER' },
      { key: 'MEMORY', value: '4G' },
    ];
  } else if (/^nginx$/.test(shortName)) {
    ports = [{ hostPort: 8085, containerPort: 80, protocol: 'tcp' }];
    volumes = [{ hostPath: `/opt/server-os/apps/${slug}/html`, containerPath: '/usr/share/nginx/html' }];
    env = [{ key: 'TZ', value: 'UTC' }];
  } else if (/^linuxserver\//.test(cleanImage)) {
    const portMap: Record<string, number> = {
      sonarr: 8989,
      radarr: 7878,
      qbittorrent: 8081,
      prowlarr: 9696,
      overseerr: 5055,
    };
    const p = portMap[shortName] || 8089;
    ports = [{ hostPort: p, containerPort: p, protocol: 'tcp' }];
    volumes = [{ hostPath: `/opt/server-os/apps/${slug}/config`, containerPath: '/config' }];
    env = [
      { key: 'PUID', value: '1000' },
      { key: 'PGID', value: '1000' },
      { key: 'TZ', value: 'UTC' },
    ];
  }

  return {
    slug,
    displayName,
    category,
    ports,
    volumes,
    env,
    defaultGpuEnabled,
    defaultProtocol,
  };
}

export function buildStructuredComposeYaml(params: {
  slug: string;
  image: string;
  ports: PortMapping[];
  volumes: VolumeMapping[];
  env: EnvVarItem[];
  command?: string;
  networkMode?: 'bridge' | 'host';
}): string {
  const safeSlug = sanitizeAppSlug(params.slug);
  const serviceConfig: Record<string, unknown> = {
    image: params.image.trim(),
    container_name: safeSlug,
    restart: 'unless-stopped',
  };

  if (params.networkMode === 'host') {
    serviceConfig.network_mode = 'host';
  } else {
    const validPorts = params.ports
      .filter((p) => Number(p.hostPort) > 0 && Number(p.containerPort) > 0)
      .map((p) => {
        const proto = p.protocol === 'udp' ? '/udp' : '';
        return `${Number(p.hostPort)}:${Number(p.containerPort)}${proto}`;
      });
    if (validPorts.length > 0) {
      serviceConfig.ports = validPorts;
    }
  }

  if (params.command?.trim()) {
    serviceConfig.command = params.command.trim();
  }

  const validVolumes = params.volumes
    .filter((v) => v.hostPath.trim() && v.containerPath.trim())
    .map((v) => `${v.hostPath.trim()}:${v.containerPath.trim()}`);
  if (validVolumes.length > 0) {
    serviceConfig.volumes = validVolumes;
  }

  const validEnv = params.env
    .filter((e) => e.key.trim())
    .map((e) => `${e.key.trim()}=${e.value}`);
  if (validEnv.length > 0) {
    serviceConfig.environment = validEnv;
  }

  return yaml.dump(
    {
      services: {
        [safeSlug]: serviceConfig,
      },
    },
    { lineWidth: 120, noRefs: true },
  );
}
