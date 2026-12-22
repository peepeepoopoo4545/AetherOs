import {
  APP_CATALOG,
  INITIAL_MOCK_APPS,
  INITIAL_MOCK_STATS,
} from '../data/appCatalog';
import { CURRENT_APP_VERSION } from '../data/changelog';
import {
  AlertEventKey,
  AppCatalogTemplate,
  AppFolder,
  ApplyNetworkIpPayload,
  ApplyNetworkIpResponse,
  AppOverride,
  AuthMeResponse,
  AuthStatus,
  BackupEntry,
  CloudflareTunnelStatus,
  CreatePairedDeviceResponse,
  DeviceTokenScope,
  DockerHubResult,
  DrivesResponse,
  FileEntry,
  FileListingResponse,
  FormatDrivePayload,
  FormatDriveResponse,
  GpuDriverStatus,
  HubInspectResult,
  InstalledApp,
  MaterialAccentKey,
  MobileSummaryResponse,
  NetworkFirewallData,
  NotificationEndpoint,
  NotificationSettingsData,
  PairedDevice,
  PairedDevicesResponse,
  PortMapping,
  SetupCompletePayload,
  SetupCompleteResponse,
  SetupEnvironmentInfo,
  SmbShareListResponse,
  StreamProgressEvent,
  SystemSettingsData,
  SystemStats,
  SystemVersionInfo,
  UiStyleKey,
  WhatsNewState,
} from '../types/serverOs';
import { applyGpuPassthrough, sanitizeAppSlug } from '../utils/composeGpu';
import {
  applyPortsToCompose,
  isHttpsLikelyPort,
  normalizeDockerHubItem,
  RawDockerHubItem,
} from '../utils/dockerHub';
import {
  buildSafeMountPoint,
  isCriticalSystemPath,
  isSystemMountProtected,
  normalizePosixPath,
  validateSingleFileName,
} from '../utils/pathGuard';
import {
  applyResourceLimitsToCompose,
  extractCloudflareTunnelToken,
  normalizeGithubRepo,
  resolveEffectiveWebUrl,
  validateAppsBaseDir,
  validateCustomLaunchUrl,
  validateHostname,
  validateSmbShareName,
  validateTimezone,
  validateUfwPortSpec,
} from '../utils/systemHelpers';

// Default to mock mode only in local dev preview unless explicitly set to 'true' or 'false'
export const IS_MOCK_MODE =
  import.meta.env.VITE_MOCK_MODE === 'true' ||
  (import.meta.env.VITE_MOCK_MODE !== 'false' && import.meta.env.DEV);

// Keep auth token strictly in memory (never localStorage/sessionStorage)
let inMemoryToken: string | null = null;

// In-memory mock state for interactive Preview Mode
let mockStats: SystemStats = structuredClone(INITIAL_MOCK_STATS);
let mockApps: InstalledApp[] = structuredClone(INITIAL_MOCK_APPS);

let mockCommitSha = 'a4f8c219d04b77f8e31099c4d102a5b6f38910e1';
const MOCK_LATEST_SHA = 'e93b7104c812ab44d7f921088a41e3c51f22b980';
const LAST_SEEN_VERSION_KEY = 'aetheros-last-seen-version';
let mockJustUpdated = false;
let mockPreviousVersion = '1.5.3';
let mockUpdatedAt = '';

function readMockLastSeenVersion(): string {
  try {
    const saved = window.localStorage.getItem(LAST_SEEN_VERSION_KEY);
    if (saved) return saved;
  } catch {
    // Ignore storage access errors
  }
  return CURRENT_APP_VERSION;
}

function getMockWhatsNewState(): WhatsNewState {
  const lastSeenVersion = readMockLastSeenVersion();
  const justUpdated = mockJustUpdated || (Boolean(lastSeenVersion) && lastSeenVersion !== CURRENT_APP_VERSION);
  return {
    appVersion: CURRENT_APP_VERSION,
    previousVersion: mockJustUpdated ? mockPreviousVersion : lastSeenVersion !== CURRENT_APP_VERSION ? lastSeenVersion : '',
    lastSeenVersion,
    justUpdated,
    updatedAt: mockUpdatedAt,
  };
}

function readInitialMockAccent(): MaterialAccentKey {
  try {
    const saved = window.localStorage.getItem('aetheros-material-accent') as MaterialAccentKey | null;
    if (saved === 'lavender' || saved === 'sage' || saved === 'ocean' || saved === 'terracotta') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'lavender';
}

function readInitialMockUiStyle(): UiStyleKey {
  try {
    const saved = window.localStorage.getItem('aetheros-ui-style') as UiStyleKey | null;
    const allowed: UiStyleKey[] = [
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
    if (saved && allowed.includes(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'liquid-glass';
}

let mockSettings: SystemSettingsData = {
  general: {
    hostname: INITIAL_MOCK_STATS.hostname,
    timezone: 'America/Los_Angeles',
    port: 8080,
    accentKey: typeof window !== 'undefined' ? readInitialMockAccent() : 'lavender',
    uiStyle: typeof window !== 'undefined' ? readInitialMockUiStyle() : 'liquid-glass',
    animationsEnabled: (() => {
      try {
        return typeof window !== 'undefined'
          ? window.localStorage.getItem('aetheros-animations') !== 'false'
          : true;
      } catch {
        return true;
      }
    })(),
    timezones: [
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
    ],
  },
  security: {
    autoLockMinutes: 0,
    requiresAuth: false,
  },
  gpuDefaults: {
    defaultGpuForNewApps: true,
  },
  updates: {
    githubRepo: 'aetheros/server-os',
    githubBranch: 'main',
  },
  backups: {
    backupDir: '/opt/server-os/backups',
  },
};

let mockNetworkData: NetworkFirewallData = {
  interfaces: [
    {
      iface: 'enp4s0',
      ip4: '192.168.1.42',
      ip6: 'fe80::9a2d:c4ff:fe18:4a10',
      mac: '98:2d:c4:18:4a:10',
      speed: 2500,
      operstate: 'up',
      editable: true,
      mode: 'dhcp',
      prefixLength: 24,
      gateway: '192.168.1.1',
      dnsServers: ['1.1.1.1', '9.9.9.9'],
      netplanManaged: true,
    },
    {
      iface: 'docker0',
      ip4: '172.17.0.1',
      ip6: '',
      mac: '02:42:ab:91:3f:04',
      speed: 10000,
      operstate: 'up',
      editable: false,
      mode: 'static',
      prefixLength: 16,
      gateway: '',
      dnsServers: [],
      netplanManaged: false,
    },
  ],
  dnsServers: ['1.1.1.1', '9.9.9.9'],
  netplanAvailable: true,
  ufw: {
    available: true,
    active: true,
    rules: [
      { num: 1, to: '22/tcp', action: 'ALLOW IN', from: 'Anywhere' },
      { num: 2, to: '8080/tcp', action: 'ALLOW IN', from: 'Anywhere' },
      { num: 3, to: '8096/tcp', action: 'ALLOW IN', from: 'Anywhere' },
      { num: 4, to: '445/tcp', action: 'ALLOW IN', from: '192.168.1.0/24' },
    ],
  },
};

let mockTunnelStatus: CloudflareTunnelStatus = {
  status: 'disconnected',
  containerId: '',
  uptime: '',
  logs: [],
};

let mockBackups: BackupEntry[] = [
  {
    filename: 'jellyfin-20261216-030000.tar.gz',
    appSlug: 'jellyfin',
    sizeBytes: 184_520_900,
    createdAt: '2026-12-16T03:00:00Z',
    path: '/opt/server-os/backups/jellyfin-20261216-030000.tar.gz',
  },
  {
    filename: 'immich-20261217-030000.tar.gz',
    appSlug: 'immich',
    sizeBytes: 412_880_120,
    createdAt: '2026-12-17T03:00:00Z',
    path: '/opt/server-os/backups/immich-20261217-030000.tar.gz',
  },
];

let mockSharesState: SmbShareListResponse = {
  installed: true,
  running: true,
  nmbdRunning: true,
  ufwActive: true,
  firewallAllowsSmb: true,
  firewallStatus: 'allowed',
  firewallWarning: null,
  ufwError: null,
  hasSambaUser: true,
  sambaUserStatus: 'ready',
  sambaUserError: null,
  serverIp: INITIAL_MOCK_STATS.ipAddress,
  shares: [
    {
      name: 'media-pool',
      path: '/mnt/pool/media',
      readOnly: false,
      guestOk: false,
      comment: 'AetherOS shared media library',
    },
  ],
};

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
  '/opt/server-os/backups': { name: 'backups', isDirectory: true, size: 0, modifiedAt: '2026-12-17T03:00:00Z', permissions: 'drwxr-xr-x' },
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
      fs: '/dev/nvme0n1p1',
      type: 'vfat',
      mount: '/boot/efi',
      sizeBytes: 512 * 1024 ** 2,
      usedBytes: 34 * 1024 ** 2,
      availableBytes: 478 * 1024 ** 2,
      usePercent: 6.6,
      protected: true,
    },
    {
      fs: '/dev/loop1',
      type: 'squashfs',
      mount: '/snap/core22/1612',
      sizeBytes: 74 * 1024 ** 2,
      usedBytes: 74 * 1024 ** 2,
      availableBytes: 0,
      usePercent: 100.0,
      protected: true,
    },
    {
      fs: 'tank/pool',
      type: 'zfs',
      mount: '/mnt/pool',
      uuid: 'a1b2c3d4-e5f6-4789-9012-abcdef012345',
      sizeBytes: 16 * 1024 ** 4,
      usedBytes: 7.42 * 1024 ** 4,
      availableBytes: 8.58 * 1024 ** 4,
      usePercent: 46.4,
      protected: false,
      persistedInFstab: true,
    },
    {
      fs: '/dev/sdb1',
      type: 'ext4',
      mount: '/media/backup',
      uuid: '7d6e5f4a-3b2c-4109-8765-fedcba987654',
      sizeBytes: 4 * 1024 ** 4,
      usedBytes: 1.35 * 1024 ** 4,
      availableBytes: 2.65 * 1024 ** 4,
      usePercent: 33.8,
      protected: false,
      persistedInFstab: true,
    },
  ],
  blockDevices: [
    {
      name: 'loop1',
      path: '/dev/loop1',
      sizeBytes: 74 * 1024 ** 2,
      type: 'loop',
      fstype: 'squashfs',
      mountpoint: '/snap/core22/1612',
      model: 'Snap Core Runtime',
      label: '',
    },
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
      name: 'nvme0n1p1',
      path: '/dev/nvme0n1p1',
      sizeBytes: 512 * 1024 ** 2,
      type: 'part',
      fstype: 'vfat',
      mountpoint: '/boot/efi',
      model: 'Samsung SSD 990 PRO 512GB',
      label: 'EFI',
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
      name: 'nvme0n1p3',
      path: '/dev/nvme0n1p3',
      sizeBytes: 8 * 1024 ** 3,
      type: 'part',
      fstype: 'swap',
      mountpoint: '[SWAP]',
      model: 'Samsung SSD 990 PRO 512GB',
      label: 'swap',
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
    'X-Requested-With': 'AetherOS',
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  return headers;
}

function formatHttpErrorMessage(url: string, status: number, serverError?: string): string {
  if (serverError) return serverError;
  if (status === 404) {
    return `API route not found (${url}, 404). The running AetherOS backend appears outdated — run "sudo systemctl restart server-os" or re-run install.sh.`;
  }
  return `Request failed (${status})`;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      ...authHeaders(),
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const retryAfterHeader = res.headers.get('Retry-After');
    const retryAfterSec = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : undefined;
    const err = new Error(
      formatHttpErrorMessage(url, res.status, typeof data.error === 'string' ? data.error : undefined),
    ) as Error & {
      status?: number;
      retryAfterSec?: number;
    };
    err.status = res.status;
    if (retryAfterSec && Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
      err.retryAfterSec = retryAfterSec;
    }
    throw err;
  }
  return data as T;
}

async function readNdjsonStream(
  url: string,
  body: unknown,
  onEvent: (event: StreamProgressEvent) => void,
): Promise<StreamProgressEvent | null> {
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      formatHttpErrorMessage(url, res.status, typeof data.error === 'string' ? data.error : undefined),
    );
  }
  if (!res.body) {
    const single = (await res.json()) as StreamProgressEvent;
    onEvent(single);
    return single;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let lastEvent: StreamProgressEvent | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as StreamProgressEvent;
        lastEvent = parsed;
        onEvent(parsed);
      } catch {
        // Ignore partial chunk
      }
    }
  }
  if (buffer.trim()) {
    try {
      const parsed = JSON.parse(buffer.trim()) as StreamProgressEvent;
      lastEvent = parsed;
      onEvent(parsed);
    } catch {
      // Ignore trailing junk
    }
  }
  return lastEvent;
}

