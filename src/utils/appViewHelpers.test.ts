import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFleetSummary,
  filterApps,
  formatContainerMemory,
  formatPortSummary,
  getVisibleApps,
  sortApps,
} from './appViewHelpers';
import type { InstalledApp } from '../types/serverOs';

function makeApp(overrides: Partial<InstalledApp>): InstalledApp {
  return {
    id: overrides.id || 'id-1',
    slug: overrides.slug || 'app-1',
    name: overrides.name || 'App 1',
    image: overrides.image || 'org/app:latest',
    category: overrides.category || 'Utilities',
    description: overrides.description || 'Sample service',
    status: overrides.status || 'running',
    gpuEnabled: overrides.gpuEnabled ?? false,
    gpuMode: overrides.gpuMode || 'none',
    webPort: 'webPort' in overrides ? (overrides.webPort ?? null) : 8080,
    webUrl: overrides.webUrl ?? 'http://localhost:8080',
    uptime: overrides.uptime || 'Up 2 hours',
    cpuPercent: overrides.cpuPercent ?? 1.2,
    memoryMb: overrides.memoryMb ?? 256,
    ports: overrides.ports ?? [{ hostPort: 8080, containerPort: 8080, protocol: 'tcp' }],
    env: [],
    composeYaml: '',
    composePath: '',
    logs: [],
  };
}

const sampleApps: InstalledApp[] = [
  makeApp({ id: '1', slug: 'jellyfin', name: 'Jellyfin', status: 'running', gpuEnabled: true, webPort: 8096, cpuPercent: 14.2, memoryMb: 1536, category: 'Media' }),
  makeApp({ id: '2', slug: 'uptime-kuma', name: 'Uptime Kuma', status: 'running', gpuEnabled: false, webPort: 3001, cpuPercent: 2.1, memoryMb: 180, category: 'Network' }),
  makeApp({ id: '3', slug: 'ollama', name: 'Ollama', status: 'stopped', gpuEnabled: true, webPort: 11434, cpuPercent: 0, memoryMb: 0, category: 'AI & ML' }),
  makeApp({ id: '4', slug: 'aetheros-cloudflared', name: 'aetheros-cloudflared', status: 'running' }),
];

test('getVisibleApps hides the managed cloudflared container', () => {
  const visible = getVisibleApps(sampleApps);
  assert.equal(visible.length, 3);
  assert.equal(visible.some((a) => a.slug.includes('cloudflared')), false);
});

test('filterApps filters by query, status, and GPU', () => {
  assert.equal(filterApps(sampleApps, '8096', 'all').length, 1);
  assert.equal(filterApps(sampleApps, '', 'running').length, 2);
  assert.equal(filterApps(sampleApps, '', 'stopped').length, 1);
  assert.equal(filterApps(sampleApps, '', 'gpu').length, 2);
  assert.equal(filterApps(sampleApps, 'ollama', 'running').length, 0);
});

test('sortApps sorts accurately by name, status, port, cpu, and memory', () => {
  const visible = getVisibleApps(sampleApps);
  assert.deepEqual(sortApps(visible, 'name', 'asc').map((a) => a.slug), ['jellyfin', 'ollama', 'uptime-kuma']);
  assert.deepEqual(sortApps(visible, 'port', 'asc').map((a) => a.slug), ['uptime-kuma', 'jellyfin', 'ollama']);
  assert.deepEqual(sortApps(visible, 'cpu', 'desc').map((a) => a.slug), ['jellyfin', 'uptime-kuma', 'ollama']);
  assert.deepEqual(sortApps(visible, 'memory', 'desc').map((a) => a.slug), ['jellyfin', 'uptime-kuma', 'ollama']);
  assert.equal(sortApps(visible, 'status', 'asc')[2].slug, 'ollama');
});

test('computeFleetSummary computes live totals excluding hidden containers', () => {
  const summary = computeFleetSummary(sampleApps);
  assert.equal(summary.total, 3);
  assert.equal(summary.running, 2);
  assert.equal(summary.stopped, 1);
  assert.equal(summary.gpuCount, 2);
  assert.equal(summary.totalCpuPercent, 16.3);
  assert.equal(summary.totalMemoryMb, 1716);
  assert.equal(summary.topActive[0].slug, 'jellyfin');
});

test('formatContainerMemory and formatPortSummary format edge cases cleanly', () => {
  assert.equal(formatContainerMemory(512), '512 MB');
  assert.equal(formatContainerMemory(1536), '1.5 GB');
  assert.equal(formatPortSummary(sampleApps[0]), '8080:8080');
  assert.equal(
    formatPortSummary(makeApp({ ports: [{ hostPort: 80, containerPort: 80, protocol: 'tcp' }, { hostPort: 443, containerPort: 443, protocol: 'tcp' }] })),
    '80:80 +1',
  );
  assert.equal(formatPortSummary(makeApp({ ports: [], webPort: null })), '—');
});
