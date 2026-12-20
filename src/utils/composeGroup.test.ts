import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groupContainersIntoApps,
  isInfraContainer,
  pickPrimaryContainer,
} from '../../backend/composeHelper.js';

function makeContainer(overrides: Record<string, unknown>) {
  return {
    id: 'c-1',
    slug: 'app',
    name: 'app',
    image: 'org/app:latest',
    category: 'Utilities',
    description: 'App',
    status: 'running',
    gpuEnabled: false,
    gpuMode: 'none',
    webPort: null,
    webUrl: null,
    uptime: 'Up 1 hour',
    cpuPercent: 0,
    memoryMb: 0,
    ports: [],
    env: [],
    composeYaml: '',
    composePath: '',
    composeProject: '',
    serviceName: '',
    logs: [],
    ...overrides,
  };
}

test('isInfraContainer identifies database, cache, and broker sidecars', () => {
  assert.equal(isInfraContainer('immich-postgres', 'immich-postgres', 'ghcr.io/immich-app/postgres:14'), true);
  assert.equal(isInfraContainer('immich-redis', 'immich-redis', 'docker.io/valkey/valkey:8-bookworm'), true);
  assert.equal(isInfraContainer('nextcloud-db', 'nextcloud-db', 'mariadb:11'), true);
  assert.equal(isInfraContainer('paperless-broker', 'paperless-broker', 'redis:7'), true);
  assert.equal(isInfraContainer('immich', 'immich-server', 'ghcr.io/immich-app/immich-server:release'), false);
  assert.equal(isInfraContainer('jellyfin', 'jellyfin', 'jellyfin/jellyfin:latest'), false);
});

test('groupContainersIntoApps collapses immich, immich-postgres, and immich-redis into a single immich app', () => {
  const raw = [
    makeContainer({
      id: 'id-pg',
      slug: 'immich',
      name: 'immich-postgres',
      image: 'ghcr.io/immich-app/postgres:14-vectorchord0.4.3-pgvectors0.2.0',
      composeProject: 'immich',
      serviceName: 'immich-postgres',
      cpuPercent: 1.4,
      memoryMb: 320,
    }),
    makeContainer({
      id: 'id-redis',
      slug: 'immich',
      name: 'immich-redis',
      image: 'docker.io/valkey/valkey:8-bookworm',
      composeProject: 'immich',
      serviceName: 'immich-redis',
      cpuPercent: 0.3,
      memoryMb: 48,
    }),
    makeContainer({
      id: 'id-immich',
      slug: 'immich',
      name: 'immich',
      image: 'ghcr.io/immich-app/immich-server:release',
      category: 'Media',
      composeProject: 'immich',
      serviceName: 'immich-server',
      ports: [{ hostPort: 2283, containerPort: 2283, protocol: 'tcp' }],
      webPort: 2283,
      webUrl: 'http://192.168.1.10:2283',
      gpuEnabled: true,
      gpuMode: 'nvidia',
      cpuPercent: 4.5,
      memoryMb: 850,
      composeYaml: 'services:\n  immich-server:\n    image: immich\n',
      composePath: '/opt/aetheros/stacks/immich/docker-compose.yml',
    }),
  ];

  const grouped = groupContainersIntoApps(raw);
  assert.equal(grouped.length, 1);

  const immich = grouped[0];
  assert.equal(immich.id, 'id-immich');
  assert.equal(immich.slug, 'immich');
  assert.equal(immich.name, 'immich');
  assert.equal(immich.webPort, 2283);
  assert.equal(immich.gpuEnabled, true);
  assert.equal(immich.gpuMode, 'nvidia');
  assert.equal(immich.cpuPercent, 6.2);
  assert.equal(immich.memoryMb, 1218);
  assert.equal(immich.serviceCount, 3);
  assert.equal(immich.stackContainers.length, 3);
  assert.deepEqual(
    immich.stackContainers.map((s: { name: string }) => s.name),
    ['immich', 'immich-postgres', 'immich-redis'],
  );
  assert.equal('composeProject' in immich, false);
  assert.equal('serviceName' in immich, false);
});

test('groupContainersIntoApps keeps standalone postgres and redis separate when not in a compose stack', () => {
  const raw = [
    makeContainer({ id: 'pg-1', name: 'postgres', slug: 'postgres', image: 'postgres:16' }),
    makeContainer({ id: 'rd-1', name: 'redis', slug: 'redis', image: 'redis:7' }),
  ];

  const grouped = groupContainersIntoApps(raw);
  assert.equal(grouped.length, 2);
  assert.deepEqual(grouped.map((a) => a.name), ['postgres', 'redis']);
  assert.equal(grouped[0].serviceCount, 1);
  assert.equal(grouped[1].serviceCount, 1);
});

test('pickPrimaryContainer chooses non-infra web container even when names differ from project', () => {
  const members = [
    makeContainer({
      id: 'db',
      name: 'my-stack-db',
      serviceName: 'db',
      image: 'mariadb:11',
      composeProject: 'my-stack',
    }),
    makeContainer({
      id: 'web',
      name: 'my-stack-web',
      serviceName: 'web',
      image: 'org/custom-web:latest',
      composeProject: 'my-stack',
      ports: [{ hostPort: 8080, containerPort: 80, protocol: 'tcp' }],
      webPort: 8080,
    }),
  ];

  const primary = pickPrimaryContainer(members, 'my-stack');
  assert.equal(primary.id, 'web');

  const grouped = groupContainersIntoApps(members);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].name, 'my-stack');
  assert.equal(grouped[0].slug, 'my-stack');
  assert.equal(grouped[0].webPort, 8080);
});

test('groupContainersIntoApps preserves stopped status of primary even if sidecar DB is running', () => {
  const raw = [
    makeContainer({
      id: 'id-main',
      name: 'nextcloud',
      slug: 'nextcloud',
      serviceName: 'nextcloud',
      composeProject: 'nextcloud',
      status: 'stopped',
      cpuPercent: 0,
      memoryMb: 0,
      ports: [{ hostPort: 8088, containerPort: 80, protocol: 'tcp' }],
      webPort: 8088,
    }),
    makeContainer({
      id: 'id-db',
      name: 'nextcloud-db',
      slug: 'nextcloud',
      serviceName: 'nextcloud-db',
      image: 'mariadb:11',
      composeProject: 'nextcloud',
      status: 'running',
      cpuPercent: 0.8,
      memoryMb: 200,
    }),
  ];

  const grouped = groupContainersIntoApps(raw);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].status, 'stopped');
  assert.equal(grouped[0].cpuPercent, 0.8);
  assert.equal(grouped[0].memoryMb, 200);
});
