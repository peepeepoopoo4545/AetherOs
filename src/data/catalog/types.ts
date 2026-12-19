import { AppCatalogTemplate, AppCategory, EnvVarItem, PortMapping, VolumeMapping } from '../../types/serverOs';

export const APP_STACKS_BASE_DIR = '/opt/aetheros/stacks';
export const APP_DATA_BASE_DIR = '/opt/aetheros/appdata';

export interface CuratedCategoryMeta {
  id: AppCategory;
  shortLabel: string;
  description: string;
  icon: string;
}

export const CURATED_CATEGORIES: CuratedCategoryMeta[] = [
  {
    id: 'Media & Entertainment',
    shortLabel: 'Media',
    description: 'Movies, TV, music, podcasts, audiobooks, and comics.',
    icon: 'film',
  },
  {
    id: 'Arr Stack & Downloads',
    shortLabel: 'Arr & Downloads',
    description: 'Automated library management, indexers, and download clients.',
    icon: 'download',
  },
  {
    id: 'AI & Local LLMs',
    shortLabel: 'AI & LLMs',
    description: 'Self-hosted LLMs, image generation, chat UIs, and speech models.',
    icon: 'brain',
  },
  {
    id: 'Cloud, Photos & Productivity',
    shortLabel: 'Cloud & Productivity',
    description: 'Private cloud storage, photos, passwords, notes, and docs.',
    icon: 'cloud',
  },
  {
    id: 'Networking & Security',
    shortLabel: 'Networking',
    description: 'DNS filtering, VPNs, reverse proxies, SSO, and uptime alerts.',
    icon: 'shield',
  },
  {
    id: 'Smart Home & Monitoring',
    shortLabel: 'Smart Home & Ops',
    description: 'Automation, NVR cameras, metrics dashboards, and container ops.',
    icon: 'home',
  },
  {
    id: 'Game Servers',
    shortLabel: 'Game Servers',
    description: 'Dedicated multiplayer game servers and management panels.',
    icon: 'gamepad',
  },
];

export interface CatalogAppInput {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: AppCategory;
  icon: string;
  tags?: string[];
  image: string;
  defaultPort: number;
  defaultProtocol?: 'http' | 'https';
  ports: PortMapping[];
  volumes: VolumeMapping[];
  env?: EnvVarItem[];
  requiresGpu?: boolean;
  gpuBenefit?: string;
  networkMode?: 'host' | 'bridge';
  capAdd?: string[];
  privileged?: boolean;
  command?: string;
  resourceBadge?: 'Low RAM' | 'Medium' | 'High RAM' | 'GPU Ready';
  extraServicesYaml?: string;
  dependsOn?: string[];
  serviceName?: string;
  serviceCount?: number;
  composeOverride?: string;
}

function formatYamlEnv(env: EnvVarItem[]): string {
  if (env.length === 0) return '';
  const lines = env.map((item) => {
    const val = String(item.value).replace(/"/g, '\\"');
    return `      - ${item.key}=${val}`;
  });
  return `    environment:\n${lines.join('\n')}\n`;
}

function formatYamlPorts(ports: PortMapping[], networkMode?: 'host' | 'bridge'): string {
  if (networkMode === 'host' || ports.length === 0) return '';
  const lines = ports.map((p) => {
    const suffix = p.protocol === 'udp' ? '/udp' : '';
    return `      - "${p.hostPort}:${p.containerPort}${suffix}"`;
  });
  return `    ports:\n${lines.join('\n')}\n`;
}

function formatYamlVolumes(volumes: VolumeMapping[]): string {
  if (volumes.length === 0) return '';
  const lines = volumes.map((v) => {
    const ro = v.readOnly ? ':ro' : '';
    return `      - ${v.hostPath}:${v.containerPath}${ro}`;
  });
  return `    volumes:\n${lines.join('\n')}\n`;
}

export function defineCatalogApp(input: CatalogAppInput): AppCatalogTemplate {
  const serviceName = input.serviceName || input.id;
  const env = input.env ?? [
    { key: 'PUID', value: '1000' },
    { key: 'PGID', value: '1000' },
    { key: 'TZ', value: 'America/New_York' },
  ];
  const requiresGpu = Boolean(input.requiresGpu);
  const isMultiContainer = Boolean(input.extraServicesYaml || (input.serviceCount && input.serviceCount > 1));
  const serviceCount = input.serviceCount || (isMultiContainer ? 2 : 1);

  const defaultTags = new Set<string>(input.tags || []);
  if (requiresGpu) defaultTags.add('GPU Ready');
  if (isMultiContainer) defaultTags.add('Multi-Container');
  if (input.resourceBadge === 'Low RAM') defaultTags.add('Low RAM');

  let composeYaml = input.composeOverride;
  if (!composeYaml) {
    const networkLine = input.networkMode === 'host' ? '    network_mode: host\n' : '';
    const privilegedLine = input.privileged ? '    privileged: true\n' : '';
    const commandLine = input.command ? `    command: ${input.command}\n` : '';
    const capAddBlock =
      input.capAdd && input.capAdd.length > 0
        ? `    cap_add:\n${input.capAdd.map((c) => `      - ${c}`).join('\n')}\n`
        : '';
    const dependsBlock =
      input.dependsOn && input.dependsOn.length > 0
        ? `    depends_on:\n${input.dependsOn.map((d) => `      - ${d}`).join('\n')}\n`
        : '';
    const extraBlock = input.extraServicesYaml
      ? `\n${input.extraServicesYaml.replace(/^\r?\n+|\s+$/g, '')}\n`
      : '';

    composeYaml =
      `services:\n` +
      `  ${serviceName}:\n` +
      `    image: ${input.image}\n` +
      `    container_name: ${input.id}\n` +
      privilegedLine +
      networkLine +
      commandLine +
      capAddBlock +
      formatYamlPorts(input.ports, input.networkMode) +
      formatYamlEnv(env) +
      formatYamlVolumes(input.volumes) +
      dependsBlock +
      `    restart: unless-stopped\n` +
      extraBlock;
  }

  return {
    id: input.id,
    slug: input.id,
    name: input.name,
    tagline: input.tagline,
    description: input.description,
    category: input.category,
    icon: input.icon,
    tags: Array.from(defaultTags),
    image: input.image,
    webPort: input.defaultPort,
    defaultPort: input.defaultPort,
    defaultProtocol: input.defaultProtocol,
    defaultGpuEnabled: requiresGpu,
    requiresGpu,
    gpuBenefit:
      input.gpuBenefit ||
      (requiresGpu
        ? 'Uses NVIDIA CUDA or /dev/dri hardware acceleration for faster processing.'
        : 'Runs efficiently on CPU; GPU passthrough is optional.'),
    ports: input.ports,
    volumes: input.volumes,
    env,
    isMultiContainer,
    serviceCount,
    resourceBadge:
      input.resourceBadge || (requiresGpu ? 'GPU Ready' : 'Low RAM'),
    composeYaml,
    composeTemplate: composeYaml,
  };
}
