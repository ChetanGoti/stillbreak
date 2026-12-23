#!/bin/sh
# npm run deploy : publishes dist/ as the only commit on the gh-pages branch, which GitHub Pages serves.
set -e
cd "$(dirname "$0")/.."
url=$(git remote get-url origin); name=$(git config user.name); mail=$(git config user.email); rev=$(git rev-parse --short HEAD)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
cp -R dist/. "$tmp"; touch "$tmp/.nojekyll"; cd "$tmp"
git init -q -b gh-pages; git config user.name "$name"; git config user.email "$mail"
git add -A; git commit -q -m "Publish $rev"; git push -q -f "$url" gh-pages
echo "published $rev"
