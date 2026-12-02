#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "usage: $0 <public-repo-clone> <source-sha>" >&2
  exit 2
fi
dest=$1
sha=$2
src=$(cd "$(dirname "$0")/.." && pwd)

rsync -a --delete \
  --exclude .git \
  --exclude node_modules \
  --exclude dist \
  --exclude .tsbuild \
  "$src/" "$dest/"

cd "$dest"
git add -A
if git diff --cached --quiet; then
  echo "public SDK already matches $sha"
  exit 0
fi
git commit -q -m "Sync from osewa-ai/osewa@${sha:0:12}"
echo "committed sync of $sha"
