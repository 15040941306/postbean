# Postbean Multi-Platform Build & Packaging Guide

Postbean supports **macOS**, **Windows (x64 / AMD64)**, and **Linux (x64 / AMD64: Debian/Ubuntu, Fedora, Arch Linux)**.

## 1. Automated Multi-Platform Builds (Recommended — GitHub Actions)

Push a version tag (e.g. `git tag v0.1.0 && git push origin v0.1.0`) or trigger `.github/workflows/release.yml` manually via **Actions → Run workflow**. It builds native artifacts for every target in parallel:

| Platform | Architectures | Output Formats |
|---|---|---|
| **Windows** | `x86_64` (AMD64) & `aarch64` (ARM64) | NSIS `.exe` installer, `.msi` installer |
| **Linux (Debian / Ubuntu)** | `x86_64` (AMD64) & `aarch64` (ARM64) | `.deb`, `.AppImage` |
| **Linux (Fedora / RHEL)** | `x86_64` (AMD64) & `aarch64` (ARM64) | `.rpm` |
| **Linux (Arch Linux)** | `x86_64` (AMD64) & `aarch64` (ARM64) | `.pkg.tar.zst` (via `packaging/arch/PKGBUILD`) |
| **macOS** | `aarch64` (Apple Silicon) & `x86_64` (Intel) | `.app`, `.dmg` |

---

## 2. Building Locally on Each Platform

### Windows (x64 / AMD64)
Prerequisites: [Rust](https://rustup.rs/), [Node.js 22+](https://nodejs.org/), Visual Studio C++ Build Tools (MSVC), WebView2 Runtime (pre-installed on Windows 10/11).
```powershell
npm ci
npm run tauri build -- --target x86_64-pc-windows-msvc --bundles nsis,msi
```
Outputs:
- `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/Postbean_0.1.0_x64-setup.exe`
- `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/msi/Postbean_0.1.0_x64_en-US.msi`

### Linux — Debian / Ubuntu (x64 / AMD64)
```bash
sudo apt-get update && sudo apt-get install -y \
  libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev patchelf build-essential libssl-dev
npm ci
npm run tauri build -- --bundles deb,appimage
```
Install: `sudo dpkg -i src-tauri/target/release/bundle/deb/Postbean_0.1.0_amd64.deb`

### Linux — Fedora (x64 / AMD64)
```bash
sudo dnf install -y \
  webkit2gtk4.1-devel gtk3-devel libappindicator-gtk3-devel librsvg2-devel openssl-devel rpm-build gcc-c++
npm ci
npm run tauri build -- --bundles rpm
```
Install: `sudo dnf install src-tauri/target/release/bundle/rpm/Postbean-0.1.0-1.x86_64.rpm`

### Linux — Arch Linux (x64 / AMD64)
```bash
cd packaging/arch
makepkg -si
```
Outputs `postbean-0.1.0-1-x86_64.pkg.tar.zst` and installs it via `pacman`.

### Building All 3 Linux Distros from macOS via Docker
```bash
chmod +x scripts/build-linux-docker.sh
./scripts/build-linux-docker.sh all   # or debian | fedora | arch
```
All generated `.deb`, `.rpm`, and `.pkg.tar.zst` files are placed in `dist-packages/linux-x64/`.
