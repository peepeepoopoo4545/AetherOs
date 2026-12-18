import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHostWebUrl,
  classifyTemperature,
  classifyUtilization,
  formatNetworkSpeed,
  formatUptime,
  formatVram,
} from './telemetryFormat';

test('classifyUtilization categorizes load thresholds accurately', () => {
  assert.equal(classifyUtilization(22), 'nominal');
  assert.equal(classifyUtilization(65), 'moderate');
  assert.equal(classifyUtilization(91), 'critical');
});

test('classifyTemperature categorizes thermal thresholds accurately', () => {
  assert.equal(classifyTemperature(48), 'nominal');
  assert.equal(classifyTemperature(72), 'moderate');
  assert.equal(classifyTemperature(86), 'critical');
});

test('formatUptime renders human-readable server uptime strings', () => {
  assert.equal(formatUptime(14 * 86400 + 6 * 3600 + 24 * 60), '14d 6h 24m');
  assert.equal(formatUptime(3660), '1h 1m');
  assert.equal(formatUptime(180), '3m');
});

test('formatVram and formatNetworkSpeed format tabular metrics cleanly', () => {
  assert.equal(formatVram(4096, 12288), '4.0 / 12.0 GB');
  assert.equal(formatVram(0, 0), 'Shared');
  assert.equal(formatNetworkSpeed(0.45), '450 KB/s');
  assert.equal(formatNetworkSpeed(14.23), '14.2 MB/s');
});

test('buildHostWebUrl validates ports and formats HTTP URLs', () => {
  assert.equal(buildHostWebUrl('192.168.1.42', 8096), 'http://192.168.1.42:8096');
  assert.equal(buildHostWebUrl('192.168.1.42', null), null);
  assert.equal(buildHostWebUrl('192.168.1.42', 70000), null);
});
