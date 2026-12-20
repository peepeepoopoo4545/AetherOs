import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const deviceAuth = require('../../backend/deviceAuth.js');
const notifications = require('../../backend/notificationsHelper.js');

test('deviceAuth generates high-entropy prefixed tokens and hashes them without storing plaintext', () => {
  const token = deviceAuth.generateDeviceToken();
  assert.ok(token.startsWith(deviceAuth.DEVICE_TOKEN_PREFIX));
  // 32 random bytes in base64url = 43 characters
  assert.equal(token.length, deviceAuth.DEVICE_TOKEN_PREFIX.length + 43);

  const hash = deviceAuth.hashDeviceToken(token);
  assert.equal(hash.length, 64);
  assert.notEqual(hash, token);

  const { record, plaintextToken } = deviceAuth.createDeviceRecord('iPhone 16 Pro');
  assert.equal(record.name, 'iPhone 16 Pro');
  assert.equal(record.tokenHash, deviceAuth.hashDeviceToken(plaintextToken));
  assert.equal('token' in record, false);
  assert.equal('plaintextToken' in record, false);

  const sanitized = deviceAuth.sanitizeDeviceRecord(record);
  assert.equal('tokenHash' in sanitized, false);
  assert.equal('token' in sanitized, false);
});

test('deviceAuth verifies valid tokens, rejects wrong tokens, and throttles lastUsedAt', () => {
  const { record, plaintextToken } = deviceAuth.createDeviceRecord('Pixel 9');
  assert.ok(deviceAuth.verifyDeviceToken(plaintextToken, [record]));
  assert.equal(deviceAuth.verifyDeviceToken(`${plaintextToken}x`, [record]), null);
  assert.equal(deviceAuth.verifyDeviceToken('short', [record]), null);

  assert.equal(deviceAuth.shouldTouchLastUsed(null, 10000), true);
  const nowIso = new Date(10000).toISOString();
  assert.equal(deviceAuth.shouldTouchLastUsed(nowIso, 11000, 5000), false);
  assert.equal(deviceAuth.shouldTouchLastUsed(nowIso, 16000, 5000), true);
});

test('deviceAuth buildPairingPayload prefers remote URL as serverUrl and strips trailing slashes', () => {
  const payload = deviceAuth.buildPairingPayload({
    localUrl: 'http://192.168.1.42:8080/',
    remoteUrl: 'https://aether.example.com/',
    fallbackServerUrl: 'http://localhost:8080',
    token: 'aether_dev_abc',
    hostname: 'nebula-node',
    version: '1.6.0',
  });
  assert.deepEqual(payload, {
    serverUrl: 'https://aether.example.com',
    localUrl: 'http://192.168.1.42:8080',
    remoteUrl: 'https://aether.example.com',
    token: 'aether_dev_abc',
    name: 'nebula-node',
    version: '1.6.0',
  });

  assert.throws(() => deviceAuth.validatePairingUrl('javascript:alert(1)'));
});

test('deviceAuth store persists 0600 file and immediately revokes tokens', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aether-dev-test-'));
  const filePath = path.join(tmpDir, '.devices.json');
  try {
    const store = deviceAuth.createDeviceStore(filePath, { throttleMs: 1000 });
    const { device, token } = store.add('iPad Mini');
    assert.ok(fs.existsSync(filePath));
    const mode = fs.statSync(filePath).mode & 0o777;
    assert.equal(mode, 0o600);

    const diskContent = fs.readFileSync(filePath, 'utf8');
    assert.equal(diskContent.includes(token), false);

    assert.ok(store.verify(token));
    assert.equal(store.list().length, 1);
    assert.equal(store.revoke(device.id), true);
    assert.equal(store.verify(token), null);
    assert.equal(store.list().length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('notificationsHelper blocks cloud metadata always and gates private LAN IPs behind opt-in', () => {
  assert.equal(notifications.isBlockedIpAddress('169.254.169.254', { allowPrivateLan: true }), true);
  assert.equal(notifications.isBlockedIpAddress('0.0.0.0', { allowPrivateLan: true }), true);
  assert.equal(notifications.isBlockedIpAddress('192.168.1.20', { allowPrivateLan: false }), true);
  assert.equal(notifications.isBlockedIpAddress('192.168.1.20', { allowPrivateLan: true }), false);
  assert.equal(notifications.isBlockedIpAddress('127.0.0.1', { allowPrivateLan: false }), true);
  assert.equal(notifications.isBlockedIpAddress('127.0.0.1', { allowPrivateLan: true }), false);
  assert.equal(notifications.isBlockedIpAddress('8.8.8.8', { allowPrivateLan: false }), false);

  assert.throws(() =>
    notifications.validateWebhookUrlSyntax('http://169.254.169.254/latest/meta-data', {
      allowPrivateLan: true,
    }),
  );
  assert.throws(() =>
    notifications.validateWebhookUrlSyntax('http://192.168.1.50/aether', {
      allowPrivateLan: false,
    }),
  );
  assert.doesNotThrow(() =>
    notifications.validateWebhookUrlSyntax('http://192.168.1.50/aether', {
      allowPrivateLan: true,
    }),
  );
});

test('notificationsHelper formats payloads, normalizes settings, and enforces cooldowns', () => {
  const payload = notifications.formatAlertPayload({
    event: 'highTemp',
    title: 'High CPU',
    message: 'CPU at 90C',
    severity: 'critical',
    hostname: 'nebula-node',
    version: '1.6.0',
  });
  assert.equal(payload.source, 'AetherOS');
  assert.equal(payload.event, 'highTemp');
  assert.equal(payload.severity, 'critical');
  assert.equal(payload.title, 'High CPU');
  assert.equal(payload.message, 'CPU at 90C');
  assert.equal(payload.hostname, 'nebula-node');
  assert.equal(payload.version, '1.6.0');

  const normalized = notifications.normalizeNotificationSettings({
    enabled: true,
    thresholds: { cpuTempC: 999, gpuTempC: 80, diskUsedPercent: 92 },
  });
  assert.equal(normalized.thresholds.cpuTempC, 85); // out-of-range falls back safely
  assert.equal(normalized.thresholds.gpuTempC, 80);
  assert.equal(normalized.thresholds.diskUsedPercent, 92);

  const cooldown = notifications.createAlertCooldownTracker(5000);
  assert.equal(cooldown.shouldSend('highTemp:cpu', 1000), true);
  assert.equal(cooldown.shouldSend('highTemp:cpu', 3000), false);
  assert.equal(cooldown.shouldSend('highTemp:cpu', 7000), true);
  cooldown.reset('highTemp:cpu');
  assert.equal(cooldown.shouldSend('highTemp:cpu', 7100), true);
});
