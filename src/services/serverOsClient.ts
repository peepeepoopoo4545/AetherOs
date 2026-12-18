import {
  APP_CATALOG,
  INITIAL_MOCK_APPS,
  INITIAL_MOCK_STATS,
} from '../data/appCatalog';
import {
  AppCatalogTemplate,
  AuthStatus,
  DockerHubResult,
  DrivesResponse,
  FileEntry,
  FileListingResponse,
  InstalledApp,
  SystemStats,
} from '../types/serverOs';
import { applyGpuPassthrough, sanitizeAppSlug } from '../utils/composeGpu';
import {
  buildSafeMountPoint,
  isCriticalSystemPath,
  isSystemMountProtected,
  normalizePosixPath,
  validateSingleFileName,
} from '../utils/pathGuard';
import { normalizeDockerHubItem, RawDockerHubItem } from '../utils/dockerHub';

// Default to mock mode in preview unless explicitly set to 'false'
export const IS_MOCK_MODE =
  import.meta.env.VITE_MOCK_MODE === 'true' ||
  (import.meta.env.VITE_MOCK_MODE !== 'false' && import.meta.env.DEV) ||
  import.meta.env.VITE_MOCK_MODE === undefined;

// Keep auth token strictly in memory (never localStorage/sessionStorage)
let inMemoryToken: string | null = null;

// In-memory mock state for interactive Preview Mode
let mockStats: SystemStats = structuredClone(INITIAL_MOCK_STATS);
let mockApps: InstalledApp[] = structuredClone(INITIAL_MOCK_APPS);

// Simulated virtual filesystem & physical block devices for Preview Mode
interface MockFsNode {
  name: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
  permissions: string;
  contentBase64?: string;
}

