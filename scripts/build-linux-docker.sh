#!/usr/bin/env bash
# Build Postbean Linux x86_64 (AMD64 / x64) packages locally using Docker:
#   ./scripts/build-linux-docker.sh [debian|fedora|arch|all]
set -euo pipefail

TARGET="${1:-all}"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$REPO_ROOT/dist-packages/linux-x64"
mkdir -p "$OUT_DIR"

build_debian() {
  echo "==> Building Debian/Ubuntu x86_64 (.deb)..."
  docker run --rm --platform linux/amd64 \
    -v "$REPO_ROOT":/workspace \
    -w /workspace \
    ubuntu:24.04 bash -lc '
      set -euo pipefail
      export DEBIAN_FRONTEND=noninteractive
      apt-get update
      apt-get install -y curl git build-essential pkg-config libssl-dev \
        libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev patchelf
      curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
      apt-get install -y nodejs
      curl https://sh.rustup.rs -sSf | sh -s -- -y --default-toolchain stable
      export PATH="$HOME/.cargo/bin:$PATH"
      npm ci
      npm run tauri build -- --bundles deb
      cp src-tauri/target/release/bundle/deb/*.deb /workspace/dist-packages/linux-x64/
    '
}

build_fedora() {
  echo "==> Building Fedora x86_64 (.rpm)..."
  docker run --rm --platform linux/amd64 \
    -v "$REPO_ROOT":/workspace \
    -w /workspace \
    fedora:41 bash -lc '
      set -euo pipefail
      dnf install -y git curl gcc gcc-c++ make pkgconfig nodejs npm \
        webkit2gtk4.1-devel gtk3-devel libappindicator-gtk3-devel librsvg2-devel openssl-devel rpm-build
      curl https://sh.rustup.rs -sSf | sh -s -- -y --default-toolchain stable
      export PATH="$HOME/.cargo/bin:$PATH"
      npm ci
      npm run tauri build -- --bundles rpm
      cp src-tauri/target/release/bundle/rpm/*.rpm /workspace/dist-packages/linux-x64/
    '
}

build_arch() {
  echo "==> Building Arch Linux x86_64 (.pkg.tar.zst)..."
  docker run --rm --platform linux/amd64 \
    -v "$REPO_ROOT":/workspace \
    -w /workspace \
    archlinux:latest bash -lc '
      set -euo pipefail
      pacman -Syu --noconfirm --needed base-devel git rust cargo nodejs npm pkgconf \
        webkit2gtk-4.1 gtk3 libayatana-appindicator openssl
      useradd -m builder
      cp -r /workspace /home/builder/postbean
      chown -R builder:builder /home/builder/postbean
      su - builder -c "cd /home/builder/postbean/packaging/arch && POSTBEAN_REPO_ROOT=/home/builder/postbean makepkg -sf --noconfirm"
      cp /home/builder/postbean/packaging/arch/*.pkg.tar.zst /workspace/dist-packages/linux-x64/
    '
}

case "$TARGET" in
  debian) build_debian ;;
  fedora) build_fedora ;;
  arch)   build_arch ;;
  all)
    build_debian
    build_fedora
    build_arch
    ;;
  *)
    echo "Usage: $0 [debian|fedora|arch|all]"
    exit 1
    ;;
esac

echo "==> Done! Packages written to $OUT_DIR:"
ls -lh "$OUT_DIR"
