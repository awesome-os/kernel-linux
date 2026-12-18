/**
 * @file src/index.mts
 * @description Awesome-OS Linux Kernel Capability (`io.github.awesome-os.kernel-linux`).
 *
 * Provides deterministic kernel profiles across mainline, LTS, full CachyOS
 * scheduler/workload parity, and embedded ARM64/RISC-V targets, Clang `-O3`
 * ThinLTO make-flag synthesis, zero-flicker EFISTUB kernel command-line
 * generation for `awesome-os/ttfx-bootloader`, and binary `bzImage` PE/EFISTUB
 * (`MZ` + `HdrS`) verification.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type KernelProfileName =
  | 'mainline'
  | 'lts'
  | 'default-bore'
  | 'eevdf'
  | 'bmq'
  | 'rt-bore'
  | 'hardened'
  | 'server'
  | 'deckify'
  | 'rc'
  | 'embedded-aarch64'
  | 'embedded-riscv64';

export type KernelArch = 'x86_64' | 'aarch64' | 'riscv64';

export type KernelArchTier =
  | 'x86_64'
  | 'x86_64_v3'
  | 'x86_64_v4'
  | 'znver4'
  | 'aarch64'
  | 'riscv64';

export type KernelScheduler = 'eevdf' | 'bore' | 'bmq' | 'rt-bore';
export type KernelPreemptMode = 'dynamic' | 'full' | 'voluntary' | 'rt';
export type KernelCompilerToolchain = 'gcc' | 'clang-thinlto';

export interface KernelProfile {
  name: KernelProfileName;
  upstreamPackage: string;
  archRepo: string;
  arch: KernelArch;
  scheduler: KernelScheduler;
  schedExt: boolean;
  preempt: KernelPreemptMode;
  tickRateHz: 300 | 500 | 1000;
  defaultCompiler: KernelCompilerToolchain;
  defaultArchTier: KernelArchTier;
  supportedArchTiers: KernelArchTier[];
  configFragments: string[];
  useCase: string;
  mirrorBase: string;
}

export interface KernelConfigFile {
  defaultProfile: KernelProfileName;
  requiredConfigs: string[];
  profiles: Record<KernelProfileName, KernelProfile>;
}

export interface ClangKernelMakeArgsOptions {
  profile?: KernelProfileName;
  archTier?: KernelArchTier;
  thinLto?: boolean;
}

export interface ClangKernelMakeArgsResult {
  profile: KernelProfileName;
  archTier: KernelArchTier;
  linuxArch: 'x86_64' | 'arm64' | 'riscv';
  march: string;
  thinLto: boolean;
  makeArgs: string[];
  kconfigFlags: string[];
  command: string;
}

export interface KernelCmdlineOptions {
  rootLabel?: string;
  generation?: string;
  live?: boolean;
  serialConsole?: boolean;
  extraArgs?: string[];
}

export interface KernelImageVerification {
  valid: boolean;
  hasEfistubMz: boolean;
  hasLinuxHdrS: boolean;
  byteLength: number;
}

interface ArchTierBuildSpec {
  linuxArch: 'x86_64' | 'arm64' | 'riscv';
  march: string;
  crossCompile?: string;
}

const ARCH_TIER_SPECS: Record<KernelArchTier, ArchTierBuildSpec> = {
  x86_64: { linuxArch: 'x86_64', march: 'x86-64' },
  x86_64_v3: { linuxArch: 'x86_64', march: 'x86-64-v3' },
  x86_64_v4: { linuxArch: 'x86_64', march: 'x86-64-v4' },
  znver4: { linuxArch: 'x86_64', march: 'znver4' },
  aarch64: { linuxArch: 'arm64', march: 'armv8-a', crossCompile: 'aarch64-linux-gnu-' },
  riscv64: { linuxArch: 'riscv', march: 'rv64gc', crossCompile: 'riscv64-linux-gnu-' },
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const KERNEL_CONFIG: KernelConfigFile = JSON.parse(
  readFileSync(join(root, 'kernel.config.json'), 'utf8'),
) as KernelConfigFile;

export function getKernelProfile(name: KernelProfileName = KERNEL_CONFIG.defaultProfile): KernelProfile {
  const p = KERNEL_CONFIG.profiles[name];
  if (!p) throw new Error(`Unknown kernel profile: ${name}`);
  return {
    ...p,
    supportedArchTiers: [...p.supportedArchTiers],
    configFragments: [...p.configFragments],
  };
}

export function listKernelProfiles(): KernelProfile[] {
  return (Object.keys(KERNEL_CONFIG.profiles) as KernelProfileName[]).map((name) =>
    getKernelProfile(name),
  );
}

/**
 * Synthesizes deterministic Clang `-O3` + LLD (`LLVM=1 LLVM_IAS=1`) make flags
 * and Kconfig fragments for any Awesome-OS kernel flavor and CPU microarchitecture tier.
 */