const mockFs: Record<string, MockFsNode> = {
  '/': { name: '/', isDirectory: true, size: 0, modifiedAt: '2026-12-01T10:00:00Z', permissions: 'drwxr-xr-x' },
  '/mnt': { name: 'mnt', isDirectory: true, size: 0, modifiedAt: '2026-12-01T10:00:00Z', permissions: 'drwxr-xr-x' },
  '/mnt/pool': { name: 'pool', isDirectory: true, size: 0, modifiedAt: '2026-12-17T18:22:00Z', permissions: 'drwxrwxr-x' },
  '/mnt/pool/media': { name: 'media', isDirectory: true, size: 0, modifiedAt: '2026-12-16T21:15:00Z', permissions: 'drwxrwxr-x' },
  '/mnt/pool/media/4K-HDR-Demo.mkv': {
    name: '4K-HDR-Demo.mkv',
    isDirectory: false,
    size: 4294967296,
    modifiedAt: '2026-12-15T14:30:00Z',
    permissions: '-rw-r--r--',
  },
  '/mnt/pool/media/subtitles-en.srt': {
    name: 'subtitles-en.srt',
    isDirectory: false,
    size: 48210,
    modifiedAt: '2026-12-15T14:32:00Z',
    permissions: '-rw-r--r--',
    contentBase64: btoa('1\n00:00:01,000 --> 00:00:04,000\nAetherOS Sample Subtitle\n'),
  },
  '/mnt/pool/photos': { name: 'photos', isDirectory: true, size: 0, modifiedAt: '2026-12-17T09:10:00Z', permissions: 'drwxrwxr-x' },
  '/mnt/pool/photos/immich-library-index.json': {
    name: 'immich-library-index.json',
    isDirectory: false,
    size: 184320,
    modifiedAt: '2026-12-17T09:10:00Z',
    permissions: '-rw-r--r--',
    contentBase64: btoa('{"indexedAssets": 14820, "clipModel": "ViT-B-32"}\n'),
  },
  '/mnt/pool/models': { name: 'models', isDirectory: true, size: 0, modifiedAt: '2026-12-14T16:40:00Z', permissions: 'drwxrwxr-x' },
  '/mnt/pool/models/qwen2.5-14b-instruct-q4_k_m.gguf': {
    name: 'qwen2.5-14b-instruct-q4_k_m.gguf',
    isDirectory: false,
    size: 8912896000,
    modifiedAt: '2026-12-14T16:40:00Z',
    permissions: '-rw-r--r--',
  },
  '/media': { name: 'media', isDirectory: true, size: 0, modifiedAt: '2026-12-01T10:00:00Z', permissions: 'drwxr-xr-x' },
  '/media/backup': { name: 'backup', isDirectory: true, size: 0, modifiedAt: '2026-12-17T02:00:00Z', permissions: 'drwxr-xr-x' },
  '/media/backup/nightly-zfs-snapshot.log': {
    name: 'nightly-zfs-snapshot.log',
    isDirectory: false,
    size: 12490,
    modifiedAt: '2026-12-17T02:05:00Z',
    permissions: '-rw-r--r--',
    contentBase64: btoa('[2026-12-17 02:00:01] zfs snapshot pool@auto-2026-12-17 OK\n'),
  },
  '/opt': { name: 'opt', isDirectory: true, size: 0, modifiedAt: '2026-12-01T10:00:00Z', permissions: 'drwxr-xr-x' },
  '/opt/server-os': { name: 'server-os', isDirectory: true, size: 0, modifiedAt: '2026-12-01T10:00:00Z', permissions: 'drwxr-xr-x' },
  '/opt/server-os/apps': { name: 'apps', isDirectory: true, size: 0, modifiedAt: '2026-12-17T12:00:00Z', permissions: 'drwxr-xr-x' },
  '/opt/server-os/apps/jellyfin': { name: 'jellyfin', isDirectory: true, size: 0, modifiedAt: '2026-12-10T10:00:00Z', permissions: 'drwxr-xr-x' },
  '/opt/server-os/apps/jellyfin/docker-compose.yml': {
    name: 'docker-compose.yml',
    isDirectory: false,
    size: 620,
    modifiedAt: '2026-12-10T10:00:00Z',
    permissions: '-rw-r--r--',
  },
  '/opt/server-os/apps/localai': { name: 'localai', isDirectory: true, size: 0, modifiedAt: '2026-12-11T10:00:00Z', permissions: 'drwxr-xr-x' },
  '/opt/server-os/apps/localai/docker-compose.yml': {
    name: 'docker-compose.yml',
    isDirectory: false,
    size: 540,
    modifiedAt: '2026-12-11T10:00:00Z',
    permissions: '-rw-r--r--',
  },
  '/opt/server-os/apps/immich': { name: 'immich', isDirectory: true, size: 0, modifiedAt: '2026-12-12T10:00:00Z', permissions: 'drwxr-xr-x' },
  '/etc': { name: 'etc', isDirectory: true, size: 0, modifiedAt: '2026-12-01T10:00:00Z', permissions: 'drwxr-xr-x' },
  '/usr': { name: 'usr', isDirectory: true, size: 0, modifiedAt: '2026-12-01T10:00:00Z', permissions: 'drwxr-xr-x' },
};

