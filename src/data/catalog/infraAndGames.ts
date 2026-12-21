import { AppCatalogTemplate } from '../../types/serverOs';
import { APP_DATA_BASE_DIR, defineCatalogApp } from './types';

export const INFRA_AND_GAMES_APPS: AppCatalogTemplate[] = [
  // --- Networking & Security (7 apps) ---
  defineCatalogApp({
    id: 'adguard-home',
    name: 'AdGuard Home',
    tagline: 'Network-Wide DNS & Ad Blocker',
    description:
      'DNS-over-HTTPS sinkhole and local DHCP/DNS resolver blocking ads, trackers, and telemetry across every device on your network.',
    category: 'Networking & Security',
    icon: 'shield-check',
    tags: ['Popular', 'Low RAM'],
    image: 'adguard/adguardhome:latest',
    defaultPort: 3001,
    ports: [
      { hostPort: 3001, containerPort: 3000, protocol: 'tcp' },
      { hostPort: 53, containerPort: 53, protocol: 'udp' },
      { hostPort: 53, containerPort: 53, protocol: 'tcp' },
    ],
    env: [{ key: 'TZ', value: 'America/New_York' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/adguard-home/work`, containerPath: '/opt/adguardhome/work', label: 'Query Logs & Stats' },
      { hostPath: `${APP_DATA_BASE_DIR}/adguard-home/conf`, containerPath: '/opt/adguardhome/conf', label: 'Configuration' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'pihole',
    name: 'Pi-hole',
    tagline: 'Classic DNS Sinkhole & Ad Filter',
    description:
      'Battle-tested Linux network ad blocker acting as a local DNS server with custom blocklists, query analytics, and DHCP support.',
    category: 'Networking & Security',
    icon: 'shield',
    tags: ['Low RAM'],
    image: 'pihole/pihole:latest',
    defaultPort: 8053,
    ports: [
      { hostPort: 8053, containerPort: 80, protocol: 'tcp' },
      { hostPort: 53, containerPort: 53, protocol: 'tcp' },
      { hostPort: 53, containerPort: 53, protocol: 'udp' },
    ],
    env: [
      { key: 'TZ', value: 'America/New_York' },
      { key: 'WEBPASSWORD', value: 'pihole_change_me', sensitive: true },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/pihole/etc-pihole`, containerPath: '/etc/pihole', label: 'Pi-hole Data' },
      { hostPath: `${APP_DATA_BASE_DIR}/pihole/etc-dnsmasq.d`, containerPath: '/etc/dnsmasq.d', label: 'DNSMasq Rules' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'nginx-proxy-manager',
    name: 'Nginx Proxy Manager',
    tagline: 'Visual Reverse Proxy & Free SSL',
    description:
      'Expose self-hosted services with clean custom domains, access lists, and automatic Let’s Encrypt SSL certificates via an intuitive web UI.',
    category: 'Networking & Security',
    icon: 'globe',
    tags: ['Popular', 'Low RAM'],
    image: 'jc21/nginx-proxy-manager:latest',
    defaultPort: 81,
    ports: [
      { hostPort: 81, containerPort: 81, protocol: 'tcp' },
      { hostPort: 80, containerPort: 80, protocol: 'tcp' },
      { hostPort: 443, containerPort: 443, protocol: 'tcp' },
    ],
    env: [{ key: 'TZ', value: 'America/New_York' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/nginx-proxy-manager/data`, containerPath: '/data', label: 'Proxy Hosts & DB' },
      { hostPath: `${APP_DATA_BASE_DIR}/nginx-proxy-manager/letsencrypt`, containerPath: '/etc/letsencrypt', label: 'SSL Certificates' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'wg-easy',
    name: 'WireGuard (wg-easy)',
    tagline: 'One-Click WireGuard VPN + Web UI',
    description:
      'Modern, ultra-fast WireGuard VPN server paired with a clean web UI to generate QR codes, manage peers, and monitor traffic.',
    category: 'Networking & Security',
    icon: 'lock',
    tags: ['Popular', 'Low RAM'],
    image: 'ghcr.io/wg-easy/wg-easy:latest',
    defaultPort: 51821,
    ports: [
      { hostPort: 51821, containerPort: 51821, protocol: 'tcp' },
      { hostPort: 51820, containerPort: 51820, protocol: 'udp' },
    ],
    env: [
      { key: 'WG_HOST', value: 'vpn.example.com' },
      { key: 'PASSWORD_HASH', value: '', sensitive: true },
      { key: 'WG_PORT', value: '51820' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/wg-easy/config`, containerPath: '/etc/wireguard', label: 'Keys & Peer Config' },
    ],
    capAdd: ['NET_ADMIN', 'SYS_MODULE'],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'tailscale',
    name: 'Tailscale',
    tagline: 'Zero-Config Mesh VPN Node',
    description:
      'Join your server to a private encrypted WireGuard mesh network without opening firewall ports or configuring port forwarding.',
    category: 'Networking & Security',
    icon: 'network',
    tags: ['Low RAM'],
    image: 'tailscale/tailscale:latest',
    defaultPort: 0,
    ports: [],
    networkMode: 'host',
    env: [
      { key: 'TS_AUTHKEY', value: '', sensitive: true },
      { key: 'TS_STATE_DIR', value: '/var/lib/tailscale' },
      { key: 'TS_USERSPACE', value: 'false' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/tailscale/state`, containerPath: '/var/lib/tailscale', label: 'Node Identity' },
      { hostPath: '/dev/net/tun', containerPath: '/dev/net/tun', label: 'TUN Device' },
    ],
    capAdd: ['NET_ADMIN', 'SYS_MODULE'],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'uptime-kuma',
    name: 'Uptime Kuma',
    tagline: 'Self-Hosted Service Monitoring',
    description:
      'Beautiful uptime monitor with public status pages, response time graphs, SSL expiry alerts, and 90+ notification integrations.',
    category: 'Networking & Security',
    icon: 'activity',
    tags: ['Popular', 'Low RAM'],
    image: 'louislam/uptime-kuma:latest',
    defaultPort: 3002,
    ports: [{ hostPort: 3002, containerPort: 3001, protocol: 'tcp' }],
    env: [{ key: 'TZ', value: 'America/New_York' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/uptime-kuma/data`, containerPath: '/app/data', label: 'Monitors & History' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'authentik',
    name: 'Authentik',
    tagline: 'Self-Hosted SSO & Identity Provider',
    description:
      'Protect your homelab with Single Sign-On (OIDC, SAML, LDAP, Proxy Auth), MFA/passkeys, and centralized user management.',
    category: 'Networking & Security',
    icon: 'fingerprint',
    tags: ['Multi-Container'],
    image: 'ghcr.io/goauthentik/server:2024.10',
    defaultPort: 9002,
    ports: [
      { hostPort: 9002, containerPort: 9000, protocol: 'tcp' },
      { hostPort: 9444, containerPort: 9443, protocol: 'tcp' },
    ],
    command: 'server',
    env: [
      { key: 'AUTHENTIK_REDIS__HOST', value: 'authentik-redis' },
      { key: 'AUTHENTIK_POSTGRESQL__HOST', value: 'authentik-db' },
      { key: 'AUTHENTIK_POSTGRESQL__USER', value: 'authentik' },
      { key: 'AUTHENTIK_POSTGRESQL__NAME', value: 'authentik' },
      { key: 'AUTHENTIK_POSTGRESQL__PASSWORD', value: 'authentik_change_me', sensitive: true },
      { key: 'AUTHENTIK_SECRET_KEY', value: 'change_this_secret_key_min_50_chars_for_prod', sensitive: true },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/authentik/media`, containerPath: '/media', label: 'Media Assets' },
      { hostPath: `${APP_DATA_BASE_DIR}/authentik/templates`, containerPath: '/templates', label: 'Templates' },
    ],
    serviceName: 'authentik-server',
    dependsOn: ['authentik-db', 'authentik-redis'],
    serviceCount: 3,
    resourceBadge: 'High RAM',
    extraServicesYaml: `  authentik-db:
    image: postgres:16-alpine
    container_name: authentik-db
    environment:
      - POSTGRES_DB=authentik
      - POSTGRES_USER=authentik
      - POSTGRES_PASSWORD=authentik_change_me
    volumes:
      - ${APP_DATA_BASE_DIR}/authentik/db:/var/lib/postgresql/data
    restart: unless-stopped

  authentik-redis:
    image: redis:7-alpine
    container_name: authentik-redis
    command: --save 60 1 --loglevel warning
    volumes:
      - ${APP_DATA_BASE_DIR}/authentik/redis:/data
    restart: unless-stopped`,
  }),

  // --- Smart Home & Monitoring (8 apps) ---
  defineCatalogApp({
    id: 'home-assistant',
    name: 'Home Assistant',
    tagline: 'Open-Source Smart Home Hub',
    description:
      'Unify Zigbee, Z-Wave, Matter, and Wi-Fi smart devices with fast local automations, energy dashboards, and full privacy.',
    category: 'Smart Home & Monitoring',
    icon: 'home',
    tags: ['Popular'],
    image: 'ghcr.io/home-assistant/home-assistant:stable',
    defaultPort: 8123,
    ports: [{ hostPort: 8123, containerPort: 8123, protocol: 'tcp' }],
    networkMode: 'host',
    privileged: true,
    env: [{ key: 'TZ', value: 'America/New_York' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/home-assistant/config`, containerPath: '/config', label: 'Config & Automations' },
      { hostPath: '/etc/localtime', containerPath: '/etc/localtime', readOnly: true, label: 'System Time' },
    ],
    resourceBadge: 'Medium',
  }),
  defineCatalogApp({
    id: 'frigate',
    name: 'Frigate NVR',
    tagline: 'Local AI Object-Detection NVR',
    description:
      'Real-time RTSP security camera NVR with local person/car/pet detection, hardware decoding, and tight Home Assistant integration.',
    category: 'Smart Home & Monitoring',
    icon: 'camera',
    tags: ['GPU Ready'],
    image: 'ghcr.io/blakeblackshear/frigate:stable',
    defaultPort: 5001,
    ports: [
      { hostPort: 5001, containerPort: 5000, protocol: 'tcp' },
      { hostPort: 8554, containerPort: 8554, protocol: 'tcp' },
      { hostPort: 8555, containerPort: 8555, protocol: 'tcp' },
    ],
    env: [{ key: 'TZ', value: 'America/New_York' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/frigate/config`, containerPath: '/config', label: 'Config & DB' },
      { hostPath: '/mnt/pool/frigate', containerPath: '/media/frigate', label: 'Recordings & Clips' },
    ],
    requiresGpu: true,
    gpuBenefit: 'Hardware-decodes multi-camera RTSP streams via NVDEC or VA-API.',
    resourceBadge: 'GPU Ready',
  }),
  defineCatalogApp({
    id: 'scrypted',
    name: 'Scrypted',
    tagline: 'HomeKit Secure Video & Camera Bridge',
    description:
      'Low-latency video integration platform bridging IP cameras to Apple HomeKit Secure Video, Google Home, and Alexa.',
    category: 'Smart Home & Monitoring',
    icon: 'video',
    image: 'ghcr.io/koush/scrypted:latest',
    defaultPort: 10443,
    defaultProtocol: 'https',
    ports: [{ hostPort: 10443, containerPort: 10443, protocol: 'tcp' }],
    networkMode: 'host',
    env: [{ key: 'SCRYPTED_WEBHOOK_UPDATE_AUTHORIZATION', value: 'Bearer scrypted_local' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/scrypted/volume`, containerPath: '/server/volume', label: 'Plugins & Cameras' },
    ],
    requiresGpu: true,
    gpuBenefit: 'Accelerates live video stream re-encoding and object detection.',
    resourceBadge: 'GPU Ready',
  }),
  defineCatalogApp({
    id: 'grafana',
    name: 'Grafana',
    tagline: 'Interactive Metrics & Dashboards',
    description:
      'Query, visualize, and alert on metrics from Prometheus, Loki, InfluxDB, and databases with gorgeous customizable dashboards.',
    category: 'Smart Home & Monitoring',
    icon: 'bar-chart-3',
    tags: ['Popular', 'Low RAM'],
    image: 'grafana/grafana-oss:latest',
    defaultPort: 3003,
    ports: [{ hostPort: 3003, containerPort: 3000, protocol: 'tcp' }],
    env: [
      { key: 'GF_SECURITY_ADMIN_USER', value: 'admin' },
      { key: 'GF_SECURITY_ADMIN_PASSWORD', value: 'grafana_change_me', sensitive: true },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/grafana/data`, containerPath: '/var/lib/grafana', label: 'Dashboards & DB' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'prometheus',
    name: 'Prometheus',
    tagline: 'Time-Series Metrics Collector',
    description:
      'Industry-standard monitoring engine that scrapes host, container, and service metrics for Grafana dashboards and alerting rules.',
    category: 'Smart Home & Monitoring',
    icon: 'flame',
    tags: ['Low RAM'],
    image: 'prom/prometheus:latest',
    defaultPort: 9090,
    ports: [{ hostPort: 9090, containerPort: 9090, protocol: 'tcp' }],
    env: [],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/prometheus/config`, containerPath: '/etc/prometheus', label: 'Scrape Config' },
      { hostPath: `${APP_DATA_BASE_DIR}/prometheus/data`, containerPath: '/prometheus', label: 'TSDB Data' },
    ],
    resourceBadge: 'Medium',
  }),
  defineCatalogApp({
    id: 'portainer',
    name: 'Portainer CE',
    tagline: 'Docker Container Management UI',
    description:
      'Visual management console for Docker containers, images, volumes, networks, and Compose stacks over HTTPS.',
    category: 'Smart Home & Monitoring',
    icon: 'boxes',
    tags: ['Popular', 'Low RAM'],
    image: 'portainer/portainer-ce:latest',
    defaultPort: 9443,
    defaultProtocol: 'https',
    ports: [
      { hostPort: 9443, containerPort: 9443, protocol: 'tcp' },
      { hostPort: 9000, containerPort: 9000, protocol: 'tcp' },
    ],
    env: [{ key: 'TZ', value: 'America/New_York' }],
    volumes: [
      { hostPath: '/var/run/docker.sock', containerPath: '/var/run/docker.sock', label: 'Docker Socket' },
      { hostPath: `${APP_DATA_BASE_DIR}/portainer/data`, containerPath: '/data', label: 'Portainer Data' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'dozzle',
    name: 'Dozzle',
    tagline: 'Real-Time Docker Log Viewer',
    description:
      'Tiny, zero-config web interface for streaming, searching, and filtering live stdout logs across every running container.',
    category: 'Smart Home & Monitoring',
    icon: 'terminal',
    tags: ['Low RAM'],
    image: 'amir20/dozzle:latest',
    defaultPort: 8888,
    ports: [{ hostPort: 8888, containerPort: 8080, protocol: 'tcp' }],
    env: [],
    volumes: [
      { hostPath: '/var/run/docker.sock', containerPath: '/var/run/docker.sock', readOnly: true, label: 'Docker Socket' },
    ],
    resourceBadge: 'Low RAM',
  }),
  defineCatalogApp({
    id: 'homepage',
    name: 'Homepage',
    tagline: 'Modern Self-Hosted App Dashboard',
    description:
      'Fast, YAML-configured start page with live widgets for Docker containers, Arr queues, Plex/Jellyfin streams, and server stats.',
    category: 'Smart Home & Monitoring',
    icon: 'layout-grid',
    tags: ['Popular', 'Low RAM'],
    image: 'ghcr.io/gethomepage/homepage:latest',
    defaultPort: 3004,
    ports: [{ hostPort: 3004, containerPort: 3000, protocol: 'tcp' }],
    env: [
      { key: 'PUID', value: '1000' },
      { key: 'PGID', value: '1000' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/homepage/config`, containerPath: '/app/config', label: 'YAML Config' },
      { hostPath: '/var/run/docker.sock', containerPath: '/var/run/docker.sock', readOnly: true, label: 'Docker Socket' },
    ],
    resourceBadge: 'Low RAM',
  }),

  // --- Game Servers (4 apps) ---
  defineCatalogApp({
    id: 'crafty-controller',
    name: 'Crafty Controller',
    tagline: 'Minecraft Java & Bedrock Panel',
    description:
      'Sleek web panel for managing multiple Minecraft servers with scheduled backups, player controls, mod loaders, and live console.',
    category: 'Game Servers',
    icon: 'gamepad-2',
    tags: ['Popular'],
    image: 'registry.gitlab.com/crafty-controller/crafty-4:latest',
    defaultPort: 8443,
    defaultProtocol: 'https',
    ports: [
      { hostPort: 8443, containerPort: 8443, protocol: 'tcp' },
      { hostPort: 25565, containerPort: 25565, protocol: 'tcp' },
      { hostPort: 19132, containerPort: 19132, protocol: 'udp' },
    ],
    env: [{ key: 'TZ', value: 'America/New_York' }],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/crafty-controller/backups`, containerPath: '/crafty/backups', label: 'Backups' },
      { hostPath: `${APP_DATA_BASE_DIR}/crafty-controller/logs`, containerPath: '/crafty/logs', label: 'Logs' },
      { hostPath: `${APP_DATA_BASE_DIR}/crafty-controller/servers`, containerPath: '/crafty/servers', label: 'Worlds & JARs' },
      { hostPath: `${APP_DATA_BASE_DIR}/crafty-controller/config`, containerPath: '/crafty/app/config', label: 'Panel Config' },
      { hostPath: `${APP_DATA_BASE_DIR}/crafty-controller/import`, containerPath: '/crafty/import', label: 'Import' },
    ],
    resourceBadge: 'Medium',
  }),
  defineCatalogApp({
    id: 'pterodactyl-wings',
    name: 'Pterodactyl Wings',
    tagline: 'Dedicated Game Server Daemon',
    description:
      'High-performance Go node daemon powering Pterodactyl game server panels with isolated Docker containers and SFTP access.',
    category: 'Game Servers',
    icon: 'server',
    image: 'ghcr.io/pterodactyl/wings:latest',
    defaultPort: 8090,
    ports: [
      { hostPort: 8090, containerPort: 8080, protocol: 'tcp' },
      { hostPort: 2022, containerPort: 2022, protocol: 'tcp' },
    ],
    env: [
      { key: 'TZ', value: 'America/New_York' },
      { key: 'WINGS_UID', value: '988' },
      { key: 'WINGS_GID', value: '988' },
    ],
    volumes: [
      { hostPath: '/var/run/docker.sock', containerPath: '/var/run/docker.sock', label: 'Docker Socket' },
      { hostPath: `${APP_DATA_BASE_DIR}/pterodactyl-wings/config`, containerPath: '/etc/pterodactyl', label: 'Wings Config' },
      { hostPath: `${APP_DATA_BASE_DIR}/pterodactyl-wings/lib`, containerPath: '/var/lib/pterodactyl', label: 'Game Volumes' },
      { hostPath: `${APP_DATA_BASE_DIR}/pterodactyl-wings/logs`, containerPath: '/var/log/pterodactyl', label: 'Logs' },
    ],
    resourceBadge: 'Medium',
  }),
  defineCatalogApp({
    id: 'palworld-server',
    name: 'Palworld Server',
    tagline: 'Dedicated Co-op Survival Server',
    description:
      'Always-on dedicated Palworld server with automatic updates, scheduled restarts, backup rotation, and configurable world rates.',
    category: 'Game Servers',
    icon: 'swords',
    tags: ['Popular'],
    image: 'thijsvanloef/palworld-server-docker:latest',
    defaultPort: 8211,
    ports: [
      { hostPort: 8211, containerPort: 8211, protocol: 'udp' },
      { hostPort: 27015, containerPort: 27015, protocol: 'udp' },
    ],
    env: [
      { key: 'PUID', value: '1000' },
      { key: 'PGID', value: '1000' },
      { key: 'PORT', value: '8211' },
      { key: 'PLAYERS', value: '16' },
      { key: 'MULTITHREADING', value: 'true' },
      { key: 'COMMUNITY', value: 'false' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/palworld-server/data`, containerPath: '/palworld', label: 'World Saves & Config' },
    ],
    resourceBadge: 'High RAM',
  }),
  defineCatalogApp({
    id: 'valheim-server',
    name: 'Valheim Server',
    tagline: 'Dedicated Viking Survival World',
    description:
      'Persistent multiplayer Valheim server with automatic backups, crossplay support, and easy world/seed customization.',
    category: 'Game Servers',
    icon: 'flame',
    image: 'lloesche/valheim-server:latest',
    defaultPort: 2456,
    ports: [
      { hostPort: 2456, containerPort: 2456, protocol: 'udp' },
      { hostPort: 2457, containerPort: 2457, protocol: 'udp' },
    ],
    env: [
      { key: 'SERVER_NAME', value: 'AetherOS Valheim' },
      { key: 'WORLD_NAME', value: 'Dedicated' },
      { key: 'SERVER_PASS', value: 'change_me_secret', sensitive: true },
      { key: 'SERVER_PUBLIC', value: 'true' },
      { key: 'BACKUPS', value: 'true' },
    ],
    volumes: [
      { hostPath: `${APP_DATA_BASE_DIR}/valheim-server/config`, containerPath: '/config', label: 'World & Backups' },
      { hostPath: `${APP_DATA_BASE_DIR}/valheim-server/data`, containerPath: '/opt/valheim', label: 'Game Files' },
    ],
    resourceBadge: 'Medium',
  }),
];
