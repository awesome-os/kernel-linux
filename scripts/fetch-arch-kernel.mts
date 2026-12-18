#!/usr/bin/env node
/**
 * @file scripts/fetch-arch-kernel.mts
 * @description Fetches the official Arch Linux mainline (or LTS) kernel package,
 * extracts `vmlinuz`, verifies its PE/EFISTUB (`MZ` + `HdrS`) header, and saves
 * `dist/vmlinuz-linux` + `dist/kernel-meta.json` for OCI-CAS release packing.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getKernelProfile, verifyLinuxEfistubImage, type KernelProfileName } from '../src/index.mts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const profileName = (process.argv[2] as KernelProfileName) || 'mainline';
const profile = getKernelProfile(profileName);

const distDir = join(root, 'dist');
mkdirSync(distDir, { recursive: true });

const metaUrl = `https://archlinux.org/packages/${profile.archRepo}/${profile.arch}/${profile.upstreamPackage}/json/`;
const metaRes = await fetch(metaUrl);
if (!metaRes.ok) {
  throw new Error(`Failed to fetch Arch package metadata (${metaRes.status}): ${metaUrl}`);
}
const meta = (await metaRes.json()) as { filename: string; pkgver: string; pkgrel: string; sha256sum?: string };
const pkgUrl = `${profile.mirrorBase}/${meta.filename}`;
const pkgPath = join(distDir, meta.filename);

console.log(`Downloading ${pkgUrl}...`);
const pkgRes = await fetch(pkgUrl);
if (!pkgRes.ok) {
  throw new Error(`Failed to download Arch kernel package (${pkgRes.status}): ${pkgUrl}`);
}
const pkgBytes = new Uint8Array(await pkgRes.arrayBuffer());
if (meta.sha256sum) {
  const actualPkgSha = createHash('sha256').update(pkgBytes).digest('hex');
  if (actualPkgSha !== meta.sha256sum) {
    throw new Error(`Arch package SHA-256 mismatch: expected ${meta.sha256sum}, got ${actualPkgSha}`);
  }
}
writeFileSync(pkgPath, pkgBytes);

// Extract usr/lib/modules/*/vmlinuz using tar --zstd
const extractDir = join(distDir, '_extract');
mkdirSync(extractDir, { recursive: true });
execFileSync('tar', ['--zstd', '-xf', pkgPath, '-C', extractDir, '--wildcards', 'usr/lib/modules/*/vmlinuz'], {
  stdio: 'inherit',
});

const modulesDir = join(extractDir, 'usr', 'lib', 'modules');
const kverDir = readdirSync(modulesDir)[0];
const vmlinuzSrc = join(modulesDir, kverDir, 'vmlinuz');
if (!existsSync(vmlinuzSrc)) {
  throw new Error(`vmlinuz not found inside ${meta.filename}`);
}

const vmlinuzBytes = new Uint8Array(readFileSync(vmlinuzSrc));
const check = verifyLinuxEfistubImage(vmlinuzBytes);
if (!check.valid) {
  throw new Error(`Extracted vmlinuz failed EFISTUB verification: ${JSON.stringify(check)}`);
}

const outPath = join(distDir, 'vmlinuz-linux');
writeFileSync(outPath, vmlinuzBytes);
const vmlinuzSha256 = createHash('sha256').update(vmlinuzBytes).digest('hex');

writeFileSync(
  join(distDir, 'kernel-meta.json'),
  JSON.stringify(
    {
      profile: profile.name,
      upstreamPackage: profile.upstreamPackage,
      kernelVersion: kverDir,
      pkgver: `${meta.pkgver}-${meta.pkgrel}`,
      vmlinuzBytes: vmlinuzBytes.byteLength,
      vmlinuzSha256,
      efistubVerified: true,
    },
    null,
    2,
  ) + '\n',
  'utf8',
);

try { unlinkSync(pkgPath); } catch {}

console.log(JSON.stringify({ ok: true, profile: profile.name, kernelVersion: kverDir, vmlinuzSha256, bytes: vmlinuzBytes.byteLength }));
