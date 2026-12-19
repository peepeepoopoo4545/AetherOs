import { AppCatalogTemplate, InstalledApp, SystemStats } from '../types/serverOs';
import { applyGpuPassthrough } from '../utils/composeGpu';
import { AI_AND_CLOUD_APPS } from './catalog/aiAndCloud';
import { INFRA_AND_GAMES_APPS } from './catalog/infraAndGames';
import { MEDIA_AND_ARR_APPS } from './catalog/mediaAndArr';
import { APP_STACKS_BASE_DIR, CURATED_CATEGORIES } from './catalog/types';

export { APP_DATA_BASE_DIR, APP_STACKS_BASE_DIR, CURATED_CATEGORIES } from './catalog/types';

export const APP_CATALOG: AppCatalogTemplate[] = [
  ...MEDIA_AND_ARR_APPS,
  ...AI_AND_CLOUD_APPS,
  ...INFRA_AND_GAMES_APPS,
];

function getCatalogById(id: string): AppCatalogTemplate {
  const found = APP_CATALOG.find((app) => app.id === id);
  if (!found) {
    throw new Error(`Catalog entry "${id}" not found.`);
  }
  return found;
}

export const INITIAL_MOCK_STATS: SystemStats = {
  hostname: 'aether-node-01',
  osName: 'Ubuntu 24.04.1 LTS',
  ipAddress: '192.168.1.42',
  uptimeSeconds: 14 * 86400 + 7 * 3600 + 18 * 60,
  timestamp: new Date().toISOString(),
  cpu: {
    model: 'AMD Ryzen 9 7900 12-Core',
    cores: 24,
    loadPercent: 28.4,
    temperatureC: 51,
    history: [21, 24, 29, 26, 31, 27, 25, 32, 30, 28, 26, 28.4],
  },
  memory: {
    usedGb: 24.8,
    totalGb: 64.0,
    percent: 38.8,
    cachedGb: 11.4,
  },
  storage: {
    poolName: 'ZFS Pool Alpha',
    mountPoint: '/mnt/pool',
    usedTb: 7.42,
    totalTb: 16.0,
    percent: 46.4,
    filesystem: 'zfs',
  },
  network: {
    iface: 'enp5s0',
    rxMbps: 18.4,
    txMbps: 4.2,
    rxTotalGb: 412.6,
    txTotalGb: 128.9,
  },
  gpu: {
    available: true,
    vendor: 'nvidia',
    model: 'NVIDIA GeForce RTX 4070',
    utilizationPercent: 42,
    vramUsedMb: 5120,
    vramTotalMb: 12288,
    temperatureC: 54,
    driverVersion: '560.35.03',
    hasNvidia: true,
    hasDri: true,
    driDevices: ['card0', 'renderD128'],
  },
};

function buildInitialApp(
  template: AppCatalogTemplate,
  overrides: Partial<InstalledApp>,
): InstalledApp {
  const gpuEnabled = overrides.gpuEnabled ?? template.defaultGpuEnabled;
  const protocol = template.defaultProtocol === 'https' ? 'https' : 'http';
  const composeYaml = applyGpuPassthrough(template.composeYaml, gpuEnabled, {
    hasNvidia: true,
    hasDri: true,
  });

  return {
    id: overrides.id || `${template.slug}-ctr-01`,
    slug: template.slug,
    name: template.name,
    image: template.image,
    category: template.category,
    icon: template.icon,
    description: template.description,
    status: overrides.status ?? 'running',
    gpuEnabled,
    gpuMode: gpuEnabled ? 'both' : 'none',
    webPort: template.webPort,
    webUrl: template.webPort ? `${protocol}://192.168.1.42:${template.webPort}` : null,
    override:
      protocol === 'https'
        ? { protocol: 'https', primaryPort: template.webPort, customUrl: '' }
        : overrides.override,
    uptime: overrides.uptime ?? 'Up 14 days',
    cpuPercent: overrides.cpuPercent ?? 2.4,
    memoryMb: overrides.memoryMb ?? 512,
    ports: template.ports,
    env: template.env,
    composeYaml,
    composePath: `${APP_STACKS_BASE_DIR}/${template.slug}/docker-compose.yml`,
    logs: overrides.logs ?? [],
  };
}