export function getTerminalWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/terminal`;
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

export async function logoutAdmin(): Promise<void> {
  inMemoryToken = null;
  if (IS_MOCK_MODE) return;
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // Ignore transient network errors when locking locally
  }
}

export async function touchSession(): Promise<void> {
  if (IS_MOCK_MODE) return;
  await apiFetch('/api/auth/touch', { method: 'POST' });
}

let mockGpuDriverStatus: GpuDriverStatus = {
  detected: true,
  vendor: 'nvidia',
  model: 'NVIDIA GeForce GTX 1050 Ti',
  pciId: '01:00.0',
  driverInstalled: false,
  driverVersion: '',
  containerToolkitInstalled: false,
  recommendedPackage: 'nvidia-driver-550',
  availablePackages: ['nvidia-driver-550', 'nvidia-driver-535'],
  needsInstall: true,
  requiresReboot: false,
  message:
    'Detected NVIDIA GeForce GTX 1050 Ti without active drivers. Install nvidia-driver-550 and NVIDIA Container Toolkit to enable hardware acceleration.',
  allGpus: [
    {
      pciId: '01:00.0',
      vendor: 'nvidia',
      model: 'NVIDIA GeForce GTX 1050 Ti',
    },
  ],
};

export async function fetchGpuDriverStatus(): Promise<GpuDriverStatus> {
  if (IS_MOCK_MODE) {
    return structuredClone(mockGpuDriverStatus);
  }
  return apiFetch<GpuDriverStatus>('/api/gpu/drivers');
}

export interface GpuStreamResult {
  requiresReboot: boolean;
  skippedContainer?: boolean;
  suggestRepair?: boolean;
  failedCommand?: string;
  stderrExcerpt?: string;
  message: string;
}

export class GpuInstallError extends Error {
  failedCommand?: string;
  stderrExcerpt?: string;
  suggestRepair: boolean;
  constructor(
    message: string,
    opts?: { failedCommand?: string; stderrExcerpt?: string; suggestRepair?: boolean },
  ) {
    super(message);
    this.name = 'GpuInstallError';
    this.failedCommand = opts?.failedCommand;
    this.stderrExcerpt = opts?.stderrExcerpt;
    this.suggestRepair = opts?.suggestRepair ?? true;
  }
}

async function consumeGpuNdjsonStream(
  resp: Response,
  onProgress: (ev: StreamProgressEvent) => void,
): Promise<GpuStreamResult> {
  if (!resp.ok || !resp.body) {
    const errText = await resp.text().catch(() => '');
    let msg = `GPU operation failed (${resp.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error) msg = parsed.error;
    } catch {
      if (errText) msg = errText;
    }
    throw new GpuInstallError(msg, { suggestRepair: true });
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let lastMessage = 'GPU operation finished.';
  let requiresReboot = false;
  let skippedContainer = false;
  let suggestRepair = false;
  let failedCommand: string | undefined;
  let stderrExcerpt: string | undefined;
  let failed = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      try {
        const ev = JSON.parse(line) as StreamProgressEvent;
        onProgress(ev);
        if (ev.message) lastMessage = ev.message;
        if (ev.requiresReboot) requiresReboot = true;
        if (ev.skippedContainer) skippedContainer = true;
        if (ev.suggestRepair) suggestRepair = true;
        if (ev.failedCommand) failedCommand = ev.failedCommand;
        if (ev.stderrExcerpt) stderrExcerpt = ev.stderrExcerpt;
        if (ev.error) failed = true;
      } catch {
        // Ignore malformed progress line
      }
    }
  }

  if (failed) {
    throw new GpuInstallError(lastMessage, { failedCommand, stderrExcerpt, suggestRepair: true });
  }
  return { requiresReboot, skippedContainer, suggestRepair, failedCommand, stderrExcerpt, message: lastMessage };
}

export async function installGpuDriversStream(params: {
  packageName?: string;
  setupMode?: boolean;
  installUtilsOnly?: boolean;
  onProgress: (ev: StreamProgressEvent) => void;
}): Promise<GpuStreamResult> {
  const targetPkg = params.packageName || mockGpuDriverStatus.recommendedPackage || 'nvidia-driver-550';

  if (IS_MOCK_MODE) {
    const steps: StreamProgressEvent[] = [
      { step: 'preflight', message: 'Running pre-flight container, kernel module, and dpkg checks…' },
      { step: 'prepare', message: `Preparing driver installation for ${mockGpuDriverStatus.model}…` },
      { step: 'apt', message: 'Reading package lists from Ubuntu repositories…' },
      { step: 'driver', message: `Downloading and installing ${targetPkg} (proprietary, Pascal-compatible)…` },
      { step: 'toolkit', message: 'Configuring NVIDIA Container Toolkit for Docker runtime…' },
      {
        step: 'done',
        done: true,
        requiresReboot: true,
        message: `${targetPkg} and NVIDIA Container Toolkit installed! Reboot your server so the new kernel driver loads.`,
      },
    ];
    for (const ev of steps) {
      await new Promise((r) => setTimeout(r, 320));
      params.onProgress(ev);
    }
    mockGpuDriverStatus = {
      ...mockGpuDriverStatus,
      driverInstalled: true,
      driverVersion: targetPkg.replace(/^nvidia-driver-/, '') + '.120',
      containerToolkitInstalled: true,
      needsInstall: false,
      requiresReboot: true,
      message: `${mockGpuDriverStatus.model} drivers installed. Reboot recommended to activate the kernel module.`,
    };
    return {
      requiresReboot: true,
      message: steps[steps.length - 1].message,
    };
  }

  const endpoint = params.setupMode ? '/api/setup/gpu/install' : '/api/gpu/drivers/install';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!params.setupMode && inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  const resp = await fetch(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify({
      packageName: params.packageName,
      installUtilsOnly: params.installUtilsOnly,
    }),
  });
  return consumeGpuNdjsonStream(resp, params.onProgress);
}

export async function repairGpuDriversStream(params: {
  setupMode?: boolean;
  onProgress: (ev: StreamProgressEvent) => void;
}): Promise<GpuStreamResult> {
  if (IS_MOCK_MODE) {
    const steps: StreamProgressEvent[] = [
      { step: 'repair', message: 'Scanning for orphaned /boot kernel entries…' },
      { step: 'repair', message: 'No orphaned /boot kernel entries found.' },
      { step: 'repair', message: 'Running dpkg --configure -a to finish interrupted packages…' },
      { step: 'repair', message: 'Running apt-get install -f -y to repair broken dependencies…' },
      {
        step: 'done',
        done: true,
        requiresReboot: false,
        message: 'Package state repaired (dpkg --configure -a & apt-get install -f -y complete). You can retry driver installation now.',
      },
    ];
    for (const ev of steps) {
      await new Promise((r) => setTimeout(r, 260));
      params.onProgress(ev);
    }
    return { requiresReboot: false, message: steps[steps.length - 1].message };
  }

  const endpoint = params.setupMode ? '/api/setup/gpu/repair' : '/api/gpu/drivers/repair';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!params.setupMode && inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  const resp = await fetch(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers,
  });
  return consumeGpuNdjsonStream(resp, params.onProgress);
}

