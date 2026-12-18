import assert from 'node:assert/strict';
import test from 'node:test';
import * as yaml from 'js-yaml';
import {
  applyResourceLimitsToCompose,
  extractCloudflareTunnelToken,
  normalizeGithubRepo,
  parseAetherSmbShares,
  parseDockerStatsOutput,
  parseUfwStatusOutput,
  removeAetherSmbShare,
  resolveEffectiveWebUrl,
  updateEnvFileContent,
  upsertAetherSmbShare,
  validateAppsBaseDir,
  validateCustomLaunchUrl,
  validateHostname,
  validateSmbShareName,
  validateTimezone,
  validateUfwPortSpec,
} from './systemHelpers.ts';

test('validateHostname and validateTimezone accept safe values and reject shell metacharacters', () => {
  assert.equal(validateHostname('aether-node-02'), 'aether-node-02');
  assert.throws(() => validateHostname('bad host; rm -rf /'));

  assert.equal(validateTimezone('America/Los_Angeles'), 'America/Los_Angeles');
  assert.equal(validateTimezone('UTC'), 'UTC');
  assert.throws(() => validateTimezone('../../etc/passwd'));
});

test('normalizeGithubRepo handles owner/repo and full GitHub URLs safely', () => {
  assert.equal(normalizeGithubRepo('aetheros/aether-server'), 'aetheros/aether-server');
  assert.equal(
    normalizeGithubRepo('https://github.com/my-org/my-repo.git'),
    'my-org/my-repo',
  );
  assert.throws(() => normalizeGithubRepo('https://evil.example.com/foo/bar'));
});

test('validateUfwPortSpec & parseUfwStatusOutput parse rules cleanly', () => {
  assert.equal(validateUfwPortSpec('8096'), '8096');
  assert.equal(validateUfwPortSpec('25565/TCP'), '25565/tcp');
  assert.throws(() => validateUfwPortSpec('99999'));
  assert.throws(() => validateUfwPortSpec('80; id'));

  const parsed = parseUfwStatusOutput(`
Status: active

     To                         Action      From
     --                         ------      ----
[ 1] 22/tcp                     ALLOW IN    Anywhere
[ 2] 8080/tcp                   ALLOW IN    Anywhere
[ 3] 8096                       ALLOW IN    192.168.1.0/24
`);
  assert.equal(parsed.active, true);
  assert.equal(parsed.rules.length, 3);
  assert.deepEqual(parsed.rules[1], {
    num: 2,
    to: '8080/tcp',
    action: 'ALLOW IN',
    from: 'Anywhere',
  });
});

test('validateCustomLaunchUrl & resolveEffectiveWebUrl enforce http/https and handle overrides', () => {
  assert.equal(validateCustomLaunchUrl('https://192.168.1.42:8443/'), 'https://192.168.1.42:8443');
  assert.throws(() => validateCustomLaunchUrl('javascript:alert(1)'));

  const resolved = resolveEffectiveWebUrl({
    host: '192.168.1.42',
    protocol: 'https',
    primaryPort: 8443,
    fallbackPort: 8000,
  });
  assert.deepEqual(resolved, {
    webPort: 8443,
    webUrl: 'https://192.168.1.42:8443',
  });
});

test('upsertAetherSmbShare, parseAetherSmbShares, and removeAetherSmbShare manage blocks cleanly', () => {
  assert.equal(validateSmbShareName('media_pool'), 'media_pool');
  assert.throws(() => validateSmbShareName('bad share!'));

  const base = '[global]\n   workgroup = WORKGROUP\n';
  const withShare = upsertAetherSmbShare(base, {
    name: 'media_pool',
    path: '/mnt/pool/media',
    readOnly: false,
    guestOk: true,
    comment: 'Media Library',
  });
  const parsed = parseAetherSmbShares(withShare);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].path, '/mnt/pool/media');
  assert.equal(parsed[0].guestOk, true);

  const removed = removeAetherSmbShare(withShare, 'media_pool');
  assert.equal(parseAetherSmbShares(removed).length, 0);
  assert.ok(removed.includes('[global]'));
});

