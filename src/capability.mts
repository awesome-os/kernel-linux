/**
 * @file src/capability.mts
 * @description Native Capability entrypoint (`io.github.awesome-os.kernel-linux`).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildClangKernelMakeArgs,
  buildKernelCmdline,
  getKernelProfile,
  listKernelProfiles,
  verifyLinuxEfistubImage,
  type ClangKernelMakeArgsOptions,
  type KernelCmdlineOptions,
  type KernelProfileName,
} from './index.mts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const capabilityManifest = JSON.parse(
  readFileSync(join(root, 'manifest.json'), 'utf8'),
) as Record<string, unknown>;

export function createKernelLinuxCapability() {
  return {
    'kernel.profile': (name?: KernelProfileName) => getKernelProfile(name),
    'kernel.listProfiles': () => listKernelProfiles(),
    'kernel.clangMakeArgs': (opts?: ClangKernelMakeArgsOptions) => buildClangKernelMakeArgs(opts),
    'kernel.cmdline': (opts?: KernelCmdlineOptions) => buildKernelCmdline(opts),
    'kernel.verifyImage': (bytes: Uint8Array) => verifyLinuxEfistubImage(bytes),
    'kernel.efistubArgs': (opts?: KernelCmdlineOptions & { initrdPath?: string }) => ({
      initrd: opts?.initrdPath ?? '\\boot\\initramfs.cpio.zst',
      cmdline: buildKernelCmdline(opts),
    }),
  };
}