let mockDrives: DrivesResponse = {
  appsBaseDir: '/opt/server-os/apps',
  mounted: [
    {
      fs: '/dev/nvme0n1p2',
      type: 'ext4',
      mount: '/',
      sizeBytes: 512 * 1024 ** 3,
      usedBytes: 118 * 1024 ** 3,
      availableBytes: 394 * 1024 ** 3,
      usePercent: 23.0,
      protected: true,
    },
    {
      fs: 'tank/pool',
      type: 'zfs',
      mount: '/mnt/pool',
      sizeBytes: 16 * 1024 ** 4,
      usedBytes: 7.42 * 1024 ** 4,
      availableBytes: 8.58 * 1024 ** 4,
      usePercent: 46.4,
      protected: false,
    },
    {
      fs: '/dev/sdb1',
      type: 'ext4',
      mount: '/media/backup',
      sizeBytes: 4 * 1024 ** 4,
      usedBytes: 1.35 * 1024 ** 4,
      availableBytes: 2.65 * 1024 ** 4,
      usePercent: 33.8,
      protected: false,
    },
  ],
  blockDevices: [
    {
      name: 'nvme0n1',
      path: '/dev/nvme0n1',
      sizeBytes: 512 * 1024 ** 3,
      type: 'disk',
      fstype: '',
      mountpoint: null,
      model: 'Samsung SSD 990 PRO 512GB',
      label: '',
    },
    {
      name: 'nvme0n1p2',
      path: '/dev/nvme0n1p2',
      sizeBytes: 511 * 1024 ** 3,
      type: 'part',
      fstype: 'ext4',
      mountpoint: '/',
      model: 'Samsung SSD 990 PRO 512GB',
      label: 'ubuntu-root',
    },
    {
      name: 'sda',
      path: '/dev/sda',
      sizeBytes: 16 * 1024 ** 4,
      type: 'disk',
      fstype: '',
      mountpoint: null,
      model: 'Seagate IronWolf Pro 16TB',
      label: '',
    },
    {
      name: 'sda1',
      path: '/dev/sda1',
      sizeBytes: 16 * 1024 ** 4,
      type: 'part',
      fstype: 'zfs_member',
      mountpoint: '/mnt/pool',
      model: 'Seagate IronWolf Pro 16TB',
      label: 'zfs-alpha',
    },
    {
      name: 'sdb1',
      path: '/dev/sdb1',
      sizeBytes: 4 * 1024 ** 4,
      type: 'part',
      fstype: 'ext4',
      mountpoint: '/media/backup',
      model: 'WD Red Plus 4TB',
      label: 'backup',
    },
    {
      name: 'sdc1',
      path: '/dev/sdc1',
      sizeBytes: 2 * 1024 ** 4,
      type: 'part',
      fstype: 'btrfs',
      mountpoint: null,
      model: 'Crucial MX500 2TB',
      label: 'scratch-nv',
    },
    {
      name: 'nvme1n1p1',
      path: '/dev/nvme1n1p1',
      sizeBytes: 1 * 1024 ** 4,
      type: 'part',
      fstype: 'ntfs',
      mountpoint: null,
      model: 'WD Black SN850X 1TB',
      label: 'archive-usb',
    },
  ],
};

const MOCK_DOCKER_HUB_POOL: DockerHubResult[] = [
  {
    name: 'linuxserver/plex',
    description: 'Plex Media Server organizes video, music and photos from personal media libraries.',
    stars: 4120,
    isOfficial: false,
    pulls: 500000000,
  },
  {
    name: 'linuxserver/jellyfin',
    description: 'Free Software Media System by LinuxServer.io with hardware transcoding support.',
    stars: 3450,
    isOfficial: false,
    pulls: 320000000,
  },
  {
    name: 'linuxserver/sonarr',
    description: 'Smart PVR for newsgroup and bittorrent users managing TV series collections.',
    stars: 2740,
    isOfficial: false,
    pulls: 410000000,
  },
  {
    name: 'linuxserver/radarr',
    description: 'Movie collection manager for Usenet and BitTorrent users.',
    stars: 2610,
    isOfficial: false,
    pulls: 390000000,
  },
  {
    name: 'linuxserver/qbittorrent',
    description: 'Feature-rich BitTorrent client with clean web interface by LinuxServer.io.',
    stars: 2180,
    isOfficial: false,
    pulls: 280000000,
  },
  {
    name: 'linuxserver/overseerr',
    description: 'Request management and media discovery tool built to work with your Plex ecosystem.',
    stars: 1940,
    isOfficial: false,
    pulls: 140000000,
  },
  {
    name: 'ollama/ollama',
    description: 'Get up and running with Llama 3, Mistral, Gemma, and other large language models.',
    stars: 9840,
    isOfficial: false,
    pulls: 45000000,
  },
  {
    name: 'portainer/portainer-ce',
    description: 'Making Docker and Kubernetes management easy with a lightweight web UI.',
    stars: 5620,
    isOfficial: false,
    pulls: 100000000,
  },
  {
    name: 'vaultwarden/server',
    description: 'Unofficial Bitwarden compatible server written in Rust, formerly bitwarden_rs.',
    stars: 3890,
    isOfficial: false,
    pulls: 120000000,
  },
  {
    name: 'homeassistant/home-assistant',
    description: 'Open source home automation that puts local control and privacy first.',
    stars: 4950,
    isOfficial: false,
    pulls: 250000000,
  },
  {
    name: 'louislam/uptime-kuma',
    description: 'A fancy self-hosted monitoring tool with status pages and multi-channel alerts.',
    stars: 8740,
    isOfficial: false,
    pulls: 150000000,
  },
  {
    name: 'nginx',
    description: 'Official build of Nginx reverse proxy and high-performance HTTP web server.',
    stars: 20400,
    isOfficial: true,
    pulls: 1000000000,
  },
  {
    name: 'postgres',
    description: 'The PostgreSQL object-relational database system providing reliability and data integrity.',
    stars: 18200,
    isOfficial: true,
    pulls: 1200000000,
  },
  {
    name: 'redis',
    description: 'Open source in-memory data structure store used as database, cache, and message broker.',
    stars: 13500,
    isOfficial: true,
    pulls: 1100000000,
  },
  {
    name: 'n8nio/n8n',
    description: 'Fair-code workflow automation platform with native AI capabilities and 400+ integrations.',
    stars: 6320,
    isOfficial: false,
    pulls: 95000000,
  },
  {
    name: 'filebrowser/filebrowser',
    description: 'Web-based file managing interface within a specified directory to upload, edit, and share.',
    stars: 3290,
    isOfficial: false,
    pulls: 85000000,
  },
  {
    name: 'itzg/minecraft-server',
    description: 'Docker image that provides a Minecraft Server that automatically downloads selected versions.',
    stars: 6150,
    isOfficial: false,
    pulls: 160000000,
  },
];

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  return headers;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...authHeaders(),
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export async function fetchAuthStatus(): Promise<AuthStatus> {
  if (IS_MOCK_MODE) {
    return {
      requiresAuth: false,
      requiresSetup: false,
      authenticated: true,
    };
  }
  return apiFetch<AuthStatus>('/api/auth/status');
}

