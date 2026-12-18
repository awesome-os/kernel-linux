import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildKernelCmdline,
  getKernelProfile,
  KERNEL_CONFIG,
  verifyLinuxEfistubImage,
} from '../src/index.mts';
import {
  capabilityManifest,
  createKernelLinuxCapability,
} from '../src/capability.mts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('kernel-linux exposes mainline & lts profiles with required bare-metal + VM configs', () => {
  const mainline = getKernelProfile('mainline');
  const lts = getKernelProfile('lts');
  assert.equal(mainline.upstreamPackage, 'linux');
  assert.equal(lts.upstreamPackage, 'linux-lts');
  assert.ok(KERNEL_CONFIG.requiredConfigs.includes('CONFIG_EFI_STUB'));
  assert.ok(KERNEL_CONFIG.requiredConfigs.includes('CONFIG_IO_URING'));
  assert.ok(KERNEL_CONFIG.requiredConfigs.includes('CONFIG_OVERLAY_FS'));
  assert.ok(KERNEL_CONFIG.requiredConfigs.includes('CONFIG_VIRTIO_PCI'));
});

test('buildKernelCmdline & verifyLinuxEfistubImage validate EFISTUB handoff and bzImage headers', () => {
  const cmdline = buildKernelCmdline({
    live: true,
    generation: '0.0.0-t11111111.22222222.33333333.0',
    serialConsole: true,
  });
  assert.ok(cmdline.includes('root=LABEL=AWESOME_OS_LIVE'));
  assert.ok(cmdline.includes('fbcon=nodefer'));
  assert.ok(cmdline.includes('osmium.mode=live'));
  assert.ok(cmdline.includes('console=ttyS0,115200n8'));

  // Synthesize minimal valid x86_64 bzImage header (MZ at 0x00, HdrS at 0x202)
  const fakeBz = new Uint8Array(0x300);
  fakeBz[0] = 0x4d;
  fakeBz[1] = 0x5a;
  fakeBz[0x202] = 0x48; // H
  fakeBz[0x203] = 0x64; // d
  fakeBz[0x204] = 0x72; // r
  fakeBz[0x205] = 0x53; // S
  assert.equal(verifyLinuxEfistubImage(fakeBz).valid, true);
  assert.equal(verifyLinuxEfistubImage(new Uint8Array(64)).valid, false);
});

test('Native Capability manifest and prebuilt/manifest conform to SemVer-Triplet Algebra', () => {
  assert.equal(capabilityManifest.id, 'io.github.awesome-os.kernel-linux');
  assert.equal(capabilityManifest.license, 'Apache-2.0');
  assert.match(String(capabilityManifest.version), /^0\.0\.0-t[a-f0-9]{8}\.[a-f0-9]{8}\.[a-f0-9]{8}\.0$/);

  const cap = createKernelLinuxCapability();
  assert.equal(cap['kernel.profile']('mainline').upstreamPackage, 'linux');
  assert.ok(cap['kernel.efistubArgs']({ live: true }).cmdline.includes('AWESOME_OS_LIVE'));

  const prebuiltText = readFileSync(join(root, 'prebuilt', 'manifest'), 'utf8');
  assert.match(prebuiltText, /^abi=[a-f0-9]{8}$/m);
  assert.match(prebuiltText, /^signature=[a-f0-9]{8}$/m);
  assert.match(prebuiltText, /^impl=[a-f0-9]{8}$/m);
});
