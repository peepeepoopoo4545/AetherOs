import { AppCatalogTemplate } from '../../types/serverOs';
import { APP_DATA_BASE_DIR, defineCatalogApp } from './types';

export const AI_AND_CLOUD_APPS: AppCatalogTemplate[] = [
  // --- AI & Local LLMs (6 apps) ---
  defineCatalogApp({
    id: 'ollama',
    name: 'Ollama',
    tagline: 'Run Open-Weight LLMs Locally',
    description:
      'Simple, fast local LLM runtime for Llama, Qwen, Mistral, and DeepSeek models with automatic NVIDIA CUDA offload and REST API.',
    category: 'AI & Local LLMs',
    icon: 'brain',
    tags: ['Popular', 'GPU Ready'],
    image: 'ollama/ollama:latest',
    defaultPort: 11434,
    ports: [{ hostPort: 11434, containerPort: 11434, protocol: 'tcp' }],
    env: [{ key: 'OLLAMA_HOST', value: '0.0.0.0' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/ollama/models`, containerPath: '/root/.ollama', label: 'LLM Models' },
    ],
    requiresGpu: true,
    gpuBenefit: 'Offloads LLM layers to GPU VRAM for dramatically faster token generation.',
    resourceBadge: 'GPU Ready',
  }),
  defineCatalogApp({
    id: 'open-webui',
    name: 'Open WebUI',
    tagline: 'ChatGPT-Style UI for Local Models',
    description:
      'Feature-rich, self-hosted chat interface for Ollama and OpenAI-compatible APIs with RAG document upload, web search, and multi-user auth.',
    category: 'AI & Local LLMs',
    icon: 'message-square',
    tags: ['Popular', 'Low RAM'],
    image: 'ghcr.io/open-webui/open-webui:main',
    defaultPort: 3080,
    ports: [{ hostPort: 3080, containerPort: 8080, protocol: 'tcp' }],
    env: [
      { key: 'OLLAMA_BASE_URL', value: 'http://host.docker.internal:11434' },
      { key: 'WEBUI_AUTH', value: 'true' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/open-webui/data`, containerPath: '/app/backend/data', label: 'Chats & Users' },
    ],
    resourceBadge: 'Medium',
  }),
  defineCatalogApp({
    id: 'localai',
    name: 'LocalAI',
    tagline: 'OpenAI-Compatible Local Inference',
    description:
      'Drop-in local replacement for OpenAI APIs supporting LLMs, Whisper audio, embeddings, and image synthesis on CUDA or CPU.',
    category: 'AI & Local LLMs',
    icon: 'cpu',
    tags: ['GPU Ready'],
    image: 'localai/localai:latest-aio-gpu-nvidia-cuda-12',
    defaultPort: 8085,
    ports: [{ hostPort: 8085, containerPort: 8080, protocol: 'tcp' }],
    env: [
      { key: 'THREADS', value: '8' },
      { key: 'CONTEXT_SIZE', value: '8192' },
      { key: 'MODELS_PATH', value: '/build/models' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/localai/models`, containerPath: '/build/models', label: 'Model Weights' },
    ],
    requiresGpu: true,
    gpuBenefit: 'Offloads transformer, diffusion, and Whisper workloads to CUDA VRAM.',
    resourceBadge: 'GPU Ready',
  }),
  defineCatalogApp({
    id: 'comfyui',
    name: 'ComfyUI',
    tagline: 'Node-Based Image & Video Generation',
    description:
      'Powerful modular workflow studio for Stable Diffusion, Flux, SDXL, ControlNet, and local video models powered by your GPU.',
    category: 'AI & Local LLMs',
    icon: 'wand-2',
    tags: ['GPU Ready'],
    image: 'yanwk/comfyui-boot:cu124-slim',
    defaultPort: 8188,
    ports: [{ hostPort: 8188, containerPort: 8188, protocol: 'tcp' }],
    env: [{ key: 'CLI_ARGS', value: '--listen 0.0.0.0' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/comfyui/storage`, containerPath: '/root', label: 'Models & Workflows' },
    ],
    requiresGpu: true,
    gpuBenefit: 'Requires CUDA GPU VRAM for fast diffusion sampling and Flux/SDXL.',
    resourceBadge: 'GPU Ready',
  }),
  defineCatalogApp({
    id: 'whisper-asr',
    name: 'Whisper ASR',
    tagline: 'Local Speech-to-Text API',
    description:
      'OpenAI Whisper webservice for fast, private transcription and translation of audio and video files with GPU acceleration.',
    category: 'AI & Local LLMs',
    icon: 'mic',
    tags: ['GPU Ready'],
    image: 'onerahmet/openai-whisper-asr-webservice:latest-gpu',
    defaultPort: 9001,
    ports: [{ hostPort: 9001, containerPort: 9000, protocol: 'tcp' }],
    env: [
      { key: 'ASR_MODEL', value: 'base' },
      { key: 'ASR_ENGINE', value: 'faster_whisper' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/whisper-asr/cache`, containerPath: '/root/.cache', label: 'Whisper Models' },
    ],
    requiresGpu: true,
    gpuBenefit: 'Runs real-time audio transcription on NVIDIA CUDA cores.',
    resourceBadge: 'GPU Ready',
  }),
  defineCatalogApp({
    id: 'anythingllm',
    name: 'AnythingLLM',
    tagline: 'Private RAG & Document AI Workspace',
    description:
      'All-in-one desktop/server AI workspace that turns PDFs, docs, and websites into searchable private knowledge bases connected to Ollama.',
    category: 'AI & Local LLMs',
    icon: 'sparkles',
    tags: ['Popular'],
    image: 'mintplexlabs/anythingllm:latest',
    defaultPort: 3005,
    ports: [{ hostPort: 3005, containerPort: 3001, protocol: 'tcp' }],
    env: [
      { key: 'STORAGE_DIR', value: '/app/server/storage' },
      { key: 'TZ', value: 'America/New_York' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/anythingllm/storage`, containerPath: '/app/server/storage', label: 'Vector DB & Docs' },
    ],
    resourceBadge: 'Medium',
  }),

  // --- Cloud, Photos & Productivity (9 apps) ---
  defineCatalogApp({
    id: 'nextcloud',
    name: 'Nextcloud',
    tagline: 'Private Cloud, Drive & Office Suite',
    description:
      'Full self-hosted alternative to Google Drive with file sync, calendars, contacts, and team sharing backed by MariaDB and Redis.',
    category: 'Cloud, Photos & Productivity',
    icon: 'cloud',
    tags: ['Popular', 'Multi-Container'],
    image: 'nextcloud:latest',
    defaultPort: 8088,
    ports: [{ hostPort: 8088, containerPort: 80, protocol: 'tcp' }],
    env: [
      { key: 'MYSQL_HOST', value: 'nextcloud-db' },
      { key: 'MYSQL_DATABASE', value: 'nextcloud' },
      { key: 'MYSQL_USER', value: 'nextcloud' },
      { key: 'MYSQL_PASSWORD', value: 'nextcloud_change_me', sensitive: true },
      { key: 'REDIS_HOST', value: 'nextcloud-redis' },
      { key: 'NEXTCLOUD_TRUSTED_DOMAINS', value: 'localhost 127.0.0.1' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/nextcloud/html`, containerPath: '/var/www/html', label: 'App & Data' },
    ],
    dependsOn: ['nextcloud-db', 'nextcloud-redis'],
    serviceCount: 3,
    resourceBadge: 'Medium',
    extraServicesYaml: `  nextcloud-db:
    image: mariadb:11
    container_name: nextcloud-db
    command: --transaction-isolation=READ-COMMITTED --binlog-format=ROW
    environment:
      - MYSQL_ROOT_PASSWORD=nc_root_change_me
      - MYSQL_DATABASE=nextcloud
      - MYSQL_USER=nextcloud
      - MYSQL_PASSWORD=nextcloud_change_me
    volumes:
      - ${APP_DATA_BASE_DIR}/nextcloud/db:/var/lib/mysql
    restart: unless-stopped

  nextcloud-redis:
    image: redis:7-alpine
    container_name: nextcloud-redis
    restart: unless-stopped`,
  }),
  defineCatalogApp({
    id: 'immich',
    name: 'Immich',
    tagline: 'Self-Hosted Photo & Video Backup',
    description:
      'High-performance Google Photos alternative with mobile auto-backup, facial clustering, map view, and CLIP smart search powered by Postgres + Valkey.',
    category: 'Cloud, Photos & Productivity',
    icon: 'image',
    tags: ['Popular', 'GPU Ready', 'Multi-Container'],
    image: 'ghcr.io/immich-app/immich-server:release',
    defaultPort: 2283,
    ports: [{ hostPort: 2283, containerPort: 2283, protocol: 'tcp' }],
    env: [
      { key: 'UPLOAD_LOCATION', value: '/usr/src/app/upload' },
      { key: 'DB_HOSTNAME', value: 'immich-postgres' },
      { key: 'DB_USERNAME', value: 'postgres' },
      { key: 'DB_DATABASE_NAME', value: 'immich' },
      { key: 'DB_PASSWORD', value: 'immich_change_me_now', sensitive: true },
      { key: 'REDIS_HOSTNAME', value: 'immich-redis' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/immich/upload`, containerPath: '/usr/src/app/upload', label: 'Photos & Videos' },
    ],
    requiresGpu: true,
    gpuBenefit: 'Accelerates CLIP semantic search embeddings, face detection, and video transcoding.',
    serviceName: 'immich-server',
    dependsOn: ['immich-redis', 'immich-postgres'],
    serviceCount: 3,
    resourceBadge: 'GPU Ready',
    extraServicesYaml: `  immich-redis:
    image: docker.io/valkey/valkey:8-bookworm
    container_name: immich-redis
    restart: unless-stopped

  immich-postgres:
    image: ghcr.io/immich-app/postgres:14-vectorchord0.4.3-pgvectors0.2.0
    container_name: immich-postgres
    environment:
      - POSTGRES_USER=postgres
      - POSTGRES_DB=immich
      - POSTGRES_PASSWORD=immich_change_me_now
      - POSTGRES_INITDB_ARGS=--data-checksums
    volumes:
      - ${APP_DATA_BASE_DIR}/immich/postgres:/var/lib/postgresql/data
    restart: unless-stopped`,
  }),
  defineCatalogApp({
    id: 'paperless-ngx',
    name: 'Paperless-ngx',
    tagline: 'Document Scanning & OCR Archive',
    description:
      'Turn paper bills, receipts, and PDFs into a searchable, auto-tagged digital archive with built-in OCR and full-text search.',
    category: 'Cloud, Photos & Productivity',
    icon: 'file-text',
    tags: ['Popular', 'Multi-Container'],
    image: 'ghcr.io/paperless-ngx/paperless-ngx:latest',
    defaultPort: 8000,
    ports: [{ hostPort: 8000, containerPort: 8000, protocol: 'tcp' }],
    env: [
      { key: 'PAPERLESS_REDIS', value: 'redis://paperless-broker:6379' },
      { key: 'PAPERLESS_DBHOST', value: 'paperless-db' },
      { key: 'PAPERLESS_DBNAME', value: 'paperless' },
      { key: 'PAPERLESS_DBUSER', value: 'paperless' },
      { key: 'PAPERLESS_DBPASS', value: 'paperless_change_me', sensitive: true },
      { key: 'PAPERLESS_TIME_ZONE', value: 'America/New_York' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/paperless-ngx/data`, containerPath: '/usr/src/paperless/data', label: 'Search Index' },
      { hostPath: `${APP_DATA_BASE_DIR}/paperless-ngx/media`, containerPath: '/usr/src/paperless/media', label: 'Documents' },
      { hostPath: `${APP_DATA_BASE_DIR}/paperless-ngx/consume`, containerPath: '/usr/src/paperless/consume', label: 'Drop Folder' },
    ],
    dependsOn: ['paperless-db', 'paperless-broker'],
    serviceCount: 3,
    resourceBadge: 'Medium',
    extraServicesYaml: `  paperless-broker:
    image: redis:7-alpine
    container_name: paperless-broker
    restart: unless-stopped

  paperless-db:
    image: postgres:16-alpine
    container_name: paperless-db
    environment:
      - POSTGRES_DB=paperless
      - POSTGRES_USER=paperless
      - POSTGRES_PASSWORD=paperless_change_me
    volumes:
      - ${APP_DATA_BASE_DIR}/paperless-ngx/pgdata:/var/lib/postgresql/data
    restart: unless-stopped`,
  }),
  defineCatalogApp({
    id: 'vaultwarden',
    name: 'Vaultwarden',
    tagline: 'Lightweight Bitwarden Password Vault',
    description:
      'Ultra-lightweight Rust implementation of the Bitwarden server API compatible with all official browser extensions and mobile apps.',
    category: 'Cloud, Photos & Productivity',
    icon: 'key-round',
    tags: ['Popular', 'Low RAM'],
    image: 'vaultwarden/server:latest',
    defaultPort: 8222,
    ports: [{ hostPort: 8222, containerPort: 80, protocol: 'tcp' }],
    env: [
      { key: 'SIGNUPS_ALLOWED', value: 'true' },
      { key: 'WEBSOCKET_ENABLED', value: 'true' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/vaultwarden/data`, containerPath: '/data', label: 'Encrypted Vault' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'stirling-pdf',
    name: 'Stirling-PDF',
    tagline: 'Private All-in-One PDF Toolkit',
    description:
      'Merge, split, compress, OCR, sign, redact, and convert PDFs completely locally without uploading sensitive files to the cloud.',
    category: 'Cloud, Photos & Productivity',
    icon: 'file-check',
    tags: ['Popular'],
    image: 'frooodle/s-pdf:latest',
    defaultPort: 8084,
    ports: [{ hostPort: 8084, containerPort: 8080, protocol: 'tcp' }],
    env: [
      { key: 'DOCKER_ENABLE_SECURITY', value: 'false' },
      { key: 'LANGS', value: 'en_US' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/stirling-pdf/configs`, containerPath: '/configs', label: 'Configs' },
      { hostPath: `${APP_DATA_BASE_DIR}/stirling-pdf/tessdata`, containerPath: '/usr/share/tessdata', label: 'OCR Data' },
    ],
    resourceBadge: 'Medium',
  }),
  defineCatalogApp({
    id: 'syncthing',
    name: 'Syncthing',
    tagline: 'Encrypted Peer-to-Peer File Sync',
    description:
      'Continuously synchronize folders across laptops, phones, and servers with zero central cloud storage and end-to-end TLS encryption.',
    category: 'Cloud, Photos & Productivity',
    icon: 'refresh-cw',
    tags: ['Low RAM'],
    image: 'lscr.io/linuxserver/syncthing:latest',
    defaultPort: 8384,
    ports: [
      { hostPort: 8384, containerPort: 8384, protocol: 'tcp' },
      { hostPort: 22000, containerPort: 22000, protocol: 'tcp' },
      { hostPort: 22000, containerPort: 22000, protocol: 'udp' },
      { hostPort: 21027, containerPort: 21027, protocol: 'udp' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/syncthing/config`, containerPath: '/config', label: 'Config' },
      { hostPath: '/mnt/pool/sync', containerPath: '/data1', label: 'Synced Folders' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'filebrowser',
    name: 'FileBrowser',
    tagline: 'Clean Web File Manager & Sharing',
    description:
      'Lightweight single-binary web file explorer for uploading, editing, previewing, and sharing public links to server directories.',
    category: 'Cloud, Photos & Productivity',
    icon: 'folder-open',
    tags: ['Low RAM'],
    image: 'filebrowser/filebrowser:latest',
    defaultPort: 8082,
    ports: [{ hostPort: 8082, containerPort: 80, protocol: 'tcp' }],
    env: [
      { key: 'PUID', value: '1000' },
      { key: 'PGID', value: '1000' },
    ],
    volumes: [
      { hostPath: '/mnt/pool', containerPath: '/srv', label: 'Shared Root' },
      { hostPath: `${APP_DATA_BASE_DIR}/filebrowser/database`, containerPath: '/database', label: 'Database' },
      { hostPath: `${APP_DATA_BASE_DIR}/filebrowser/config`, containerPath: '/config', label: 'Config' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'bookstack',
    name: 'BookStack',
    tagline: 'Structured Wiki & Knowledge Base',
    description:
      'Organize homelab documentation, guides, and team SOPs cleanly into shelves, books, chapters, and pages backed by MariaDB.',
    category: 'Cloud, Photos & Productivity',
    icon: 'book',
    tags: ['Multi-Container'],
    image: 'lscr.io/linuxserver/bookstack:latest',
    defaultPort: 6875,
    ports: [{ hostPort: 6875, containerPort: 80, protocol: 'tcp' }],
    env: [
      { key: 'PUID', value: '1000' },
      { key: 'PGID', value: '1000' },
      { key: 'APP_URL', value: 'http://localhost:6875' },
      { key: 'DB_HOST', value: 'bookstack-db' },
      { key: 'DB_USER', value: 'bookstack' },
      { key: 'DB_PASS', value: 'bookstack_change_me', sensitive: true },
      { key: 'DB_DATABASE', value: 'bookstackapp' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/bookstack/config`, containerPath: '/config', label: 'Config & Uploads' },
    ],
    dependsOn: ['bookstack-db'],
    serviceCount: 2,
    resourceBadge: 'Medium',
    extraServicesYaml: `  bookstack-db:
    image: lscr.io/linuxserver/mariadb:latest
    container_name: bookstack-db
    environment:
      - PUID=1000
      - PGID=1000
      - MYSQL_ROOT_PASSWORD=bookstack_root_pw
      - MYSQL_DATABASE=bookstackapp
      - MYSQL_USER=bookstack
      - MYSQL_PASSWORD=bookstack_change_me
    volumes:
      - ${APP_DATA_BASE_DIR}/bookstack/db:/config
    restart: unless-stopped`,
  }),
  defineCatalogApp({
    id: 'excalidraw',
    name: 'Excalidraw',
    tagline: 'Hand-Drawn Diagram & Whiteboard',
    description:
      'Fast, private virtual whiteboard for sketching architecture diagrams, wireframes, and flowcharts straight in your browser.',
    category: 'Cloud, Photos & Productivity',
    icon: 'pen-tool',
    tags: ['Low RAM'],
    image: 'excalidraw/excalidraw:latest',
    defaultPort: 8095,
    ports: [{ hostPort: 8095, containerPort: 80, protocol: 'tcp' }],
    env: [],
    volumes: [],
    resourceBadge: 'Low RAM',
  }),
];
