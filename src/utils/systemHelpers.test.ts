import assert from 'node:assert/strict';
import test from 'node:test';
import * as yaml from 'js-yaml';
import {
  applyResourceLimitsToCompose,
  checkUfwAllowsSmb,
  ensureGlobalSmbSettings,
  extractCloudflareTunnelToken,
  isLegacyPascalOrOlderNvidia,
  normalizeGithubRepo,
  parseAetherSmbShares,
  parseDockerStatsOutput,
  parseLspciGpuOutput,
  parseUfwStatusOutput,
  parseUbuntuDriversOutput,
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
  assert.equal(validateSmbShareName('1tb-hdd'), '1tb-hdd');
  assert.throws(() => validateSmbShareName('bad share!'));

  const base = '[global]\n   workgroup = WORKGROUP\n';
  const withGuestGlobal = ensureGlobalSmbSettings(base, { requireGuestMap: true });
  assert.ok(withGuestGlobal.includes('map to guest = bad user'));
  assert.ok(withGuestGlobal.includes('server min protocol = SMB2'));
  assert.ok(withGuestGlobal.includes('usershare allow guests = yes'));

  const withShare = upsertAetherSmbShare(withGuestGlobal, {
    name: '1tb-hdd',
    path: '/mnt/1tb-hdd',
    readOnly: false,
    guestOk: true,
    comment: '1TB Storage',
  });
  assert.ok(withShare.includes('available = yes'));
  assert.ok(withShare.includes('writable = yes'));
  assert.ok(withShare.includes('public = yes'));
  assert.ok(!withShare.includes('valid users = aether'));

  const withAuthShare = upsertAetherSmbShare(base, {
    name: 'media_pool',
    path: '/mnt/pool/media',
    readOnly: false,
    guestOk: false,
    comment: 'Media Library',
  });
  assert.ok(withAuthShare.includes('valid users = aether'));
  assert.ok(withAuthShare.includes('force user = aether'));
  assert.ok(withAuthShare.includes('force create mode = 0664'));
  assert.ok(withAuthShare.includes('force directory mode = 0775'));

  const parsed = parseAetherSmbShares(withShare);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, '1tb-hdd');
  assert.equal(parsed[0].path, '/mnt/1tb-hdd');
  assert.equal(parsed[0].guestOk, true);

  const removed = removeAetherSmbShare(withShare, '1tb-hdd');
  assert.equal(parseAetherSmbShares(removed).length, 0);
  assert.ok(removed.includes('[global]'));
});

test('ensureGlobalSmbSettings upgrades legacy SMB1 settings and creates [global] when missing', () => {
  const legacy = '[global]\n   server min protocol = NT1\n   disable netbios = yes\n[existing]\n   path = /srv/x\n';
  const upgraded = ensureGlobalSmbSettings(legacy, { requireGuestMap: false });
  assert.ok(upgraded.includes('workgroup = WORKGROUP'));
  assert.ok(upgraded.includes('server min protocol = SMB2'));
  assert.ok(upgraded.includes('disable netbios = no'));
  assert.ok(upgraded.includes('[existing]'));
  assert.ok(!upgraded.includes('map to guest = bad user'));

  const created = ensureGlobalSmbSettings('', { requireGuestMap: true });
  assert.ok(created.includes('[global]'));
  assert.ok(created.includes('map to guest = bad user'));
});

test('checkUfwAllowsSmb detects inactive firewall, Samba profile, and port 445/tcp rules', () => {
  assert.equal(checkUfwAllowsSmb({ active: false, rules: [] }), true);
  assert.equal(
    checkUfwAllowsSmb({ active: true, rules: [{ num: 1, to: '22/tcp', action: 'ALLOW IN', from: 'Anywhere' }] }),
    false,
  );
  assert.equal(
    checkUfwAllowsSmb({ active: true, rules: [{ num: 2, to: 'Samba', action: 'ALLOW IN', from: 'Anywhere' }] }),
    true,
  );
  assert.equal(
    checkUfwAllowsSmb({ active: true, rules: [{ num: 3, to: '445/tcp', action: 'ALLOW IN', from: '192.168.0.0/24' }] }),
    true,
  );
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

test('parseLspciGpuOutput extracts NVIDIA, AMD, and Intel GPU models and PCI IDs', () => {
  const sample = [
    '00:02.0 VGA compatible controller [0300]: Intel Corporation Alder Lake-S GT1 [UHD Graphics 770] [8086:4680] (rev 0c)',
    '01:00.0 VGA compatible controller [0300]: NVIDIA Corporation GP107 [GeForce GTX 1050 Ti] [10de:1c82] (rev a1)',
    '05:00.0 Display controller: Advanced Micro Devices, Inc. [AMD/ATI] Navi 23 [Radeon RX 6600] (rev c7)',
    '00:1f.0 ISA bridge: Intel Corporation Device 7a84 (rev 11)',
  ].join('\n');

  const parsed = parseLspciGpuOutput(sample);
  assert.deepEqual(parsed, [
    { pciId: '00:02.0', vendor: 'intel', model: 'Intel UHD Graphics 770' },
    { pciId: '01:00.0', vendor: 'nvidia', model: 'NVIDIA GeForce GTX 1050 Ti' },
    { pciId: '05:00.0', vendor: 'amd', model: 'Radeon RX 6600' },
  ]);
});

test('isLegacyPascalOrOlderNvidia and parseUbuntuDriversOutput filter out unsupported -open drivers for GTX 1050 Ti', () => {
  assert.equal(isLegacyPascalOrOlderNvidia('NVIDIA GeForce GTX 1050 Ti'), true);
  assert.equal(isLegacyPascalOrOlderNvidia('NVIDIA GeForce RTX 4070'), false);

  const devicesOutput = [
    'driver   : nvidia-driver-570-open - distro non-free recommended',
    'driver   : nvidia-driver-550 - distro non-free',
    'driver   : nvidia-driver-535 - distro non-free',
    'driver   : nvidia-driver-550-server - distro non-free',
  ].join('\n');

  const pascalResult = parseUbuntuDriversOutput(devicesOutput, 'NVIDIA GeForce GTX 1050 Ti');
  assert.equal(pascalResult.availablePackages.includes('nvidia-driver-570-open'), false);
  assert.equal(pascalResult.recommendedPackage, 'nvidia-driver-550');

  const modernResult = parseUbuntuDriversOutput(devicesOutput, 'NVIDIA GeForce RTX 4070');
  assert.equal(modernResult.availablePackages.includes('nvidia-driver-570-open'), true);
  assert.equal(modernResult.recommendedPackage, 'nvidia-driver-570-open');
});