export async function loginAdmin(password: string): Promise<string> {
  if (IS_MOCK_MODE) {
    inMemoryToken = 'preview-session-token';
    return inMemoryToken;
  }
  const data = await apiFetch<{ token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  inMemoryToken = data.token;
  return data.token;
}

export async function setupAdminPassword(password: string): Promise<string> {
  if (IS_MOCK_MODE) {
    inMemoryToken = 'preview-session-token';
    return inMemoryToken;
  }
  const data = await apiFetch<{ token: string }>('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  inMemoryToken = data.token;
  return data.token;
}

export async function fetchSystemStats(): Promise<SystemStats> {
  if (IS_MOCK_MODE) {
    const jitter = (base: number, delta: number, min: number, max: number) =>
      Math.round(Math.min(max, Math.max(min, base + (Math.random() - 0.5) * delta)) * 10) / 10;

    const nextCpu = jitter(mockStats.cpu.loadPercent, 5.2, 12, 82);
    const nextHistory = [...mockStats.cpu.history.slice(-11), nextCpu];
    const runningGpuCount = mockApps.filter((a) => a.status === 'running' && a.gpuEnabled).length;
    const baseGpuUtil = runningGpuCount > 0 ? 18 + runningGpuCount * 11 : 2;
    const nextGpuUtil = Math.round(jitter(baseGpuUtil, 8, 1, 95));
    const nextVram = runningGpuCount > 0 ? Math.min(11400, 1024 + runningGpuCount * 1480) : 280;

    mockStats = {
      ...mockStats,
      uptimeSeconds: mockStats.uptimeSeconds + 3,
      timestamp: new Date().toISOString(),
      cpu: {
        ...mockStats.cpu,
        loadPercent: nextCpu,
        temperatureC: Math.round(44 + nextCpu * 0.25),
        history: nextHistory,
      },
      memory: {
        ...mockStats.memory,
        usedGb: jitter(mockStats.memory.usedGb, 0.4, 18, 52),
        percent: Math.round((mockStats.memory.usedGb / mockStats.memory.totalGb) * 1000) / 10,
      },
      network: {
        ...mockStats.network,
        rxMbps: jitter(mockStats.network.rxMbps, 6.4, 1.2, 48),
        txMbps: jitter(mockStats.network.txMbps, 2.2, 0.4, 18),
      },
      gpu: {
        ...mockStats.gpu,
        utilizationPercent: nextGpuUtil,
        vramUsedMb: nextVram,
        temperatureC: Math.round(40 + nextGpuUtil * 0.34),
      },
    };
    return structuredClone(mockStats);
  }
  return apiFetch<SystemStats>('/api/stats');
}

export async function fetchInstalledApps(): Promise<InstalledApp[]> {
  if (IS_MOCK_MODE) {
    return structuredClone(mockApps);
  }
  const data = await apiFetch<{ apps: InstalledApp[] }>('/api/apps');
  return data.apps;
}

export async function installAppFromStore(params: {
  template: AppCatalogTemplate;
  composeYaml: string;
  gpuEnabled: boolean;
}): Promise<InstalledApp[]> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 450));
    const slug = sanitizeAppSlug(params.template.slug);
    const finalYaml = applyGpuPassthrough(params.composeYaml, params.gpuEnabled, {
      hasNvidia: mockStats.gpu.hasNvidia,
      hasDri: mockStats.gpu.hasDri,
    });

    const existingIdx = mockApps.findIndex((a) => a.slug === slug);
    const nowTs = new Date().toISOString();
    const newEntry: InstalledApp = {
      id: existingIdx >= 0 ? mockApps[existingIdx].id : `${slug}-${Math.random().toString(16).slice(2, 8)}`,
      slug,
      name: params.template.name,
      image: params.template.image,
      category: params.template.category,
      description: params.template.description,
      status: 'running',
      gpuEnabled: params.gpuEnabled,
      gpuMode: params.gpuEnabled ? 'both' : 'none',
      webPort: params.template.webPort,
      webUrl: `http://${mockStats.ipAddress}:${params.template.webPort}`,
      uptime: 'Up less than a minute',
      cpuPercent: 1.8,
      memoryMb: params.gpuEnabled ? 640 : 280,
      ports: params.template.ports,
      env: params.template.env,
      composeYaml: finalYaml,
      composePath: `/opt/server-os/apps/${slug}/docker-compose.yml`,
      logs: [
        `${nowTs} [INFO] Pulling ${params.template.image} via Docker Compose...`,
        `${nowTs} [INFO] Wrote /opt/server-os/apps/${slug}/docker-compose.yml`,
        params.gpuEnabled
          ? `${nowTs} [INFO] Injected NVIDIA GPU reservation + /dev/dri device passthrough`
          : `${nowTs} [INFO] Configured CPU-only runtime profile`,
        `${nowTs} [INFO] Container ${slug} started on port ${params.template.webPort}`,
      ],
    };

    // Ensure app directory exists in simulated filesystem
    const appFolderPath = `/opt/server-os/apps/${slug}`;
    mockFs[appFolderPath] = {
      name: slug,
      isDirectory: true,
      size: 0,
      modifiedAt: nowTs,
      permissions: 'drwxr-xr-x',
    };
    mockFs[`${appFolderPath}/docker-compose.yml`] = {
      name: 'docker-compose.yml',
      isDirectory: false,
      size: finalYaml.length,
      modifiedAt: nowTs,
      permissions: '-rw-r--r--',
      contentBase64: btoa(finalYaml),
    };

    if (existingIdx >= 0) {
      mockApps[existingIdx] = newEntry;
    } else {
      mockApps = [newEntry, ...mockApps];
    }
    return structuredClone(mockApps);
  }

  await apiFetch('/api/apps/install', {
    method: 'POST',
    body: JSON.stringify({
      appId: params.template.slug,
      name: params.template.name,
      composeYaml: params.composeYaml,
      gpuEnabled: params.gpuEnabled,
      webPort: params.template.webPort,
    }),
  });
  return fetchInstalledApps();
}

