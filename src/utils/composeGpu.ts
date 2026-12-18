import * as yaml from 'js-yaml';

export interface GpuHostCapabilities {
  hasNvidia: boolean;
  hasDri: boolean;
}

export interface ComposeDeviceReservation {
  driver?: string;
  count?: number | string;
  capabilities?: string[];
  device_ids?: string[];
}

export interface ComposeService {
  image?: string;
  container_name?: string;
  ports?: string[];
  environment?: Record<string, string | number | boolean> | string[];
  volumes?: string[];
  devices?: string[];
  restart?: string;
  deploy?: {
    resources?: {
      limits?: Record<string, unknown>;
      reservations?: {
        devices?: ComposeDeviceReservation[];
        [key: string]: unknown;
      };
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface ComposeFile {
  version?: string;
  name?: string;
  services?: Record<string, ComposeService>;
  volumes?: Record<string, unknown>;
  networks?: Record<string, unknown>;
  [key: string]: unknown;
}

const SLUG_REGEX = /^[a-z0-9][a-z0-9-_]{0,48}$/;

export function sanitizeAppSlug(input: string): string {
  const normalized = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  if (!normalized || !SLUG_REGEX.test(normalized)) {
    throw new Error(`Invalid app slug: "${input}"`);
  }
  return normalized;
}

function isNvidiaDeviceReservation(device: ComposeDeviceReservation): boolean {
  if (!device || typeof device !== 'object') return false;
  if (device.driver === 'nvidia') return true;
  if (Array.isArray(device.capabilities) && device.capabilities.includes('gpu')) {
    return true;
  }
  return false;
}

function isDriDeviceMount(entry: string): boolean {
  return typeof entry === 'string' && entry.split(':')[0].trim() === '/dev/dri';
}

export function detectGpuInCompose(yamlContent: string): {
  enabled: boolean;
  hasNvidiaReservation: boolean;
  hasDriMount: boolean;
} {
  const parsed = yaml.load(yamlContent) as ComposeFile | null;
  if (!parsed || typeof parsed !== 'object' || !parsed.services) {
    return { enabled: false, hasNvidiaReservation: false, hasDriMount: false };
  }

  let hasNvidiaReservation = false;
  let hasDriMount = false;

  for (const service of Object.values(parsed.services)) {
    if (!service || typeof service !== 'object') continue;

    const devices = service.deploy?.resources?.reservations?.devices;
    if (Array.isArray(devices) && devices.some(isNvidiaDeviceReservation)) {
      hasNvidiaReservation = true;
    }

    if (Array.isArray(service.devices) && service.devices.some(isDriDeviceMount)) {
      hasDriMount = true;
    }
  }

  return {
    enabled: hasNvidiaReservation || hasDriMount,
    hasNvidiaReservation,
    hasDriMount,
  };
}

export function applyGpuPassthrough(
  yamlContent: string,
  gpuEnabled: boolean,
  capabilities: GpuHostCapabilities = { hasNvidia: true, hasDri: true },
  targetServiceName?: string,
): string {
  const parsed = yaml.load(yamlContent) as ComposeFile | null;
  if (!parsed || typeof parsed !== 'object' || !parsed.services || typeof parsed.services !== 'object') {
    throw new Error('Docker Compose YAML must define a valid "services" mapping.');
  }

  const serviceKeys = Object.keys(parsed.services);
  if (serviceKeys.length === 0) {
    throw new Error('Docker Compose YAML contains no services.');
  }

  const targetKeys =
    targetServiceName && parsed.services[targetServiceName]
      ? [targetServiceName]
      : [serviceKeys[0]];

  for (const key of serviceKeys) {
    const service = parsed.services[key];
    if (!service || typeof service !== 'object') continue;

    const shouldModify = gpuEnabled ? targetKeys.includes(key) : true;
    if (!shouldModify) continue;

    if (gpuEnabled) {
      if (capabilities.hasNvidia) {
        service.deploy = service.deploy ?? {};
        service.deploy.resources = service.deploy.resources ?? {};
        service.deploy.resources.reservations = service.deploy.resources.reservations ?? {};
        const existingDevices = Array.isArray(service.deploy.resources.reservations.devices)
          ? service.deploy.resources.reservations.devices
          : [];

        if (!existingDevices.some(isNvidiaDeviceReservation)) {
          existingDevices.push({
            driver: 'nvidia',
            count: 'all',
            capabilities: ['gpu'],
          });
        }
        service.deploy.resources.reservations.devices = existingDevices;
      }

      if (capabilities.hasDri) {
        const existingMounts = Array.isArray(service.devices) ? [...service.devices] : [];
        if (!existingMounts.some(isDriDeviceMount)) {
          existingMounts.push('/dev/dri:/dev/dri');
        }
        service.devices = existingMounts;
      }
    } else {
      // Remove NVIDIA GPU reservations and clean up empty nested objects
      const devices = service.deploy?.resources?.reservations?.devices;
      if (Array.isArray(devices)) {
        const filtered = devices.filter((d) => !isNvidiaDeviceReservation(d));
        if (filtered.length > 0) {
          service.deploy!.resources!.reservations!.devices = filtered;
        } else {
          delete service.deploy!.resources!.reservations!.devices;
          if (Object.keys(service.deploy!.resources!.reservations!).length === 0) {
            delete service.deploy!.resources!.reservations;
          }
          if (Object.keys(service.deploy!.resources!).length === 0) {
            delete service.deploy!.resources;
          }
          if (Object.keys(service.deploy!).length === 0) {
            delete service.deploy;
          }
        }
      }

      // Remove /dev/dri mounts
      if (Array.isArray(service.devices)) {
        const filteredMounts = service.devices.filter((d) => !isDriDeviceMount(d));
        if (filteredMounts.length > 0) {
          service.devices = filteredMounts;
        } else {
          delete service.devices;
        }
      }
    }
  }

  return yaml.dump(parsed, {
    indent: 2,
    lineWidth: 100,
    noRefs: true,
    sortKeys: false,
  });
}
