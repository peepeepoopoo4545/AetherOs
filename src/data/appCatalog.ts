import { AppCatalogTemplate, InstalledApp, SystemStats } from '../types/serverOs';
import { applyGpuPassthrough } from '../utils/composeGpu';

export const APP_CATALOG: AppCatalogTemplate[] = [
  {
    id: 'jellyfin',
    slug: 'jellyfin',
    name: 'Jellyfin',
    tagline: 'Free Software Media System',
    description:
      'Stream movies, TV shows, and live media across every device with hardware-accelerated NVENC/VA-API transcoding.',
    category: 'Media',
    image: 'jellyfin/jellyfin:latest',
    webPort: 8096,
    defaultGpuEnabled: true,
    gpuBenefit: 'Hardware NVENC & Intel QuickSync 4K HDR video transcoding',
    ports: [
      { hostPort: 8096, containerPort: 8096, protocol: 'tcp' },
      { hostPort: 8920, containerPort: 8920, protocol: 'tcp' },
    ],
    env: [
      { key: 'PUID', value: '1000' },
      { key: 'PGID', value: '1000' },
      { key: 'TZ', value: 'UTC' },
      { key: 'JELLYFIN_PublishedServerUrl', value: 'http://192.168.1.42:8096' },
    ],
    composeYaml: `services:
  jellyfin:
    image: jellyfin/jellyfin:latest
    container_name: jellyfin
    ports:
      - "8096:8096"
      - "8920:8920"
    environment:
      - PUID=1000
      - PGID=1000
      - TZ=UTC
    volumes:
      - /opt/server-os/apps/jellyfin/config:/config
      - /mnt/pool/media:/media:ro
    restart: unless-stopped
`,
  },
  {
    id: 'localai',
    slug: 'localai',
    name: 'LocalAI',
    tagline: 'OpenAI-Compatible Local Inference',
    description:
      'Run open-weights LLMs, embeddings, and audio models locally with full CUDA GPU offload and zero cloud dependency.',
    category: 'AI & ML',
    image: 'localai/localai:latest-aio-gpu-nvidia-cuda-12',
    webPort: 8085,
    defaultGpuEnabled: true,
    gpuBenefit: 'Offloads transformer layers to GPU VRAM for high-speed token generation',
    ports: [{ hostPort: 8085, containerPort: 8080, protocol: 'tcp' }],
    env: [
      { key: 'THREADS', value: '8' },
      { key: 'CONTEXT_SIZE', value: '8192' },
      { key: 'MODELS_PATH', value: '/build/models' },
      { key: 'API_KEY', value: 'local-sk-server-os-01', sensitive: true },
    ],
    composeYaml: `services:
  localai:
    image: localai/localai:latest-aio-gpu-nvidia-cuda-12
    container_name: localai
    ports:
      - "8085:8080"
    environment:
      - THREADS=8
      - CONTEXT_SIZE=8192
      - MODELS_PATH=/build/models
    volumes:
      - /opt/server-os/apps/localai/models:/build/models
    restart: unless-stopped
`,
  },
  {
    id: 'immich',
    slug: 'immich',
    name: 'Immich',
    tagline: 'Self-Hosted Photo & Video Backup',
    description:
      'High-performance personal photo library with mobile auto-backup, facial clustering, and CLIP semantic search.',
    category: 'Media',
    image: 'ghcr.io/immich-app/immich-server:release',
    webPort: 2283,
    defaultGpuEnabled: true,
    gpuBenefit: 'Accelerates CLIP smart search embeddings, face detection, and video transcoding',
    ports: [{ hostPort: 2283, containerPort: 2283, protocol: 'tcp' }],
    env: [
      { key: 'UPLOAD_LOCATION', value: '/opt/server-os/apps/immich/upload' },
      { key: 'DB_HOSTNAME', value: 'immich-postgres' },
      { key: 'DB_USERNAME', value: 'postgres' },
      { key: 'DB_DATABASE_NAME', value: 'immich' },
      { key: 'DB_PASSWORD', value: 'immich_change_me_now', sensitive: true },
      { key: 'REDIS_HOSTNAME', value: 'immich-redis' },
    ],
    composeYaml: `services:
  immich-server:
    image: ghcr.io/immich-app/immich-server:release
    container_name: immich-server
    ports:
      - "2283:2283"
    environment:
      - UPLOAD_LOCATION=/usr/src/app/upload
      - DB_HOSTNAME=immich-postgres
      - DB_USERNAME=postgres
      - DB_DATABASE_NAME=immich
      - DB_PASSWORD=\${DB_PASSWORD:-immich_change_me_now}
      - REDIS_HOSTNAME=immich-redis
    volumes:
      - /opt/server-os/apps/immich/upload:/usr/src/app/upload
    depends_on:
      - immich-redis
      - immich-postgres
    restart: unless-stopped

  immich-redis:
    image: docker.io/valkey/valkey:8-bookworm
    container_name: immich-redis
    restart: unless-stopped

  immich-postgres:
    image: ghcr.io/immich-app/postgres:14-vectorchord0.4.3-pgvectors0.2.0
    container_name: immich-postgres
    environment:
      - POSTGRES_USER=postgres
      - POSTGRES_DB=immich
      - POSTGRES_PASSWORD=\${DB_PASSWORD:-immich_change_me_now}
      - POSTGRES_INITDB_ARGS=--data-checksums
    volumes:
      - /opt/server-os/apps/immich/postgres:/var/lib/postgresql/data
    restart: unless-stopped
`,
  },
  {
    id: 'nextcloud',
    slug: 'nextcloud',
    name: 'Nextcloud',
    tagline: 'Private Cloud & Productivity Suite',
    description:
      'Self-hosted file sync, calendars, contacts, and collaborative documents backed by your server storage pool.',
    category: 'Cloud',
    image: 'nextcloud:latest',
    webPort: 8088,
    defaultGpuEnabled: false,
    gpuBenefit: 'Optional hardware preview generation for large media libraries',
    ports: [{ hostPort: 8088, containerPort: 80, protocol: 'tcp' }],
    env: [
      { key: 'NEXTCLOUD_TRUSTED_DOMAINS', value: '192.168.1.42 localhost' },
      { key: 'NEXTCLOUD_ADMIN_USER', value: 'admin' },
      { key: 'NEXTCLOUD_ADMIN_PASSWORD', value: 'nc-admin-pass-492', sensitive: true },
    ],
    composeYaml: `services:
  nextcloud:
    image: nextcloud:latest
    container_name: nextcloud
    ports:
      - "8088:80"
    environment:
      - NEXTCLOUD_TRUSTED_DOMAINS=localhost 192.168.1.42
    volumes:
      - /opt/server-os/apps/nextcloud/html:/var/www/html
      - /opt/server-os/apps/nextcloud/data:/var/www/html/data
    restart: unless-stopped
`,
  },
  {
    id: 'adguard-home',
    slug: 'adguard-home',
    name: 'AdGuard Home',
    tagline: 'Network-Wide DNS & Ad Blocker',
    description:
      'DNS-over-HTTPS sinkhole and local DHCP/DNS resolver blocking trackers and telemetry across every LAN device.',
    category: 'Network',
    image: 'adguard/adguardhome:latest',
    webPort: 3001,
    defaultGpuEnabled: false,
    gpuBenefit: 'Lightweight network service; GPU passthrough typically unnecessary',
    ports: [
      { hostPort: 3001, containerPort: 3000, protocol: 'tcp' },
      { hostPort: 53, containerPort: 53, protocol: 'udp' },
      { hostPort: 53, containerPort: 53, protocol: 'tcp' },
    ],
    env: [{ key: 'TZ', value: 'UTC' }],
    composeYaml: `services:
  adguardhome:
    image: adguard/adguardhome:latest
    container_name: adguard-home
    ports:
      - "3001:3000"
      - "53:53/udp"
      - "53:53/tcp"
    volumes:
      - /opt/server-os/apps/adguard-home/work:/opt/adguardhome/work
      - /opt/server-os/apps/adguard-home/conf:/opt/adguardhome/conf
    restart: unless-stopped
`,
  },
  {
    id: 'qbittorrent',
    slug: 'qbittorrent',
    name: 'qBittorrent',
    tagline: 'Linux ISOs & Web Transfer Client',
    description:
      'Clean web-based BitTorrent client with RSS automation, bandwidth scheduling, and direct storage pool mapping.',
    category: 'Utilities',
    image: 'lscr.io/linuxserver/qbittorrent:latest',
    webPort: 8081,
    defaultGpuEnabled: false,
    gpuBenefit: 'CPU/IO-bound transfer engine; GPU passthrough not required',
    ports: [
      { hostPort: 8081, containerPort: 8081, protocol: 'tcp' },
      { hostPort: 6881, containerPort: 6881, protocol: 'tcp' },
    ],
    env: [
      { key: 'PUID', value: '1000' },
      { key: 'PGID', value: '1000' },
      { key: 'WEBUI_PORT', value: '8081' },
    ],
    composeYaml: `services:
  qbittorrent:
    image: lscr.io/linuxserver/qbittorrent:latest
    container_name: qbittorrent
    ports:
      - "8081:8081"
      - "6881:6881"
    environment:
      - PUID=1000
      - PGID=1000
      - WEBUI_PORT=8081
    volumes:
      - /opt/server-os/apps/qbittorrent/config:/config
      - /mnt/pool/downloads:/downloads
    restart: unless-stopped
`,
  },
  {
    id: 'crafty-controller',
    slug: 'crafty-controller',
    name: 'Crafty Controller 4',
    tagline: 'Minecraft Server Management Panel',
    description:
      'Web-based control panel for Java and Bedrock Minecraft servers with automated backups, scheduling, and live console access.',
    category: 'Utilities',
    image: 'registry.gitlab.com/crafty-controller/crafty-4:latest',
    webPort: 8443,
    defaultProtocol: 'https',
    defaultGpuEnabled: false,
    gpuBenefit: 'CPU and RAM focused game server panel; GPU passthrough not required',
    ports: [
      { hostPort: 8443, containerPort: 8443, protocol: 'tcp' },
      { hostPort: 25565, containerPort: 25565, protocol: 'tcp' },
      { hostPort: 19132, containerPort: 19132, protocol: 'udp' },
    ],
    env: [{ key: 'TZ', value: 'UTC' }],
    composeYaml: `services:
  crafty-controller:
    image: registry.gitlab.com/crafty-controller/crafty-4:latest
    container_name: crafty-controller
    ports:
      - "8443:8443"
      - "25565:25565"
      - "19132:19132/udp"
    environment:
      - TZ=UTC
    volumes:
      - /opt/server-os/apps/crafty-controller/backups:/crafty/backups
      - /opt/server-os/apps/crafty-controller/logs:/crafty/logs
      - /opt/server-os/apps/crafty-controller/servers:/crafty/servers
      - /opt/server-os/apps/crafty-controller/config:/crafty/app/config
      - /opt/server-os/apps/crafty-controller/import:/crafty/import
    restart: unless-stopped
`,
  },
  {
    id: 'uptime-kuma',
    slug: 'uptime-kuma',
    name: 'Uptime Kuma',
    tagline: 'Self-Hosted Service Monitoring',
    description:
      'Lightweight uptime monitor with status pages, response time charts, and multi-channel alerting for homelab services.',
    category: 'Network',
    image: 'louislam/uptime-kuma:latest',
    webPort: 3002,
    defaultGpuEnabled: false,
    gpuBenefit: 'Minimal resource footprint; GPU passthrough not required',
    ports: [{ hostPort: 3002, containerPort: 3001, protocol: 'tcp' }],
    env: [{ key: 'TZ', value: 'UTC' }],
    composeYaml: `services:
  uptime-kuma:
    image: louislam/uptime-kuma:latest
    container_name: uptime-kuma
    ports:
      - "3002:3001"
    environment:
      - TZ=UTC
    volumes:
      - /opt/server-os/apps/uptime-kuma/data:/app/data
    restart: unless-stopped
`,
  },
  {
    id: 'portainer',
    slug: 'portainer',
    name: 'Portainer CE',
    tagline: 'Docker Container Management UI',
    description:
      'Visual management console for Docker containers, images, networks, and stacks served over HTTPS on port 9443.',
    category: 'Utilities',
    image: 'portainer/portainer-ce:latest',
    webPort: 9443,
    defaultProtocol: 'https',
    defaultGpuEnabled: false,
    gpuBenefit: 'Lightweight management UI; GPU passthrough not required',
    ports: [
      { hostPort: 9443, containerPort: 9443, protocol: 'tcp' },
      { hostPort: 9000, containerPort: 9000, protocol: 'tcp' },
    ],
    env: [{ key: 'TZ', value: 'UTC' }],
    composeYaml: `services:
  portainer:
    image: portainer/portainer-ce:latest
    container_name: portainer
    ports:
      - "9443:9443"
      - "9000:9000"
    environment:
      - TZ=UTC
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - /opt/server-os/apps/portainer/data:/data
    restart: unless-stopped
`,
  },
];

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
    description: template.description,
    status: overrides.status ?? 'running',
    gpuEnabled,
    gpuMode: gpuEnabled ? 'both' : 'none',
    webPort: template.webPort,
    webUrl: `${protocol}://192.168.1.42:${template.webPort}`,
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
    composePath: `/opt/server-os/apps/${template.slug}/docker-compose.yml`,
    logs: overrides.logs ?? [],
  };
}

export const INITIAL_MOCK_APPS: InstalledApp[] = [
  buildInitialApp(APP_CATALOG[0], {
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
  buildInitialApp(APP_CATALOG[1], {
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
  buildInitialApp(APP_CATALOG[2], {
    id: 'c4e18b2d7703',
    gpuEnabled: true,
    status: 'running',
    uptime: 'Up 14 days',
    cpuPercent: 3.1,
    memoryMb: 1180,
    logs: [
      '2026-12-17T22:45:12Z [LOG] [ImmichServer] Listening on 0.0.0.0:2283',
      '2026-12-17T22:56:33Z [LOG] [MachineLearning] CUDA execution provider ready for CLIP & facial recognition',
      '2026-12-17T23:03:09Z [LOG] [JobQueue] Indexed 142 new assets from /mnt/pool/photos',
    ],
  }),
  buildInitialApp(APP_CATALOG[4], {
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
  buildInitialApp(APP_CATALOG[5], {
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
