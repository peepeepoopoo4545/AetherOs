import assert from 'node:assert/strict';
import test from 'node:test';
import * as yaml from 'js-yaml';
import { applyGpuPassthrough } from './composeGpu.ts';
import {
  buildStructuredComposeYaml,
  formatPullCount,
  inferImageDefaults,
  normalizeDockerHubItem,
} from './dockerHub.ts';

test('normalizeDockerHubItem uses repo_name when present', () => {
  const res = normalizeDockerHubItem({
    repo_name: 'linuxserver/plex',
    namespace: 'linuxserver',
    name: 'plex',
    short_description: 'Plex Media Server',
    star_count: 4120,
    pull_count: 500000000,
    is_official: false,
  });

  assert.deepEqual(res, {
    name: 'linuxserver/plex',
    description: 'Plex Media Server',
    stars: 4120,
    pulls: 500000000,
    isOfficial: false,
  });
});

test('normalizeDockerHubItem strips library namespace when repo_name is missing', () => {
  const res = normalizeDockerHubItem({
    namespace: 'library',
    name: 'postgres',
    is_official: true,
    star_count: 18200,
    pull_count: 1200000000,
  });

  assert.deepEqual(res, {
    name: 'postgres',
    description: 'Docker Hub container image',
    stars: 18200,
    pulls: 1200000000,
    isOfficial: true,
  });
});

test('normalizeDockerHubItem builds namespace/name when repo_name is missing for non-library repo', () => {
  const res = normalizeDockerHubItem({
    namespace: 'louislam',
    name: 'uptime-kuma',
    short_description: 'Fancy self-hosted monitoring tool',
    star_count: 9100,
    pull_count: 85000000,
    is_official: false,
  });

  assert.equal(res.name, 'louislam/uptime-kuma');
  assert.equal(res.isOfficial, false);
  assert.equal(res.stars, 9100);
});

test('inferImageDefaults sets GPU true and port 11434 for ollama/ollama', () => {
  const inferred = inferImageDefaults('ollama/ollama', 'Run Llama 3 locally');
  assert.equal(inferred.slug, 'ollama');
  assert.equal(inferred.defaultGpuEnabled, true);
  assert.equal(inferred.ports[0].hostPort, 11434);
  assert.equal(inferred.volumes[0].containerPath, '/root/.ollama');
});

test('buildStructuredComposeYaml emits valid YAML and composes cleanly with GPU passthrough', () => {
  const baseYaml = buildStructuredComposeYaml({
    slug: 'ollama',
    image: 'ollama/ollama:latest',
    ports: [{ hostPort: 11434, containerPort: 11434, protocol: 'tcp' }],
    volumes: [{ hostPath: '/opt/server-os/apps/ollama/models', containerPath: '/root/.ollama' }],
    env: [{ key: 'OLLAMA_HOST', value: '0.0.0.0' }],
  });

  const withGpu = applyGpuPassthrough(baseYaml, true, { hasNvidia: true, hasDri: true });
  const parsed = yaml.load(withGpu) as {
    services: {
      ollama: {
        image: string;
        ports: string[];
        volumes: string[];
        environment: string[];
        devices: string[];
        deploy: { resources: { reservations: { devices: Array<{ driver: string }> } } };
      };
    };
  };

  assert.equal(parsed.services.ollama.image, 'ollama/ollama:latest');
  assert.deepEqual(parsed.services.ollama.ports, ['11434:11434']);
  assert.deepEqual(parsed.services.ollama.volumes, ['/opt/server-os/apps/ollama/models:/root/.ollama']);
  assert.deepEqual(parsed.services.ollama.environment, ['OLLAMA_HOST=0.0.0.0']);
  assert.equal(parsed.services.ollama.deploy.resources.reservations.devices[0].driver, 'nvidia');
  assert.ok(parsed.services.ollama.devices.includes('/dev/dri:/dev/dri'));
});

test('buildStructuredComposeYaml supports command and networkMode host', () => {
  const hostYaml = buildStructuredComposeYaml({
    slug: 'homeassistant',
    image: 'homeassistant/home-assistant',
    ports: [{ hostPort: 8123, containerPort: 8123, protocol: 'tcp' }],
    volumes: [],
    env: [],
    command: 'hass --config /config',
    networkMode: 'host',
  });
  const parsed = yaml.load(hostYaml) as {
    services: { homeassistant: { network_mode?: string; command?: string; ports?: string[] } };
  };
  assert.equal(parsed.services.homeassistant.network_mode, 'host');
  assert.equal(parsed.services.homeassistant.command, 'hass --config /config');
  assert.equal(parsed.services.homeassistant.ports, undefined);
});

test('formatPullCount formats thousands, millions, and billions cleanly', () => {
  assert.equal(formatPullCount(950), '950 pulls');
  assert.equal(formatPullCount(45000000), '45M pulls');
  assert.equal(formatPullCount(1500000000), '1.5B pulls');
});
