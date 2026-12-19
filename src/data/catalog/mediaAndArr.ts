import { AppCatalogTemplate } from '../../types/serverOs';
import { APP_DATA_BASE_DIR, defineCatalogApp } from './types';

export const MEDIA_AND_ARR_APPS: AppCatalogTemplate[] = [
  // --- Media & Entertainment (8 apps) ---
  defineCatalogApp({
    id: 'jellyfin',
    name: 'Jellyfin',
    tagline: 'Free Software Media System',
    description:
      'Stream movies, TV shows, music, and live TV across every device with hardware-accelerated NVENC and VA-API transcoding and zero subscription.',
    category: 'Media & Entertainment',
    icon: 'film',
    tags: ['Popular', 'Transcoding'],
    image: 'jellyfin/jellyfin:latest',
    defaultPort: 8096,
    ports: [
      { hostPort: 8096, containerPort: 8096, protocol: 'tcp' },
      { hostPort: 8920, containerPort: 8920, protocol: 'tcp' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/jellyfin/config`, containerPath: '/config', label: 'Config & Metadata' },
      { hostPath: `${APP_DATA_BASE_DIR}/jellyfin/cache`, containerPath: '/cache', label: 'Transcode Cache' },
      { hostPath: '/mnt/pool/media', containerPath: '/media', readOnly: true, label: 'Media Library' },
    ],
    requiresGpu: true,
    gpuBenefit: 'Hardware NVENC & Intel QuickSync 4K HDR video transcoding.',
    resourceBadge: 'GPU Ready',
  }),
  defineCatalogApp({
    id: 'plex',
    name: 'Plex',
    tagline: 'Polished Media Streaming Server',
    description:
      'Organize and stream your personal movie, show, and music collections to smart TVs, phones, and consoles with Plex Pass hardware transcoding.',
    category: 'Media & Entertainment',
    icon: 'play-circle',
    tags: ['Popular', 'Transcoding'],
    image: 'lscr.io/linuxserver/plex:latest',
    defaultPort: 32400,
    ports: [
      { hostPort: 32400, containerPort: 32400, protocol: 'tcp' },
      { hostPort: 32469, containerPort: 32469, protocol: 'tcp' },
    ],
    env: [
      { key: 'PUID', value: '1000' },
      { key: 'PGID', value: '1000' },
      { key: 'TZ', value: 'America/New_York' },
      { key: 'VERSION', value: 'docker' },
      { key: 'PLEX_CLAIM', value: '', sensitive: true },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/plex/config`, containerPath: '/config', label: 'Config & Database' },
      { hostPath: '/mnt/pool/media/tv', containerPath: '/tv', readOnly: true, label: 'TV Shows' },
      { hostPath: '/mnt/pool/media/movies', containerPath: '/movies', readOnly: true, label: 'Movies' },
    ],
    requiresGpu: true,
    gpuBenefit: 'Enables NVENC/QuickSync transcoding for smooth remote playback.',
    resourceBadge: 'GPU Ready',
  }),
  defineCatalogApp({
    id: 'emby',
    name: 'Emby',
    tagline: 'Personal Media Server & Live TV',
    description:
      'Bring together your personal videos, music, photos, and live TV with automatic metadata fetching, parental controls, and mobile sync.',
    category: 'Media & Entertainment',
    icon: 'tv',
    tags: ['Transcoding'],
    image: 'lscr.io/linuxserver/emby:latest',
    defaultPort: 8097,
    ports: [
      { hostPort: 8097, containerPort: 8096, protocol: 'tcp' },
      { hostPort: 8921, containerPort: 8920, protocol: 'tcp' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/emby/config`, containerPath: '/config', label: 'Config' },
      { hostPath: '/mnt/pool/media/movies', containerPath: '/data/movies', readOnly: true, label: 'Movies' },
      { hostPath: '/mnt/pool/media/tv', containerPath: '/data/tvshows', readOnly: true, label: 'TV Shows' },
    ],
    requiresGpu: true,
    gpuBenefit: 'Accelerates live video conversion and HDR tone mapping on GPU.',
    resourceBadge: 'GPU Ready',
  }),
  defineCatalogApp({
    id: 'audiobookshelf',
    name: 'Audiobookshelf',
    tagline: 'Audiobook & Podcast Server',
    description:
      'Self-hosted audiobook and podcast server with progress sync across devices, chapter editing, sleep timer, and dedicated mobile apps.',
    category: 'Media & Entertainment',
    icon: 'headphones',
    tags: ['Popular', 'Low RAM'],
    image: 'ghcr.io/advplyr/audiobookshelf:latest',
    defaultPort: 13378,
    ports: [{ hostPort: 13378, containerPort: 80, protocol: 'tcp' }],
    env: [{ key: 'TZ', value: 'America/New_York' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/audiobookshelf/config`, containerPath: '/config', label: 'Config' },
      { hostPath: `${APP_DATA_BASE_DIR}/audiobookshelf/metadata`, containerPath: '/metadata', label: 'Metadata' },
      { hostPath: '/mnt/pool/media/audiobooks', containerPath: '/audiobooks', label: 'Audiobooks' },
      { hostPath: '/mnt/pool/media/podcasts', containerPath: '/podcasts', label: 'Podcasts' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'navidrome',
    name: 'Navidrome',
    tagline: 'Modern Self-Hosted Music Server',
    description:
      'Fast, Subsonic-compatible music streaming server that handles massive FLAC libraries effortlessly with low memory usage and web/mobile clients.',
    category: 'Media & Entertainment',
    icon: 'music',
    tags: ['Low RAM'],
    image: 'deluan/navidrome:latest',
    defaultPort: 4533,
    ports: [{ hostPort: 4533, containerPort: 4533, protocol: 'tcp' }],
    env: [
      { key: 'ND_SCANSCHEDULE', value: '1h' },
      { key: 'ND_LOGLEVEL', value: 'info' },
      { key: 'ND_SESSIONTIMEOUT', value: '24h' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/navidrome/data`, containerPath: '/data', label: 'Database & Cache' },
      { hostPath: '/mnt/pool/media/music', containerPath: '/music', readOnly: true, label: 'Music Library' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'kavita',
    name: 'Kavita',
    tagline: 'Manga, Comics & eBook Reader',
    description:
      'Lightning-fast reading server for manga, comics, PDFs, and EPUB books with customizable web readers, OPDS support, and progress tracking.',
    category: 'Media & Entertainment',
    icon: 'book-open',
    tags: ['Low RAM'],
    image: 'jvmilazz0/kavita:latest',
    defaultPort: 5000,
    ports: [{ hostPort: 5000, containerPort: 5000, protocol: 'tcp' }],
    env: [{ key: 'TZ', value: 'America/New_York' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/kavita/config`, containerPath: '/kavita/config', label: 'Config' },
      { hostPath: '/mnt/pool/media/books', containerPath: '/books', readOnly: true, label: 'Books & Manga' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'stash',
    name: 'Stash',
    tagline: 'Local Video & Scene Organizer',
    description:
      'Self-hosted media organizer with perceptual duplicate detection, sprite previews, tagging, scrapers, and hardware-accelerated transcoding.',
    category: 'Media & Entertainment',
    icon: 'clapperboard',
    image: 'stashapp/stash:latest',
    defaultPort: 9999,
    ports: [{ hostPort: 9999, containerPort: 9999, protocol: 'tcp' }],
    env: [
      { key: 'STASH_STASH', value: '/data/' },
      { key: 'STASH_GENERATED', value: '/generated/' },
      { key: 'STASH_METADATA', value: '/metadata/' },
      { key: 'STASH_CACHE', value: '/cache/' },
      { key: 'TZ', value: 'America/New_York' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/stash/config`, containerPath: '/root/.stash', label: 'Config' },
      { hostPath: `${APP_DATA_BASE_DIR}/stash/metadata`, containerPath: '/metadata', label: 'Metadata' },
      { hostPath: `${APP_DATA_BASE_DIR}/stash/cache`, containerPath: '/cache', label: 'Cache' },
      { hostPath: `${APP_DATA_BASE_DIR}/stash/generated`, containerPath: '/generated', label: 'Generated' },
      { hostPath: '/mnt/pool/media/videos', containerPath: '/data', readOnly: true, label: 'Videos' },
    ],
    requiresGpu: true,
    gpuBenefit: 'Speeds up FFmpeg thumbnail sprite generation and live transcoding.',
    resourceBadge: 'GPU Ready',
  }),
  defineCatalogApp({
    id: 'tubearchivist',
    name: 'TubeArchivist',
    tagline: 'Self-Hosted YouTube Archive',
    description:
      'Archive favorite YouTube channels and playlists locally with full-text search, sponsor-block integration, and a clean web player.',
    category: 'Media & Entertainment',
    icon: 'youtube',
    tags: ['Multi-Container'],
    image: 'bbilly1/tubearchivist:latest',
    defaultPort: 8010,
    ports: [{ hostPort: 8010, containerPort: 8000, protocol: 'tcp' }],
    env: [
      { key: 'ES_URL', value: 'http://tubearchivist-es:9200' },
      { key: 'REDIS_CON', value: 'redis://tubearchivist-redis:6379' },
      { key: 'TA_USERNAME', value: 'admin' },
      { key: 'TA_PASSWORD', value: 'changeme_archive', sensitive: true },
      { key: 'ELASTIC_PASSWORD', value: 'changeme_es', sensitive: true },
      { key: 'TZ', value: 'America/New_York' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/tubearchivist/media`, containerPath: '/youtube', label: 'Archived Videos' },
      { hostPath: `${APP_DATA_BASE_DIR}/tubearchivist/cache`, containerPath: '/cache', label: 'Cache' },
    ],
    dependsOn: ['tubearchivist-es', 'tubearchivist-redis'],
    serviceCount: 3,
    resourceBadge: 'High RAM',
    extraServicesYaml: `  tubearchivist-redis:
    image: redis:7-alpine
    container_name: tubearchivist-redis
    command: redis-server --appendonly yes
    volumes:
      - ${APP_DATA_BASE_DIR}/tubearchivist/redis:/data
    restart: unless-stopped

  tubearchivist-es:
    image: bbilly1/tubearchivist-es:latest
    container_name: tubearchivist-es
    environment:
      - ELASTIC_PASSWORD=changeme_es
      - ES_JAVA_OPTS=-Xms512m -Xmx512m
      - xpack.security.enabled=true
      - discovery.type=single-node
    volumes:
      - ${APP_DATA_BASE_DIR}/tubearchivist/es:/usr/share/elasticsearch/data
    restart: unless-stopped`,
  }),

  // --- Arr Stack & Downloads (9 apps) ---
  defineCatalogApp({
    id: 'sonarr',
    name: 'Sonarr',
    tagline: 'Automated TV Series Manager',
    description:
      'Track your favorite TV shows, monitor indexers for new episodes, upgrade quality profiles automatically, and organize files into your library.',
    category: 'Arr Stack & Downloads',
    icon: 'tv',
    tags: ['Popular', 'Low RAM'],
    image: 'lscr.io/linuxserver/sonarr:latest',
    defaultPort: 8989,
    ports: [{ hostPort: 8989, containerPort: 8989, protocol: 'tcp' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/sonarr/config`, containerPath: '/config', label: 'Config' },
      { hostPath: '/mnt/pool/media/tv', containerPath: '/tv', label: 'TV Library' },
      { hostPath: '/mnt/pool/downloads', containerPath: '/downloads', label: 'Downloads' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'radarr',
    name: 'Radarr',
    tagline: 'Automated Movie Library Manager',
    description:
      'Monitor movie collections, grab upgrades automatically from configured indexers, and keep filenames clean for Jellyfin, Plex, and Emby.',
    category: 'Arr Stack & Downloads',
    icon: 'film',
    tags: ['Popular', 'Low RAM'],
    image: 'lscr.io/linuxserver/radarr:latest',
    defaultPort: 7878,
    ports: [{ hostPort: 7878, containerPort: 7878, protocol: 'tcp' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/radarr/config`, containerPath: '/config', label: 'Config' },
      { hostPath: '/mnt/pool/media/movies', containerPath: '/movies', label: 'Movies Library' },
      { hostPath: '/mnt/pool/downloads', containerPath: '/downloads', label: 'Downloads' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'prowlarr',
    name: 'Prowlarr',
    tagline: 'Unified Indexer Manager',
    description:
      'Manage torrent and Usenet indexers in one place and automatically sync them across Sonarr, Radarr, Lidarr, and Readarr.',
    category: 'Arr Stack & Downloads',
    icon: 'search',
    tags: ['Popular', 'Low RAM'],
    image: 'lscr.io/linuxserver/prowlarr:latest',
    defaultPort: 9696,
    ports: [{ hostPort: 9696, containerPort: 9696, protocol: 'tcp' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/prowlarr/config`, containerPath: '/config', label: 'Config' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'lidarr',
    name: 'Lidarr',
    tagline: 'Automated Music Collection Manager',
    description:
      'Keep your music library complete with automatic artist tracking, release monitoring, FLAC quality profiles, and tagging.',
    category: 'Arr Stack & Downloads',
    icon: 'disc',
    tags: ['Low RAM'],
    image: 'lscr.io/linuxserver/lidarr:latest',
    defaultPort: 8686,
    ports: [{ hostPort: 8686, containerPort: 8686, protocol: 'tcp' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/lidarr/config`, containerPath: '/config', label: 'Config' },
      { hostPath: '/mnt/pool/media/music', containerPath: '/music', label: 'Music Library' },
      { hostPath: '/mnt/pool/downloads', containerPath: '/downloads', label: 'Downloads' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'bazarr',
    name: 'Bazarr',
    tagline: 'Automatic Subtitle Downloader',
    description:
      'Companion to Sonarr and Radarr that searches and downloads synchronized subtitles in your preferred languages automatically.',
    category: 'Arr Stack & Downloads',
    icon: 'subtitles',
    tags: ['Low RAM'],
    image: 'lscr.io/linuxserver/bazarr:latest',
    defaultPort: 6767,
    ports: [{ hostPort: 6767, containerPort: 6767, protocol: 'tcp' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/bazarr/config`, containerPath: '/config', label: 'Config' },
      { hostPath: '/mnt/pool/media/movies', containerPath: '/movies', label: 'Movies' },
      { hostPath: '/mnt/pool/media/tv', containerPath: '/tv', label: 'TV Shows' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'overseerr',
    name: 'Overseerr',
    tagline: 'Media Request & Discovery Portal',
    description:
      'Give household users a sleek Netflix-style portal to discover and request movies or shows directly into Sonarr and Radarr.',
    category: 'Arr Stack & Downloads',
    icon: 'sparkles',
    tags: ['Popular', 'Low RAM'],
    image: 'lscr.io/linuxserver/overseerr:latest',
    defaultPort: 5055,
    ports: [{ hostPort: 5055, containerPort: 5055, protocol: 'tcp' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/overseerr/config`, containerPath: '/config', label: 'Config' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'qbittorrent',
    name: 'qBittorrent',
    tagline: 'Web BitTorrent Transfer Client',
    description:
      'Fast, ad-free web BitTorrent client for Linux ISOs and media workflows with RSS rules, bandwidth limits, and category paths.',
    category: 'Arr Stack & Downloads',
    icon: 'download',
    tags: ['Popular', 'Low RAM'],
    image: 'lscr.io/linuxserver/qbittorrent:latest',
    defaultPort: 8081,
    ports: [
      { hostPort: 8081, containerPort: 8081, protocol: 'tcp' },
      { hostPort: 6881, containerPort: 6881, protocol: 'tcp' },
      { hostPort: 6881, containerPort: 6881, protocol: 'udp' },
    ],
    env: [
      { key: 'PUID', value: '1000' },
      { key: 'PGID', value: '1000' },
      { key: 'TZ', value: 'America/New_York' },
      { key: 'WEBUI_PORT', value: '8081' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/qbittorrent/config`, containerPath: '/config', label: 'Config' },
      { hostPath: '/mnt/pool/downloads', containerPath: '/downloads', label: 'Downloads' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'sabnzbd',
    name: 'SABnzbd',
    tagline: 'Automated Usenet Downloader',
    description:
      'High-speed NZB Usenet download client with automatic repair, unpacking, bandwidth scheduling, and Arr stack integration.',
    category: 'Arr Stack & Downloads',
    icon: 'arrow-down-circle',
    tags: ['Low RAM'],
    image: 'lscr.io/linuxserver/sabnzbd:latest',
    defaultPort: 8089,
    ports: [{ hostPort: 8089, containerPort: 8080, protocol: 'tcp' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/sabnzbd/config`, containerPath: '/config', label: 'Config' },
      { hostPath: '/mnt/pool/downloads', containerPath: '/downloads', label: 'Downloads' },
      { hostPath: '/mnt/pool/downloads/incomplete', containerPath: '/incomplete-downloads', label: 'Incomplete' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'transmission',
    name: 'Transmission',
    tagline: 'Ultra-Light BitTorrent Client',
    description:
      'Minimal, rock-solid BitTorrent daemon with a clean web UI, watch directory support, and tiny memory footprint.',
    category: 'Arr Stack & Downloads',
    icon: 'hard-drive-download',
    tags: ['Low RAM'],
    image: 'lscr.io/linuxserver/transmission:latest',
    defaultPort: 9091,
    ports: [
      { hostPort: 9091, containerPort: 9091, protocol: 'tcp' },
      { hostPort: 51413, containerPort: 51413, protocol: 'tcp' },
      { hostPort: 51413, containerPort: 51413, protocol: 'udp' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/transmission/config`, containerPath: '/config', label: 'Config' },
      { hostPath: '/mnt/pool/downloads', containerPath: '/downloads', label: 'Downloads' },
      { hostPath: `${APP_DATA_BASE_DIR}/transmission/watch`, containerPath: '/watch', label: 'Watch Folder' },
    ],
    resourceBadge: 'Low RAM',
  }),
];
