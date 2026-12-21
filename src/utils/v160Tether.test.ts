import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { APP_CATALOG } from '../data/appCatalog';

const require = createRequire(import.meta.url);
const deviceAuth = require('../../backend/deviceAuth.js');
const composeHelper = require('../../backend/composeHelper.js');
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

test('deviceAuth buildPairingPayload prefers remote URL, strips trailing slashes, and includes serverId', () => {
  const payload = deviceAuth.buildPairingPayload({
    localUrl: 'http://192.168.1.42:8080/',
    remoteUrl: 'https://aether.example.com/',
    fallbackServerUrl: 'http://localhost:8080',
    token: 'aether_dev_abc',
    hostname: 'nebula-node',
    serverId: '11111111-2222-4333-8444-555555555555',
    version: '1.6.0',
  });
  assert.deepEqual(payload, {
    serverUrl: 'https://aether.example.com',
    localUrl: 'http://192.168.1.42:8080',
    remoteUrl: 'https://aether.example.com',
    token: 'aether_dev_abc',
    name: 'nebula-node',
    serverId: '11111111-2222-4333-8444-555555555555',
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

test('deviceAuth persists stable serverId UUID across reloads and enforces admin/readonly scopes', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aether-serverid-test-'));
  const filePath = path.join(tmpDir, '.devices.json');
  try {
    const store1 = deviceAuth.createDeviceStore(filePath);
    const id1 = store1.getServerId();
    assert.match(id1, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

    const { device: adminDev, token: adminTok } = store1.add('Pixel Admin', { scope: 'admin' });
    const { device: roDev, token: roTok } = store1.add('Pixel Widget', { scope: 'readonly' });
    assert.equal(adminDev.scope, 'admin');
    assert.equal(roDev.scope, 'readonly');
    assert.throws(() => store1.add('Bad Scope', { scope: 'superroot' }));

    const store2 = deviceAuth.createDeviceStore(filePath);
    assert.equal(store2.getServerId(), id1);
    assert.equal(store2.verify(adminTok)?.scope, 'admin');
    assert.equal(store2.verify(roTok)?.scope, 'readonly');

    // Legacy records without a scope default to admin
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    delete raw.devices[0].scope;
    fs.writeFileSync(filePath, JSON.stringify(raw), { mode: 0o600 });
    store2.reload();
    assert.equal(store2.getServerId(), id1);
    assert.equal(deviceAuth.sanitizeDeviceRecord(raw.devices[0]).scope, 'admin');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('deviceAuth readonly policy allows telemetry/views and blocks mutations, writes, power, updates, and backups', () => {
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('GET', '/api/health'), true);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('GET', '/api/auth/me'), true);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('GET', '/api/mobile/summary'), true);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('GET', '/api/stats'), true);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('GET', '/api/apps'), true);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('GET', '/api/apps/immich/logs'), true);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('GET', '/api/drives'), true);

  assert.equal(deviceAuth.isReadOnlyAllowedRequest('GET', '/api/auth/devices'), false);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('GET', '/api/settings'), false);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('POST', '/api/apps/install'), false);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('POST', '/api/files/mkdir'), false);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('DELETE', '/api/files'), false);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('POST', '/api/system/reboot'), false);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('POST', '/api/system/update'), false);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('POST', '/api/backups/restore'), false);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('DELETE', '/api/backups/foo.tar.gz'), false);
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('DELETE', '/api/auth/devices/123'), false);
});

