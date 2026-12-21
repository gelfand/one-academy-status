#!/bin/sh
# Commits the state when a check changed it. GitHub switches a public repository's schedule off after 60 days without
# activity, so a quiet month gets one small commit of its own.
set -eu
mkdir -p data
[ "$(($(date +%s) - $(git log -1 --format=%ct)))" -lt 2592000 ] || date -u +%Y-%m-%d >data/keepalive
git add data
git diff --cached --quiet && exit 0
git -c user.name='uptime check' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit -q -m 'state of the site'
git push -q
