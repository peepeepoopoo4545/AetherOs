import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDockerLogDemuxer,
  inferPrimaryComposeService,
  validateTarEntries,
} from '../../backend/composeHelper.js';
import { parseMemUnitToMb } from '../../backend/systemGuard.js';

function makeMuxFrame(streamType: 0 | 1 | 2, text: string): Buffer {
  const payload = Buffer.from(text, 'utf8');
  const header = Buffer.alloc(8);
  header[0] = streamType;
  header.writeUInt32BE(payload.length, 4);
  return Buffer.concat([header, payload]);
}

test('createDockerLogDemuxer handles split multiplexed headers and payloads across chunks', () => {
  const lines: string[] = [];
  const demux = createDockerLogDemuxer((line: string) => lines.push(line));

  const frame1 = makeMuxFrame(1, 'hello from stdout\nsecond line\n');
  const frame2 = makeMuxFrame(2, 'warning from stderr\n');
  const frame3 = makeMuxFrame(1, 'trailing line without newline');
  const combined = Buffer.concat([frame1, frame2, frame3]);

  // Feed tiny uneven chunks splitting both headers and payloads
  for (let i = 0; i < combined.length; i += 3) {
    demux.push(combined.subarray(i, i + 3));
  }
  demux.flush();

  assert.deepEqual(lines, [
    'hello from stdout',
    'second line',
    'warning from stderr',
    'trailing line without newline',
  ]);
});

test('createDockerLogDemuxer handles raw non-multiplexed TTY logs and flushes partial line', () => {
  const lines: string[] = [];
  const demux = createDockerLogDemuxer((line: string) => lines.push(line));

  demux.push(Buffer.from('first ', 'utf8'));
  demux.push(Buffer.from('line\nsecond ', 'utf8'));
  demux.push(Buffer.from('part', 'utf8'));
  demux.flush();

  assert.deepEqual(lines, ['first line', 'second part']);
});

test('validateTarEntries accepts valid app archives and rejects traversal or unexpected roots', () => {
  assert.equal(
    validateTarEntries(
      ['jellyfin/', 'jellyfin/docker-compose.yml', './jellyfin/config/system.xml'],
      'jellyfin',
    ),
    true,
  );
  assert.throws(() => validateTarEntries([], 'jellyfin'), /empty/);
  assert.throws(() => validateTarEntries(['/etc/passwd'], 'jellyfin'), /Unsafe/);
  assert.throws(() => validateTarEntries(['../escape.txt'], 'jellyfin'), /traversal/);
  assert.throws(() => validateTarEntries(['jellyfin/../etc/shadow'], 'jellyfin'), /traversal/);
  assert.throws(() => validateTarEntries(['other-app/data.db'], 'jellyfin'), /unexpected top-level/);
  assert.throws(() => validateTarEntries(['jellyfin/bad\0name'], 'jellyfin'), /Unsafe/);
});

test('inferPrimaryComposeService chooses application service over database/cache sidecars', () => {
  const immichCompose = `
services:
  immich-redis:
    image: redis:7-alpine
  immich-postgres:
    image: postgres:16-alpine
  immich-server:
    image: ghcr.io/immich-app/immich-server:release
    ports:
      - "2283:2283"
`;
  assert.equal(inferPrimaryComposeService(immichCompose, 'immich'), 'immich-server');

  const singleCompose = `
services:
  app:
    image: nginx:alpine
`;
  assert.equal(inferPrimaryComposeService(singleCompose, 'my-site'), 'app');
  assert.throws(() => inferPrimaryComposeService('not: valid: yaml: [', 'bad'));
});

test('parseMemUnitToMb distinguishes SI decimal units from IEC binary units', () => {
  assert.equal(parseMemUnitToMb('500MiB'), 500);
  assert.equal(parseMemUnitToMb('500MB'), 477); // 500 * 1e6 / 1024^2 = 476.837
  assert.equal(parseMemUnitToMb('1GiB'), 1024);
  assert.equal(parseMemUnitToMb('1GB'), 954); // 1e9 / 1024^2 = 953.674
  assert.equal(parseMemUnitToMb('2048KiB'), 2);
  assert.equal(parseMemUnitToMb('1000KB'), 1);
  assert.equal(parseMemUnitToMb('1TiB'), 1048576);
  assert.equal(parseMemUnitToMb('1TB'), 953674);
  assert.equal(parseMemUnitToMb('invalid'), 0);
});
