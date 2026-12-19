import * as yaml from 'js-yaml';
import {
  EnvVarItem,
  InstalledApp,
  PortConflictInfo,
  PortMapping,
  VolumeMapping,
} from '../types/serverOs';
import { applyGpuPassthrough, ComposeFile, GpuHostCapabilities } from './composeGpu';

export interface CustomizeComposeOptions {
  baseYaml: string;
  ports?: PortMapping[];
  volumes?: VolumeMapping[];
  env?: EnvVarItem[];
  gpuEnabled: boolean;
  gpuCapabilities: GpuHostCapabilities;
}

export function applyCustomizationsToCompose(options: CustomizeComposeOptions): string {
  const parsed = yaml.load(options.baseYaml) as ComposeFile | null;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !parsed.services ||
    typeof parsed.services !== 'object'
  ) {
    throw new Error('Invalid Docker Compose YAML: missing "services" mapping.');
  }

  const serviceKeys = Object.keys(parsed.services);
  if (serviceKeys.length === 0) {
    throw new Error('Invalid Docker Compose YAML: no services defined.');
  }

  const primaryKey = serviceKeys[0];
  const service = parsed.services[primaryKey];
  if (!service || typeof service !== 'object') {
    throw new Error('Primary service definition is invalid.');
  }

  if (options.ports && service.network_mode !== 'host') {
    const validPorts: string[] = [];
    for (const p of options.ports) {
      const host = Number(p.hostPort);
      const container = Number(p.containerPort);
      if (!Number.isInteger(host) || host < 1 || host > 65535) continue;
      if (!Number.isInteger(container) || container < 1 || container > 65535) continue;
      const suffix = p.protocol === 'udp' ? '/udp' : '';
      validPorts.push(`${host}:${container}${suffix}`);
    }
    if (validPorts.length > 0) {
      service.ports = validPorts;
    }
  }

  if (options.volumes) {
    const nextVolumes = options.volumes
      .filter((v) => v.hostPath.trim() && v.containerPath.trim())
      .map((v) => {
        const host = v.hostPath.trim();
        const container = v.containerPath.trim();
        return `${host}:${container}${v.readOnly ? ':ro' : ''}`;
      });
    if (nextVolumes.length > 0) {
      service.volumes = nextVolumes;
    }
  }

  if (options.env) {
    const cleaned = options.env
      .filter((item) => item.key.trim().length > 0)
      .map((item) => `${item.key.trim()}=${item.value ?? ''}`);
    if (cleaned.length > 0) {
      service.environment = cleaned;
    } else {
      delete service.environment;
    }
  }

  const updatedYaml = yaml.dump(parsed, {
    indent: 2,
    lineWidth: 110,
    noRefs: true,
    sortKeys: false,
  });

  return applyGpuPassthrough(updatedYaml, options.gpuEnabled, options.gpuCapabilities, primaryKey);
}

export interface HostUsedPort {
  port: number;
  protocol: 'tcp' | 'udp';
  service: string;
}

export function findPortConflicts(
  candidatePorts: PortMapping[],
  installedApps: InstalledApp[],
  hostUsedPorts: HostUsedPort[] = [],
  ignoreAppSlug?: string,
): PortConflictInfo[] {
  const conflicts: PortConflictInfo[] = [];
  const seen = new Set<string>();

  for (const candidate of candidatePorts) {
    const hostPort = Number(candidate.hostPort);
    const protocol = candidate.protocol === 'udp' ? 'udp' : 'tcp';
    if (!Number.isInteger(hostPort) || hostPort < 1 || hostPort > 65535) continue;
    const key = `${hostPort}/${protocol}`;

    for (const app of installedApps) {
      if (ignoreAppSlug && app.slug === ignoreAppSlug) continue;
      for (const bound of app.ports || []) {
        const boundProto = bound.protocol === 'udp' ? 'udp' : 'tcp';
        if (Number(bound.hostPort) === hostPort && boundProto === protocol) {
          if (!seen.has(key)) {
            seen.add(key);
            conflicts.push({
              port: hostPort,
              protocol,
              source: app.name,
              kind: 'container',
            });
          }
        }
      }
    }

    if (!seen.has(key)) {
      const sysMatch = hostUsedPorts.find(
        (h) => Number(h.port) === hostPort && h.protocol === protocol,
      );
      if (sysMatch) {
        seen.add(key);
        conflicts.push({
          port: hostPort,
          protocol,
          source: sysMatch.service || 'System service',
          kind: 'system',
        });
      }
    }
  }

  return conflicts;
}

export function listComposeServiceNames(composeYaml: string): string[] {
  try {
    const parsed = yaml.load(composeYaml) as ComposeFile | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.services) return [];
    return Object.keys(parsed.services);
  } catch {
    return [];
  }
}
