#!/usr/bin/env bash
# Build a distributable zip of the extension.
# Load the *unpacked directory* while developing; use the zip only to hand the
# extension to someone else (they unzip it and load it unpacked too).

set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(node -e "process.stdout.write(JSON.parse(require('fs').readFileSync('manifest.json','utf8')).version)")
OUT="dist/ai-chat-archive-v${VERSION}.zip"

mkdir -p dist
rm -f "$OUT"

zip -rq "$OUT" \
  manifest.json \
  src \
  icons \
  README.md \
  README.zh.md \
  docs \
  -x "*.DS_Store" "*/.git/*" "*.map" "*/node_modules/*"

echo "打包完成：$OUT"
echo "接收方解压后，在 chrome://extensions 里「加载已解压的扩展程序」选中解压目录。"
