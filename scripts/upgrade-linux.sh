#!/usr/bin/env bash
# The official upgrade check: scripts/upgrade-check.mjs inside Docker, from the
# latest published release to the server this checkout's image ships, and back.
#
# The published server is the release file itself, checked against the release's
# SHA256SUMS. RELEASE picks another one, such as RELEASE=v2.10.0.
set -euo pipefail

IMAGE="${IMAGE:-mijhar-upgradecheck}"
RELEASE="${RELEASE:-latest}"

cd "$(dirname "$0")/.."

case "$(uname -m)" in
x86_64 | amd64) arch=amd64 ;;
aarch64 | arm64) arch=arm64 ;;
*)
  echo "upgrade-linux: no release for $(uname -m)" >&2
  exit 2
  ;;
esac

if ! docker info >/dev/null 2>&1; then
  echo "upgrade-linux: Docker is not running" >&2
  exit 2
fi

if [ "$RELEASE" = latest ]; then
  from=https://github.com/XJOC/mijhar/releases/latest/download
else
  from="https://github.com/XJOC/mijhar/releases/download/$RELEASE"
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fetch() { curl -fsSL --retry 3 -o "$work/$1" "$from/$1"; }

fetch SHA256SUMS
archive=$(awk '{print $2}' "$work/SHA256SUMS" | grep -E -- "-linux-$arch\.tar\.gz$")
fetch "$archive"
(cd "$work" && grep -F "  $archive" SHA256SUMS | shasum -a 256 --check)
tar -xzf "$work/$archive" -C "$work" --strip-components=1

docker build --target upgradecheck -t "$IMAGE" .
echo "upgrade-linux: from $archive"
# No network: the check talks to its own servers only.
docker run --rm --network none -v "$work/mijhar:/usr/local/bin/published:ro" "$IMAGE"
