export type ContainerStatus = 'running' | 'stopped' | 'restarting' | 'error';

export type GpuVendor = 'nvidia' | 'intel' | 'amd' | 'none';

export type MaterialAccentKey = 'lavender' | 'sage' | 'ocean' | 'terracotta';

export type UiStyleKey =
  | 'zen-minimal'
  | 'mono-list'
  | 'liquid-glass'
  | 'material-you'
  | 'obsidian'
  | 'nordic'
  | 'bento-studio'
  | 'command-center'
  | 'terminal-ops'
  | 'aether-desktop';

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
  redacted?: boolean;
}

export interface AppOverride {
  protocol: 'http' | 'https';
  primaryPort: number | null;
  customUrl: string;
}

export type AppCategory =
  | 'Media & Entertainment'
  | 'Arr Stack & Downloads'
  | 'AI & Local LLMs'
  | 'Cloud, Photos & Productivity'
  | 'Networking & Security'
  | 'Smart Home & Monitoring'
  | 'Game Servers'
  | 'Media'
  | 'AI & ML'
  | 'Cloud'
  | 'Network'
  | 'Utilities';

export interface VolumeMapping {
  hostPath: string;
  containerPath: string;
  readOnly?: boolean;
  label?: string;
}

export interface PortConflictInfo {
  port: number;
  protocol: 'tcp' | 'udp';
  source: string;
  kind: 'container' | 'system';
}

export interface StackServiceSummary {
  id: string;
  name: string;
  service: string;
  image: string;
  status: ContainerStatus;
  cpuPercent: number;
  memoryMb: number;
}

export interface InstalledApp {
  id: string;
  slug: string;
  name: string;
  image: string;
  category: AppCategory;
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
  override?: AppOverride;
  memoryLimitMb?: number | null;
  cpuLimit?: number | null;
  icon?: string;
  serviceCount?: number;
  stackContainers?: StackServiceSummary[];
}

export interface AppCatalogTemplate {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  category: AppCategory;
  icon?: string;
  tags?: string[];
  image: string;
  webPort: number;
  defaultPort?: number;
  defaultProtocol?: 'http' | 'https';
  defaultGpuEnabled: boolean;
  requiresGpu?: boolean;
  gpuBenefit: string;
  ports: PortMapping[];
  volumes?: VolumeMapping[];
  env: EnvVarItem[];
  isMultiContainer?: boolean;
  serviceCount?: number;
  resourceBadge?: 'Low RAM' | 'Medium' | 'High RAM' | 'GPU Ready';
  composeYaml: string;
  composeTemplate?: string;
}

export interface DockerHubResult {
  name: string;
  description: string;
  stars: number;
  pulls: number;
  isOfficial: boolean;
}

export interface ExposedPortInfo {
  port: number;
  protocol: 'tcp' | 'udp';
  isHttpsLikely: boolean;
}

export interface HubInspectResult {
  image: string;
  exposedPorts: ExposedPortInfo[];
  volumes: string[];
  source?: string;
}

export interface MountedDrive {
  fs: string;
  type: string;
  mount: string;
  uuid?: string;
  sizeBytes: number;
  usedBytes: number;
  availableBytes: number;
  usePercent: number;
  protected: boolean;
  persistedInFstab?: boolean;
}

export interface BlockDevice {
  name: string;
  path: string;
  uuid?: string;
  sizeBytes: number;
  fsavailBytes?: number | null;
  usePercent?: number | null;
  type: string;
  fstype: string;
  mountpoint: string | null;
  mountpoints?: string[];
  model: string;
  label: string;
  persistedInFstab?: boolean;
}

export interface DrivesResponse {
  mounted: MountedDrive[];
  blockDevices: BlockDevice[];
  appsBaseDir: string;
}

export type FormatDriveFilesystem = 'ext4' | 'xfs' | 'btrfs' | 'ntfs' | 'exfat';

export interface FormatDrivePayload {
  device: string;
  filesystem: FormatDriveFilesystem;
  label: string;
  repartitionDisk: boolean;
  confirmDevice: string;
}

