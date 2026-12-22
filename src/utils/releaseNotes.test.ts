import test from 'node:test';
import assert from 'node:assert/strict';
import { CURRENT_APP_VERSION, RELEASE_NOTES } from '../data/changelog';
import {
  compareSemver,
  getReleasesSince,
  normalizeVersion,
  parseSemver,
  shouldShowWhatsNew,
} from './releaseNotes';

test('changelog includes current v1.6.1 release at the top with entries and highlights', () => {
  assert.equal(CURRENT_APP_VERSION, '1.6.1');
  assert.ok(RELEASE_NOTES.length >= 9);
  assert.equal(RELEASE_NOTES[0].version, '1.6.1');
  assert.equal(RELEASE_NOTES[0].codename, 'Orbit');
  assert.ok(RELEASE_NOTES[0].highlights.length > 0);
  assert.ok(RELEASE_NOTES[0].entries.length > 0);
  assert.equal(RELEASE_NOTES[1].version, '1.6.0');
  assert.equal(RELEASE_NOTES[1].codename, 'Tether');
});

test('normalizeVersion and parseSemver handle v-prefixes and invalid values', () => {
  assert.equal(normalizeVersion('v1.6.1'), '1.6.1');
  assert.equal(normalizeVersion(' 1.4.0 '), '1.4.0');
  assert.deepEqual(parseSemver('v1.6.1'), [1, 6, 1]);
  assert.equal(parseSemver('invalid'), null);
});

test('compareSemver orders semantic versions accurately', () => {
  assert.equal(compareSemver('1.6.1', '1.6.0'), 1);
  assert.equal(compareSemver('1.6.0', '1.5.3'), 1);
  assert.equal(compareSemver('1.5.3', '1.5.2'), 1);
  assert.equal(compareSemver('1.5.2', '1.5.1'), 1);
  assert.equal(compareSemver('1.5.1', '1.5.0'), 1);
  assert.equal(compareSemver('1.5.0', '1.4.0'), 1);
  assert.equal(compareSemver('1.4.0', '1.3.2'), 1);
  assert.equal(compareSemver('v1.6.1', '1.6.1'), 0);
  assert.equal(compareSemver('1.3.1', '1.6.1'), -1);
});

test('getReleasesSince returns upgraded release range newest-first', () => {
  const from131 = getReleasesSince('1.3.1', '1.6.1');
  assert.deepEqual(
    from131.map((r) => r.version),
    ['1.6.1', '1.6.0', '1.5.3', '1.5.2', '1.5.1', '1.5.0', '1.4.0', '1.3.2'],
  );

  const from160 = getReleasesSince('1.6.0', '1.6.1');
  assert.deepEqual(
    from160.map((r) => r.version),
    ['1.6.1'],
  );

  const fallback = getReleasesSince('', '1.6.1');
  assert.deepEqual(
    fallback.map((r) => r.version),
    ['1.6.1'],
  );
});

test('shouldShowWhatsNew suppresses modal during first-time setup and shows after upgrade', () => {
  assert.equal(
    shouldShowWhatsNew({ requiresSetup: true, appVersion: '1.6.1', lastSeenVersion: '1.6.0', justUpdated: true }),
    false,
  );
  assert.equal(
    shouldShowWhatsNew({ requiresSetup: false, appVersion: '1.6.1', lastSeenVersion: '1.6.0', justUpdated: false }),
    true,
  );
  assert.equal(
    shouldShowWhatsNew({ requiresSetup: false, appVersion: '1.6.1', lastSeenVersion: '1.6.1', justUpdated: true }),
    true,
  );
  assert.equal(
    shouldShowWhatsNew({ requiresSetup: false, appVersion: '1.6.1', lastSeenVersion: '1.6.1', justUpdated: false }),
    false,
  );
  assert.equal(
    shouldShowWhatsNew({ requiresSetup: false, appVersion: '1.6.1', lastSeenVersion: '', justUpdated: false }),
    false,
  );
});
