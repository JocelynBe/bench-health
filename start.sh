#!/usr/bin/env bash
# Starts the demo app (web/) on http://localhost:3000.
#   ./start.sh           start with the data as it is
#   ./start.sh --reset   drop all data and reseed it for the beginning of the demo, then start
# Set PORT to use another port.
set -euo pipefail

reset=0
for arg in "$@"; do
  case "$arg" in
    --reset) reset=1 ;;
    -h | --help) sed -n '2,5p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $arg (try --help)" >&2; exit 1 ;;
  esac
done

cd "$(dirname "$0")/web"

command -v npm >/dev/null || { echo "npm is not installed. Install Node.js 20 or later first." >&2; exit 1; }
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then
  npm install
fi
if [ ! -f .env.local ]; then
  echo "Note: web/.env.local is missing, so Claude and the voice agents will not work." >&2
  echo "      Copy web/.env.example to web/.env.local and fill in the keys." >&2
fi

if [ "$reset" = 1 ]; then
  # The app reads DATA_PATH from .env.local, the seed script does not: pass it on so both use the same file.
  if [ -z "${DATA_PATH:-}" ] && [ -f .env.local ]; then
    DATA_PATH="$(sed -n 's/^DATA_PATH=//p' .env.local | tail -n 1 | tr -d "\"'")"
  fi
  if [ -n "${DATA_PATH:-}" ]; then export DATA_PATH; else unset DATA_PATH; fi
  rm -f "${DATA_PATH:-data/db.json}"
  npm run --silent seed
fi

exec npm run dev -- --port "${PORT:-3000}"