export async function fetchSetupEnvironment(): Promise<SetupEnvironmentInfo> {
  if (IS_MOCK_MODE) {
    return {
      hostname: mockStats.hostname,
      appsBaseDir: '/opt/server-os/apps',
      cpu: {
        model: mockStats.cpu.model,
        cores: mockStats.cpu.cores,
      },
      memory: {
        totalGb: mockStats.memory.totalGb,
      },
      gpu: structuredClone(mockStats.gpu),
      gpuDrivers: structuredClone(mockGpuDriverStatus),
      mountedDrives: mockDrives.mounted
        .filter((d) => !d.protected)
        .map((d) => ({
          fs: d.fs,
          type: d.type,
          mount: d.mount,
          sizeBytes: d.sizeBytes,
          availableBytes: d.availableBytes,
        })),
    };
  }
  return apiFetch<SetupEnvironmentInfo>('/api/setup/info');
}

export async function completeInitialSetup(
  payload: SetupCompletePayload,
): Promise<SetupCompleteResponse> {
  const safeHost = validateHostname(payload.hostname);
  const safeAppsDir = validateAppsBaseDir(payload.appsBaseDir);
  if (!payload.password || payload.password.length < 8) {
    throw new Error('Admin password must be at least 8 characters.');
  }
  const cleanTunnelToken =
    payload.cloudflareToken && payload.cloudflareToken.trim()
      ? extractCloudflareTunnelToken(payload.cloudflareToken)
      : '';

  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 650));
    mockStats.hostname = safeHost;
    mockDrives.appsBaseDir = safeAppsDir;
    mockSettings.general.hostname = safeHost;
    mockSettings.general.accentKey = payload.accentKey;
    if (payload.uiStyle) mockSettings.general.uiStyle = payload.uiStyle;
    if (typeof payload.animationsEnabled === 'boolean') {
      mockSettings.general.animationsEnabled = payload.animationsEnabled;
    }
    mockSettings.gpuDefaults.defaultGpuForNewApps = payload.defaultGpuForNewApps;
    let tunnelStatus: 'connected' | 'skipped' = 'skipped';
    let tunnelMessage = '';
    if (cleanTunnelToken) {
      const now = new Date().toISOString();
      mockTunnelStatus = {
        status: 'connected',
        containerId: 'cf-94f8a21bc042',
        uptime: `Started ${now}`,
        logs: [
          `${now} INF Starting tunnel tunnelID=7e4f29a1-c842-48ab-910b`,
          `${now} INF Connection registered connIndex=0 location=SJC02`,
          `${now} INF Connection registered connIndex=1 location=LAX04`,
          `${now} INF Forwarding ingress traffic to http://localhost:8080`,
        ],
      };
      tunnelStatus = 'connected';
      tunnelMessage = 'Cloudflare Tunnel connected.';
    }
    inMemoryToken = 'preview-session-token';
    return {
      ok: true,
      token: inMemoryToken,
      hostname: safeHost,
      appsBaseDir: safeAppsDir,
      accentKey: payload.accentKey,
      uiStyle: payload.uiStyle,
      animationsEnabled: payload.animationsEnabled,
      defaultGpuForNewApps: payload.defaultGpuForNewApps,
      tunnel: {
        status: tunnelStatus,
        message: tunnelMessage,
      },
    };
  }

  const data = await apiFetch<SetupCompleteResponse>('/api/setup/complete', {
    method: 'POST',
    body: JSON.stringify({
      hostname: safeHost,
      password: payload.password,
      accentKey: payload.accentKey,
      uiStyle: payload.uiStyle,
      animationsEnabled: payload.animationsEnabled,
      appsBaseDir: safeAppsDir,
      defaultGpuForNewApps: payload.defaultGpuForNewApps,
      cloudflareToken: cleanTunnelToken || undefined,
    }),
  });
  inMemoryToken = data.token;
  return data;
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

export async function fetchHostUsedPorts(): Promise<
  { port: number; protocol: 'tcp' | 'udp'; service: string }[]
> {
  if (IS_MOCK_MODE) {
    const used: { port: number; protocol: 'tcp' | 'udp'; service: string }[] = [
      { port: 22, protocol: 'tcp', service: 'sshd' },
      { port: 8080, protocol: 'tcp', service: 'aetheros' },
    ];
    for (const app of mockApps) {
      if (app.status !== 'running') continue;
      for (const p of app.ports || []) {
        used.push({
          port: Number(p.hostPort),
          protocol: p.protocol === 'udp' ? 'udp' : 'tcp',
          service: app.name,
        });
      }
    }
    return used;
  }
  const data = await apiFetch<{
    ports: { port: number; protocol: 'tcp' | 'udp'; service: string }[];
  }>('/api/system/ports');
  return data.ports || [];
}

export async function installAppFromStore(params: {
  template: AppCatalogTemplate;
  composeYaml: string;
  gpuEnabled: boolean;
  protocol?: 'http' | 'https';
  webPort?: number | null;
  ports?: PortMapping[];
  env?: { key: string; value: string; sensitive?: boolean }[];
  onProgress?: (ev: StreamProgressEvent) => void;
}): Promise<InstalledApp[]> {
  const effectiveProtocol: 'http' | 'https' =
    params.protocol === 'https' || params.template.defaultProtocol === 'https' ? 'https' : 'http';
  const effectivePorts = params.ports ?? params.template.ports;
  const effectiveWebPort =
    params.webPort !== undefined
      ? params.webPort
      : params.template.webPort || effectivePorts[0]?.hostPort || null;

  if (IS_MOCK_MODE) {
    const slug = sanitizeAppSlug(params.template.slug);
    const stackPath = `/opt/aetheros/stacks/${slug}/docker-compose.yml`;
    const steps: StreamProgressEvent[] = [
      { step: 'prepare', message: `Preparing stack directory /opt/aetheros/stacks/${slug}...` },
      { step: 'compose', message: `Wrote ${stackPath}` },
      {
        step: 'volumes',
        message: `Verified host volume directories under /opt/aetheros/appdata/${slug}.`,
      },
      ...(params.gpuEnabled
        ? [{ step: 'gpu', message: 'Enabled NVIDIA Container Toolkit + /dev/dri GPU passthrough.' }]
        : []),
      { step: 'pull', message: `Pulling ${params.template.image}...` },
      { step: 'start', message: `Starting ${params.template.name} container stack...` },
    ];
    for (const ev of steps) {
      params.onProgress?.(ev);
      await new Promise((r) => setTimeout(r, 220));
    }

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
      icon: params.template.icon,
      description: params.template.description,
      status: 'running',
      gpuEnabled: params.gpuEnabled,
      gpuMode: params.gpuEnabled ? 'both' : 'none',
      webPort: effectiveWebPort,
      webUrl: effectiveWebPort ? `${effectiveProtocol}://${mockStats.ipAddress}:${effectiveWebPort}` : null,
      override:
        effectiveProtocol === 'https'
          ? { protocol: 'https', primaryPort: effectiveWebPort, customUrl: '' }
          : undefined,
      uptime: 'Up less than a minute',
      cpuPercent: 1.8,
      memoryMb: params.gpuEnabled ? 640 : 280,
      ports: effectivePorts,
      env: params.env ?? params.template.env,
      composeYaml: finalYaml,
      composePath: stackPath,
      logs: [
        `${nowTs} [INFO] Pulling ${params.template.image} via Docker Compose...`,
        `${nowTs} [INFO] Wrote ${stackPath}`,
        params.gpuEnabled
          ? `${nowTs} [INFO] Injected NVIDIA GPU reservation + /dev/dri device passthrough`
          : `${nowTs} [INFO] Configured CPU-only runtime profile`,
        `${nowTs} [INFO] Container ${slug} started${effectiveWebPort ? ` on ${effectiveProtocol} port ${effectiveWebPort}` : ''}`,
      ],
    };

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
    params.onProgress?.({
      step: 'done',
      done: true,
      message: `${params.template.name} is deployed and running.`,
    });
    return structuredClone(mockApps);
  }

  if (params.onProgress) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/x-ndjson',
    };
    if (inMemoryToken) {
      headers.Authorization = `Bearer ${inMemoryToken}`;
    }
    const resp = await fetch('/api/apps/install', {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify({
        appId: params.template.slug,
        name: params.template.name,
        composeYaml: params.composeYaml,
        gpuEnabled: params.gpuEnabled,
        webPort: effectiveWebPort,
        protocol: effectiveProtocol,
        stream: true,
      }),
    });

    if (!resp.ok || !resp.body) {
      const errText = await resp.text().catch(() => '');
      let msg = `Installation failed (${resp.status})`;
      try {
        const parsed = JSON.parse(errText);
        if (parsed?.error) msg = parsed.error;
      } catch {
        if (errText) msg = errText;
      }
      throw new Error(msg);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let failedMsg: string | null = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        try {
          const ev = JSON.parse(line) as StreamProgressEvent;
          params.onProgress(ev);
          if (ev.error) failedMsg = ev.message || 'Installation failed.';
        } catch {
          params.onProgress({ step: 'docker', message: line });
        }
      }
    }
    if (buffer.trim()) {
      try {
        const ev = JSON.parse(buffer.trim()) as StreamProgressEvent;
        params.onProgress(ev);
        if (ev.error) failedMsg = ev.message || 'Installation failed.';
      } catch {
        params.onProgress({ step: 'docker', message: buffer.trim() });
      }
    }
    if (failedMsg) {
      throw new Error(failedMsg);
    }
    return fetchInstalledApps();
  }

  await apiFetch('/api/apps/install', {
    method: 'POST',
    body: JSON.stringify({
      appId: params.template.slug,
      name: params.template.name,
      composeYaml: params.composeYaml,
      gpuEnabled: params.gpuEnabled,
      webPort: effectiveWebPort,
      protocol: effectiveProtocol,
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

export async function saveAppOverride(
  appId: string,
  override: AppOverride,
): Promise<InstalledApp[]> {
  const safeCustomUrl = validateCustomLaunchUrl(override.customUrl || '');
  const cleanOverride: AppOverride = {
    protocol: override.protocol === 'https' ? 'https' : 'http',
    primaryPort: override.primaryPort || null,
    customUrl: safeCustomUrl,
  };

  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 250));
    mockApps = mockApps.map((app) => {
      if (app.id !== appId) return app;
      const resolved = resolveEffectiveWebUrl({
        host: mockStats.ipAddress,
        protocol: cleanOverride.protocol,
        primaryPort: cleanOverride.primaryPort,
        customUrl: cleanOverride.customUrl,
        fallbackPort: app.ports[0]?.hostPort ?? app.webPort,
      });
      return {
        ...app,
        override: cleanOverride,
        webPort: resolved.webPort,
        webUrl: resolved.webUrl,
      };
    });
    return structuredClone(mockApps);
  }

  await apiFetch(`/api/apps/${encodeURIComponent(appId)}/override`, {
    method: 'POST',
    body: JSON.stringify(cleanOverride),
  });
  return fetchInstalledApps();
}

export async function saveAppResourceLimits(
  appId: string,
  limits: { memoryLimitMb: number | null; cpuLimit: number | null },
): Promise<InstalledApp[]> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 320));
    const nowTs = new Date().toISOString();
    mockApps = mockApps.map((app) => {
      if (app.id !== appId) return app;
      let nextYaml = app.composeYaml;
      try {
        nextYaml = applyResourceLimitsToCompose(app.composeYaml, limits);
      } catch {
        // Keep existing YAML if non-standard
      }
      return {
        ...app,
        memoryLimitMb: limits.memoryLimitMb,
        cpuLimit: limits.cpuLimit,
        composeYaml: nextYaml,
        logs: [
          ...app.logs,
          `${nowTs} [INFO] Applied resource limits (CPU=${limits.cpuLimit ?? 'unlimited'}, RAM=${limits.memoryLimitMb ? `${limits.memoryLimitMb}MB` : 'unlimited'})`,
        ],
      };
    });
    return structuredClone(mockApps);
  }

  await apiFetch(`/api/apps/${encodeURIComponent(appId)}/resources`, {
    method: 'POST',
    body: JSON.stringify(limits),
  });
  return fetchInstalledApps();
}