export async function toggleAppGpu(appId: string, gpuEnabled: boolean): Promise<InstalledApp[]> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 400));
    const nowTs = new Date().toISOString();
    mockApps = mockApps.map((app) => {
      if (app.id !== appId) return app;
      const updatedYaml = applyGpuPassthrough(app.composeYaml, gpuEnabled, {
        hasNvidia: mockStats.gpu.hasNvidia,
        hasDri: mockStats.gpu.hasDri,
      });
      return {
        ...app,
        gpuEnabled,
        gpuMode: gpuEnabled ? 'both' : 'none',
        status: 'running',
        uptime: 'Up just now (recreated)',
        composeYaml: updatedYaml,
        logs: [
          ...app.logs,
          `${nowTs} [INFO] Updating ${app.composePath} (gpuEnabled=${gpuEnabled})`,
          `${nowTs} [INFO] Executing docker compose up -d --force-recreate`,
          `${nowTs} [INFO] Container ${app.name} recreated successfully`,
        ],
      };
    });
    return structuredClone(mockApps);
  }

  await apiFetch(`/api/apps/${encodeURIComponent(appId)}/gpu`, {
    method: 'POST',
    body: JSON.stringify({ gpuEnabled }),
  });
  return fetchInstalledApps();
}

export async function performAppAction(
  appId: string,
  action: 'start' | 'stop' | 'restart' | 'remove',
  options?: { deleteData?: boolean },
): Promise<InstalledApp[]> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 320));
    const nowTs = new Date().toISOString();
    if (action === 'remove') {
      const target = mockApps.find((a) => a.id === appId);
      if (options?.deleteData && target) {
        const prefix = `/opt/server-os/apps/${target.slug}`;
        for (const key of Object.keys(mockFs)) {
          if (key === prefix || key.startsWith(`${prefix}/`)) {
            delete mockFs[key];
          }
        }
      }
      mockApps = mockApps.filter((a) => a.id !== appId);
      return structuredClone(mockApps);
    }

    mockApps = mockApps.map((app) => {
      if (app.id !== appId) return app;
      const nextStatus = action === 'stop' ? 'stopped' : 'running';
      const msg =
        action === 'stop'
          ? `${nowTs} [INFO] Container ${app.name} stopped gracefully`
          : action === 'restart'
            ? `${nowTs} [INFO] Container ${app.name} restarted`
            : `${nowTs} [INFO] Container ${app.name} started`;
      return {
        ...app,
        status: nextStatus,
        uptime: nextStatus === 'stopped' ? 'Exited (0) just now' : 'Up just now',
        cpuPercent: nextStatus === 'stopped' ? 0 : 2.1,
        memoryMb: nextStatus === 'stopped' ? 0 : app.memoryMb || 320,
        logs: [...app.logs, msg],
      };
    });
    return structuredClone(mockApps);
  }

  const endpointAction = action === 'remove' ? 'uninstall' : action;
  await apiFetch(`/api/apps/${encodeURIComponent(appId)}/${endpointAction}`, {
    method: 'POST',
    body: JSON.stringify({ deleteData: Boolean(options?.deleteData) }),
  });
  return fetchInstalledApps();
}