test('native Android Bearer tokens work over HTTP and WebSocket with no Origin header, and enforce readonly/revoke immediately', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aether-ws-android-'));
  const filePath = path.join(tmpDir, '.devices.json');
  const store = deviceAuth.createDeviceStore(filePath);
  const { device: adminDev, token: adminTok } = store.add('Android Admin', { scope: 'admin' });
  const { token: roTok } = store.add('Android ReadOnly', { scope: 'readonly' });

  const server = http.createServer((req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = store.verify(bearer, { touch: true });
    if (!verified) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Authentication required.' }));
      return;
    }
    if (
      verified.scope === 'readonly' &&
      !deviceAuth.isReadOnlyAllowedRequest(req.method || 'GET', req.url || '/')
    ) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Read-only device token cannot perform this action.' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, serverId: store.getServerId(), scope: verified.scope }));
  });

  const sendWsText = (socket: import('node:stream').Duplex, text: string) => {
    const payload = Buffer.from(text, 'utf8');
    const header =
      payload.length < 126
        ? Buffer.from([0x81, payload.length])
        : Buffer.from([0x81, 126, (payload.length >> 8) & 0xff, payload.length & 0xff]);
    socket.write(Buffer.concat([header, payload]));
  };
  const closeWs = (socket: import('node:stream').Duplex, code: number) => {
    socket.end(Buffer.from([0x88, 0x02, (code >> 8) & 0xff, code & 0xff]));
  };
  const decodeClientTextFrame = (buf: Buffer): string | null => {
    if (buf.length < 6) return null;
    const masked = (buf[1] & 0x80) !== 0;
    let len = buf[1] & 0x7f;
    let offset = 2;
    if (len === 126) {
      len = buf.readUInt16BE(2);
      offset = 4;
    }
    if (!masked || buf.length < offset + 4 + len) return null;
    const mask = buf.subarray(offset, offset + 4);
    const data = Buffer.from(buf.subarray(offset + 4, offset + 4 + len));
    for (let i = 0; i < data.length; i += 1) data[i] ^= mask[i % 4];
    return data.toString('utf8');
  };

  server.on('upgrade', (request, socket) => {
    if (!deviceAuth.isAllowedWsOrigin(request.headers.origin, request.headers.host)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    const key = String(request.headers['sec-websocket-key'] || '');
    const accept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    socket.on('data', (chunk: Buffer) => {
      const text = decodeClientTextFrame(chunk);
      if (!text) return;
      let msg: any;
      try {
        msg = JSON.parse(text);
      } catch {
        return;
      }
      const verified = msg?.type === 'auth' ? store.verify(msg.token) : null;
      if (!verified) {
        sendWsText(socket, JSON.stringify({ type: 'error', message: 'Unauthorized' }));
        closeWs(socket, 4401);
        return;
      }
      if (verified.scope === 'readonly') {
        sendWsText(socket, JSON.stringify({ type: 'error', message: 'Read-only blocked' }));
        closeWs(socket, 4403);
        return;
      }
      sendWsText(socket, JSON.stringify({ type: 'ready', scope: verified.scope }));
      closeWs(socket, 1000);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  try {
    // Origin checks
    assert.equal(deviceAuth.isAllowedWsOrigin(undefined, `127.0.0.1:${port}`), true);
    assert.equal(deviceAuth.isAllowedWsOrigin('', `127.0.0.1:${port}`), true);
    assert.equal(deviceAuth.isAllowedWsOrigin(`http://127.0.0.1:${port}`, `127.0.0.1:${port}`), true);
    assert.equal(deviceAuth.isAllowedWsOrigin('https://evil.example', `127.0.0.1:${port}`), false);

    // HTTP Bearer checks
    const roSummary = await fetch(`http://127.0.0.1:${port}/api/mobile/summary`, {
      headers: { Authorization: `Bearer ${roTok}` },
    });
    assert.equal(roSummary.status, 200);
    const roMutate = await fetch(`http://127.0.0.1:${port}/api/apps/install`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${roTok}` },
    });
    assert.equal(roMutate.status, 403);

    // WS with NO Origin header (as sent by native Android clients)
    const runWsAuth = (token: string) =>
      new Promise<{ msg: any; code: number }>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/api/terminal`);
        let lastMsg: any = null;
        ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'auth', token })));
        ws.addEventListener('message', (ev) => {
          lastMsg = JSON.parse(String(ev.data));
        });
        ws.addEventListener('close', (ev) => resolve({ msg: lastMsg, code: ev.code }));
      });

    const adminWsResult = await runWsAuth(adminTok);
    assert.equal(adminWsResult.msg?.type, 'ready');
    assert.equal(adminWsResult.code, 1000);

    const roWsResult = await runWsAuth(roTok);
    assert.equal(roWsResult.msg?.type, 'error');
    assert.equal(roWsResult.code, 4403);

    // Revoking admin token immediately blocks both HTTP and WS
    assert.equal(store.revoke(adminDev.id), true);
    const revokedHttp = await fetch(`http://127.0.0.1:${port}/api/mobile/summary`, {
      headers: { Authorization: `Bearer ${adminTok}` },
    });
    assert.equal(revokedHttp.status, 401);
    const revokedWsResult = await runWsAuth(adminTok);
    assert.equal(revokedWsResult.msg?.type, 'error');
    assert.equal(revokedWsResult.code, 4401);
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Crafty Controller catalog entry includes /crafty/import and composeHelper detects 1000:0 ownership spec', () => {
  const crafty = APP_CATALOG.find((app) => app.id === 'crafty-controller');
  assert.ok(crafty, 'crafty-controller catalog entry must exist');
  const volumes = crafty.volumes ?? [];
  const containerPaths = volumes.map((v) => v.containerPath);
  for (const requiredMount of [
    '/crafty/backups',
    '/crafty/logs',
    '/crafty/servers',
    '/crafty/app/config',
    '/crafty/import',
  ]) {
    assert.ok(
      containerPaths.includes(requiredMount),
      `Expected Crafty catalog entry to mount ${requiredMount}`,
    );
  }
  const composeTemplate = crafty.composeTemplate ?? '';
  assert.ok(composeTemplate.includes('/crafty/import'));

  const craftySpec = composeHelper.detectVolumeOwnershipSpec(composeTemplate);
  assert.deepEqual(craftySpec, {
    uid: 1000,
    gid: 0,
    dirMode: 0o2775,
    fileMode: 0o664,
    recursive: true,
    label: 'Crafty Controller (1000:0)',
  });

  const puidSpec = composeHelper.detectVolumeOwnershipSpec(`
services:
  jellyfin:
    image: lscr.io/linuxserver/jellyfin:latest
    environment:
      - PUID=1000
      - PGID=1001
`);
  assert.equal(puidSpec.uid, 1000);
  assert.equal(puidSpec.gid, 1001);
  assert.equal(puidSpec.recursive, false);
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