export async function updateAppPorts(
  appId: string,
  ports: PortMapping[],
): Promise<InstalledApp[]> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 320));
    const target = mockApps.find((a) => a.id === appId);
    if (!target) {
      throw new Error('Container not found.');
    }
    if (target.status === 'running') {
      throw new Error('Stop this container before editing its port mappings.');
    }

    const cleanPorts: PortMapping[] = [];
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

      // Check conflict against other installed apps
      for (const other of mockApps) {
        if (other.id === appId) continue;
        if (other.ports.some((op) => op.hostPort === hostPort && op.protocol === protocol)) {
          throw new Error(`Host port ${hostPort}/${protocol} is already used by ${other.name}.`);
        }
      }
      cleanPorts.push({ hostPort, containerPort, protocol });
    }

    const nowTs = new Date().toISOString();
    mockApps = mockApps.map((app) => {
      if (app.id !== appId) return app;
      const updatedYaml = applyPortsToCompose(app.composeYaml, cleanPorts);
      const prevPrimary = app.override?.primaryPort ?? app.ports[0]?.hostPort ?? app.webPort;
      const matchedOld = app.ports.find((p) => p.hostPort === prevPrimary);
      const matchedNew = matchedOld
        ? cleanPorts.find(
            (p) =>
              p.containerPort === matchedOld.containerPort && p.protocol === matchedOld.protocol,
          )
        : null;
      const nextPrimary =
        matchedNew?.hostPort ??
        cleanPorts.find((p) => p.protocol === 'tcp')?.hostPort ??
        cleanPorts[0]?.hostPort ??
        null;
      const proto = app.override?.protocol || 'http';
      const resolved = resolveEffectiveWebUrl({
        host: mockStats.ipAddress,
        protocol: proto,
        primaryPort: nextPrimary,
        customUrl: app.override?.customUrl || '',
        fallbackPort: nextPrimary,
      });
      return {
        ...app,
        ports: cleanPorts,
        composeYaml: updatedYaml,
        webPort: resolved.webPort,
        webUrl: resolved.webUrl,
        override: app.override
          ? { ...app.override, primaryPort: nextPrimary }
          : nextPrimary
            ? { protocol: proto, primaryPort: nextPrimary, customUrl: '' }
            : undefined,
        logs: [
          ...app.logs,
          `${nowTs} [INFO] Updated docker-compose.yml port mappings: ${cleanPorts.map((p) => `${p.hostPort}:${p.containerPort}/${p.protocol}`).join(', ') || 'none'}`,
          `${nowTs} [INFO] Recreated stopped container (docker compose up --no-start --force-recreate)`,
        ],
      };
    });
    return structuredClone(mockApps);
  }

  await apiFetch(`/api/apps/${encodeURIComponent(appId)}/ports`, {
    method: 'POST',
    body: JSON.stringify({ ports }),
  });
  return fetchInstalledApps();
}

export async function updateAppContainer(
  appId: string,
  onProgress: (event: StreamProgressEvent) => void,
): Promise<InstalledApp[]> {
  if (IS_MOCK_MODE) {
    const target = mockApps.find((a) => a.id === appId);
    onProgress({ step: 'pulling', message: `Pulling latest image for ${target?.name || appId}...` });
    await new Promise((r) => setTimeout(r, 650));
    onProgress({ step: 'recreating', message: 'Recreating container with latest image...' });
    await new Promise((r) => setTimeout(r, 550));
    const nowTs = new Date().toISOString();
    mockApps = mockApps.map((app) =>
      app.id === appId
        ? {
            ...app,
            status: 'running',
            uptime: 'Up just now (updated)',
            logs: [
              ...app.logs,
              `${nowTs} [INFO] Pulled latest ${app.image} digest`,
              `${nowTs} [INFO] Recreated ${app.name} via docker compose up -d`,
            ],
          }
        : app,
    );
    onProgress({ step: 'complete', message: 'Container updated and healthy.', done: true });
    return structuredClone(mockApps);
  }

  const last = await readNdjsonStream(
    `/api/apps/${encodeURIComponent(appId)}/update`,
    {},
    onProgress,
  );
  if (last?.step === 'error') {
    throw new Error(last.message || 'Container update failed.');
  }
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

const MOCK_IMAGE_METADATA: Array<{
  match: RegExp;
  ports: Array<{ port: number; protocol: 'tcp' | 'udp' }>;
  volumes: string[];
}> = [
  {
    match: /crafty/i,
    ports: [
      { port: 8443, protocol: 'tcp' },
      { port: 25565, protocol: 'tcp' },
      { port: 19132, protocol: 'udp' },
    ],
    volumes: [
      '/crafty/app/config',
      '/crafty/backups',
      '/crafty/import',
      '/crafty/logs',
      '/crafty/servers',
    ],
  },
  {
    match: /jellyfin/i,
    ports: [
      { port: 8096, protocol: 'tcp' },
      { port: 8920, protocol: 'tcp' },
    ],
    volumes: ['/config', '/cache', '/media'],
  },
  {
    match: /uptime-kuma/i,
    ports: [{ port: 3001, protocol: 'tcp' }],
    volumes: ['/app/data'],
  },
  {
    match: /portainer/i,
    ports: [
      { port: 9443, protocol: 'tcp' },
      { port: 9000, protocol: 'tcp' },
    ],
    volumes: ['/data'],
  },
  {
    match: /plex/i,
    ports: [{ port: 32400, protocol: 'tcp' }],
    volumes: ['/config', '/transcode', '/data'],
  },
  {
    match: /ollama/i,
    ports: [{ port: 11434, protocol: 'tcp' }],
    volumes: ['/root/.ollama'],
  },
  {
    match: /home-assistant/i,
    ports: [{ port: 8123, protocol: 'tcp' }],
    volumes: ['/config'],
  },
  {
    match: /sonarr/i,
    ports: [{ port: 8989, protocol: 'tcp' }],
    volumes: ['/config'],
  },
  {
    match: /radarr/i,
    ports: [{ port: 7878, protocol: 'tcp' }],
    volumes: ['/config'],
  },
  {
    match: /overseerr/i,
    ports: [{ port: 5055, protocol: 'tcp' }],
    volumes: ['/config'],
  },
  {
    match: /qbittorrent/i,
    ports: [
      { port: 8080, protocol: 'tcp' },
      { port: 6881, protocol: 'tcp' },
      { port: 6881, protocol: 'udp' },
    ],
    volumes: ['/config', '/downloads'],
  },
  {
    match: /vaultwarden/i,
    ports: [{ port: 80, protocol: 'tcp' }],
    volumes: ['/data'],
  },
  {
    match: /n8n/i,
    ports: [{ port: 5678, protocol: 'tcp' }],
    volumes: ['/home/node/.n8n'],
  },
  {
    match: /postgres/i,
    ports: [{ port: 5432, protocol: 'tcp' }],
    volumes: ['/var/lib/postgresql/data'],
  },
  {
    match: /redis/i,
    ports: [{ port: 6379, protocol: 'tcp' }],
    volumes: ['/data'],
  },
  {
    match: /filebrowser/i,
    ports: [{ port: 80, protocol: 'tcp' }],
    volumes: ['/srv', '/database'],
  },
  {
    match: /minecraft-server/i,
    ports: [{ port: 25565, protocol: 'tcp' }],
    volumes: ['/data'],
  },
  {
    match: /(^|\/)nginx(:|$)/i,
    ports: [{ port: 80, protocol: 'tcp' }],
    volumes: [],
  },
];

export async function inspectDockerImage(image: string): Promise<HubInspectResult> {
  const cleanImage = image.trim();
  if (!cleanImage) {
    return { image: '', exposedPorts: [], volumes: [], source: 'unavailable' };
  }

  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 260));
    const entry = MOCK_IMAGE_METADATA.find((m) => m.match.test(cleanImage));
    if (entry) {
      return {
        image: cleanImage,
        exposedPorts: entry.ports.map((p) => ({
          port: p.port,
          protocol: p.protocol,
          isHttpsLikely: isHttpsLikelyPort(p.port),
        })),
        volumes: entry.volumes,
        source: 'mock-registry',
      };
    }
    return {
      image: cleanImage,
      exposedPorts: [],
      volumes: [],
      source: 'unavailable',
    };
  }

  return apiFetch<HubInspectResult>(
    `/api/hub/inspect?image=${encodeURIComponent(cleanImage)}`,
  );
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
  uuid?: string,
): Promise<{ mountPoint: string; persistedInFstab?: boolean; uuid?: string }> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 300));
    const mountPoint = buildSafeMountPoint(label || device);
    const dev = mockDrives.blockDevices.find((b) => b.path === device);
    if (!dev) throw new Error(`Block device ${device} not found.`);
    const resolvedUuid = uuid || dev.uuid || '9f8e7d6c-5b4a-4321-8765-0123456789ab';
    dev.mountpoint = mountPoint;
    dev.uuid = resolvedUuid;
    dev.persistedInFstab = true;
    if (!mockDrives.mounted.some((m) => m.mount === mountPoint)) {
      mockDrives.mounted.push({
        fs: device,
        type: dev.fstype || 'ext4',
        mount: mountPoint,
        uuid: resolvedUuid,
        sizeBytes: dev.sizeBytes,
        usedBytes: Math.round(dev.sizeBytes * 0.14),
        availableBytes: Math.round(dev.sizeBytes * 0.86),
        usePercent: 14.0,
        protected: false,
        persistedInFstab: true,
      });
    }
    mockFs[mountPoint] = {
      name: mountPoint.split('/').pop() || 'drive',
      isDirectory: true,
      size: 0,
      modifiedAt: new Date().toISOString(),
      permissions: 'drwxr-xr-x',
    };
    return { mountPoint, uuid: resolvedUuid, persistedInFstab: true };
  }
  return apiFetch<{ mountPoint: string; persistedInFstab?: boolean; uuid?: string }>('/api/drives/mount', {
    method: 'POST',
    body: JSON.stringify({ device, label, uuid }),
  });
}

