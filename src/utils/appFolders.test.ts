import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFolder,
  deleteFolder,
  getAppFolderKey,
  getFolderForApp,
  MAX_APP_FOLDERS,
  MAX_FOLDER_NAME_LENGTH,
  moveAppToFolder,
  normalizeFolders,
  removeAppFromFolder,
  renameFolder,
  sanitizeFolderName,
} from './appFolders';

test('getAppFolderKey prefers canonical slug without leading slash', () => {
  assert.equal(getAppFolderKey({ id: 'abc123', slug: '/Immich' }), 'immich');
  assert.equal(getAppFolderKey({ id: 'container-42', slug: '' }), 'container-42');
});

test('sanitizeFolderName trims whitespace and rejects empty or overlong names', () => {
  assert.equal(sanitizeFolderName('  Media   &   TV  '), 'Media & TV');
  assert.throws(() => sanitizeFolderName('   '), /cannot be empty/i);
  assert.throws(() => sanitizeFolderName('A'.repeat(MAX_FOLDER_NAME_LENGTH + 1)), /characters or fewer/i);
});

test('createFolder creates a folder and claims initial apps exclusively', () => {
  const first = createFolder([], 'Media', 'ocean', ['immich', 'jellyfin'], 'fld-media');
  assert.equal(first.folders.length, 1);
  assert.deepEqual(first.created, {
    id: 'fld-media',
    name: 'Media',
    color: 'ocean',
    appKeys: ['immich', 'jellyfin'],
  });

  const second = createFolder(first.folders, 'Photos', 'sage', ['IMMICH'], 'fld-photos');
  assert.equal(second.folders.length, 2);
  assert.deepEqual(second.folders[0].appKeys, ['jellyfin']);
  assert.deepEqual(second.folders[1].appKeys, ['immich']);
});

test('createFolder enforces maximum folder limit', () => {
  let list = [] as ReturnType<typeof normalizeFolders>;
  for (let i = 0; i < MAX_APP_FOLDERS; i += 1) {
    list = createFolder(list, `Folder ${i}`, 'slate', [], `fld-${i}`).folders;
  }
  assert.throws(() => createFolder(list, 'One Too Many', 'slate'), /up to/i);
});

test('moveAppToFolder moves app exclusively between folders and removeAppFromFolder ungroups it', () => {
  let list = createFolder([], 'Media', 'ocean', ['jellyfin'], 'fld-media').folders;
  list = createFolder(list, 'AI', 'lavender', ['ollama'], 'fld-ai').folders;

  list = moveAppToFolder(list, 'jellyfin', 'fld-ai');
  assert.deepEqual(list[0].appKeys, []);
  assert.deepEqual(list[1].appKeys, ['ollama', 'jellyfin']);
  assert.equal(getFolderForApp(list, { id: 'x', slug: 'jellyfin' })?.id, 'fld-ai');

  // Re-moving the same app keeps it deduplicated
  list = moveAppToFolder(list, 'jellyfin', 'fld-ai');
  assert.deepEqual(list[1].appKeys, ['ollama', 'jellyfin']);

  list = removeAppFromFolder(list, 'jellyfin');
  assert.deepEqual(list[1].appKeys, ['ollama']);
  assert.equal(getFolderForApp(list, { id: 'x', slug: 'jellyfin' }), null);
});

test('renameFolder updates name and color without dropping assigned apps', () => {
  const initial = createFolder([], 'Media', 'ocean', ['jellyfin', 'sonarr'], 'fld-media').folders;
  const renamed = renameFolder(initial, 'fld-media', 'Streaming Hub', 'terracotta');
  assert.equal(renamed[0].name, 'Streaming Hub');
  assert.equal(renamed[0].color, 'terracotta');
  assert.deepEqual(renamed[0].appKeys, ['jellyfin', 'sonarr']);
  assert.throws(() => renameFolder(initial, 'missing', 'Nope'), /not found/i);
});

test('deleteFolder removes only the folder so apps return safely to ungrouped', () => {
  const initial = createFolder([], 'Games', 'amber', ['crafty'], 'fld-games').folders;
  const next = deleteFolder(initial, 'fld-games');
  assert.deepEqual(next, []);
  assert.equal(getFolderForApp(next, { id: '1', slug: 'crafty' }), null);
});

test('normalizeFolders strips invalid entries, duplicate IDs, and duplicate app assignments', () => {
  const normalized = normalizeFolders([
    null,
    { id: 'fld-1', name: '  Home   Lab ', color: 'sage', appKeys: ['/Plex', 'plex', 'radarr'] },
    { id: 'fld-1', name: 'Duplicate Id', color: 'ocean', appKeys: ['sonarr'] },
    { id: 'fld-bad', name: '   ', color: 'ocean', appKeys: ['lidarr'] },
    { id: 'fld-2', name: 'Second', color: 'unknown-color', appKeys: ['radarr', 'immich'] },
  ]);

  assert.equal(normalized.length, 2);
  assert.deepEqual(normalized[0], {
    id: 'fld-1',
    name: 'Home Lab',
    color: 'sage',
    appKeys: ['plex', 'radarr'],
  });
  assert.deepEqual(normalized[1], {
    id: 'fld-2',
    name: 'Second',
    color: 'lavender',
    appKeys: ['immich'],
  });
});
