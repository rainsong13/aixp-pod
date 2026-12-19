#!/bin/zsh
cd "$(dirname "$0")" || exit 1
runtime="$(command -v node)"
if [[ -z "$runtime" ]]; then
  runtime="/Applications/ChatGPT.app/Contents/Resources/node"
fi
if [[ ! -x "$runtime" ]]; then
  echo "请安装 Node.js 22.17+"
  exit 1
fi
if [[ ! -d node_modules/sharp ]]; then
  npm ci || exit 1
fi
exec "$runtime" server.js --open