export async function fetchAppLogs(appId: string): Promise<string[]> {
  if (IS_MOCK_MODE) {
    const found = mockApps.find((a) => a.id === appId);
    return found ? [...found.logs] : [];
  }
  const data = await apiFetch<{ logs: string[] }>(
    `/api/apps/${encodeURIComponent(appId)}/logs?tail=150`,
  );
  return data.logs;
}

let dockerHubCorsBlocked = false;

export async function searchDockerHub(query: string): Promise<DockerHubResult[]> {
  const effectiveQuery = query.trim() || 'linuxserver';
  const clean = effectiveQuery.toLowerCase();

  if (IS_MOCK_MODE) {
    if (!dockerHubCorsBlocked) {
      // Attempt live Docker Hub v2 lookup first; gracefully fall back on CORS/network blocks in sandbox
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2200);
      try {
        const url = `https://hub.docker.com/v2/search/repositories/?query=${encodeURIComponent(effectiveQuery)}&page_size=24`;
        const res = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as { results?: RawDockerHubItem[] };
          if (Array.isArray(data.results) && data.results.length > 0) {
            return data.results.map(normalizeDockerHubItem);
          }
        }
      } catch {
        // Expected in preview sandboxes where CORS blocks direct browser calls to hub.docker.com
        dockerHubCorsBlocked = true;
      } finally {
        clearTimeout(timer);
      }
    }

    await new Promise((r) => setTimeout(r, 140));
    if (clean === 'popular' || clean === 'official') {
      return clean === 'official'
        ? MOCK_DOCKER_HUB_POOL.filter((r) => r.isOfficial)
        : MOCK_DOCKER_HUB_POOL;
    }

    const matches = MOCK_DOCKER_HUB_POOL.filter(
      (r) => r.name.toLowerCase().includes(clean) || r.description.toLowerCase().includes(clean),
    );
    if (matches.length > 0) return matches;

    return [
      {
        name: clean.replace(/[^a-z0-9/_-]+/g, '-'),
        description: `Community container image matching "${effectiveQuery}" on Docker Hub`,
        stars: 420,
        isOfficial: false,
        pulls: 1200000,
      },
    ];
  }

  const data = await apiFetch<{ results: DockerHubResult[] }>(
    `/api/hub/search?q=${encodeURIComponent(effectiveQuery)}`,
  );
  return data.results;
}

