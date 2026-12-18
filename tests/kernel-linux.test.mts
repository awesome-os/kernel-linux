import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildClangKernelMakeArgs,
  buildKernelCmdline,
  getKernelProfile,
  KERNEL_CONFIG,
  listKernelProfiles,
  verifyLinuxEfistubImage,
  type KernelProfileName,
} from '../src/index.mts';
import {
  capabilityManifest,
  createKernelLinuxCapability,
} from '../src/capability.mts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const ALL_EXPECTED_PROFILES: KernelProfileName[] = [
  'mainline',
  'lts',
  'default-bore',
  'eevdf',
  'bmq',
  'rt-bore',
  'hardened',
  'server',
  'deckify',
  'rc',
  'embedded-aarch64',
  'embedded-riscv64',
];

test('kernel-linux exposes all 12 profiles with backwards-compatible mainline & lts + required configs', () => {
  const profiles = listKernelProfiles();
  assert.equal(profiles.length, 12);
  assert.deepEqual(
    profiles.map((p) => p.name),
    ALL_EXPECTED_PROFILES,
  );

  for (const name of ALL_EXPECTED_PROFILES) {
    const profile = getKernelProfile(name);
    assert.equal(profile.name, name);
    assert.ok(profile.upstreamPackage.length > 0);
    assert.ok(profile.archRepo.length > 0);
    assert.ok(profile.useCase.length > 0);
    assert.ok(profile.mirrorBase.startsWith('https://'));
    assert.ok(profile.supportedArchTiers.includes(profile.defaultArchTier));
    assert.ok(profile.configFragments.length > 0);
  }

  const mainline = getKernelProfile('mainline');
  const lts = getKernelProfile('lts');
  assert.equal(mainline.upstreamPackage, 'linux');
  assert.equal(mainline.archRepo, 'core');
  assert.equal(mainline.arch, 'x86_64');
  assert.equal(lts.upstreamPackage, 'linux-lts');
  assert.equal(lts.archRepo, 'core');
  assert.equal(lts.arch, 'x86_64');

  assert.equal(getKernelProfile('default-bore').scheduler, 'bore');
  assert.equal(getKernelProfile('bmq').scheduler, 'bmq');
  assert.equal(getKernelProfile('rt-bore').preempt, 'rt');
  assert.equal(getKernelProfile('server').tickRateHz, 300);
  assert.equal(getKernelProfile('embedded-aarch64').arch, 'aarch64');
  assert.equal(getKernelProfile('embedded-riscv64').arch, 'riscv64');

  assert.ok(KERNEL_CONFIG.requiredConfigs.includes('CONFIG_EFI_STUB'));
  assert.ok(KERNEL_CONFIG.requiredConfigs.includes('CONFIG_IO_URING'));
  assert.ok(KERNEL_CONFIG.requiredConfigs.includes('CONFIG_OVERLAY_FS'));
  assert.ok(KERNEL_CONFIG.requiredConfigs.includes('CONFIG_VIRTIO_PCI'));
});

test('buildClangKernelMakeArgs synthesizes Clang -O3 ThinLTO flags for znver4, x86_64_v3, aarch64, and riscv64', () => {
  const znver4 = buildClangKernelMakeArgs({ profile: 'default-bore', archTier: 'znver4' });
  assert.equal(znver4.linuxArch, 'x86_64');
  assert.equal(znver4.march, 'znver4');
  assert.equal(znver4.thinLto, true);
  assert.deepEqual(znver4.makeArgs, [
    'LLVM=1',
    'LLVM_IAS=1',
    'CC=clang',
    'LD=ld.lld',
    'ARCH=x86_64',
    'KCFLAGS=-O3 -march=znver4',
    'LTO=thin',
  ]);
  assert.ok(znver4.kconfigFlags.includes('CONFIG_SCHED_BORE=y'));
  assert.ok(znver4.kconfigFlags.includes('CONFIG_LTO_CLANG_THIN=y'));
  assert.ok(znver4.command.includes("'KCFLAGS=-O3 -march=znver4'"));

  const x86v3 = buildClangKernelMakeArgs({ profile: 'deckify', archTier: 'x86_64_v3' });
  assert.equal(x86v3.linuxArch, 'x86_64');
  assert.equal(x86v3.march, 'x86-64-v3');
  assert.ok(x86v3.makeArgs.includes('KCFLAGS=-O3 -march=x86-64-v3'));
  assert.ok(x86v3.makeArgs.includes('LTO=thin'));
  assert.ok(x86v3.kconfigFlags.includes('CONFIG_DRM_AMD_DC_FP=y'));

  const arm64 = buildClangKernelMakeArgs({ profile: 'embedded-aarch64', archTier: 'aarch64' });
  assert.equal(arm64.linuxArch, 'arm64');
  assert.equal(arm64.march, 'armv8-a');
  assert.ok(arm64.makeArgs.includes('ARCH=arm64'));
  assert.ok(arm64.makeArgs.includes('KCFLAGS=-O3 -march=armv8-a'));
  assert.ok(arm64.makeArgs.includes('CROSS_COMPILE=aarch64-linux-gnu-'));
  assert.ok(arm64.makeArgs.includes('LTO=thin'));

  const riscv64 = buildClangKernelMakeArgs({
    profile: 'embedded-riscv64',
    archTier: 'riscv64',
    thinLto: false,
  });
  assert.equal(riscv64.linuxArch, 'riscv');
  assert.equal(riscv64.march, 'rv64gc');
  assert.equal(riscv64.thinLto, false);
  assert.ok(riscv64.makeArgs.includes('ARCH=riscv'));
  assert.ok(riscv64.makeArgs.includes('KCFLAGS=-O3 -march=rv64gc'));
  assert.ok(riscv64.makeArgs.includes('CROSS_COMPILE=riscv64-linux-gnu-'));
  assert.ok(!riscv64.makeArgs.includes('LTO=thin'));
  assert.ok(!riscv64.kconfigFlags.includes('CONFIG_LTO_CLANG_THIN=y'));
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
  const provides = capabilityManifest.provides as string[];
  assert.ok(provides.includes('kernel.listProfiles'));
  assert.ok(provides.includes('kernel.clangMakeArgs'));

  const cap = createKernelLinuxCapability();
  assert.equal(cap['kernel.profile']('mainline').upstreamPackage, 'linux');
  assert.equal(cap['kernel.listProfiles']().length, 12);
  assert.ok(
    cap['kernel.clangMakeArgs']({ profile: 'default-bore', archTier: 'znver4' }).makeArgs.includes(
      'KCFLAGS=-O3 -march=znver4',
    ),
  );
  assert.ok(cap['kernel.efistubArgs']({ live: true }).cmdline.includes('AWESOME_OS_LIVE'));

  const prebuiltText = readFileSync(join(root, 'prebuilt', 'manifest'), 'utf8');
  assert.match(prebuiltText, /^abi=[a-f0-9]{8}$/m);
  assert.match(prebuiltText, /^signature=[a-f0-9]{8}$/m);
  assert.match(prebuiltText, /^impl=[a-f0-9]{8}$/m);
});
