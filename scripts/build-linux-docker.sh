#!/usr/bin/env bash
# Build Postbean Linux AMD64 (x86_64) & AARCH64 (arm64) packages locally via Docker:
#   ./scripts/build-linux-docker.sh [debian|fedora|arch|all] [amd64|arm64|all]
set -euo pipefail

DISTRO="${1:-all}"
ARCH_ARG="${2:-amd64}"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

build_for_arch() {
  local arch="$1"
  local platform="linux/$arch"
  local out_dir="$REPO_ROOT/dist-packages/linux-$arch"
  mkdir -p "$out_dir"

  if [[ "$DISTRO" == "debian" || "$DISTRO" == "all" ]]; then
    echo "==> Building Debian/Ubuntu ($arch) .deb..."
    docker run --rm --platform "$platform" \
      -v "$REPO_ROOT":/workspace -w /workspace \
      ubuntu:24.04 bash -lc "
        set -euo pipefail
        export DEBIAN_FRONTEND=noninteractive
        apt-get update
        apt-get install -y curl git build-essential pkg-config libssl-dev \
          libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev patchelf
        curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
        apt-get install -y nodejs
        curl https://sh.rustup.rs -sSf | sh -s -- -y --default-toolchain stable
        export PATH=\"\$HOME/.cargo/bin:\$PATH\"
        npm ci
        npm run tauri build -- --bundles deb
        cp src-tauri/target/release/bundle/deb/*.deb /workspace/dist-packages/linux-$arch/
      "
  fi

  if [[ "$DISTRO" == "fedora" || "$DISTRO" == "all" ]]; then
    echo "==> Building Fedora ($arch) .rpm..."
    docker run --rm --platform "$platform" \
      -v "$REPO_ROOT":/workspace -w /workspace \
      fedora:41 bash -lc "
        set -euo pipefail
        dnf install -y git curl gcc gcc-c++ make pkgconfig nodejs npm \
          webkit2gtk4.1-devel gtk3-devel libappindicator-gtk3-devel librsvg2-devel openssl-devel rpm-build
        curl https://sh.rustup.rs -sSf | sh -s -- -y --default-toolchain stable
        export PATH=\"\$HOME/.cargo/bin:\$PATH\"
        npm ci
        npm run tauri build -- --bundles rpm
        cp src-tauri/target/release/bundle/rpm/*.rpm /workspace/dist-packages/linux-$arch/
      "
  fi

  if [[ "$DISTRO" == "arch" || "$DISTRO" == "all" ]]; then
    local arch_img="archlinux:latest"
    if [[ "$arch" == "arm64" ]]; then
      arch_img="menci/archlinuxarm:latest"
    fi
    echo "==> Building Arch Linux ($arch via $arch_img) .pkg.tar.zst..."
    docker run --rm --platform "$platform" \
      -v "$REPO_ROOT":/workspace -w /workspace \
      "$arch_img" bash -lc "
        set -euo pipefail
        grep -q '^DisableSandbox' /etc/pacman.conf || sed -i '/^\[options\]/a DisableSandbox' /etc/pacman.conf
        pacman -Syu --noconfirm --needed base-devel git rust cargo nodejs npm pkgconf \
          webkit2gtk-4.1 gtk3 libayatana-appindicator openssl
        id -u builder >/dev/null 2>&1 || useradd -m builder
        cp -r /workspace /home/builder/postbean
        chown -R builder:builder /home/builder/postbean
        su - builder -c 'cd /home/builder/postbean/packaging/arch && POSTBEAN_REPO_ROOT=/home/builder/postbean makepkg -sf --noconfirm'
        cp /home/builder/postbean/packaging/arch/*.pkg.tar.zst /workspace/dist-packages/linux-$arch/
      "
  fi

  echo "==> Output in $out_dir:"
  ls -lh "$out_dir"
}

if [[ "$ARCH_ARG" == "all" ]]; then
  build_for_arch amd64
  build_for_arch arm64
else
  build_for_arch "$ARCH_ARG"
fi
