import assert from 'node:assert/strict';
import test from 'node:test';
import * as yaml from 'js-yaml';
import { applyGpuPassthrough } from './composeGpu.ts';
import {
  applyPortsToCompose,
  buildStructuredComposeYaml,
  buildVolumeHostSubpath,
  formatPullCount,
  inferImageDefaults,
  isHttpsLikelyPort,
  normalizeDockerHubItem,
  pickAvailableHostPort,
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

test('isHttpsLikelyPort flags standard HTTPS web UI ports', () => {
  assert.equal(isHttpsLikelyPort(443), true);
  assert.equal(isHttpsLikelyPort(8443), true);
  assert.equal(isHttpsLikelyPort(9443), true);
  assert.equal(isHttpsLikelyPort(8096), false);
  assert.equal(isHttpsLikelyPort(3001), false);
});

test('pickAvailableHostPort skips occupied host ports', () => {
  const used = new Set([3001, 8080, 8443, 8444]);
  assert.equal(pickAvailableHostPort(3001, used), 3002);
  assert.equal(pickAvailableHostPort(8443, used), 8445);
  assert.equal(pickAvailableHostPort(8096, used), 8096);
});

test('buildVolumeHostSubpath converts container mount paths safely', () => {
  assert.equal(buildVolumeHostSubpath('/crafty/app/config'), 'crafty-app-config');
  assert.equal(buildVolumeHostSubpath('/app/data/'), 'app-data');
  assert.equal(buildVolumeHostSubpath('/'), 'data');
});

test('inferImageDefaults sets accurate ports, volumes, and HTTPS protocol for crafty, portainer, uptime-kuma, and qbittorrent', () => {
  const crafty = inferImageDefaults('registry.gitlab.com/crafty-controller/crafty-4:latest');
  assert.equal(crafty.defaultProtocol, 'https');
  assert.equal(crafty.ports[0].hostPort, 8443);
  assert.equal(crafty.ports[0].containerPort, 8443);
  assert.ok(crafty.ports.some((p) => p.containerPort === 19132 && p.protocol === 'udp'));
  assert.ok(crafty.volumes.some((v) => v.containerPath === '/crafty/app/config'));

  const portainer = inferImageDefaults('portainer/portainer-ce');
  assert.equal(portainer.defaultProtocol, 'https');
  assert.equal(portainer.ports[0].containerPort, 9443);

  const kuma = inferImageDefaults('louislam/uptime-kuma');
  assert.equal(kuma.ports[0].hostPort, 3002);
  assert.equal(kuma.ports[0].containerPort, 3001);

  const qbit = inferImageDefaults('linuxserver/qbittorrent');
  assert.equal(qbit.ports[0].hostPort, 8081);
  assert.equal(qbit.ports[0].containerPort, 8081);
});

test('applyPortsToCompose updates ports while preserving GPU reservations, volumes, and env', () => {
  const baseYaml = applyGpuPassthrough(
    buildStructuredComposeYaml({
      slug: 'qbittorrent',
      image: 'lscr.io/linuxserver/qbittorrent:latest',
      ports: [
        { hostPort: 8081, containerPort: 8081, protocol: 'tcp' },
        { hostPort: 6881, containerPort: 6881, protocol: 'tcp' },
      ],
      volumes: [{ hostPath: '/opt/server-os/apps/qbittorrent/config', containerPath: '/config' }],
      env: [{ key: 'WEBUI_PORT', value: '8081' }],
    }),
    true,
    { hasNvidia: true, hasDri: true },
  );

  const updated = applyPortsToCompose(baseYaml, [
    { hostPort: 8082, containerPort: 8081, protocol: 'tcp' },
    { hostPort: 6881, containerPort: 6881, protocol: 'udp' },
  ]);
  const parsed = yaml.load(updated) as {
    services: {
      qbittorrent: {
        ports: string[];
        volumes: string[];
        environment: string[];
        devices: string[];
        deploy: { resources: { reservations: { devices: Array<{ driver: string }> } } };
      };
    };
  };

  assert.deepEqual(parsed.services.qbittorrent.ports, ['8082:8081', '6881:6881/udp']);
  assert.deepEqual(parsed.services.qbittorrent.volumes, [
    '/opt/server-os/apps/qbittorrent/config:/config',
  ]);
  assert.deepEqual(parsed.services.qbittorrent.environment, ['WEBUI_PORT=8081']);
  assert.equal(parsed.services.qbittorrent.deploy.resources.reservations.devices[0].driver, 'nvidia');
  assert.ok(parsed.services.qbittorrent.devices.includes('/dev/dri:/dev/dri'));
});

test('applyPortsToCompose rejects duplicate host port/protocol bindings and out-of-range ports', () => {
  const baseYaml = buildStructuredComposeYaml({
    slug: 'demo',
    image: 'nginx',
    ports: [{ hostPort: 8085, containerPort: 80, protocol: 'tcp' }],
    volumes: [],
    env: [],
  });
  assert.throws(
    () =>
      applyPortsToCompose(baseYaml, [
        { hostPort: 8085, containerPort: 80, protocol: 'tcp' },
        { hostPort: 8085, containerPort: 443, protocol: 'tcp' },
      ]),
    /Duplicate host port/,
  );
  assert.throws(
    () => applyPortsToCompose(baseYaml, [{ hostPort: 70000, containerPort: 80, protocol: 'tcp' }]),
    /Invalid host port/,
  );
});