export async function formatAndMountDrive(
  payload: FormatDrivePayload,
): Promise<FormatDriveResponse> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 700));
    const safeLabel =
      (payload.label || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, payload.filesystem === 'xfs' ? 12 : payload.filesystem === 'ext4' ? 16 : 15) ||
      'data';
    const mountPoint = buildSafeMountPoint(safeLabel);
    const targetDev = payload.device.trim();
    const isWhole = /^\/dev\/(?:sd[a-z]+|nvme\d+n\d+)$/.test(targetDev);
    const parentDisk =
      payload.repartitionDisk && !isWhole
        ? targetDev.replace(/(p)?\d+$/, '')
        : targetDev;
    const partitionPath =
      payload.repartitionDisk || isWhole
        ? /^\/dev\/nvme/.test(parentDisk)
          ? `${parentDisk}p1`
          : `${parentDisk}1`
        : targetDev;

    const existing = mockDrives.blockDevices.find(
      (b) => b.path === targetDev || b.path === partitionPath,
    );
    if (!existing) {
      throw new Error(`Block device ${targetDev} not found.`);
    }
    if (/^\/dev\/sda3$/i.test(targetDev) || existing.mountpoint === '/' || existing.mountpoint?.startsWith('/boot')) {
      throw new Error(`Refusing to wipe protected system device ${targetDev}.`);
    }
    if (payload.confirmDevice.trim() !== (payload.repartitionDisk ? parentDisk : targetDev) && payload.confirmDevice.trim() !== targetDev) {
      throw new Error(`Confirmation must match "${payload.repartitionDisk ? parentDisk : targetDev}".`);
    }

    const oldMount = existing.mountpoint;
    if (oldMount) {
      mockDrives.mounted = mockDrives.mounted.filter((m) => m.mount !== oldMount);
    }
    existing.fstype = payload.filesystem;
    existing.label = safeLabel;
    existing.mountpoint = mountPoint;
    if (!mockDrives.mounted.some((m) => m.mount === mountPoint)) {
      mockDrives.mounted.push({
        fs: partitionPath,
        type: payload.filesystem,
        mount: mountPoint,
        sizeBytes: existing.sizeBytes,
        usedBytes: Math.round(existing.sizeBytes * 0.01),
        availableBytes: Math.round(existing.sizeBytes * 0.99),
        usePercent: 1.0,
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
    const steps: Array<{ step: string; message: string }> = [];
    if (oldMount) steps.push({ step: 'unmount', message: `Unmounted ${oldMount}.` });
    steps.push({ step: 'wipe', message: `Wiped filesystem signatures on ${payload.repartitionDisk ? parentDisk : targetDev}.` });
    if (payload.repartitionDisk || isWhole) {
      steps.push({ step: 'partition', message: `Created fresh GPT partition table on ${parentDisk}.` });
    }
    steps.push({ step: 'format', message: `Formatted ${partitionPath} as ${payload.filesystem} (label "${safeLabel}").` });
    steps.push({ step: 'mount', message: `Mounted ${partitionPath} at ${mountPoint}.` });
    return {
      ok: true,
      device: payload.repartitionDisk ? parentDisk : targetDev,
      partition: partitionPath,
      filesystem: payload.filesystem,
      label: safeLabel,
      mountPoint,
      steps,
    };
  }
  return apiFetch<FormatDriveResponse>('/api/drives/format', {
    method: 'POST',
    body: JSON.stringify(payload),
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
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'AetherOS',
        ...(inMemoryToken ? { Authorization: `Bearer ${inMemoryToken}` } : {}),
      },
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
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- SMB / Samba File Sharing ---
export async function fetchSmbShares(): Promise<SmbShareListResponse> {
  if (IS_MOCK_MODE) {
    return structuredClone(mockSharesState);
  }
  return apiFetch<SmbShareListResponse>('/api/shares');
}

export async function saveSmbShare(params: {
  shareName: string;
  folderPath: string;
  readOnly: boolean;
  guestOk: boolean;
  comment?: string;
  smbPassword?: string;
}): Promise<{ uncPath: string; state: SmbShareListResponse; firewallWarning?: string | null }> {
  const safeName = validateSmbShareName(params.shareName);
  const cleanPath = normalizePosixPath(params.folderPath);
  if (isCriticalSystemPath(cleanPath)) {
    throw new Error('Cannot share a protected OS system directory.');
  }

  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 380));
    const filtered = mockSharesState.shares.filter((s) => s.name !== safeName);
    filtered.push({
      name: safeName,
      path: cleanPath,
      readOnly: params.readOnly,
      guestOk: params.guestOk,
      comment: params.comment?.trim() || `AetherOS share (${safeName})`,
    });
    mockSharesState = {
      ...mockSharesState,
      installed: true,
      running: true,
      nmbdRunning: true,
      firewallAllowsSmb: true,
      hasSambaUser: Boolean(mockSharesState.hasSambaUser || params.smbPassword?.trim()),
      shares: filtered,
    };
    return {
      uncPath: `\\\\${mockSharesState.serverIp}\\${safeName}`,
      state: structuredClone(mockSharesState),
      firewallWarning: null,
    };
  }

  const res = await apiFetch<{
    uncPath: string;
    shares: SmbShareListResponse['shares'];
    state?: SmbShareListResponse;
    firewallWarning?: string | null;
  }>('/api/shares', {
    method: 'POST',
    body: JSON.stringify({
      shareName: safeName,
      folderPath: cleanPath,
      readOnly: params.readOnly,
      guestOk: params.guestOk,
      comment: params.comment,
      smbPassword: params.smbPassword,
    }),
  });
  const latest = res.state ?? (await fetchSmbShares());
  return {
    uncPath: res.uncPath,
    state: latest,
    firewallWarning: res.firewallWarning ?? null,
  };
}

export async function repairSmbShares(): Promise<{
  repairedShares: number;
  firewallWarning: string | null;
  state: SmbShareListResponse;
}> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 360));
    mockSharesState = {
      ...mockSharesState,
      installed: true,
      running: true,
      nmbdRunning: true,
      firewallAllowsSmb: true,
    };
    return {
      repairedShares: mockSharesState.shares.length,
      firewallWarning: null,
      state: structuredClone(mockSharesState),
    };
  }
  const res = await apiFetch<{
    repairedShares: number;
    firewallWarning?: string | null;
    state: SmbShareListResponse;
  }>('/api/shares/repair', {
    method: 'POST',
  });
  return {
    repairedShares: res.repairedShares,
    firewallWarning: res.firewallWarning ?? null,
    state: res.state,
  };
}

export async function deleteSmbShare(name: string): Promise<SmbShareListResponse> {
  const safeName = validateSmbShareName(name);
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 200));
    mockSharesState = {
      ...mockSharesState,
      shares: mockSharesState.shares.filter((s) => s.name !== safeName),
    };
    return structuredClone(mockSharesState);
  }
  await apiFetch(`/api/shares/${encodeURIComponent(safeName)}`, { method: 'DELETE' });
  return fetchSmbShares();
}

// --- GitHub Auto-Update, Release Notes & Self-Updater ---
export async function fetchWhatsNewState(): Promise<WhatsNewState> {
  if (IS_MOCK_MODE) {
    return getMockWhatsNewState();
  }
  return apiFetch<WhatsNewState>('/api/system/whats-new');
}

export async function acknowledgeWhatsNew(version?: string): Promise<WhatsNewState> {
  const targetVersion = version || CURRENT_APP_VERSION;
  if (IS_MOCK_MODE) {
    mockJustUpdated = false;
    try {
      window.localStorage.setItem(LAST_SEEN_VERSION_KEY, targetVersion);
    } catch {
      // Ignore storage access errors
    }
    return getMockWhatsNewState();
  }
  return apiFetch<WhatsNewState>('/api/system/whats-new/ack', {
    method: 'POST',
    body: JSON.stringify({ version: targetVersion }),
  });
}

