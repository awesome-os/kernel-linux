# Awesome-OS Linux Kernel Capability (`@awesome-os/kernel-linux`)

Full 12-flavor Linux kernel matrix delivered as a **SHA-256-pinned Awesome-OS Native Capability** (`io.github.awesome-os.kernel-linux`) covering mainline, LTS, CachyOS-parity schedulers & workloads (`default-bore`, `eevdf`, `bmq`, `rt-bore`, `hardened`, `server`, `deckify`, `rc`), embedded ARM64/RISC-V targets, and deterministic Clang `-O3` ThinLTO build synthesis.

## Capabilities Provided
- `kernel.profile` — Resolves metadata, scheduler, tick rate, and Kconfig fragments for any of the 12 kernel flavors (`mainline`, `lts`, `default-bore`, `eevdf`, `bmq`, `rt-bore`, `hardened`, `server`, `deckify`, `rc`, `embedded-aarch64`, `embedded-riscv64`).
- `kernel.listProfiles` — Enumerates all 12 Awesome-OS kernel profiles.
- `kernel.clangMakeArgs` — Synthesizes deterministic Clang+LLD (`LLVM=1`, `LLVM_IAS=1`, `CC=clang`, `LD=ld.lld`, `KCFLAGS=-O3 -march=...`, `LTO=thin`) build plans across `x86_64`, `x86_64_v3`, `x86_64_v4`, `znver4`, `aarch64`, and `riscv64`.
- `kernel.cmdline` & `kernel.efistubArgs` — Generates zero-flicker EFISTUB boot arguments (`fbcon=nodefer`, `osmium.generation=<triplet>`, `AWESOME_OS_LIVE` / `AWESOME_OS_ROOT`) for `awesome-os/ttfx-bootloader`.
- `kernel.verifyImage` — Verifies x86_64 `bzImage` PE/EFISTUB (`MZ` + `HdrS`) headers before ingestion into `OciCasStore`.

## Build & Test

```powershell
npm run build:prebuilt
npm test
```

## License

Copyright 2027 AwesomeOs contributors — Licensed under the **Apache License 2.0** (`LICENSE`).
