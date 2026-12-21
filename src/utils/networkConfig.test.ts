import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const networkConfig = require('../../backend/networkConfig.js');
const deviceAuth = require('../../backend/deviceAuth.js');

test('isEditableNetworkInterface allows physical NICs and blocks loopback/virtual interfaces', () => {
  assert.equal(networkConfig.isEditableNetworkInterface('enp4s0'), true);
  assert.equal(networkConfig.isEditableNetworkInterface('eth0'), true);
  assert.equal(networkConfig.isEditableNetworkInterface('wlan0'), true);
  assert.equal(networkConfig.isEditableNetworkInterface('ens18'), true);

  assert.equal(networkConfig.isEditableNetworkInterface('lo'), false);
  assert.equal(networkConfig.isEditableNetworkInterface('docker0'), false);
  assert.equal(networkConfig.isEditableNetworkInterface('br-9a1b2c3d'), false);
  assert.equal(networkConfig.isEditableNetworkInterface('veth12345'), false);
  assert.equal(networkConfig.isEditableNetworkInterface('virbr0'), false);
  assert.equal(networkConfig.isEditableNetworkInterface('wg0'), false);
  assert.equal(networkConfig.isEditableNetworkInterface('eth0; rm -rf /'), false);
});

test('IPv4, subnet prefix, and gateway containment checks reject bad static configs', () => {
  assert.equal(networkConfig.prefixToNetmask(24), '255.255.255.0');
  assert.equal(networkConfig.prefixToNetmask(16), '255.255.0.0');
  assert.equal(networkConfig.prefixToNetmask(26), '255.255.255.192');
  assert.equal(networkConfig.isSameIpv4Subnet('192.168.1.42', '192.168.1.1', 24), true);
  assert.equal(networkConfig.isSameIpv4Subnet('192.168.1.42', '192.168.2.1', 24), false);

  const validStatic = networkConfig.validateNetworkConfigInput({
    iface: 'enp4s0',
    mode: 'static',
    address: '192.168.1.50',
    prefixLength: 24,
    gateway: '192.168.1.1',
    dnsServers: ['1.1.1.1', '9.9.9.9'],
  });
  assert.deepEqual(validStatic, {
    iface: 'enp4s0',
    mode: 'static',
    address: '192.168.1.50',
    prefixLength: 24,
    gateway: '192.168.1.1',
    dnsServers: ['1.1.1.1', '9.9.9.9'],
  });

  // Rejects gateway outside subnet
  assert.throws(() =>
    networkConfig.validateNetworkConfigInput({
      iface: 'enp4s0',
      mode: 'static',
      address: '192.168.1.50',
      prefixLength: 24,
      gateway: '192.168.0.1',
    }),
  );
  // Rejects identical IP and gateway
  assert.throws(() =>
    networkConfig.validateNetworkConfigInput({
      iface: 'enp4s0',
      mode: 'static',
      address: '192.168.1.1',
      prefixLength: 24,
      gateway: '192.168.1.1',
    }),
  );
  // Rejects network & broadcast address
  assert.throws(() =>
    networkConfig.validateNetworkConfigInput({
      iface: 'enp4s0',
      mode: 'static',
      address: '192.168.1.0',
      prefixLength: 24,
      gateway: '192.168.1.1',
    }),
  );
  assert.throws(() =>
    networkConfig.validateNetworkConfigInput({
      iface: 'enp4s0',
      mode: 'static',
      address: '192.168.1.255',
      prefixLength: 24,
      gateway: '192.168.1.1',
    }),
  );
  // Rejects loopback and >4 DNS servers
  assert.throws(() =>
    networkConfig.validateNetworkConfigInput({
      iface: 'enp4s0',
      mode: 'static',
      address: '127.0.0.2',
      prefixLength: 24,
      gateway: '127.0.0.1',
    }),
  );
  assert.throws(() =>
    networkConfig.validateNetworkConfigInput({
      iface: 'enp4s0',
      mode: 'static',
      address: '192.168.1.50',
      prefixLength: 24,
      gateway: '192.168.1.1',
      dnsServers: ['1.1.1.1', '1.0.0.1', '8.8.8.8', '8.8.4.4', '9.9.9.9'],
    }),
  );
});

test('buildAetherNetplanYaml emits valid Netplan v2 YAML, preserves other interfaces, and switches cleanly back to DHCP', () => {
  const staticYaml = networkConfig.buildAetherNetplanYaml(
    {
      iface: 'enp4s0',
      mode: 'static',
      address: '192.168.1.55',
      prefixLength: 24,
      gateway: '192.168.1.1',
      dnsServers: ['1.1.1.1', '9.9.9.9'],
    },
    { renderer: 'NetworkManager' },
  );

  // Uses modern routes syntax instead of deprecated gateway4
  assert.ok(staticYaml.includes('to: default'));
  assert.ok(staticYaml.includes('via: 192.168.1.1'));
  assert.equal(staticYaml.includes('gateway4'), false);

  const parsedStatic = networkConfig.parseNetplanConfig(staticYaml);
  assert.equal(parsedStatic.renderer, 'NetworkManager');
  assert.deepEqual(parsedStatic.interfaces.enp4s0, {
    mode: 'static',
    address: '192.168.1.55',
    prefixLength: 24,
    gateway: '192.168.1.1',
    dnsServers: ['1.1.1.1', '9.9.9.9'],
    section: 'ethernets',
  });

  // Adding a second interface preserves enp4s0
  const multiYaml = networkConfig.buildAetherNetplanYaml(
    {
      iface: 'enp5s0',
      mode: 'static',
      address: '10.0.10.5',
      prefixLength: 24,
      gateway: '10.0.10.1',
      dnsServers: ['10.0.10.1'],
    },
    { existingYaml: staticYaml },
  );
  const parsedMulti = networkConfig.parseNetplanConfig(multiYaml);
  assert.equal(parsedMulti.interfaces.enp4s0.address, '192.168.1.55');
  assert.equal(parsedMulti.interfaces.enp5s0.address, '10.0.10.5');

  // Switching enp4s0 back to DHCP preserves enp5s0
  const dhcpYaml = networkConfig.buildAetherNetplanYaml(
    { iface: 'enp4s0', mode: 'dhcp' },
    { existingYaml: multiYaml },
  );
  const parsedDhcp = networkConfig.parseNetplanConfig(dhcpYaml);
  assert.equal(parsedDhcp.interfaces.enp4s0.mode, 'dhcp');
  assert.equal(parsedDhcp.interfaces.enp5s0.mode, 'static');
});

test('parseIpRouteDefaultGateway, parseIpAddrPrefix, and readonly token restriction work properly', () => {
  const routes = networkConfig.parseIpRouteDefaultGateway(
    'default via 192.168.1.1 dev enp4s0 proto dhcp src 192.168.1.42 metric 100\n',
  );
  assert.deepEqual(routes.primary, { iface: 'enp4s0', gateway: '192.168.1.1' });
  assert.equal(routes.byIface.enp4s0, '192.168.1.1');

  const addrs = networkConfig.parseIpAddrPrefix(
    '2: enp4s0    inet 192.168.1.42/24 brd 192.168.1.255 scope global dynamic enp4s0\n',
  );
  assert.deepEqual(addrs.enp4s0, { address: '192.168.1.42', prefixLength: 24 });

  // Readonly device tokens cannot mutate IP assignment
  assert.equal(deviceAuth.isReadOnlyAllowedRequest('POST', '/api/settings/network/ip'), false);
});
