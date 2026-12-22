#!/usr/bin/env bash
set -euo pipefail

tag=${1:?provide a preview tag}
sha=${2:?provide the published source SHA}
out=${3:?provide a new output directory}
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+-preview\.[0-9]+$ ]] || { echo 'Expected a preview version tag.' >&2; exit 2; }
[[ "$sha" =~ ^[a-f0-9]{40}$ ]] || { echo 'Expected a full source SHA.' >&2; exit 2; }
[[ ! -e "$out" ]] || { echo 'Release staging output already exists.' >&2; exit 2; }
case "$out" in /*) ;; *) out="$PWD/$out" ;; esac
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
remote_tip=$(git -C "$root" ls-remote origin refs/heads/main | cut -f1)
[[ "$remote_tip" = "$sha" ]] || { echo 'Requested SHA is not the published main tip.' >&2; exit 2; }
scratch=$(mktemp -d "${TMPDIR:-/tmp}/locus-release.XXXXXXXX")
trap 'rm -rf "$scratch"' EXIT
mkdir "$scratch/assets" "$scratch/clean" "$scratch/locus-ink-evidence"
studio="$scratch/assets/locus-ink-$tag-studio.tar.gz"
evidence="$scratch/locus-ink-evidence"

git -C "$root" archive --format=tar.gz --prefix=locus-ink/ "$sha" > "$studio"
tar -xzf "$studio" -C "$scratch/clean"
cd "$scratch/clean/locus-ink"
export LOCUS_SOURCE_SHA="$sha"
npm run bootstrap
npm test
node src/cli.js demo --out "$scratch/locus-ink-demo"
node src/cli.js check --scene "$scratch/locus-ink-demo/revised.scene.json" --equations "$scratch/locus-ink-demo/revised.expressions.json"
if node src/cli.js check --scene "$scratch/locus-ink-demo/scene.json" --equations "$scratch/locus-ink-demo/revised.expressions.json"; then
  echo 'A mismatched export incorrectly passed replay.' >&2
  exit 1
fi

node tools/browser.js "$evidence/browser"
node tools/acceptance.js "$evidence/acceptance"
node tools/verify.js "$evidence/acceptance" "$sha" > "$evidence/verification.json"
cp docs/data-license.md "$evidence/DATA-LICENSE.md"
cat > "$evidence/README.txt" <<'INSTRUCTIONS'
The acceptance folder has the exact-source campaign on the platform in its manifest.
The browser folder contains the Chrome operator run, saved scene, equations and screenshots.
The verification.json file records the replay verdict and semantic negative controls.

From the extracted studio archive on the platform in acceptance/manifest.json:
  npm run bootstrap
  npm run verify -- /path/to/locus-ink-evidence/acceptance FULL_SOURCE_SHA
Use the SHA from source-revision.txt or the campaign manifest.
INSTRUCTIONS
tar -czf "$scratch/assets/locus-ink-$tag-evidence.tar.gz" -C "$scratch" locus-ink-evidence
tar -czf "$scratch/assets/locus-ink-$tag-demo.tar.gz" -C "$scratch" locus-ink-demo
node tools/release-report.js "$scratch/assets" "$tag" "$sha" "$evidence"
(cd "$scratch/assets" && shasum -a 256 -c SHA256SUMS)
mkdir -p "$(dirname "$out")"
mkdir "$out"
cp "$scratch/assets/"* "$out/"
printf '%s\n' "$out"