// --- Drives & File Explorer ---
export async function fetchDrives(): Promise<DrivesResponse> {
  if (IS_MOCK_MODE) {
    return structuredClone(mockDrives);
  }
  return apiFetch<DrivesResponse>('/api/drives');
}

export async function mountDrive(
  device: string,
  label: string,
): Promise<{ mountPoint: string }> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 300));
    const mountPoint = buildSafeMountPoint(label || device);
    const dev = mockDrives.blockDevices.find((b) => b.path === device);
    if (!dev) throw new Error(`Block device ${device} not found.`);
    dev.mountpoint = mountPoint;
    if (!mockDrives.mounted.some((m) => m.mount === mountPoint)) {
      mockDrives.mounted.push({
        fs: device,
        type: dev.fstype || 'ext4',
        mount: mountPoint,
        sizeBytes: dev.sizeBytes,
        usedBytes: Math.round(dev.sizeBytes * 0.14),
        availableBytes: Math.round(dev.sizeBytes * 0.86),
        usePercent: 14.0,
        protected: false,
      });
    }
    mockFs[mountPoint] = {
      name: mountPoint.split('/').pop() || 'drive',
      isDirectory: true,
      size: 0,
      modifiedAt: new Date().toISOString(),
      permissions: 'drwxr-xr-x',
    };
    return { mountPoint };
  }
  return apiFetch<{ mountPoint: string }>('/api/drives/mount', {
    method: 'POST',
    body: JSON.stringify({ device, label }),
  });
}

export async function unmountDrive(target: string): Promise<void> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 250));
    if (isSystemMountProtected(target)) {
      throw new Error('Cannot unmount protected system filesystem.');
    }
    mockDrives.mounted = mockDrives.mounted.filter(
      (m) => m.mount !== target && m.fs !== target,
    );
    mockDrives.blockDevices = mockDrives.blockDevices.map((b) =>
      b.mountpoint === target || b.path === target ? { ...b, mountpoint: null } : b,
    );
    return;
  }
  await apiFetch('/api/drives/unmount', {
    method: 'POST',
    body: JSON.stringify({ target }),
  });
}

export async function fetchFiles(targetPath: string): Promise<FileListingResponse> {
  if (IS_MOCK_MODE) {
    const normalized = normalizePosixPath(targetPath || '/');
    const dirPrefix = normalized === '/' ? '/' : `${normalized}/`;
    const entries: FileEntry[] = [];

    for (const [entryPath, node] of Object.entries(mockFs)) {
      if (entryPath === normalized) continue;
      if (!entryPath.startsWith(dirPrefix)) continue;
      const remainder = entryPath.slice(dirPrefix.length);
      if (remainder.includes('/')) continue;

      entries.push({
        name: node.name,
        path: entryPath,
        isDirectory: node.isDirectory,
        size: node.size,
        modifiedAt: node.modifiedAt,
        permissions: node.permissions,
        protected: isCriticalSystemPath(entryPath),
      });
    }

    entries.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    const parentPath =
      normalized === '/'
        ? null
        : normalized.split('/').slice(0, -1).join('/') || '/';

    return { currentPath: normalized, parentPath, entries };
  }

  return apiFetch<FileListingResponse>(
    `/api/files?path=${encodeURIComponent(targetPath || '/')}`,
  );
}

export async function createFolder(parentPath: string, name: string): Promise<void> {
  const safeName = validateSingleFileName(name);
  if (IS_MOCK_MODE) {
    const cleanParent = normalizePosixPath(parentPath);
    const fullPath = cleanParent === '/' ? `/${safeName}` : `${cleanParent}/${safeName}`;
    if (mockFs[fullPath]) throw new Error('Folder already exists.');
    mockFs[fullPath] = {
      name: safeName,
      isDirectory: true,
      size: 0,
      modifiedAt: new Date().toISOString(),
      permissions: 'drwxr-xr-x',
    };
    return;
  }
  await apiFetch('/api/files/mkdir', {
    method: 'POST',
    body: JSON.stringify({ parentPath, name: safeName }),
  });
}

