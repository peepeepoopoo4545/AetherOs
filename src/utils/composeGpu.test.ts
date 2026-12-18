import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGpuPassthrough, detectGpuInCompose, sanitizeAppSlug } from './composeGpu';

const SAMPLE_COMPOSE = `services:
  jellyfin:
    image: jellyfin/jellyfin:latest
    container_name: jellyfin
    ports:
      - "8096:8096"
    restart: unless-stopped
`;

test('sanitizeAppSlug normalizes safe slugs and rejects empty/invalid inputs', () => {
  assert.equal(sanitizeAppSlug('AdGuard Home'), 'adguard-home');
  assert.equal(sanitizeAppSlug('  LocalAI_v2  '), 'localai_v2');
  assert.throws(() => sanitizeAppSlug('...'), /Invalid app slug/);
});

test('applyGpuPassthrough injects NVIDIA reservation and /dev/dri mount when enabled', () => {
  const updated = applyGpuPassthrough(SAMPLE_COMPOSE, true, { hasNvidia: true, hasDri: true });
  const detected = detectGpuInCompose(updated);

  assert.equal(detected.enabled, true);
  assert.equal(detected.hasNvidiaReservation, true);
  assert.equal(detected.hasDriMount, true);
  assert.match(updated, /driver: nvidia/);
  assert.match(updated, /count: all/);
  assert.match(updated, /\/dev\/dri:\/dev\/dri/);
});

test('applyGpuPassthrough respects host capabilities when only /dev/dri or only NVIDIA exists', () => {
  const driOnly = applyGpuPassthrough(SAMPLE_COMPOSE, true, { hasNvidia: false, hasDri: true });
  const driDetected = detectGpuInCompose(driOnly);
  assert.equal(driDetected.hasNvidiaReservation, false);
  assert.equal(driDetected.hasDriMount, true);

  const nvidiaOnly = applyGpuPassthrough(SAMPLE_COMPOSE, true, { hasNvidia: true, hasDri: false });
  const nvidiaDetected = detectGpuInCompose(nvidiaOnly);
  assert.equal(nvidiaDetected.hasNvidiaReservation, true);
  assert.equal(nvidiaDetected.hasDriMount, false);
});

test('applyGpuPassthrough cleanly strips GPU config while preserving existing deploy limits', () => {
  const withLimits = `services:
  localai:
    image: localai/localai:latest
    deploy:
      resources:
        limits:
          memory: 8G
`;
  const withGpu = applyGpuPassthrough(withLimits, true, { hasNvidia: true, hasDri: true });
  assert.equal(detectGpuInCompose(withGpu).enabled, true);

  const withoutGpu = applyGpuPassthrough(withGpu, false);
  assert.equal(detectGpuInCompose(withoutGpu).enabled, false);
  assert.match(withoutGpu, /memory: 8G/);
  assert.doesNotMatch(withoutGpu, /driver: nvidia/);
  assert.doesNotMatch(withoutGpu, /\/dev\/dri/);
});

test('applyGpuPassthrough is idempotent when enabled twice', () => {
  const once = applyGpuPassthrough(SAMPLE_COMPOSE, true, { hasNvidia: true, hasDri: true });
  const twice = applyGpuPassthrough(once, true, { hasNvidia: true, hasDri: true });
  assert.equal(once, twice);
});