export async function fetchSystemVersion(repoOverride?: string): Promise<SystemVersionInfo> {
  if (IS_MOCK_MODE) {
    const repo = repoOverride ? normalizeGithubRepo(repoOverride) : mockSettings.updates.githubRepo;
    const isUpToDate = mockCommitSha === MOCK_LATEST_SHA;
    const whatsNew = getMockWhatsNewState();
    return {
      configured: Boolean(repo),
      repo,
      branch: mockSettings.updates.githubBranch || 'main',
      currentCommit: mockCommitSha,
      latestCommit: MOCK_LATEST_SHA,
      latestMessage: isUpToDate
        ? 'AetherOS is running the latest main commit'
        : 'fix(storage,gpu): persistent UUID mounts, dracut repair & SMB guard (v1.6.3)',
      latestDate: '2026-12-21T16:00:00Z',
      updateAvailable: Boolean(repo) && !isUpToDate,
      ...whatsNew,
    };
  }
  const qs = repoOverride ? `?repo=${encodeURIComponent(repoOverride)}` : '';
  return apiFetch<SystemVersionInfo>(`/api/system/version${qs}`);
}

export async function runSystemUpdate(
  onProgress: (event: StreamProgressEvent) => void,
  params?: { repo?: string; branch?: string },
): Promise<StreamProgressEvent | null> {
  if (IS_MOCK_MODE) {
    const steps: StreamProgressEvent[] = [
      { step: 'pulling', message: 'Pulling latest changes from GitHub...' },
      { step: 'installing', message: 'Installing dependencies...' },
      { step: 'building', message: 'Rebuilding UI...' },
      {
        step: 'restarting',
        message: 'Restarting AetherOS...',
        done: true,
        newCommit: MOCK_LATEST_SHA,
      },
    ];
    let last: StreamProgressEvent | null = null;
    for (const step of steps) {
      await new Promise((r) => setTimeout(r, 650));
      last = step;
      onProgress(step);
    }
    mockCommitSha = MOCK_LATEST_SHA;
    mockPreviousVersion = '1.5.3';
    mockJustUpdated = true;
    mockUpdatedAt = new Date().toISOString();
    return last;
  }

  return readNdjsonStream('/api/system/update', params || {}, onProgress);
}

export async function pollHealthUntilReady(
  timeoutMs = 60000,
  previousBootId?: string,
): Promise<boolean> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 450));
    return true;
  }
  const deadline = Date.now() + timeoutMs;
  let sawOffline = false;
  while (Date.now() < deadline) {
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as { bootId?: string } | null;
        if (previousBootId) {
          if (data?.bootId && data.bootId !== previousBootId) return true;
        } else if (sawOffline) {
          return true;
        }
      } else {
        sawOffline = true;
      }
    } catch {
      sawOffline = true;
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  return false;
}

// --- Full System Settings ---
export async function fetchSystemSettings(): Promise<SystemSettingsData> {
  if (IS_MOCK_MODE) {
    return structuredClone(mockSettings);
  }
  return apiFetch<SystemSettingsData>('/api/settings');
}

export async function saveGeneralSettings(params: {
  hostname: string;
  timezone: string;
  port: number;
  accentKey: MaterialAccentKey;
  uiStyle?: UiStyleKey;
  animationsEnabled?: boolean;
}): Promise<{ hostname: string; port: number; requiresRestart: boolean }> {
  const safeHostname = validateHostname(params.hostname);
  const safeTimezone = validateTimezone(params.timezone);
  const portNum = Number(params.port);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    throw new Error('Port must be between 1 and 65535.');
  }

  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 250));
    const requiresRestart = portNum !== mockSettings.general.port;
    mockSettings = {
      ...mockSettings,
      general: {
        ...mockSettings.general,
        hostname: safeHostname,
        timezone: safeTimezone,
        port: portNum,
        accentKey: params.accentKey,
        uiStyle: params.uiStyle || mockSettings.general.uiStyle || 'liquid-glass',
        animationsEnabled:
          typeof params.animationsEnabled === 'boolean'
            ? params.animationsEnabled
            : mockSettings.general.animationsEnabled !== false,
      },
    };
    mockStats = { ...mockStats, hostname: safeHostname };
    return { hostname: safeHostname, port: portNum, requiresRestart };
  }

  return apiFetch<{ hostname: string; port: number; requiresRestart: boolean }>(
    '/api/settings/general',
    {
      method: 'POST',
      body: JSON.stringify({
        hostname: safeHostname,
        timezone: safeTimezone,
        port: portNum,
        accentKey: params.accentKey,
        uiStyle: params.uiStyle,
        animationsEnabled: params.animationsEnabled,
      }),
    },
  );
}

export async function saveAppearanceAccent(accentKey: MaterialAccentKey): Promise<void> {
  if (IS_MOCK_MODE) {
    mockSettings = {
      ...mockSettings,
      general: { ...mockSettings.general, accentKey },
    };
    return;
  }
  await apiFetch('/api/settings/appearance', {
    method: 'POST',
    body: JSON.stringify({ accentKey }),
  });
}

export async function saveAppearanceUiStyle(uiStyle: UiStyleKey): Promise<void> {
  if (IS_MOCK_MODE) {
    mockSettings = {
      ...mockSettings,
      general: { ...mockSettings.general, uiStyle },
    };
    return;
  }
  await apiFetch('/api/settings/appearance', {
    method: 'POST',
    body: JSON.stringify({ uiStyle }),
  });
}

export async function saveAppearanceAnimations(animationsEnabled: boolean): Promise<void> {
  if (IS_MOCK_MODE) {
    mockSettings = {
      ...mockSettings,
      general: { ...mockSettings.general, animationsEnabled },
    };
    return;
  }
  await apiFetch('/api/settings/appearance', {
    method: 'POST',
    body: JSON.stringify({ animationsEnabled }),
  });
}

export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string,
): Promise<string> {
  if (newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters.');
  }
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 300));
    inMemoryToken = 'preview-session-rotated';
    return 'Preview Mode: Admin password rotated and older tokens invalidated.';
  }
  const res = await apiFetch<{ ok: boolean; token: string; message: string }>(
    '/api/settings/password',
    {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    },
  );
  inMemoryToken = res.token;
  return res.message;
}

export async function saveSecuritySettings(autoLockMinutes: number): Promise<number> {
  const clean = Math.max(0, Math.min(1440, Math.round(Number(autoLockMinutes) || 0)));
  if (IS_MOCK_MODE) {
    mockSettings = {
      ...mockSettings,
      security: { ...mockSettings.security, autoLockMinutes: clean },
    };
    return clean;
  }
  const res = await apiFetch<{ autoLockMinutes: number }>('/api/settings/security', {
    method: 'POST',
    body: JSON.stringify({ autoLockMinutes: clean }),
  });
  return res.autoLockMinutes;
}

export async function saveGpuDefaults(defaultGpuForNewApps: boolean): Promise<boolean> {
  if (IS_MOCK_MODE) {
    mockSettings = {
      ...mockSettings,
      gpuDefaults: { defaultGpuForNewApps },
    };
    return defaultGpuForNewApps;
  }
  const res = await apiFetch<{ defaultGpuForNewApps: boolean }>('/api/settings/gpu', {
    method: 'POST',
    body: JSON.stringify({ defaultGpuForNewApps }),
  });
  return res.defaultGpuForNewApps;
}

export async function saveUpdateSettings(
  githubRepo: string,
  githubBranch: string,
): Promise<{ githubRepo: string; githubBranch: string }> {
  const repo = githubRepo.trim() ? normalizeGithubRepo(githubRepo) : '';
  const branch = githubBranch.trim() || 'main';
  if (IS_MOCK_MODE) {
    mockSettings = {
      ...mockSettings,
      updates: { githubRepo: repo, githubBranch: branch },
    };
    return { githubRepo: repo, githubBranch: branch };
  }
  return apiFetch<{ githubRepo: string; githubBranch: string }>('/api/settings/updates', {
    method: 'POST',
    body: JSON.stringify({ githubRepo: repo, githubBranch: branch }),
  });
}

// --- Network & Firewall ---
export async function fetchNetworkAndFirewall(): Promise<NetworkFirewallData> {
  if (IS_MOCK_MODE) {
    return structuredClone(mockNetworkData);
  }
  return apiFetch<NetworkFirewallData>('/api/settings/network');
}

function isSimpleValidIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^(?:0|[1-9]\d{0,2})$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

