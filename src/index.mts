/**
 * @file src/index.mts
 * @description Awesome-OS Linux Kernel Capability (`io.github.awesome-os.kernel-linux`).
 *
 * Provides deterministic kernel profiles (`mainline` / `lts`), zero-flicker
 * EFISTUB kernel command-line synthesis for `awesome-os/ttfx-bootloader`, and
 * binary `bzImage` PE/EFISTUB (`MZ` + `HdrS`) verification.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type KernelProfileName = 'mainline' | 'lts';

export interface KernelProfile {
  name: KernelProfileName;
  upstreamPackage: string;
  archRepo: string;
  arch: 'x86_64' | 'aarch64';
  useCase: string;
  mirrorBase: string;
}

export interface KernelConfigFile {
  defaultProfile: KernelProfileName;
  requiredConfigs: string[];
  profiles: Record<KernelProfileName, KernelProfile>;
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

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const KERNEL_CONFIG: KernelConfigFile = JSON.parse(
  readFileSync(join(root, 'kernel.config.json'), 'utf8'),
) as KernelConfigFile;

export function getKernelProfile(name: KernelProfileName = KERNEL_CONFIG.defaultProfile): KernelProfile {
  const p = KERNEL_CONFIG.profiles[name];
  if (!p) throw new Error(`Unknown kernel profile: ${name}`);
  return { ...p };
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
