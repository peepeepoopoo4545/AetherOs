import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cascadeWindowPosition,
  clampWindowRect,
  computeSnappedRect,
  DEFAULT_DESKTOP_STATE,
  detectSnapEdge,
  filterSpotlightItems,
  sanitizeDesktopState,
} from './desktopState';

test('detectSnapEdge recognizes left and right viewport edges accurately', () => {
  assert.equal(detectSnapEdge(10, 1440), 'left');
  assert.equal(detectSnapEdge(1430, 1440), 'right');
  assert.equal(detectSnapEdge(720, 1440), null);
});

test('computeSnappedRect splits desktop cleanly between top bar and dock', () => {
  const left = computeSnappedRect('left', 1440, 900, 52, 76, 10);
  const right = computeSnappedRect('right', 1440, 900, 52, 76, 10);
  assert.equal(left.x, 10);
  assert.equal(left.width, 705);
  assert.equal(left.y, 62);
  assert.equal(left.height, 752);
  assert.equal(right.x, 725);
  assert.equal(right.width, 705);
});

test('clampWindowRect enforces minimums and keeps window title bar reachable', () => {
  const clamped = clampWindowRect(
    { x: 5000, y: 10, width: 100, height: 100 },
    1280,
    720,
    52,
    76,
  );
  assert.equal(clamped.width, 340);
  assert.equal(clamped.height, 240);
  assert.ok(clamped.y >= 56);
  assert.ok(clamped.x <= 1280);
});

test('cascadeWindowPosition offsets sequential windows without escaping viewport', () => {
  const first = cascadeWindowPosition(0, 1440, 900, 800, 520, 52);
  const second = cascadeWindowPosition(1, 1440, 900, 800, 520, 52);
  assert.equal(second.x - first.x, 28);
  assert.equal(second.y - first.y, 28);
});

test('sanitizeDesktopState falls back cleanly for corrupt data and clamps grid coordinates', () => {
  const fallback = sanitizeDesktopState(null);
  assert.equal(fallback.wallpaper.type, 'shader');
  assert.equal(fallback.widgets.length, DEFAULT_DESKTOP_STATE.widgets.length);

  const sanitized = sanitizeDesktopState({
    wallpaper: { type: 'invalid', shaderId: 'cyber-grid', videoUrl: 123 },
    widgets: [
      { id: 'w1', type: 'telemetry', col: 99, row: -4, colSpan: 5, rowSpan: 1 },
      { id: 'bad', type: 'nope' },
    ],
    pinnedAppSlugs: ['immich', 42],
  });
  assert.equal(sanitized.wallpaper.type, 'shader');
  assert.equal(sanitized.wallpaper.shaderId, 'cyber-grid');
  assert.equal(sanitized.wallpaper.videoUrl, '');
  assert.equal(sanitized.widgets.length, 1);
  assert.equal(sanitized.widgets[0].col, 3);
  assert.equal(sanitized.widgets[0].row, 0);
  assert.equal(sanitized.widgets[0].colSpan, 2);
  assert.deepEqual(sanitized.pinnedAppSlugs, ['immich']);
});

test('filterSpotlightItems supports multi-word matching across title, subtitle, and keywords', () => {
  const items = [
    { id: '1', group: 'apps' as const, title: 'Immich', subtitle: 'Photos :2283', keywords: 'gallery backup' },
    { id: '2', group: 'actions' as const, title: 'Run Backup', subtitle: 'Create snapshot', keywords: 'archive' },
    { id: '3', group: 'settings' as const, title: 'UI Styles', subtitle: 'Switch theme', keywords: 'desktop' },
  ];
  assert.deepEqual(filterSpotlightItems(items, 'immich 2283').map((i) => i.id), ['1']);
  assert.deepEqual(filterSpotlightItems(items, 'desktop').map((i) => i.id), ['3']);
  assert.equal(filterSpotlightItems(items, '').length, 3);
});
