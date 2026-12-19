import test from 'node:test';
import assert from 'node:assert/strict';
import { CURRENT_APP_VERSION, RELEASE_NOTES } from '../data/changelog';
import {
  compareSemver,
  findReleaseByVersion,
  getReleasesSince,
  normalizeVersion,
  parseSemver,
  shouldShowWhatsNew,
} from './releaseNotes';

test('changelog includes current v1.5.0 release at the top with entries and highlights', () => {
  assert.equal(CURRENT_APP_VERSION, '1.5.0');
  const latest = findReleaseByVersion(CURRENT_APP_VERSION);
  assert.ok(latest, 'Expected release note for CURRENT_APP_VERSION');
  assert.ok(latest.highlights.length >= 3);
  assert.ok(latest.entries.length >= 5);
  assert.equal(RELEASE_NOTES[0].version, CURRENT_APP_VERSION);
});

test('normalizeVersion and parseSemver handle v-prefixes and invalid values', () => {
  assert.equal(normalizeVersion('v1.5.0'), '1.5.0');
  assert.equal(normalizeVersion('  1.4.0  '), '1.4.0');
  assert.deepEqual(parseSemver('v1.5.0'), [1, 5, 0]);
  assert.deepEqual(parseSemver('2.0.1-beta.1'), [2, 0, 1]);
  assert.equal(parseSemver('initial'), null);
  assert.equal(parseSemver(''), null);
});

test('compareSemver orders semantic versions accurately', () => {
  assert.equal(compareSemver('1.5.0', '1.4.0'), 1);
  assert.equal(compareSemver('1.3.2', '1.4.0'), -1);
  assert.equal(compareSemver('v1.5.0', '1.5.0'), 0);
  assert.equal(compareSemver('1.10.0', '1.9.9'), 1);
});

test('getReleasesSince returns upgraded release range newest-first', () => {
  const from131 = getReleasesSince('1.3.1', '1.5.0');
  assert.deepEqual(
    from131.map((r) => r.version),
    ['1.5.0', '1.4.0', '1.3.2'],
  );

  const from140 = getReleasesSince('1.4.0', '1.5.0');
  assert.deepEqual(
    from140.map((r) => r.version),
    ['1.5.0'],
  );

  const fallback = getReleasesSince('', '1.5.0');
  assert.deepEqual(
    fallback.map((r) => r.version),
    ['1.5.0'],
  );
});

test('shouldShowWhatsNew suppresses modal during first-time setup and shows after upgrade', () => {
  assert.equal(
    shouldShowWhatsNew({ requiresSetup: true, appVersion: '1.5.0', lastSeenVersion: '1.4.0', justUpdated: true }),
    false,
  );
  assert.equal(
    shouldShowWhatsNew({ requiresSetup: false, appVersion: '1.5.0', lastSeenVersion: '1.4.0', justUpdated: false }),
    true,
  );
  assert.equal(
    shouldShowWhatsNew({ requiresSetup: false, appVersion: '1.5.0', lastSeenVersion: '1.5.0', justUpdated: true }),
    true,
  );
  assert.equal(
    shouldShowWhatsNew({ requiresSetup: false, appVersion: '1.5.0', lastSeenVersion: '1.5.0', justUpdated: false }),
    false,
  );
  assert.equal(
    shouldShowWhatsNew({ requiresSetup: false, appVersion: '1.5.0', lastSeenVersion: '', justUpdated: false }),
    false,
  );
});
