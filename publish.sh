#!/usr/bin/env bash
# Publish the site to Netlify.
#
#   ./publish.sh            fetch current decks and update the live site
#   ./publish.sh --preview  upload the site as it is now to a separate test address
set -euo pipefail
cd "$(dirname "$0")"

case "${1:-}" in
  "" | --preview) ;;
  *) echo "Usage: ./publish.sh [--preview]" >&2; exit 2 ;;
esac

if [[ ! -f .netlify/state.json ]]; then
  echo "This folder is not linked to a Netlify project yet. See README.md." >&2
  exit 1
fi

flask=venv/bin/flask
netlify=(npx --yes netlify-cli@27)

"$flask" db upgrade

# If any step fails, the script stops and the live site stays as it is.
if [[ "${1:-}" == --preview ]]; then
  "$flask" export
  "${netlify[@]}" deploy --dir=dist --no-build
else
  "$flask" sync
  "$flask" export
  "${netlify[@]}" deploy --dir=dist --no-build --prod
fi
