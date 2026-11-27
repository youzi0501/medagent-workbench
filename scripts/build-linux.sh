#!/usr/bin/env bash
# build-linux.sh — Linux 一键构建桌面工作台（Debian/Ubuntu 系）
set -euo pipefail
sudo apt update && sudo apt install -y \
  libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
command -v cargo >/dev/null 2>&1 || curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
cd "$(dirname "$0")/.."
pnpm install
cd apps/desktop
npx tauri build
echo "产物: src-tauri/target/release/bundle/"