export function buildClangKernelMakeArgs(
  opts: ClangKernelMakeArgsOptions = {},
): ClangKernelMakeArgsResult {
  const resolvedProfile = getKernelProfile(opts.profile ?? KERNEL_CONFIG.defaultProfile);
  const archTier = opts.archTier ?? resolvedProfile.defaultArchTier;
  const tierSpec = ARCH_TIER_SPECS[archTier];
  if (!tierSpec) {
    throw new Error(`Unknown kernel architecture tier: ${String(archTier)}`);
  }

  const thinLto = opts.thinLto ?? true;
  const makeArgs: string[] = [
    'LLVM=1',
    'LLVM_IAS=1',
    'CC=clang',
    'LD=ld.lld',
    `ARCH=${tierSpec.linuxArch}`,
    `KCFLAGS=-O3 -march=${tierSpec.march}`,
  ];
  if (tierSpec.crossCompile) {
    makeArgs.push(`CROSS_COMPILE=${tierSpec.crossCompile}`);
  }
  if (thinLto) {
    makeArgs.push('LTO=thin');
  }

  const kconfigSet = new Set<string>(
    KERNEL_CONFIG.requiredConfigs.map((cfg) => (cfg.includes('=') ? cfg : `${cfg}=y`)),
  );
  for (const fragment of resolvedProfile.configFragments) {
    if (!thinLto && fragment === 'CONFIG_LTO_CLANG_THIN=y') continue;
    kconfigSet.add(fragment);
  }
  if (thinLto) {
    kconfigSet.add('CONFIG_LTO_CLANG_THIN=y');
  }

  const command = `make ${makeArgs
    .map((arg) => (arg.includes(' ') ? `'${arg}'` : arg))
    .join(' ')}`;

  return {
    profile: resolvedProfile.name,
    archTier,
    linuxArch: tierSpec.linuxArch,
    march: tierSpec.march,
    thinLto,
    makeArgs,
    kconfigFlags: [...kconfigSet],
    command,
  };
}

/**
 * Builds the zero-flicker EFISTUB command line handed off from
 * `awesome-os/ttfx-bootloader` into Linux + `osmium-init`.
 */
export function buildKernelCmdline(opts: KernelCmdlineOptions = {}): string {
  const rootLabel = opts.rootLabel ?? (opts.live ? 'AWESOME_OS_LIVE' : 'AWESOME_OS_ROOT');
  const tokens = [
    `root=LABEL=${rootLabel}`,
    opts.live ? 'ro' : 'rw',
    'quiet',
    'splash',
    'loglevel=3',
    'fbcon=nodefer',
    'vt.global_cursor_default=0',
  ];
  if (opts.generation) {
    tokens.push(`osmium.generation=${opts.generation}`);
  }
  if (opts.live) {
    tokens.push('osmium.mode=live');
  }
  if (opts.serialConsole) {
    tokens.push('console=ttyS0,115200n8', 'console=tty0');
  }
  if (opts.extraArgs) {
    tokens.push(...opts.extraArgs);
  }
  return tokens.join(' ');
}

/**
 * Verifies an x86_64 Linux `bzImage` compiled with `CONFIG_EFI_STUB=y`:
 * - Offset 0x000: PE32+ DOS header `"MZ"` (`0x4D 0x5A`)
 * - Offset 0x202: Linux boot protocol magic `"HdrS"` (`0x48 0x64 0x72 0x53`)
 */
export function verifyLinuxEfistubImage(bytes: Uint8Array): KernelImageVerification {
  const hasEfistubMz = bytes.byteLength >= 0x206 && bytes[0] === 0x4d && bytes[1] === 0x5a;
  const hasLinuxHdrS =
    bytes.byteLength >= 0x206 &&
    bytes[0x202] === 0x48 &&
    bytes[0x203] === 0x64 &&
    bytes[0x204] === 0x72 &&
    bytes[0x205] === 0x53;

  return {
    valid: hasEfistubMz && hasLinuxHdrS,
    hasEfistubMz,
    hasLinuxHdrS,
    byteLength: bytes.byteLength,
  };
}
