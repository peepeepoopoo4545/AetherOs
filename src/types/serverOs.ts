export type ContainerStatus = 'running' | 'stopped' | 'restarting' | 'error';

export type GpuVendor = 'nvidia' | 'intel' | 'amd' | 'none';

export type MaterialAccentKey = 'lavender' | 'sage' | 'ocean' | 'terracotta';

export interface GpuMetrics {
  available: boolean;
  vendor: GpuVendor;
  model: string;
  utilizationPercent: number;
  vramUsedMb: number;
  vramTotalMb: number;
  temperatureC: number;
  driverVersion: string;
  hasNvidia: boolean;
  hasDri: boolean;
  driDevices: string[];
}

export interface SystemStats {
  hostname: string;
  osName: string;
  ipAddress: string;
  uptimeSeconds: number;
  timestamp: string;
  cpu: {
    model: string;
    cores: number;
    loadPercent: number;
    temperatureC: number;
    history: number[];
  };
  memory: {
    usedGb: number;
    totalGb: number;
    percent: number;
    cachedGb: number;
  };
  storage: {
    poolName: string;
    mountPoint: string;
    usedTb: number;
    totalTb: number;
    percent: number;
    filesystem: string;
  };
  network: {
    iface: string;
    rxMbps: number;
    txMbps: number;
    rxTotalGb: number;
    txTotalGb: number;
  };
  gpu: GpuMetrics;
}

export interface PortMapping {
  hostPort: number;
  containerPort: number;
  protocol: 'tcp' | 'udp';
}

export interface EnvVarItem {
  key: string;
  value: string;
  sensitive?: boolean;
}

export interface InstalledApp {
  id: string;
  slug: string;
  name: string;
  image: string;
  category: 'Media' | 'AI & ML' | 'Cloud' | 'Network' | 'Utilities';
  description: string;
  status: ContainerStatus;
  gpuEnabled: boolean;
  gpuMode: 'nvidia' | 'dri' | 'both' | 'none';
  webPort: number | null;
  webUrl: string | null;
  uptime: string;
  cpuPercent: number;
  memoryMb: number;
  ports: PortMapping[];
  env: EnvVarItem[];
  composeYaml: string;
  composePath: string;
  logs: string[];
}

export interface AppCatalogTemplate {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  category: 'Media' | 'AI & ML' | 'Cloud' | 'Network' | 'Utilities';
  image: string;
  webPort: number;
  defaultGpuEnabled: boolean;
  gpuBenefit: string;
  ports: PortMapping[];
  env: EnvVarItem[];
  composeYaml: string;
}

export interface DockerHubResult {
  name: string;
  description: string;
  stars: number;
  pulls: number;
  isOfficial: boolean;
}

export interface MountedDrive {
  fs: string;
  type: string;
  mount: string;
  sizeBytes: number;
  usedBytes: number;
  availableBytes: number;
  usePercent: number;
  protected: boolean;
}

export interface BlockDevice {
  name: string;
  path: string;
  sizeBytes: number;
  type: string;
  fstype: string;
  mountpoint: string | null;
  model: string;
  label: string;
}

export interface DrivesResponse {
  mounted: MountedDrive[];
  blockDevices: BlockDevice[];
  appsBaseDir: string;
}

export interface FileEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
  permissions: string;
  protected: boolean;
}

export interface FileListingResponse {
  currentPath: string;
  parentPath: string | null;
  entries: FileEntry[];
}

export interface AuthStatus {
  requiresAuth: boolean;
  requiresSetup: boolean;
  authenticated: boolean;
}
