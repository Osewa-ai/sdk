#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

otp_flag=()
if [[ -n "${NPM_OTP:-}" ]]; then
  otp_flag=(--otp "$NPM_OTP")
fi
dry_run=()
if [[ "${DRY_RUN:-}" == "1" ]]; then
  dry_run=(--dry-run)
fi

bun install --frozen-lockfile
bun run typecheck
bun run test
bun run build

for pkg in messaging server react messaging-react messaging-ui; do
  echo "==> publishing $(node -p "require('./$pkg/package.json').name")@$(node -p "require('./$pkg/package.json').version")"
  (cd "$pkg" && bun publish --access public ${otp_flag[@]+"${otp_flag[@]}"} ${dry_run[@]+"${dry_run[@]}"})
done