export interface FormatDriveResponse {
  ok: boolean;
  device: string;
  partition: string;
  uuid?: string;
  filesystem: FormatDriveFilesystem;
  label: string;
  mountPoint: string;
  persistedInFstab?: boolean;
  steps: Array<{ step: string; message: string }>;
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

export interface SetupMountedDrive {
  fs: string;
  type: string;
  mount: string;
  sizeBytes: number;
  availableBytes: number;
}

export interface DetectedGpuDevice {
  pciId: string;
  vendor: GpuVendor;
  model: string;
}

export interface GpuDriverStatus {
  detected: boolean;
  vendor: GpuVendor;
  model: string;
  pciId: string;
  driverInstalled: boolean;
  driverVersion: string;
  containerToolkitInstalled: boolean;
  recommendedPackage: string;
  availablePackages: string[];
  needsInstall: boolean;
  requiresReboot: boolean;
  environmentType?: 'host' | 'container' | 'wsl';
  environmentReason?: string;
  kernelModulesPresent?: boolean;
  orphanedBootKernels?: number;
  message: string;
  allGpus: DetectedGpuDevice[];
}

export interface SetupEnvironmentInfo {
  hostname: string;
  appsBaseDir: string;
  cpu: {
    model: string;
    cores: number;
  };
  memory: {
    totalGb: number;
  };
  gpu: GpuMetrics;
  gpuDrivers?: GpuDriverStatus;
  mountedDrives: SetupMountedDrive[];
}

export interface SetupCompletePayload {
  hostname: string;
  password: string;
  accentKey: MaterialAccentKey;
  uiStyle?: UiStyleKey;
  animationsEnabled?: boolean;
  appsBaseDir: string;
  defaultGpuForNewApps: boolean;
  cloudflareToken?: string;
}

export interface SetupCompleteResponse {
  ok: boolean;
  token: string;
  hostname: string;
  appsBaseDir: string;
  accentKey: MaterialAccentKey;
  uiStyle?: UiStyleKey;
  animationsEnabled?: boolean;
  defaultGpuForNewApps: boolean;
  tunnel: {
    status: 'connected' | 'error' | 'skipped';
    message?: string;
  };
}

export interface SystemVersionInfo {
  configured: boolean;
  repo: string;
  branch: string;
  currentCommit: string;
  latestCommit: string;
  latestMessage: string;
  latestDate: string;
  updateAvailable: boolean;
  appVersion?: string;
  previousVersion?: string;
  lastSeenVersion?: string;
  justUpdated?: boolean;
  updatedAt?: string;
}

export interface WhatsNewState {
  appVersion: string;
  previousVersion: string;
  lastSeenVersion: string;
  justUpdated: boolean;
  updatedAt: string;
}

export interface StreamProgressEvent {
  step: string;
  message: string;
  done?: boolean;
  error?: boolean;
  newCommit?: string;
  bootId?: string;
  requiresReboot?: boolean;
  skippedContainer?: boolean;
  environmentType?: 'host' | 'container' | 'wsl';
  suggestRepair?: boolean;
  failedCommand?: string;
  stderrExcerpt?: string;
}

export interface SystemSettingsData {
  general: {
    hostname: string;
    timezone: string;
    port: number;
    accentKey: MaterialAccentKey;
    uiStyle?: UiStyleKey;
    animationsEnabled?: boolean;
    timezones: string[];
  };
  security: {
    autoLockMinutes: number;
    requiresAuth: boolean;
  };
  gpuDefaults: {
    defaultGpuForNewApps: boolean;
  };
  updates: {
    githubRepo: string;
    githubBranch: string;
  };
  backups: {
    backupDir: string;
  };
}

export type IpAssignmentMode = 'dhcp' | 'static';

export interface NetworkInterfaceInfo {
  iface: string;
  ip4: string;
  ip6: string;
  mac: string;
  speed: number;
  operstate: string;
  editable?: boolean;
  mode?: IpAssignmentMode;
  prefixLength?: number;
  gateway?: string;
  dnsServers?: string[];
  netplanManaged?: boolean;
}

export interface UfwRule {
  num: number;
  to: string;
  action: string;
  from: string;
}

export interface NetworkFirewallData {
  interfaces: NetworkInterfaceInfo[];
  dnsServers: string[];
  netplanAvailable?: boolean;
  ufw: {
    available: boolean;
    active: boolean;
    rules: UfwRule[];
  };
}

export interface ApplyNetworkIpPayload {
  iface: string;
  mode: IpAssignmentMode;
  address?: string;
  prefixLength?: number;
  gateway?: string;
  dnsServers?: string[];
}

export interface ApplyNetworkIpResponse {
  ok: boolean;
  config: {
    iface: string;
    mode: IpAssignmentMode;
    address: string;
    prefixLength: number;
    gateway: string;
    dnsServers: string[];
  };
  ipChanged: boolean;
  redirectUrl: string;
  message: string;
}

export interface CloudflareTunnelStatus {
  status: 'connected' | 'disconnected';
  containerId: string;
  uptime: string;
  logs: string[];
}

export interface BackupEntry {
  filename: string;
  appSlug: string;
  sizeBytes: number;
  createdAt: string;
  path: string;
}

export interface SmbShareItem {
  name: string;
  path: string;
  readOnly: boolean;
  guestOk: boolean;
  comment: string;
}

export interface SmbShareListResponse {
  installed: boolean;
  running: boolean;
  nmbdRunning?: boolean;
  ufwActive?: boolean | null;
  firewallAllowsSmb?: boolean | null;
  firewallStatus?: 'allowed' | 'blocked' | 'unknown';
  firewallWarning?: string | null;
  ufwError?: string | null;
  hasSambaUser?: boolean;
  sambaUserStatus?: 'ready' | 'disabled' | 'missing' | 'error';
  sambaUserError?: string | null;
  serverIp: string;
  shares: SmbShareItem[];
}

export type DeviceTokenScope = 'admin' | 'readonly';

export interface PairedDevice {
  id: string;
  name: string;
  scope: DeviceTokenScope;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface PairingPayload {
  serverUrl: string;
  localUrl: string;
  remoteUrl: string;
  token: string;
  name: string;
  serverId: string;
  version: string;
}

export interface PairedDevicesResponse {
  devices: PairedDevice[];
  suggestedLocalUrl: string;
  hostname: string;
  serverId: string;
  version: string;
}

export interface CreatePairedDeviceResponse extends PairedDevice {
  token: string;
  pairingPayload: PairingPayload;
}

export interface AuthMeResponse {
  type: 'session' | 'device';
  deviceId?: string;
  deviceName?: string;
  scope: DeviceTokenScope;
  serverId: string;
  hostname: string;
  version: string;
}

export interface MobileSummaryResponse {
  hostname: string;
  version: string;
  serverId: string;
  uptimeSeconds: number;
  cpuPercent: number;
  cpuTempC: number;
  memoryPercent: number;
  storagePercent: number;
  gpu: {
    available: boolean;
    vendor: string;
    model: string;
    utilizationPercent: number;
    temperatureC: number;
    vramUsedMb: number;
    vramTotalMb: number;
  };
  runningApps: number;
  stoppedApps: number;
  updateAvailable: boolean;
}

export type AlertEventKey =
  | 'containerStopped'
  | 'highTemp'
  | 'lowDisk'
  | 'backupFailed'
  | 'updateAvailable';

export interface NotificationEndpoint {
  id: string;
  name: string;
  url: string;
  format: 'json' | 'ntfy';
  allowPrivateLan: boolean;
  createdAt: string;
}

export interface AlertHistoryEntry {
  id: string;
  event: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  timestamp: string;
  delivered: number;
  failed: number;
}

export interface NotificationSettingsData {
  enabled: boolean;
  endpoints: NotificationEndpoint[];
  events: Record<AlertEventKey, boolean>;
  thresholds: {
    cpuTempC: number;
    gpuTempC: number;
    diskUsedPercent: number;
  };
  history: AlertHistoryEntry[];
}

export type AppFolderColor = 'lavender' | 'sage' | 'ocean' | 'terracotta' | 'amber' | 'slate';

export interface AppFolder {
  id: string;
  name: string;
  color?: AppFolderColor;
  appKeys: string[];
}
