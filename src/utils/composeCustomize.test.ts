import assert from 'node:assert/strict';
import test from 'node:test';
import * as yaml from 'js-yaml';
import { APP_CATALOG, CURATED_CATEGORIES } from '../data/appCatalog.ts';
import {
  applyCustomizationsToCompose,
  findPortConflicts,
  listComposeServiceNames,
} from './composeCustomize.ts';

test('curated catalog contains 40+ unique self-hosted apps covering every required category', () => {
  assert.ok(APP_CATALOG.length >= 40, `Expected 40+ apps, got ${APP_CATALOG.length}`);
  assert.equal(APP_CATALOG.length, 51);

  const ids = new Set<string>();
  for (const app of APP_CATALOG) {
    assert.ok(!ids.has(app.id), `Duplicate catalog id: ${app.id}`);
    ids.add(app.id);
    assert.ok(app.composeYaml.includes('services:'), `Missing services block for ${app.id}`);
    // Ensure every template parses as valid YAML
    const parsed = yaml.load(app.composeYaml) as { services?: Record<string, unknown> };
    assert.ok(parsed?.services && Object.keys(parsed.services).length > 0, `Invalid YAML for ${app.id}`);
  }

  for (const cat of CURATED_CATEGORIES) {
    const count = APP_CATALOG.filter((a) => a.category === cat.id).length;
    assert.ok(count >= 4, `Expected category "${cat.id}" to have at least 4 apps, got ${count}`);
  }
});

test('applyCustomizationsToCompose updates ports, volumes, env, and GPU flags while preserving secondary services', () => {
  const immich = APP_CATALOG.find((a) => a.id === 'immich');
  assert.ok(immich);

  const updated = applyCustomizationsToCompose({
    baseYaml: immich.composeYaml,
    ports: [{ hostPort: 2299, containerPort: 2283, protocol: 'tcp' }],
    volumes: [{ hostPath: '/mnt/nvme/photos', containerPath: '/usr/src/app/upload' }],
    env: [{ key: 'DB_HOSTNAME', value: 'immich-postgres' }, { key: 'TZ', value: 'UTC' }],
    gpuEnabled: true,
    gpuCapabilities: { hasNvidia: true, hasDri: false },
  });

  const parsed = yaml.load(updated) as {
    services: Record<string, { ports?: string[]; volumes?: string[]; environment?: string[]; deploy?: unknown }>;
  };

  assert.deepEqual(parsed.services['immich-server'].ports, ['2299:2283']);
  assert.deepEqual(parsed.services['immich-server'].volumes, ['/mnt/nvme/photos:/usr/src/app/upload']);
  assert.ok(parsed.services['immich-server'].environment?.includes('TZ=UTC'));
  assert.ok(parsed.services['immich-server'].deploy);
  assert.ok(parsed.services['immich-redis']);
  assert.ok(parsed.services['immich-postgres']);
  assert.deepEqual(listComposeServiceNames(updated), [
    'immich-server',
    'immich-redis',
    'immich-postgres',
  ]);
});

test('findPortConflicts detects conflicts with installed containers and system services', () => {
  const conflicts = findPortConflicts(
    [
      { hostPort: 8096, containerPort: 8096, protocol: 'tcp' },
      { hostPort: 53, containerPort: 53, protocol: 'udp' },
      { hostPort: 19999, containerPort: 8080, protocol: 'tcp' },
    ],
    [
      {
        id: 'jf1',
        slug: 'jellyfin',
        name: 'Jellyfin',
        image: 'jellyfin/jellyfin:latest',
        category: 'Media & Entertainment',
        description: '',
        status: 'running',
        gpuEnabled: true,
        gpuMode: 'both',
        webPort: 8096,
        webUrl: 'http://localhost:8096',
        uptime: 'Up',
        cpuPercent: 1,
        memoryMb: 200,
        ports: [{ hostPort: 8096, containerPort: 8096, protocol: 'tcp' }],
        env: [],
        composeYaml: '',
        composePath: '',
        logs: [],
      },
    ],
    [{ port: 53, protocol: 'udp', service: 'systemd-resolved' }],
  );

  assert.deepEqual(conflicts, [
    { port: 8096, protocol: 'tcp', source: 'Jellyfin', kind: 'container' },
    { port: 53, protocol: 'udp', source: 'systemd-resolved', kind: 'system' },
  ]);
});
