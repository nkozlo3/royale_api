#!/usr/bin/env bash
# Publish the site, with the coach chat, to Cloudflare.
#
#   ./publish.sh            fetch current decks and win rates (about 10 minutes)
#                           and update the live site
#   ./publish.sh --preview  run the site as it is now on this computer
set -euo pipefail
cd "$(dirname "$0")"

case "${1:-}" in
  "" | --preview) ;;
  *) echo "Usage: ./publish.sh [--preview]" >&2; exit 2 ;;
esac

flask=venv/bin/flask
wrangler=node_modules/.bin/wrangler

if [[ ! -x $wrangler ]]; then
  echo "Run npm install first. See README.md." >&2
  exit 1
fi
if grep -q '"TURNSTILE_SITE_KEY": "1x000' wrangler.jsonc && [[ "${1:-}" != --preview ]]; then
  echo "wrangler.jsonc still has the test captcha key. See README.md." >&2
  exit 1
fi
# The coach page is only part of the site when this is set.
export CHAT_ENABLED=1

"$flask" db upgrade

# If any step fails, the script stops and the live site stays as it is.
if [[ "${1:-}" == --preview ]]; then
  "$flask" export
  "$wrangler" dev
else
  # Crawl first: trying again after a failed sync never counts a battle twice, but
  # after a failed crawl it would count every player's deck in the sync again.
  "$flask" crawl
  "$flask" sync
  "$flask" export
  "$wrangler" deploy
fi
