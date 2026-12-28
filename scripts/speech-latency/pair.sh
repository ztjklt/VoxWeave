#!/bin/sh
# Use two new run names. Alternate which version hears each recording first.
set -eu
old=${1:?provide a fresh label for the baseline}
new=${2:?provide a fresh label for the current version}
runner=scripts/speech-latency/run.mjs
node "$runner" "$new" opening
node "$runner" --baseline "$old" opening wetland
node "$runner" "$new" wetland university
node "$runner" --baseline "$old" university long
node "$runner" "$new" long
.venv/bin/python scripts/speech-latency/measure.py "$old" "$new"