test('parseDockerStatsOutput parses CPU % and MiB/GiB memory measurements', () => {
  const stats = parseDockerStatsOutput(
    'abc123456789|14.25%|1.5GiB / 64GiB\ndef987654321|0.80%|420MiB / 64GiB\n',
  );
  assert.deepEqual(stats.get('abc123456789'), {
    id: 'abc123456789',
    cpuPercent: 14.3,
    memoryMb: 1536,
  });
  assert.deepEqual(stats.get('def987654321'), {
    id: 'def987654321',
    cpuPercent: 0.8,
    memoryMb: 420,
  });
});

test('updateEnvFileContent preserves existing keys and updates/adds target keys cleanly', () => {
  const updated = updateEnvFileContent('PORT=8080\nADMIN_PASSWORD=oldpass\n', {
    PORT: '8443',
    GITHUB_REPO: 'owner/repo',
  });
  assert.ok(updated.includes('PORT=8443'));
  assert.ok(updated.includes('ADMIN_PASSWORD=oldpass'));
  assert.ok(updated.includes('GITHUB_REPO=owner/repo'));
});

test('applyResourceLimitsToCompose sets and clears memory/cpu limits without clobbering GPU reservations', () => {
  const base = `
services:
  localai:
    image: localai/localai:latest
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: all
              capabilities:
                - gpu
`;
  const withLimits = applyResourceLimitsToCompose(base, { memoryLimitMb: 4096, cpuLimit: 4 });
  const parsed = yaml.load(withLimits) as {
    services: { localai: { deploy: { resources: { limits: { memory: string; cpus: string }; reservations: { devices: unknown[] } } } } };
  };
  assert.equal(parsed.services.localai.deploy.resources.limits.memory, '4096M');
  assert.equal(parsed.services.localai.deploy.resources.limits.cpus, '4');
  assert.equal(parsed.services.localai.deploy.resources.reservations.devices.length, 1);

  const cleared = applyResourceLimitsToCompose(withLimits, { memoryLimitMb: null, cpuLimit: null });
  const parsedCleared = yaml.load(cleared) as {
    services: { localai: { deploy: { resources: { limits?: unknown; reservations: { devices: unknown[] } } } } };
  };
  assert.equal(parsedCleared.services.localai.deploy.resources.limits, undefined);
  assert.equal(parsedCleared.services.localai.deploy.resources.reservations.devices.length, 1);
});

test('extractCloudflareTunnelToken accepts raw tokens and full Cloudflare install commands safely', () => {
  const sampleToken = 'eyJhIjoiYWJjZGVmMTIzNDU2Nzg5MCIsInQiOiIwMTIzNDU2NyIsInMiOiJhYmNkZWYifQ==';

  assert.equal(extractCloudflareTunnelToken(sampleToken), sampleToken);
  assert.equal(extractCloudflareTunnelToken(`"${sampleToken}"`), sampleToken);
  assert.equal(
    extractCloudflareTunnelToken(`sudo cloudflared service install ${sampleToken}`),
    sampleToken,
  );
  assert.equal(
    extractCloudflareTunnelToken(
      `docker run cloudflare/cloudflared:latest tunnel --no-autoupdate run --token "${sampleToken}"`,
    ),
    sampleToken,
  );
  assert.equal(
    extractCloudflareTunnelToken(`TUNNEL_TOKEN='${sampleToken}'`),
    sampleToken,
  );

  assert.throws(() => extractCloudflareTunnelToken(''));
  assert.throws(() => extractCloudflareTunnelToken('too-short'));
  assert.throws(() => extractCloudflareTunnelToken(`sudo cloudflared service install ${sampleToken}; rm -rf /`));
  assert.throws(() => extractCloudflareTunnelToken(`${sampleToken} && id`));
});

test('validateAppsBaseDir allows safe absolute paths and rejects traversal or OS directories', () => {
  assert.equal(validateAppsBaseDir('/opt/server-os/apps/'), '/opt/server-os/apps');
  assert.equal(validateAppsBaseDir('/mnt//pool/apps'), '/mnt/pool/apps');
  assert.equal(validateAppsBaseDir('/media/nvme/docker-data'), '/media/nvme/docker-data');

  assert.throws(() => validateAppsBaseDir(''));
  assert.throws(() => validateAppsBaseDir('relative/path'));
  assert.throws(() => validateAppsBaseDir('/mnt/pool/../etc'));
  assert.throws(() => validateAppsBaseDir('/'));
  assert.throws(() => validateAppsBaseDir('/etc'));
  assert.throws(() => validateAppsBaseDir('/etc/aether'));
  assert.throws(() => validateAppsBaseDir('/var'));
});
