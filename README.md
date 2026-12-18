# Awesome-OS Linux Kernel Capability (`@awesome-os/kernel-linux`)

Mainline (`linux`) and LTS (`linux-lts`) Arch Linux kernels packaged as a **SHA-256-pinned Awesome-OS Native Capability** (`io.github.awesome-os.kernel-linux`) for bare-metal hardware and remote VMs.

## Capabilities Provided
- `kernel.profile` — Returns `mainline` (full bare-metal GPU/Wi-Fi/NVMe + VirtIO) or `lts` (NVIDIA CUDA / production VM ABI stability) profile metadata.
- `kernel.cmdline` & `kernel.efistubArgs` — Generates zero-flicker EFISTUB boot arguments (`fbcon=nodefer`, `osmium.generation=<triplet>`, `AWESOME_OS_LIVE` / `AWESOME_OS_ROOT`) for `awesome-os/ttfx-bootloader`.
- `kernel.verifyImage` — Verifies x86_64 `bzImage` PE/EFISTUB (`MZ` + `HdrS`) headers before ingestion into `OciCasStore`.

## Build & Test

```powershell
npm run build:prebuilt
npm test
```

## License

Copyright 2027 AwesomeOs contributors — Licensed under the **Apache License 2.0** (`LICENSE`).