export async function applyNetworkIpConfig(
  payload: ApplyNetworkIpPayload,
): Promise<ApplyNetworkIpResponse> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 280));
    const idx = mockNetworkData.interfaces.findIndex((i) => i.iface === payload.iface);
    if (idx === -1) {
      throw new Error(`Network interface "${payload.iface}" was not found.`);
    }
    const existing = mockNetworkData.interfaces[idx];
    if (payload.mode === 'static') {
      const addr = (payload.address || '').trim();
      const gw = (payload.gateway || '').trim();
      const prefix = Number(payload.prefixLength ?? 24);
      if (!isSimpleValidIpv4(addr)) throw new Error('Enter a valid IPv4 address.');
      if (!isSimpleValidIpv4(gw)) throw new Error('Enter a valid default gateway IPv4 address.');
      if (addr === gw) throw new Error('IPv4 address and default gateway cannot match.');
      const dnsList = (payload.dnsServers || []).map((d) => d.trim()).filter(Boolean);
      if (dnsList.some((d) => !isSimpleValidIpv4(d))) {
        throw new Error('All DNS servers must be valid IPv4 addresses.');
      }
      const ipChanged = existing.ip4 !== addr;
      const port = mockSettings.general.port || 8080;
      const redirectUrl = `http://${addr}:${port}`;
      mockNetworkData.interfaces[idx] = {
        ...existing,
        mode: 'static',
        ip4: addr,
        prefixLength: prefix,
        gateway: gw,
        dnsServers: dnsList,
        netplanManaged: true,
      };
      if (dnsList.length > 0) {
        mockNetworkData.dnsServers = dnsList;
      }
      mockStats.ipAddress = addr;
      return {
        ok: true,
        config: {
          iface: payload.iface,
          mode: 'static',
          address: addr,
          prefixLength: prefix,
          gateway: gw,
          dnsServers: dnsList,
        },
        ipChanged,
        redirectUrl,
        message: ipChanged
          ? `Static IP ${addr}/${prefix} saved (preview mode). On Ubuntu Server, reconnect at ${redirectUrl}.`
          : `Static IP ${addr}/${prefix} updated on ${payload.iface} (preview mode).`,
      };
    }

    mockNetworkData.interfaces[idx] = {
      ...existing,
      mode: 'dhcp',
      netplanManaged: true,
    };
    return {
      ok: true,
      config: {
        iface: payload.iface,
        mode: 'dhcp',
        address: existing.ip4,
        prefixLength: existing.prefixLength || 24,
        gateway: existing.gateway || '192.168.1.1',
        dnsServers: existing.dnsServers || [],
      },
      ipChanged: false,
      redirectUrl: '',
      message: `Switched ${payload.iface} to DHCP (automatic IP) (preview mode).`,
    };
  }

  return apiFetch<ApplyNetworkIpResponse>('/api/settings/network/ip', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function mutateUfwRule(params: {
  action: 'enable' | 'disable' | 'allow' | 'delete';
  portSpec?: string;
  ruleNum?: number;
}): Promise<NetworkFirewallData['ufw']> {
  if (params.action === 'allow') {
    validateUfwPortSpec(params.portSpec || '');
  }
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 250));
    if (params.action === 'enable') {
      mockNetworkData.ufw.active = true;
    } else if (params.action === 'disable') {
      mockNetworkData.ufw.active = false;
    } else if (params.action === 'allow') {
      const safeSpec = validateUfwPortSpec(params.portSpec || '');
      const to = safeSpec.includes('/') ? safeSpec : `${safeSpec}/tcp`;
      const nextNum =
        mockNetworkData.ufw.rules.reduce((max, r) => Math.max(max, r.num), 0) + 1;
      if (!mockNetworkData.ufw.rules.some((r) => r.to === to)) {
        mockNetworkData.ufw.rules.push({
          num: nextNum,
          to,
          action: 'ALLOW IN',
          from: 'Anywhere',
        });
      }
    } else if (params.action === 'delete' && params.ruleNum) {
      mockNetworkData.ufw.rules = mockNetworkData.ufw.rules
        .filter((r) => r.num !== params.ruleNum)
        .map((r, idx) => ({ ...r, num: idx + 1 }));
    }
    return structuredClone(mockNetworkData.ufw);
  }

  const res = await apiFetch<{ ufw: NetworkFirewallData['ufw'] }>('/api/settings/ufw', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  return res.ufw;
}

// --- Cloudflare Tunnel ---
export async function fetchTunnelStatus(): Promise<CloudflareTunnelStatus> {
  if (IS_MOCK_MODE) {
    return structuredClone(mockTunnelStatus);
  }
  return apiFetch<CloudflareTunnelStatus>('/api/settings/tunnel');
}

export async function connectCloudflareTunnel(token: string): Promise<CloudflareTunnelStatus> {
  const clean = extractCloudflareTunnelToken(token);
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 550));
    const now = new Date().toISOString();
    mockTunnelStatus = {
      status: 'connected',
      containerId: 'cf-94f8a21bc042',
      uptime: `Started ${now}`,
      logs: [
        `${now} INF Starting tunnel tunnelID=7e4f29a1-c842-48ab-910b`,
        `${now} INF Connection registered connIndex=0 location=SJC02`,
        `${now} INF Connection registered connIndex=1 location=LAX04`,
        `${now} INF Forwarding ingress traffic to http://localhost:8080`,
      ],
    };
    return structuredClone(mockTunnelStatus);
  }
  const res = await apiFetch<Partial<CloudflareTunnelStatus>>('/api/settings/tunnel/connect', {
    method: 'POST',
    body: JSON.stringify({ token: clean }),
  });
  if (res.status && Array.isArray(res.logs)) {
    return {
      status: res.status,
      containerId: res.containerId || '',
      uptime: res.uptime || '',
      logs: res.logs,
    };
  }
  return fetchTunnelStatus();
}

export async function disconnectCloudflareTunnel(): Promise<CloudflareTunnelStatus> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 300));
    mockTunnelStatus = {
      status: 'disconnected',
      containerId: '',
      uptime: '',
      logs: [],
    };
    return structuredClone(mockTunnelStatus);
  }
  await apiFetch('/api/settings/tunnel/disconnect', { method: 'POST' });
  return fetchTunnelStatus();
}

// --- Docker Prune & Backups ---
export async function pruneDockerSystem(): Promise<{ reclaimed: string; output: string }> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 550));
    return {
      reclaimed: '2.48 GB',
      output: 'Deleted unused build cache and dangling layers. Total reclaimed space: 2.48GB',
    };
  }
  return apiFetch<{ reclaimed: string; output: string }>('/api/system/docker-prune', {
    method: 'POST',
  });
}

export async function fetchBackups(): Promise<{ backupDir: string; backups: BackupEntry[] }> {
  if (IS_MOCK_MODE) {
    return {
      backupDir: mockSettings.backups.backupDir,
      backups: structuredClone(mockBackups),
    };
  }
  return apiFetch<{ backupDir: string; backups: BackupEntry[] }>('/api/backups');
}

export async function saveBackupDir(backupDir: string): Promise<string> {
  const clean = normalizePosixPath(backupDir);
  if (isCriticalSystemPath(clean)) {
    throw new Error('Cannot store backups inside a protected OS system directory.');
  }
  if (IS_MOCK_MODE) {
    mockSettings = {
      ...mockSettings,
      backups: { backupDir: clean },
    };
    return clean;
  }
  const res = await apiFetch<{ backupDir: string }>('/api/settings/backups', {
    method: 'POST',
    body: JSON.stringify({ backupDir: clean }),
  });
  return res.backupDir;
}

export async function createAppBackup(slug: string): Promise<BackupEntry> {
  const safeSlug = sanitizeAppSlug(slug);
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 500));
    const now = new Date();
    const stamp = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(
      now.getUTCDate(),
    ).padStart(2, '0')}-${String(now.getUTCHours()).padStart(2, '0')}${String(
      now.getUTCMinutes(),
    ).padStart(2, '0')}${String(now.getUTCSeconds()).padStart(2, '0')}`;
    const filename = `${safeSlug}-${stamp}.tar.gz`;
    const entry: BackupEntry = {
      filename,
      appSlug: safeSlug,
      sizeBytes: 96_420_000 + Math.round(Math.random() * 80_000_000),
      createdAt: now.toISOString(),
      path: `${mockSettings.backups.backupDir}/${filename}`,
    };
    mockBackups = [entry, ...mockBackups];
    return entry;
  }
  const res = await apiFetch<{ backup: BackupEntry }>('/api/backups/create', {
    method: 'POST',
    body: JSON.stringify({ slug: safeSlug }),
  });
  return res.backup;
}

export async function restoreAppBackup(filename: string): Promise<string> {
  const safeName = validateSingleFileName(filename);
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 500));
    return safeName.replace(/-\d{8}-\d{6}\.tar\.gz$/, '').replace(/\.tar\.gz$/, '');
  }
  const res = await apiFetch<{ restoredApp: string }>('/api/backups/restore', {
    method: 'POST',
    body: JSON.stringify({ filename: safeName }),
  });
  return res.restoredApp;
}

export async function deleteAppBackup(filename: string): Promise<void> {
  const safeName = validateSingleFileName(filename);
  if (IS_MOCK_MODE) {
    mockBackups = mockBackups.filter((b) => b.filename !== safeName);
    return;
  }
  await apiFetch(`/api/backups/${encodeURIComponent(safeName)}`, { method: 'DELETE' });
}

export async function downloadAppBackup(filename: string): Promise<void> {
  const safeName = validateSingleFileName(filename);
  let blob: Blob;
  if (IS_MOCK_MODE) {
    blob = new Blob([`AetherOS simulated archive: ${safeName}\n`], {
      type: 'application/gzip',
    });
  } else {
    const res = await fetch(`/api/backups/${encodeURIComponent(safeName)}/download`, {
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'AetherOS',
        ...(inMemoryToken ? { Authorization: `Bearer ${inMemoryToken}` } : {}),
      },
    });
    if (!res.ok) throw new Error(`Backup download failed (${res.status})`);
    blob = await res.blob();
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- Power & Service Control ---
export async function triggerSystemAction(
  action: 'reboot' | 'shutdown' | 'restart-service',
): Promise<{ ok: boolean; message: string }> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 400));
    return {
      ok: true,
      message:
        action === 'reboot'
          ? 'Preview Mode: Simulated host reboot signal sent to systemctl.'
          : action === 'shutdown'
            ? 'Preview Mode: Simulated host poweroff signal sent to systemctl.'
            : 'Preview Mode: Simulated AetherOS service restart completed.',
    };
  }
  return apiFetch<{ ok: boolean; message: string }>(`/api/system/${action}`, {
    method: 'POST',
  });
}

export function getCatalogTemplates(): AppCatalogTemplate[] {
  return APP_CATALOG;
}

// --- Paired Mobile Devices & QR Pairing ---
const MOCK_SERVER_ID = '9a1c3f80-4f7c-4d2e-9b14-7a6e0f1e1600';

let mockPairedDevices: PairedDevice[] = [
  {
    id: 'dev-sample-iphone',
    name: 'iPhone 16 Pro',
    scope: 'admin',
    createdAt: '2026-12-18T14:20:00Z',
    lastUsedAt: '2026-12-20T09:42:00Z',
  },
];

function validateMockPairingUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid pairing URL: ${trimmed}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Pairing URL must start with http:// or https://');
  }
  return trimmed.replace(/\/+$/, '');
}

function generateMockDeviceToken(): string {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `aether_dev_${hex}`;
}

export async function fetchPairedDevices(): Promise<PairedDevicesResponse> {
  if (IS_MOCK_MODE) {
    return {
      devices: structuredClone(mockPairedDevices),
      suggestedLocalUrl: `http://${mockStats.ipAddress}:${mockSettings.general.port || 8080}`,
      hostname: mockStats.hostname,
      serverId: MOCK_SERVER_ID,
      version: CURRENT_APP_VERSION,
    };
  }
  return apiFetch<PairedDevicesResponse>('/api/auth/devices');
}