export const INITIAL_MOCK_APPS: InstalledApp[] = [
  buildInitialApp(getCatalogById('jellyfin'), {
    id: 'a7f21c8e9012',
    gpuEnabled: true,
    status: 'running',
    uptime: 'Up 14 days',
    cpuPercent: 6.8,
    memoryMb: 1420,
    logs: [
      '2026-12-17T22:58:02Z [INF] Jellyfin.Server: Core server initialized (NVENC hardware acceleration active)',
      '2026-12-17T22:59:14Z [INF] MediaBrowser.MediaEncoding: FFmpeg probing /dev/dri/renderD128 & CUDA device 0',
      '2026-12-17T23:01:40Z [INF] Emby.Server.Implementations.Session: Playback started on Living Room TV (4K HEVC -> H264 NVENC)',
      '2026-12-17T23:04:11Z [INF] MediaBrowser.Api: Transcode segment 42 delivered in 18ms',
    ],
  }),
  buildInitialApp(getCatalogById('localai'), {
    id: 'b9d40e1a4421',
    gpuEnabled: true,
    status: 'running',
    uptime: 'Up 9 days',
    cpuPercent: 11.2,
    memoryMb: 4860,
    logs: [
      '2026-12-17T22:50:00Z [INFO] localai: CUDA 12.4 runtime bound to NVIDIA GeForce RTX 4070 (12288 MiB)',
      '2026-12-17T22:52:19Z [INFO] grpc-llama: Loaded model qwen2.5-14b-instruct-q4_k_m (38/38 layers offloaded to GPU)',
      '2026-12-17T23:02:05Z [INFO] http-server: POST /v1/chat/completions 200 OK (74.2 tok/s)',
      '2026-12-17T23:04:55Z [INFO] healthcheck: Worker pool nominal, VRAM 4.8 GB allocated',
    ],
  }),
  buildInitialApp(getCatalogById('immich'), {
    id: 'c4e18b2d7703',
    gpuEnabled: true,
    status: 'running',
    uptime: 'Up 14 days',
    cpuPercent: 3.1,
    memoryMb: 1180,
    logs: [
      '2026-12-17T22:45:12Z [LOG] [ImmichServer] Listening on 0.0.0.0:2283',
      '2026-12-17T22:56:33Z [LOG] [MachineLearning] CUDA execution provider ready for CLIP & facial recognition',
      '2026-12-17T23:03:09Z [LOG] [JobQueue] Indexed 142 new assets from /opt/aetheros/appdata/immich/upload',
    ],
  }),
  buildInitialApp(getCatalogById('adguard-home'), {
    id: 'd8a19f3c1189',
    gpuEnabled: false,
    status: 'running',
    uptime: 'Up 14 days',
    cpuPercent: 0.4,
    memoryMb: 96,
    logs: [
      '2026-12-17T22:40:01Z [info] AdGuard Home is running on 0.0.0.0:3000 and DNS :53',
      '2026-12-17T23:00:18Z [info] Blocked 1,428 tracker queries in the last 60 minutes (18.2% block ratio)',
    ],
  }),
  buildInitialApp(getCatalogById('qbittorrent'), {
    id: 'e2b77d4f5510',
    gpuEnabled: false,
    status: 'stopped',
    uptime: 'Exited (0) 3 hours ago',
    cpuPercent: 0,
    memoryMb: 0,
    logs: [
      '2026-12-17T19:42:10Z [INFO] qBittorrent v5.0.1 WebUI bound to port 8081',
      '2026-12-17T20:01:04Z [INFO] Graceful shutdown signal received (SIGTERM)',
      '2026-12-17T20:01:05Z [INFO] Session state saved to /config/qBittorrent/BT_backup',
    ],
  }),
];

export { CURATED_CATEGORIES as APP_CATEGORIES };