export async function renameEntry(targetPath: string, newName: string): Promise<void> {
  const safeName = validateSingleFileName(newName);
  if (IS_MOCK_MODE) {
    const cleanSrc = normalizePosixPath(targetPath);
    if (isCriticalSystemPath(cleanSrc)) {
      throw new Error('Cannot rename protected system path.');
    }
    const parent = cleanSrc.split('/').slice(0, -1).join('/') || '/';
    const cleanDest = parent === '/' ? `/${safeName}` : `${parent}/${safeName}`;
    if (mockFs[cleanDest]) throw new Error('Destination name already exists.');

    const updated: Record<string, MockFsNode> = {};
    for (const [k, v] of Object.entries(mockFs)) {
      if (k === cleanSrc) {
        updated[cleanDest] = { ...v, name: safeName, modifiedAt: new Date().toISOString() };
      } else if (k.startsWith(`${cleanSrc}/`)) {
        const suffix = k.slice(cleanSrc.length);
        updated[`${cleanDest}${suffix}`] = v;
      } else {
        updated[k] = v;
      }
    }
    for (const k of Object.keys(mockFs)) delete mockFs[k];
    Object.assign(mockFs, updated);
    return;
  }
  await apiFetch('/api/files/rename', {
    method: 'POST',
    body: JSON.stringify({ targetPath, newName: safeName }),
  });
}

export async function deleteEntry(targetPath: string): Promise<void> {
  if (IS_MOCK_MODE) {
    const clean = normalizePosixPath(targetPath);
    if (isCriticalSystemPath(clean)) {
      throw new Error(`Refusing to delete protected system path: ${clean}`);
    }
    for (const key of Object.keys(mockFs)) {
      if (key === clean || key.startsWith(`${clean}/`)) {
        delete mockFs[key];
      }
    }
    return;
  }
  await apiFetch(`/api/files?path=${encodeURIComponent(targetPath)}`, {
    method: 'DELETE',
  });
}

export async function uploadFile(
  dirPath: string,
  fileName: string,
  dataBase64: string,
  byteSize: number,
): Promise<void> {
  const safeName = validateSingleFileName(fileName);
  if (IS_MOCK_MODE) {
    const cleanDir = normalizePosixPath(dirPath);
    if (isCriticalSystemPath(`${cleanDir}/${safeName}`)) {
      throw new Error('Cannot write inside protected system path.');
    }
    const fullPath = cleanDir === '/' ? `/${safeName}` : `${cleanDir}/${safeName}`;
    mockFs[fullPath] = {
      name: safeName,
      isDirectory: false,
      size: byteSize,
      modifiedAt: new Date().toISOString(),
      permissions: '-rw-r--r--',
      contentBase64: dataBase64,
    };
    return;
  }
  await apiFetch('/api/files/upload', {
    method: 'POST',
    body: JSON.stringify({ dirPath, fileName: safeName, dataBase64 }),
  });
}

export async function downloadFile(targetPath: string, fileName: string): Promise<void> {
  let blob: Blob;
  if (IS_MOCK_MODE) {
    const node = mockFs[normalizePosixPath(targetPath)];
    const bytes = node?.contentBase64
      ? Uint8Array.from(atob(node.contentBase64), (c) => c.charCodeAt(0))
      : new TextEncoder().encode(`AetherOS preview export for ${fileName}\n`);
    blob = new Blob([bytes], { type: 'application/octet-stream' });
  } else {
    const res = await fetch(`/api/files/download?path=${encodeURIComponent(targetPath)}`, {
      headers: inMemoryToken ? { Authorization: `Bearer ${inMemoryToken}` } : {},
    });
    if (!res.ok) {
      throw new Error(`Download failed (${res.status})`);
    }
    blob = await res.blob();
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function triggerSystemAction(
  action: 'reboot' | 'shutdown',
): Promise<{ ok: boolean; message: string }> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 400));
    return {
      ok: true,
      message:
        action === 'reboot'
          ? 'Preview Mode: Simulated host reboot signal sent to systemctl.'
          : 'Preview Mode: Simulated host poweroff signal sent to systemctl.',
    };
  }
  return apiFetch<{ ok: boolean; message: string }>(`/api/system/${action}`, {
    method: 'POST',
  });
}

export function getCatalogTemplates(): AppCatalogTemplate[] {
  return APP_CATALOG;
}