export async function createPairedDevice(params: {
  name: string;
  localUrl?: string;
  remoteUrl?: string;
  scope?: DeviceTokenScope;
}): Promise<CreatePairedDeviceResponse> {
  const cleanName = params.name.trim().replace(/[^\w\s().-]/g, '').slice(0, 60);
  if (!cleanName) {
    throw new Error('Enter a device name (e.g., iPhone 16 or Pixel 9).');
  }
  const cleanLocal = validateMockPairingUrl(params.localUrl || '');
  const cleanRemote = validateMockPairingUrl(params.remoteUrl || '');
  const safeScope: DeviceTokenScope = params.scope === 'readonly' ? 'readonly' : 'admin';

  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 240));
    const token = generateMockDeviceToken();
    const device: PairedDevice = {
      id: `dev-${Math.random().toString(16).slice(2, 10)}`,
      name: cleanName,
      scope: safeScope,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    };
    mockPairedDevices = [device, ...mockPairedDevices];
    const fallbackLocal =
      cleanLocal || `http://${mockStats.ipAddress}:${mockSettings.general.port || 8080}`;
    return {
      ...device,
      token,
      pairingPayload: {
        serverUrl: cleanRemote || fallbackLocal,
        localUrl: fallbackLocal,
        remoteUrl: cleanRemote,
        token,
        name: mockStats.hostname,
        serverId: MOCK_SERVER_ID,
        version: CURRENT_APP_VERSION,
      },
    };
  }

  return apiFetch<CreatePairedDeviceResponse>('/api/auth/devices', {
    method: 'POST',
    body: JSON.stringify({
      name: cleanName,
      localUrl: cleanLocal,
      remoteUrl: cleanRemote,
      scope: safeScope,
    }),
  });
}

export async function revokePairedDevice(id: string): Promise<void> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 180));
    mockPairedDevices = mockPairedDevices.filter((d) => d.id !== id);
    return;
  }
  await apiFetch(`/api/auth/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchAuthMe(): Promise<AuthMeResponse> {
  if (IS_MOCK_MODE) {
    return {
      type: 'session',
      scope: 'admin',
      serverId: MOCK_SERVER_ID,
      hostname: mockStats.hostname,
      version: CURRENT_APP_VERSION,
    };
  }
  return apiFetch<AuthMeResponse>('/api/auth/me');
}

export async function fetchMobileSummary(): Promise<MobileSummaryResponse> {
  if (IS_MOCK_MODE) {
    let runningApps = 0;
    let stoppedApps = 0;
    for (const appItem of mockApps) {
      if (appItem.status === 'running') runningApps += 1;
      else stoppedApps += 1;
    }
    return {
      hostname: mockStats.hostname,
      version: CURRENT_APP_VERSION,
      serverId: MOCK_SERVER_ID,
      uptimeSeconds: mockStats.uptimeSeconds,
      cpuPercent: mockStats.cpu.loadPercent,
      cpuTempC: mockStats.cpu.temperatureC,
      memoryPercent: mockStats.memory.percent,
      storagePercent: mockStats.storage.percent,
      gpu: {
        available: mockStats.gpu.available,
        vendor: mockStats.gpu.vendor,
        model: mockStats.gpu.model,
        utilizationPercent: mockStats.gpu.utilizationPercent,
        temperatureC: mockStats.gpu.temperatureC,
        vramUsedMb: mockStats.gpu.vramUsedMb,
        vramTotalMb: mockStats.gpu.vramTotalMb,
      },
      runningApps,
      stoppedApps,
      updateAvailable: false,
    };
  }
  return apiFetch<MobileSummaryResponse>('/api/mobile/summary');
}

// --- Push / Mobile Alert Webhooks ---
let mockNotifications: NotificationSettingsData = {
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
    gpuTempC: 83,
    diskUsedPercent: 90,
  },
  history: [],
};

function validateMockWebhookUrl(raw: string, allowPrivateLan: boolean): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Enter a valid webhook URL (http:// or https://).');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Webhook URL must use http:// or https://.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host.startsWith('169.254.') ||
    host === '0.0.0.0'
  ) {
    throw new Error('Blocked unsafe metadata endpoint URL.');
  }
  const isPrivateHost =
    host === 'localhost' ||
    host === '::1' ||
    host.endsWith('.local') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
  if (isPrivateHost && !allowPrivateLan) {
    throw new Error(
      'Private or loopback webhook addresses are blocked by default. Enable "Allow Private LAN / Local ntfy" if this is your local server.',
    );
  }
  return parsed.toString();
}

export async function fetchNotificationSettings(): Promise<NotificationSettingsData> {
  if (IS_MOCK_MODE) {
    return structuredClone(mockNotifications);
  }
  return apiFetch<NotificationSettingsData>('/api/notifications');
}

export async function updateNotificationSettings(patch: {
  enabled?: boolean;
  events?: Partial<Record<AlertEventKey, boolean>>;
  thresholds?: Partial<NotificationSettingsData['thresholds']>;
}): Promise<NotificationSettingsData> {
  if (IS_MOCK_MODE) {
    mockNotifications = {
      ...mockNotifications,
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : mockNotifications.enabled,
      events: {
        ...mockNotifications.events,
        ...(patch.events || {}),
      },
      thresholds: {
        ...mockNotifications.thresholds,
        ...(patch.thresholds || {}),
      },
    };
    return structuredClone(mockNotifications);
  }
  return apiFetch<NotificationSettingsData>('/api/notifications', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function addNotificationEndpoint(params: {
  name: string;
  url: string;
  format: 'json' | 'ntfy';
  allowPrivateLan: boolean;
}): Promise<NotificationSettingsData> {
  const safeUrl = validateMockWebhookUrl(params.url, params.allowPrivateLan);
  const cleanName = params.name.trim().slice(0, 60) || 'Mobile Push Endpoint';
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 200));
    const entry: NotificationEndpoint = {
      id: `ep-${Math.random().toString(16).slice(2, 10)}`,
      name: cleanName,
      url: safeUrl,
      format: params.format,
      allowPrivateLan: params.allowPrivateLan,
      createdAt: new Date().toISOString(),
    };
    mockNotifications = {
      ...mockNotifications,
      endpoints: [entry, ...mockNotifications.endpoints].slice(0, 20),
    };
    return structuredClone(mockNotifications);
  }
  return apiFetch<NotificationSettingsData>('/api/notifications/endpoints', {
    method: 'POST',
    body: JSON.stringify({
      name: cleanName,
      url: safeUrl,
      format: params.format,
      allowPrivateLan: params.allowPrivateLan,
    }),
  });
}

export async function removeNotificationEndpoint(id: string): Promise<NotificationSettingsData> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 150));
    mockNotifications = {
      ...mockNotifications,
      endpoints: mockNotifications.endpoints.filter((e) => e.id !== id),
    };
    return structuredClone(mockNotifications);
  }
  return apiFetch<NotificationSettingsData>(
    `/api/notifications/endpoints/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}

export async function sendTestNotification(): Promise<{
  sent: number;
  failed: number;
  settings: NotificationSettingsData;
}> {
  if (IS_MOCK_MODE) {
    await new Promise((r) => setTimeout(r, 320));
    if (mockNotifications.endpoints.length === 0) {
      throw new Error('Register at least one push webhook endpoint first.');
    }
    const count = mockNotifications.endpoints.length;
    mockNotifications = {
      ...mockNotifications,
      history: [
        {
          id: `alt-${Math.random().toString(16).slice(2, 10)}`,
          event: 'test',
          title: 'AetherOS Test Alert',
          message: `Connected to ${mockStats.hostname} (v${CURRENT_APP_VERSION}) — mobile notifications are working (preview mode).`,
          severity: 'info' as const,
          timestamp: new Date().toISOString(),
          delivered: count,
          failed: 0,
        },
        ...mockNotifications.history,
      ].slice(0, 25),
    };
    return {
      sent: count,
      failed: 0,
      settings: structuredClone(mockNotifications),
    };
  }
  return apiFetch<{
    sent: number;
    failed: number;
    settings: NotificationSettingsData;
  }>('/api/notifications/test', { method: 'POST' });
}

export async function fetchAppFolders(): Promise<AppFolder[]> {
  if (IS_MOCK_MODE) {
    const { loadFoldersFromStorage } = await import('../utils/appFolders');
    return loadFoldersFromStorage();
  }
  const res = await apiFetch<{ folders: AppFolder[] }>('/api/settings/folders');
  const { normalizeFolders, saveFoldersToStorage } = await import('../utils/appFolders');
  const normalized = normalizeFolders(res.folders);
  saveFoldersToStorage(normalized);
  return normalized;
}

export async function saveAppFolders(folders: AppFolder[]): Promise<AppFolder[]> {
  const { normalizeFolders, saveFoldersToStorage } = await import('../utils/appFolders');
  const normalized = normalizeFolders(folders);
  saveFoldersToStorage(normalized);
  if (IS_MOCK_MODE) {
    return normalized;
  }
  const res = await apiFetch<{ ok: boolean; folders: AppFolder[] }>('/api/settings/folders', {
    method: 'PUT',
    body: JSON.stringify({ folders: normalized }),
  });
  const saved = normalizeFolders(res.folders);
  saveFoldersToStorage(saved);
  return saved;
}
